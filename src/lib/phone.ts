import { banglaToAsciiDigits } from "./bangla";

export type PhoneNormalizationResult =
  | { ok: true; phone: string }
  | { ok: false; error: string };

const BD_MOBILE_REGEX = /^8801[3-9]\d{8}$/;

/**
 * Normalizes Bangladeshi mobile numbers to 8801XXXXXXXXX.
 * Converts Bangla digits first, strips whitespace/formatting,
 * and validates operator prefix (013-019).
 */
export function normalizeBDPhone(raw: string): PhoneNormalizationResult {
  const ascii = banglaToAsciiDigits(raw).trim();
  if (!ascii) {
    return {
      ok: false,
      error: "ফোন নম্বর দিন (যেমন: 017XXXXXXXX)",
    };
  }

  // Strip spaces, dashes, parentheses, dots, and leading plus
  const stripped = ascii.replace(/[\s\-().+]/g, "");

  if (!/^\d+$/.test(stripped)) {
    return {
      ok: false,
      error: "শুধু সংখ্যা দিন (যেমন: 017XXXXXXXX)",
    };
  }

  let normalized = stripped;
  if (normalized.startsWith("00880")) {
    normalized = normalized.slice(2);
  } else if (normalized.startsWith("01") && normalized.length === 11) {
    normalized = `88${normalized}`;
  } else if (normalized.startsWith("1") && normalized.length === 10) {
    normalized = `880${normalized}`;
  }

  if (!BD_MOBILE_REGEX.test(normalized)) {
    return {
      ok: false,
      error: "সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX বা +88017XXXXXXXX)",
    };
  }

  return { ok: true, phone: normalized };
}

export function formatPhoneDisplay(phone: string): string {
  const digits = banglaToAsciiDigits(phone).replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("880")) {
    return `+880 ${digits.slice(3, 7)}-${digits.slice(7)}`;
  }
  return phone;
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const cleanPhone = banglaToAsciiDigits(phone).replace(/\D/g, "");
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}
