import { createClient } from "npm:@supabase/supabase-js@2";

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

  const model = "models/gemini-transcribe-live-1";
  const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
    {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        uses: 1,
        expireTime,
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: ["TEXT"],
            inputAudioTranscription: {
              languageCodes: [languageCode],
            },
          },
        },
      }),
    },
  );

  if (!res.ok) {
    return reply({ error: "token_failed" }, 502);
  }

  const tokenData = await res.json();
  if (!tokenData?.name) {
    return reply({ error: "token_failed" }, 502);
  }

  return reply({ token: tokenData.name, model, languageCode });
});
