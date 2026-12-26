import type { LeadStatus } from "../types/database";

const BANGLA_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;

export function banglaToAsciiDigits(input: string): string {
  return input.replace(/[\u09E6-\u09EF]/g, (ch) =>
    String(ch.charCodeAt(0) - 0x09e6),
  );
}

export function asciiToBanglaDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => BANGLA_DIGITS[Number(d)]);
}

export function formatBDT(amount: number): string {
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(amount);
  return `৳${asciiToBanglaDigits(formatted)}`;
}

export const STATUS_LABELS: Record<LeadStatus, string> = {
  open: "খোলা",
  won: "জিতেছি",
  lost: "হারিয়েছি",
};
