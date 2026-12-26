import { createClient } from "npm:@supabase/supabase-js@2";
import { GoogleGenAI, Modality } from "npm:@google/genai";

const cors = {
  "Access-Control-Allow-Origin": "*", // production: set your app's domain
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });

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
  const languageCode = body.language_code === "en-US" ? "en-US" : "bn-BD";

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

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta" },
    });
    const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        liveConnectConstraints: {
          model: "gemini-transcribe-live-1",
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              languageCodes: [languageCode],
            },
          },
        },
      },
    });

    if (!token?.name) {
      return reply({ error: "token_failed" }, 502);
    }

    return reply({
      token: token.name,
      model: "models/gemini-transcribe-live-1",
      languageCode,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "unknown";
    return reply({ error: "token_failed", detail }, 502);
  }
});
