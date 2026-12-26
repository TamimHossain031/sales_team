import { createClient } from "npm:@supabase/supabase-js@2";
import { GoogleGenAI } from "npm:@google/genai";

const cors = {
  "Access-Control-Allow-Origin": "*", // production: set your app's domain
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });

const MAX_BASE64_LENGTH = 7_000_000; // ~5 MB binary audio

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
  const audioBase64 =
    typeof body.audio_base64 === "string" ? body.audio_base64.trim() : "";
  const rawMime =
    typeof body.mime_type === "string" ? body.mime_type.trim() : "audio/webm";
  const cleanMime = rawMime.split(";")[0] || "audio/webm";
  const languageCode = body.language_code === "en-US" ? "en-US" : "bn-BD";

  if (!audioBase64 || audioBase64.length > MAX_BASE64_LENGTH) {
    return reply({ error: "invalid audio payload" }, 400);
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

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta" },
    });
    const interaction = await ai.interactions.create({
      model: "gemini-transcribe-1",
      input: [
        {
          type: "audio",
          data: audioBase64,
          mime_type: cleanMime as
            | "audio/webm"
            | "audio/ogg"
            | "audio/mp4"
            | "audio/wav"
            | "audio/mpeg",
        },
      ],
      generation_config: {
        transcription_config: {
          mode: "smart",
          language_codes: [languageCode],
        },
      },
      store: false,
    });

    const text = interaction.output_text?.trim() ?? "";
    return reply({ text });
  } catch {
    return reply({ error: "transcription failed" }, 502);
  }
});
