import { describe, expect, it } from "vitest";
import type { Activity, Lead, Profile } from "../../types/database";
import { computeTeamMetrics } from "../metrics";

describe("computeTeamMetrics", () => {
  const now = new Date("2026-12-26T04:00:00Z"); // 2026-12-26 10:00 Dhaka

  const profiles: Profile[] = [
    { id: "rep-1", full_name: "রহিম", role: "rep" },
    { id: "rep-2", full_name: "করিম", role: "rep" },
    { id: "mgr-1", full_name: "ম্যানেজার", role: "manager" },
  ];

  const leads: Lead[] = [
    {
      id: "l1",
      owner_id: "rep-1",
      name: "Lead 1",
      phone: "8801712345678",
      note: "",
      budget: null,
      buy_by: null,
      status: "open",
      next_followup_at: "2026-12-24T10:00:00+06:00", // overdue
      created_at: "2026-12-20T10:00:00+06:00",
    },
    {
      id: "l2",
      owner_id: "rep-1",
      name: "Lead 2",
      phone: "8801712345679",
      note: "",
      budget: null,
      buy_by: null,
      status: "open",
      next_followup_at: "2026-12-26T10:00:00+06:00", // today (not overdue)
      created_at: "2026-12-20T10:00:00+06:00",
    },
    {
      id: "l3",
      owner_id: "rep-2",
      name: "Lead 3",
      phone: "8801712345680",
      note: "",
      budget: null,
      buy_by: null,
      status: "won",
      next_followup_at: null,
      created_at: "2026-12-20T10:00:00+06:00",
    },
  ];

  const activities: Activity[] = [
    {
      id: "a1",
      lead_id: "l1",
      author_id: "rep-1",
      note: "called on time",
      due_at: "2026-12-20T10:00:00+06:00",
      created_at: "2026-12-20T15:00:00+06:00", // on time
    },
    {
      id: "a2",
      lead_id: "l1",
      author_id: "rep-1",
      note: "called late",
      due_at: "2026-12-21T10:00:00+06:00",
      created_at: "2026-12-23T10:00:00+06:00", // late
    },
    {
      id: "a3",
      lead_id: "l1",
      author_id: "rep-1",
      note: "no due_at",
      due_at: null, // excluded
      created_at: "2026-12-24T10:00:00+06:00",
    },
    {
      id: "a4",
      lead_id: "l1",
      author_id: "rep-1",
      note: "older than 14 days",
      due_at: "2026-12-01T10:00:00+06:00",
      created_at: "2026-12-01T10:00:00+06:00", // outside 14d window
    },
  ];

  it("computes overdue count and 14-day on-time % per rep", () => {
    const result = computeTeamMetrics(profiles, leads, activities, now);
    expect(result).toHaveLength(2); // manager with no leads/activities excluded

    const rep1 = result.find((r) => r.profile.id === "rep-1")!;
    expect(rep1.overdueCount).toBe(1);
    expect(rep1.totalLogged14d).toBe(2);
    expect(rep1.onTimeCount).toBe(1);
    expect(rep1.onTimePercent).toBe(50);

    const rep2 = result.find((r) => r.profile.id === "rep-2")!;
    expect(rep2.overdueCount).toBe(0);
    expect(rep2.onTimePercent).toBeNull();
  });
});
