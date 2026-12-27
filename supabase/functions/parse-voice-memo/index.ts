import { createClient } from "npm:@supabase/supabase-js@2";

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
  unit: string;
  unit_price: number | null;
}

interface ShopRow {
  id: string;
  name: string;
}

interface InteractionResponse {
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}

function extractOutputText(data: InteractionResponse): string {
  const parts: string[] = [];
  for (const step of data.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const item of step.content ?? []) {
      if (item.type === "text" && item.text) parts.push(item.text);
    }
  }
  return parts.join("").trim();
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

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const adminDb = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey)
    : null;

  // Run auth check, API key lookup, catalog fetch, and shop fetch in parallel (1 roundtrip)
  const [userRes, secretRes, productsRes, shopsRes] = await Promise.all([
    db.auth.getUser(),
    adminDb
      ? adminDb
          .from("app_secrets")
          .select("value")
          .eq("key", "gemini_api_key")
          .maybeSingle()
      : Promise.resolve({ data: null }),
    db
      .from("products")
      .select("id, name, aliases, unit, unit_price")
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(250),
    db
      .from("leads")
      .select("id, name")
      .order("created_at", { ascending: false })
      .limit(150),
  ]);

  if (!userRes.data.user) return reply({ error: "unauthorized" }, 401);

  const apiKey =
    (secretRes.data?.value ?? Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  if (!apiKey) {
    return reply({ error: "api_key_missing" }, 503);
  }

  const catalog = (productsRes.data ?? []) as CatalogRow[];
  const shops = (shopsRes.data ?? []) as ShopRow[];

  const catalogById = new Map(catalog.map((p) => [p.id, p]));
  const shopById = new Map(shops.map((s) => [s.id, s]));

  // Compact payload to minimize input tokens and latency
  const compactCatalog = catalog.map((p) =>
    p.aliases
      ? { id: p.id, n: p.name, a: p.aliases, u: p.unit }
      : { id: p.id, n: p.name, u: p.unit },
  );
  const compactShops = shops.map((s) => ({ id: s.id, n: s.name }));

  const systemInstruction =
    "Parse Bangladeshi sales rep Bangla/English voice order memo into JSON ONLY (no markdown). " +
    "Fuzzy-match spoken product names/aliases to `catalog` (`n`=name, `a`=aliases, `u`=unit) and return its `id` as `product_id` (or null if unmatched). " +
    "Fuzzy-match spoken shop name to `shops` and return `matched_lead_id` (keep `current_lead_id` if no other shop spoken). " +
    "Convert Bangla numbers/words to numeric `quantity`. Use Bangla units (পিস/কার্টন/প্যাকেট/কেজি/ডজন/লিটার/বক্স). " +
    'Schema: {"intent":"order|followup|both","shop_name":"","matched_lead_id":null,"next_followup_days":null,"note":"","items":[{"product_id":null,"product_name":"","quantity":1,"unit":"পিস"}]}';

  try {
    const model = Deno.env.get("AI_MODEL") ?? "gemini-3.5-flash-lite";
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1/interactions",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          system_instruction: systemInstruction,
          input: JSON.stringify({
            transcript,
            current_lead_id: currentLeadId,
            shops: compactShops,
            catalog: compactCatalog,
          }),
          generation_config: {
            thinking_level: "minimal",
            max_output_tokens: 512,
          },
          store: false,
        }),
      },
    );

    if (!res.ok) return reply({ error: "parse_failed" }, 502);
    const interaction = (await res.json()) as InteractionResponse;
    const parsed = extractJsonObject(extractOutputText(interaction));
    if (!parsed) {
      return reply({ error: "parse_failed" }, 502);
    }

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
