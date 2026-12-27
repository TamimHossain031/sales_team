import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*", // production: set your app's domain
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });

const MAX_BASE64_LENGTH = 7_000_000; // ~5 MB binary audio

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });

  const body = await req.json().catch(() => ({}));
  const audioBase64 =
    typeof body.audio_base64 === "string" ? body.audio_base64.trim() : "";
  const rawMime =
    typeof body.mime_type === "string" ? body.mime_type.trim() : "audio/webm";
  const cleanMime = rawMime.split(";")[0] || "audio/webm";
  const languageCode = body.language_code === "en-US" ? "en-US" : "bn-BD";

  if (!audioBase64 || audioBase64.length > MAX_BASE64_LENGTH) {
    return reply({ error: "invalid audio payload" }, 400);
  }

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const adminDb = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey)
    : null;

  // Run auth verification and API key lookup in parallel
  const [userRes, secretRes] = await Promise.all([
    db.auth.getUser(),
    adminDb
      ? adminDb
          .from("app_secrets")
          .select("value")
          .eq("key", "gemini_api_key")
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (!userRes.data.user) return reply({ error: "unauthorized" }, 401);

  const apiKey =
    (secretRes.data?.value ?? Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  if (!apiKey) {
    return reply({ error: "api_key_missing" }, 503);
  }

  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gemini-transcribe-1",
          input: [
            {
              type: "audio",
              data: audioBase64,
              mime_type: cleanMime,
            },
          ],
          generation_config: {
            transcription_config: {
              mode: "smart",
              language_codes: [languageCode],
            },
          },
          store: false,
        }),
      },
    );

    if (!res.ok) return reply({ error: "transcription failed" }, 502);
    const interaction = (await res.json()) as InteractionResponse;
    const text = extractOutputText(interaction);
    return reply({ text });
  } catch {
    return reply({ error: "transcription failed" }, 502);
  }
});
