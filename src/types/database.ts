export type LeadStatus = "open" | "won" | "lost";

export type UserRole = "rep" | "manager";

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
}

export interface Lead {
  id: string;
  owner_id: string;
  name: string;
  phone: string;
  note: string;
  budget: number | null;
  buy_by: string | null;
  status: LeadStatus;
  next_followup_at: string | null;
  created_at: string;
}

export interface Activity {
  id: string;
  lead_id: string;
  author_id: string;
  note: string;
  due_at: string | null;
  created_at: string;
}

export interface LeadWithActivities extends Lead {
  activities: Activity[];
}

export interface TeamRepMetric {
  profile: Profile;
  overdueCount: number;
  onTimeCount: number;
  totalLogged14d: number;
  onTimePercent: number | null;
}
