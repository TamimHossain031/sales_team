import { supabase } from "../lib/supabase";
import { banglaToAsciiDigits } from "../lib/bangla";
import type {
  Activity,
  Lead,
  LeadStatus,
  LeadWithActivities,
  Profile,
} from "../types/database";

export interface CreateLeadInput {
  name: string;
  phone: string;
  note: string;
  next_followup_at: string;
  budget: number | null;
  buy_by: string | null;
}

export interface LogFollowupInput {
  leadId: string;
  note: string;
  nextFollowupAt: string | null;
  status: LeadStatus;
}

export async function fetchOpenLeads(): Promise<Lead[]> {
  const { data, error } = await supabase
    .from("leads")
    .select(
      "id, owner_id, name, phone, note, budget, buy_by, status, next_followup_at, created_at",
    )
    .eq("status", "open")
    .order("next_followup_at", { ascending: true });

  if (error) {
    throw new Error("ফলো-আপ তালিকা লোড করা যায়নি।");
  }
  return (data ?? []) as Lead[];
}

export async function fetchAllLeads(params: {
  status: LeadStatus | "all";
  search: string;
}): Promise<Lead[]> {
  let query = supabase
    .from("leads")
    .select(
      "id, owner_id, name, phone, note, budget, buy_by, status, next_followup_at, created_at",
    )
    .order("created_at", { ascending: false });

  if (params.status !== "all") {
    query = query.eq("status", params.status);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error("লিডের তালিকা লোড করা যায়নি।");
  }

  const rows = (data ?? []) as Lead[];
  const q = params.search.trim();
  if (!q) return rows;

  const lowerQ = q.toLowerCase();
  const digitQ = banglaToAsciiDigits(q).replace(/\D/g, "");

  return rows.filter((lead) => {
    const matchesName = lead.name.toLowerCase().includes(lowerQ);
    const matchesPhone = digitQ.length > 0 && lead.phone.includes(digitQ);
    return matchesName || matchesPhone;
  });
}

export async function fetchLeadDetail(
  leadId: string,
): Promise<LeadWithActivities | null> {
  const { data, error } = await supabase
    .from("leads")
    .select(
      "id, owner_id, name, phone, note, budget, buy_by, status, next_followup_at, created_at, activities(id, lead_id, author_id, note, due_at, created_at)",
    )
    .eq("id", leadId)
    .order("created_at", { referencedTable: "activities", ascending: false })
    .maybeSingle();

  if (error) {
    throw new Error("লিডের বিস্তারিত তথ্য লোড করা যায়নি।");
  }
  if (!data) return null;
  return data as LeadWithActivities;
}

export async function createLead(input: CreateLeadInput): Promise<Lead> {
  const { data, error } = await supabase
    .from("leads")
    .insert({
      name: input.name.trim(),
      phone: input.phone,
      note: input.note.trim(),
      next_followup_at: input.next_followup_at,
      budget: input.budget,
      buy_by: input.buy_by,
      status: "open",
    })
    .select(
      "id, owner_id, name, phone, note, budget, buy_by, status, next_followup_at, created_at",
    )
    .single();

  if (error) {
    throw new Error("নতুন লিড সেভ করা যায়নি। আবার চেষ্টা করুন।");
  }
  return data as Lead;
}

export async function logFollowup(input: LogFollowupInput): Promise<void> {
  const { error } = await supabase.rpc("log_followup", {
    p_lead: input.leadId,
    p_note: input.note.trim(),
    p_next: input.status === "open" ? input.nextFollowupAt : null,
    p_status: input.status,
  });

  if (error) {
    throw new Error("ফলো-আপ লগ করা যায়নি। আবার চেষ্টা করুন।");
  }
}

export interface GeminiKeyStatus {
  configured: boolean;
  last4: string | null;
  updated_at: string | null;
}

async function readFunctionErrorCode(
  data: unknown,
  error: unknown,
): Promise<string | null> {
  if (data && typeof data === "object" && "error" in data) {
    const code = (data as { error?: unknown }).error;
    if (typeof code === "string") return code;
  }
  if (
    error &&
    typeof error === "object" &&
    "context" in error &&
    error.context instanceof Response
  ) {
    try {
      const json = (await error.context.clone().json()) as { error?: unknown };
      if (typeof json.error === "string") return json.error;
    } catch {
      // ignore non-JSON error body
    }
  }
  return null;
}

