import { createClient } from "npm:@supabase/supabase-js@2";
import { GoogleGenAI } from "npm:@google/genai";

const cors = {
  "Access-Control-Allow-Origin": "*", // production: set your app's domain
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });

interface CatalogRow {
  id: string;
  name: string;
  aliases: string;
  category: string;
  unit: string;
  unit_price: number | null;
}

interface ShopRow {
  id: string;
  name: string;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });

  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return reply({ error: "unauthorized" }, 401);

  const body = await req.json().catch(() => ({}));
  const transcript =
    typeof body.transcript === "string" ? body.transcript.trim() : "";
  const currentLeadId =
    typeof body.lead_id === "string" && body.lead_id.trim()
      ? body.lead_id.trim()
      : null;

  if (!transcript) {
    return reply({ error: "transcript required" }, 400);
  }

  // Resolve Gemini API key from manager-configured app_secrets, falling back to env secret
  let apiKey = "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (serviceRoleKey) {
    const adminDb = createClient(supabaseUrl, serviceRoleKey);
    const { data: secretRow } = await adminDb
      .from("app_secrets")
      .select("value")
      .eq("key", "gemini_api_key")
      .maybeSingle();
    if (secretRow?.value) {
      apiKey = secretRow.value.trim();
    }
  }
  if (!apiKey) {
    apiKey = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  }
  if (!apiKey) {
    return reply({ error: "api_key_missing" }, 503);
  }

  // Fetch active catalog and caller's visible shops (RLS enforced on leads)
  const [productsRes, shopsRes] = await Promise.all([
    db
      .from("products")
      .select("id, name, aliases, category, unit, unit_price")
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(300),
    db
      .from("leads")
      .select("id, name")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const catalog = (productsRes.data ?? []) as CatalogRow[];
  const shops = (shopsRes.data ?? []) as ShopRow[];

  const catalogById = new Map(catalog.map((p) => [p.id, p]));
  const shopById = new Map(shops.map((s) => [s.id, s]));

  const systemInstruction =
    "You are an AI sales order memo parser for Bangladeshi field sales reps (SRs). " +
    "Given a Bangla/Banglish/English voice transcript, a company product catalog, and existing shop names, " +
    "extract the shop name, any ordered products with quantities and units, and any follow-up timing. " +
    "Fuzzy-match spoken product names (including Bangla nicknames, Banglish spelling, partial names, or aliases) " +
    "to the closest matching product in `catalog` and return its exact `product_id`. " +
    "If a spoken product is clearly not in `catalog`, set `product_id` to null and keep the spoken `product_name`. " +
    "Fuzzy-match the spoken shop name to `shops` and return `matched_lead_id` (or null if new/unknown; if `current_lead_id` is given and no different shop is spoken, keep `current_lead_id`). " +
    "Convert Bangla number words/digits (যেমন 'দুই', '২৪', 'এক ডজন' = 12) to numeric `quantity`. " +
    "Use Bangla units like 'পিস', 'কার্টন', 'প্যাকেট', 'কেজি', 'ডজন', 'লিটার', 'বক্স'. " +
    "Return ONLY valid JSON with this exact shape (no markdown, no explanation): " +
    '{"intent":"order|followup|both","shop_name":"string","matched_lead_id":"uuid or null","next_followup_days":"integer or null","note":"short Bangla summary","items":[{"product_id":"uuid or null","product_name":"string","quantity":1,"unit":"পিস"}]}';

  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: Deno.env.get("AI_MODEL") ?? "gemini-helium",
      system_instruction: systemInstruction,
      input: JSON.stringify({
        transcript,
        current_lead_id: currentLeadId,
        shops,
        catalog: catalog.map((p) => ({
          id: p.id,
          name: p.name,
          aliases: p.aliases,
          category: p.category,
          unit: p.unit,
        })),
      }),
      store: false,
    });

    const parsed = extractJsonObject(interaction.output_text ?? "");
    if (!parsed) {
      return reply({ error: "parse_failed" }, 502);
    }

    // Validate matched_lead_id against real RLS-visible shops
    const rawLeadId =
      typeof parsed.matched_lead_id === "string" &&
      shopById.has(parsed.matched_lead_id)
        ? parsed.matched_lead_id
        : currentLeadId && shopById.has(currentLeadId)
          ? currentLeadId
          : null;

    const matchedShop = rawLeadId ? shopById.get(rawLeadId) : null;
    const shopName =
      typeof parsed.shop_name === "string" && parsed.shop_name.trim()
        ? parsed.shop_name.trim()
        : matchedShop?.name ?? "";

    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const items = rawItems
      .map((entry) => {
        if (!entry || typeof entry !== "object") return null;
        const rec = entry as Record<string, unknown>;
        const rawPid = typeof rec.product_id === "string" ? rec.product_id : null;
        const catalogProduct = rawPid ? catalogById.get(rawPid) ?? null : null;
        const qty = Number(rec.quantity);
        const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 1;
        const spokenUnit =
          typeof rec.unit === "string" && rec.unit.trim()
            ? rec.unit.trim()
            : "";

        if (catalogProduct) {
          return {
            product_id: catalogProduct.id,
            product_name: catalogProduct.name,
            quantity: safeQty,
            unit: spokenUnit || catalogProduct.unit || "পিস",
            unit_price: catalogProduct.unit_price,
            matched: true,
          };
        }

        const spokenName =
          typeof rec.product_name === "string" ? rec.product_name.trim() : "";
        if (!spokenName) return null;

        return {
          product_id: null,
          product_name: spokenName,
          quantity: safeQty,
          unit: spokenUnit || "পিস",
          unit_price: null,
          matched: false,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const rawDays = parsed.next_followup_days;
    const nextFollowupDays =
      typeof rawDays === "number" && Number.isFinite(rawDays) && rawDays >= 0
        ? Math.round(rawDays)
        : null;

    const intent =
      parsed.intent === "order" ||
      parsed.intent === "followup" ||
      parsed.intent === "both"
        ? parsed.intent
        : items.length > 0 && nextFollowupDays !== null
          ? "both"
          : items.length > 0
            ? "order"
            : "followup";

    const note =
      typeof parsed.note === "string" && parsed.note.trim()
        ? parsed.note.trim()
        : transcript;

    return reply({
      intent,
      shop_name: shopName,
      matched_lead_id: rawLeadId,
      next_followup_days: nextFollowupDays,
      note,
      items,
    });
  } catch {
    return reply({ error: "parse_failed" }, 502);
  }
});
