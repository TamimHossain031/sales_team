import { asciiToBanglaDigits } from "./bangla";

export const DHAKA_TZ = "Asia/Dhaka";
export const DHAKA_OFFSET = "+06:00";

const BANGLA_MONTHS = [
  "জানু",
  "ফেব্রু",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টে",
  "অক্টো",
  "নভে",
  "ডিসে",
] as const;

const dhakaDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: DHAKA_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dhakaTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: DHAKA_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/**
 * Returns YYYY-MM-DD in Asia/Dhaka regardless of browser/host timezone.
 */
export function getDhakaDateKey(input: Date | string = new Date()): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return dhakaDateFormatter.format(date);
}

/**
 * Builds an ISO-8601 timestamp at 10:00 AM Asia/Dhaka for a YYYY-MM-DD date key.
 */
export function dhakaDateAtTenAM(dateKey: string): string {
  return `${dateKey}T10:00:00${DHAKA_OFFSET}`;
}

/**
 * Adds (or subtracts) calendar days to a YYYY-MM-DD date key safely in UTC.
 */
export function addDhakaDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Exact integer calendar day difference (toKey - fromKey).
 */
export function diffDhakaDays(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const [ty, tm, td] = toKey.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function formatDhakaShortDate(dateKey: string): string {
  const [, monthStr, dayStr] = dateKey.split("-");
  const monthIdx = Number(monthStr) - 1;
  const day = Number(dayStr);
  const monthLabel = BANGLA_MONTHS[monthIdx] ?? monthStr;
  return `${asciiToBanglaDigits(day)} ${monthLabel}`;
}

export function formatDhakaFullDate(dateKey: string): string {
  const [yearStr, monthStr, dayStr] = dateKey.split("-");
  const monthIdx = Number(monthStr) - 1;
  const day = Number(dayStr);
  const monthLabel = BANGLA_MONTHS[monthIdx] ?? monthStr;
  return `${asciiToBanglaDigits(day)} ${monthLabel} ${asciiToBanglaDigits(yearStr)}`;
}

export function formatDhakaDateTime(iso: string): string {
  const date = new Date(iso);
  const dateKey = getDhakaDateKey(date);
  const timeStr = dhakaTimeFormatter.format(date).toUpperCase();
  return `${formatDhakaShortDate(dateKey)}, ${asciiToBanglaDigits(timeStr)}`;
}

export type DueBucket = "overdue" | "today" | "upcoming" | "later";

export interface DueClassification {
  bucket: DueBucket;
  daysDiff: number;
  dateKey: string;
  label: string;
}

/**
 * Classifies an open lead's next_followup_at relative to today in Asia/Dhaka:
 * - overdue: date < today
 * - today: date === today
 * - upcoming: 1..7 days after today
 * - later: > 7 days after today
 */
export function classifyLeadDue(
  nextFollowupAt: string,
  now: Date = new Date(),
): DueClassification {
  const todayKey = getDhakaDateKey(now);
  const dueKey = getDhakaDateKey(nextFollowupAt);
  const daysDiff = diffDhakaDays(todayKey, dueKey);

  if (daysDiff < 0) {
    return {
      bucket: "overdue",
      daysDiff,
      dateKey: dueKey,
      label: `${asciiToBanglaDigits(Math.abs(daysDiff))} দিন দেরি`,
    };
  }
  if (daysDiff === 0) {
    return {
      bucket: "today",
      daysDiff: 0,
      dateKey: dueKey,
      label: "আজ",
    };
  }
  if (daysDiff === 1) {
    return {
      bucket: "upcoming",
      daysDiff: 1,
      dateKey: dueKey,
      label: "কাল",
    };
  }
  if (daysDiff <= 7) {
    return {
      bucket: "upcoming",
      daysDiff,
      dateKey: dueKey,
      label: formatDhakaShortDate(dueKey),
    };
  }
  return {
    bucket: "later",
    daysDiff,
    dateKey: dueKey,
    label: formatDhakaShortDate(dueKey),
  };
}

/**
 * Returns true if activity was logged on or before its due date (Asia/Dhaka).
 * Returns null if due_at is null (excluded from on-time % denominator).
 */
export function isActivityOnTime(
  createdAt: string,
  dueAt: string | null,
): boolean | null {
  if (!dueAt) return null;
  return getDhakaDateKey(createdAt) <= getDhakaDateKey(dueAt);
}
