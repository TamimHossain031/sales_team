import { describe, expect, it } from "vitest";
import { buildWhatsAppUrl, formatPhoneDisplay, normalizeBDPhone } from "../phone";

describe("normalizeBDPhone", () => {
  it("converts Bangla digits and normalizes 01XXXXXXXXX to 8801XXXXXXXXX", () => {
    expect(normalizeBDPhone("০১৭১২৩৪৫৬৭৮")).toEqual({
      ok: true,
      phone: "8801712345678",
    });
  });

  it("handles spaces, hyphens, +880, and 00880 prefixes", () => {
    expect(normalizeBDPhone("+880 1812-345678")).toEqual({
      ok: true,
      phone: "8801812345678",
    });
    expect(normalizeBDPhone("008801912345678")).toEqual({
      ok: true,
      phone: "8801912345678",
    });
    expect(normalizeBDPhone("1712345678")).toEqual({
      ok: true,
      phone: "8801712345678",
    });
    expect(normalizeBDPhone("৮৮০১৩১২৩৪৫৬৭৮")).toEqual({
      ok: true,
      phone: "8801312345678",
    });
  });

  it("rejects empty, short, non-numeric, or invalid operator prefixes", () => {
    expect(normalizeBDPhone("   ").ok).toBe(false);
    expect(normalizeBDPhone("0171234").ok).toBe(false);
    expect(normalizeBDPhone("01112345678").ok).toBe(false);
    expect(normalizeBDPhone("01712abc678").ok).toBe(false);
  });
});

describe("formatPhoneDisplay & buildWhatsAppUrl", () => {
  it("formats 13-digit BD phone nicely", () => {
    expect(formatPhoneDisplay("8801712345678")).toBe("+880 1712-345678");
  });

  it("encodes Bangla text safely for wa.me", () => {
    const url = buildWhatsAppUrl("8801712345678", "আসসালামু আলাইকুম");
    expect(url).toBe(
      `https://wa.me/8801712345678?text=${encodeURIComponent("আসসালামু আলাইকুম")}`,
    );
  });
});
