import { describe, expect, it } from "vitest";
import {
  addDhakaDays,
  classifyLeadDue,
  dhakaDateAtTenAM,
  getDhakaDateKey,
  isActivityOnTime,
} from "../dates";

describe("Asia/Dhaka date utilities", () => {
  it("computes Asia/Dhaka date across UTC midnight boundary", () => {
    // 2026-12-26T18:30:00Z is 2026-12-27 00:30:00 in Asia/Dhaka (+06:00)
    expect(getDhakaDateKey("2026-12-26T18:30:00Z")).toBe("2026-12-27");
    // 2026-12-26T17:59:00Z is 2026-12-26 23:59:00 in Asia/Dhaka
    expect(getDhakaDateKey("2026-12-26T17:59:00Z")).toBe("2026-12-26");
  });

  it("builds default 10:00 Asia/Dhaka timestamp and adds calendar days", () => {
    expect(dhakaDateAtTenAM("2026-12-26")).toBe("2026-12-26T10:00:00+06:00");
    expect(addDhakaDays("2026-12-29", 3)).toBe("2027-01-01");
  });

  it("classifies overdue, today, upcoming (1..7d), and later (>7d)", () => {
    const now = new Date("2026-12-26T04:00:00Z"); // 10:00 Asia/Dhaka on Dec 26

    const overdue = classifyLeadDue("2026-12-24T10:00:00+06:00", now);
    expect(overdue.bucket).toBe("overdue");
    expect(overdue.label).toBe("২ দিন দেরি");

    const today = classifyLeadDue("2026-12-26T15:00:00+06:00", now);
    expect(today.bucket).toBe("today");
    expect(today.label).toBe("আজ");

    const tomorrow = classifyLeadDue("2026-12-27T10:00:00+06:00", now);
    expect(tomorrow.bucket).toBe("upcoming");
    expect(tomorrow.label).toBe("কাল");

    const day7 = classifyLeadDue("2027-01-02T10:00:00+06:00", now);
    expect(day7.bucket).toBe("upcoming");

    const day8 = classifyLeadDue("2027-01-03T10:00:00+06:00", now);
    expect(day8.bucket).toBe("later");
  });

  it("evaluates on-time by Asia/Dhaka calendar date", () => {
    // Due Dec 26 10:00 Dhaka, logged Dec 26 23:30 Dhaka -> on time
    expect(
      isActivityOnTime("2026-12-26T17:30:00Z", "2026-12-26T10:00:00+06:00"),
    ).toBe(true);
    // Due Dec 26 10:00 Dhaka, logged Dec 27 00:10 Dhaka -> late
    expect(
      isActivityOnTime("2026-12-26T18:10:00Z", "2026-12-26T10:00:00+06:00"),
    ).toBe(false);
    // Null due_at -> null (excluded from denominator)
    expect(isActivityOnTime("2026-12-26T10:00:00+06:00", null)).toBeNull();
  });
});
