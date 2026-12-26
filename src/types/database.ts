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

export interface Product {
  id: string;
  name: string;
  aliases: string;
  category: string;
  unit: string;
  unit_price: number | null;
  image_url: string | null;
  video_url: string | null;
  is_active: boolean;
  created_at: string;
}

export type OrderStatus = "draft" | "confirmed" | "delivered" | "cancelled";

export interface Order {
  id: string;
  owner_id: string;
  lead_id: string | null;
  shop_name: string;
  raw_note: string;
  total_amount: number;
  status: OrderStatus;
  created_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number | null;
  line_total: number | null;
}

export interface OrderWithItems extends Order {
  order_items: OrderItem[];
}

export interface ParsedMemoItem {
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number | null;
  matched: boolean;
}

export interface ParsedVoiceMemo {
  intent: "order" | "followup" | "both";
  shop_name: string;
  matched_lead_id: string | null;
  next_followup_days: number | null;
  note: string;
  items: ParsedMemoItem[];
}

export interface TeamRepMetric {
  profile: Profile;
  overdueCount: number;
  onTimeCount: number;
  totalLogged14d: number;
  onTimePercent: number | null;
  orderCount14d?: number;
  orderValue14d?: number;
}
