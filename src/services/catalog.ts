import { supabase } from "../lib/supabase";
import type {
  OrderStatus,
  OrderWithItems,
  ParsedVoiceMemo,
  Product,
} from "../types/database";

export interface UpsertProductInput {
  id?: string;
  name: string;
  aliases: string;
  category: string;
  unit: string;
  unit_price: number | null;
  image_url: string | null;
  video_url: string | null;
  is_active: boolean;
}

export interface CreateOrderMemoInput {
  lead_id: string | null;
  shop_name: string;
  raw_note: string;
  status?: OrderStatus;
  items: {
    product_id: string | null;
    product_name: string;
    quantity: number;
    unit: string;
    unit_price: number | null;
  }[];
}

export async function fetchProducts(activeOnly = false): Promise<Product[]> {
  let query = supabase
    .from("products")
    .select(
      "id, name, aliases, category, unit, unit_price, image_url, video_url, is_active, created_at",
    )
    .order("name", { ascending: true });

  if (activeOnly) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error("প্রোডাক্ট তালিকা লোড করা যায়নি।");
  }
  return (data ?? []) as Product[];
}

export async function upsertProduct(
  input: UpsertProductInput,
): Promise<Product> {
  const payload = {
    name: input.name.trim(),
    aliases: input.aliases.trim(),
    category: input.category.trim(),
    unit: input.unit.trim() || "পিস",
    unit_price: input.unit_price,
    image_url: input.image_url?.trim() || null,
    video_url: input.video_url?.trim() || null,
    is_active: input.is_active,
  };

  if (input.id) {
    const { data, error } = await supabase
      .from("products")
      .update(payload)
      .eq("id", input.id)
      .select(
        "id, name, aliases, category, unit, unit_price, image_url, video_url, is_active, created_at",
      )
      .single();
    if (error) throw new Error("প্রোডাক্ট আপডেট করা যায়নি।");
    return data as Product;
  }

  const { data, error } = await supabase
    .from("products")
    .insert(payload)
    .select(
      "id, name, aliases, category, unit, unit_price, image_url, video_url, is_active, created_at",
    )
    .single();
  if (error) throw new Error("নতুন প্রোডাক্ট সেভ করা যায়নি।");
  return data as Product;
}

export async function deleteProduct(productId: string): Promise<void> {
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId);
  if (error) {
    throw new Error("প্রোডাক্ট মুছে ফেলা যায়নি।");
  }
}

export async function uploadProductMedia(
  file: File,
  folder: "images" | "videos",
): Promise<string> {
  const maxBytes = folder === "images" ? 5 * 1024 * 1024 : 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      folder === "images"
        ? "ছবির সাইজ ৫ MB-এর কম হতে হবে।"
        : "ভিডিওর সাইজ ২৫ MB-এর কম হতে হবে (বড় ভিডিওর জন্য YouTube লিংক দিন)।",
    );
  }

  const ext = file.name.split(".").pop()?.toLowerCase() || (folder === "images" ? "jpg" : "mp4");
  const safeName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage
    .from("product-media")
    .upload(safeName, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || undefined,
    });

  if (error) {
    throw new Error("ফাইল আপলোড করা যায়নি। আবার চেষ্টা করুন।");
  }

  const { data } = supabase.storage.from("product-media").getPublicUrl(safeName);
  return data.publicUrl;
}

export async function fetchOrdersForLead(
  leadId: string,
): Promise<OrderWithItems[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, owner_id, lead_id, shop_name, raw_note, total_amount, status, created_at, order_items(id, order_id, product_id, product_name, quantity, unit, unit_price, line_total)",
    )
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error("মেমো তালিকা লোড করা যায়নি।");
  }
  return (data ?? []) as OrderWithItems[];
}

export async function fetchRecentOrders14d(): Promise<OrderWithItems[]> {
  const since = new Date(Date.now() - 16 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, owner_id, lead_id, shop_name, raw_note, total_amount, status, created_at, order_items(id, order_id, product_id, product_name, quantity, unit, unit_price, line_total)",
    )
    .gte("created_at", since)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error("অর্ডার তথ্য লোড করা যায়নি।");
  }
  return (data ?? []) as OrderWithItems[];
}

export async function createOrderMemo(
  input: CreateOrderMemoInput,
): Promise<OrderWithItems> {
  const computedItems = input.items.map((item) => {
    const lineTotal =
      item.unit_price !== null
        ? Math.round(item.quantity * item.unit_price * 100) / 100
        : null;
    return {
      product_id: item.product_id,
      product_name: item.product_name.trim(),
      quantity: item.quantity,
      unit: item.unit.trim() || "পিস",
      unit_price: item.unit_price,
      line_total: lineTotal,
    };
  });

  const totalAmount = computedItems.reduce(
    (sum, item) => sum + (item.line_total ?? 0),
    0,
  );

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      lead_id: input.lead_id,
      shop_name: input.shop_name.trim(),
      raw_note: input.raw_note.trim(),
      total_amount: totalAmount,
      status: input.status ?? "confirmed",
    })
    .select(
      "id, owner_id, lead_id, shop_name, raw_note, total_amount, status, created_at",
    )
    .single();

  if (orderError || !order) {
    throw new Error("অর্ডার মেমো সেভ করা যায়নি। আবার চেষ্টা করুন।");
  }

  if (computedItems.length > 0) {
    const { error: itemsError } = await supabase.from("order_items").insert(
      computedItems.map((item) => ({
        order_id: order.id,
        ...item,
      })),
    );
    if (itemsError) {
      throw new Error("মেমোর প্রোডাক্ট আইটেম সেভ করা যায়নি।");
    }
  }

  return {
    ...(order as OrderWithItems),
    order_items: computedItems.map((item, i) => ({
      id: `local-${i}`,
      order_id: order.id,
      ...item,
    })),
  };
}

export async function parseVoiceMemo(
  transcript: string,
  leadId?: string | null,
): Promise<ParsedVoiceMemo> {
  const { data, error } = await supabase.functions.invoke("parse-voice-memo", {
    body: {
      transcript: transcript.trim(),
      lead_id: leadId ?? null,
    },
  });

  if (
    error &&
    typeof error === "object" &&
    "context" in error &&
    error.context instanceof Response
  ) {
    try {
      const json = (await error.context.clone().json()) as { error?: string };
      if (json.error === "api_key_missing") {
        throw new Error(
          "Gemini API Key সেট করা হয়নি। ম্যানেজার টিম পেজ থেকে API Key যোগ করতে পারবেন।",
        );
      }
    } catch (inner) {
      if (inner instanceof Error && inner.message.includes("Gemini API Key")) {
        throw inner;
      }
    }
  }

  if (error || !data || !Array.isArray(data.items)) {
    throw new Error(
      "AI দিয়ে মেমো তৈরি করা যায়নি। আবার চেষ্টা করুন বা ম্যানুয়ালি প্রোডাক্ট যোগ করুন।",
    );
  }

  return data as ParsedVoiceMemo;
}