export async function requestDraftMessage(leadId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("draft-message", {
    body: { lead_id: leadId },
  });

  const errCode = await readFunctionErrorCode(data, error);
  if (errCode === "api_key_missing") {
    throw new Error(
      "Gemini API Key সেট করা হয়নি। ম্যানেজার টিম পেজ থেকে API Key যোগ করতে পারবেন।",
    );
  }

  if (error || !data || typeof data.draft !== "string") {
    throw new Error("মেসেজ তৈরি করা যায়নি। আবার চেষ্টা করুন বা নিজে লিখুন।");
  }

  return data.draft;
}

export async function getGeminiKeyStatus(): Promise<GeminiKeyStatus> {
  const { data, error } = await supabase.rpc("get_gemini_key_status");
  if (error || !data) {
    throw new Error("API Key-এর তথ্য লোড করা যায়নি।");
  }
  return data as GeminiKeyStatus;
}

export async function saveGeminiApiKey(apiKey: string): Promise<void> {
  const { error } = await supabase.rpc("set_gemini_api_key", {
    p_api_key: apiKey.trim(),
  });
  if (error) {
    throw new Error("Gemini API Key সেভ করা যায়নি। সঠিক Key দিয়ে আবার চেষ্টা করুন।");
  }
}

export async function clearGeminiApiKey(): Promise<void> {
  const { error } = await supabase.rpc("clear_gemini_api_key");
  if (error) {
    throw new Error("Gemini API Key মুছে ফেলা যায়নি।");
  }
}

export async function transcribeVoiceNote(
  audioBase64: string,
  mimeType: string,
  languageCode: "bn-BD" | "en-US" = "bn-BD",
): Promise<string> {
  const { data, error } = await supabase.functions.invoke("transcribe-note", {
    body: {
      audio_base64: audioBase64,
      mime_type: mimeType,
      language_code: languageCode,
    },
  });

  const errCode = await readFunctionErrorCode(data, error);
  if (errCode === "api_key_missing") {
    throw new Error(
      "ভয়েস ট্রান্সক্রিপশনের জন্য Gemini API Key সেট করা হয়নি। ম্যানেজার টিম পেজ থেকে API Key যোগ করতে পারবেন।",
    );
  }

  if (error || !data || typeof data.text !== "string") {
    throw new Error("ভয়েস থেকে লেখা তৈরি করা যায়নি। আবার চেষ্টা করুন।");
  }

  return data.text;
}

export async function requestLiveTranscribeToken(
  languageCode: "bn-BD" | "en-US" = "bn-BD",
): Promise<{ token: string; model: string; languageCode: string }> {
  const { data, error } = await supabase.functions.invoke(
    "live-transcribe-token",
    {
      body: { language_code: languageCode },
    },
  );

  const errCode = await readFunctionErrorCode(data, error);
  if (errCode === "api_key_missing") {
    throw new Error(
      "লাইভ ভয়েসের জন্য Gemini API Key সেট করা হয়নি। ম্যানেজার টিম পেজ থেকে API Key যোগ করতে পারবেন।",
    );
  }

  if (error || !data || typeof data.token !== "string") {
    throw new Error("লাইভ ভয়েস সংযোগ তৈরি করা যায়নি।");
  }

  return data as { token: string; model: string; languageCode: string };
}

export async function fetchTeamData(): Promise<{
  profiles: Profile[];
  leads: Lead[];
  activities: Activity[];
}> {
  const since = new Date(Date.now() - 16 * 86_400_000).toISOString();

  const [profilesRes, leadsRes, activitiesRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role"),
    supabase
      .from("leads")
      .select(
        "id, owner_id, name, phone, note, budget, buy_by, status, next_followup_at, created_at",
      )
      .eq("status", "open"),
    supabase
      .from("activities")
      .select("id, lead_id, author_id, note, due_at, created_at")
      .gte("created_at", since),
  ]);

  if (profilesRes.error || leadsRes.error || activitiesRes.error) {
    throw new Error("টিমের তথ্য লোড করা যায়নি।");
  }

  return {
    profiles: (profilesRes.data ?? []) as Profile[],
    leads: (leadsRes.data ?? []) as Lead[],
    activities: (activitiesRes.data ?? []) as Activity[],
  };
}
