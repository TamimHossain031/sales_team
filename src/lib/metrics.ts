import type { Activity, Lead, Profile, TeamRepMetric } from "../types/database";
import { addDhakaDays, getDhakaDateKey, isActivityOnTime } from "./dates";

/**
 * Computes per-rep overdue count and 14-day on-time % (Asia/Dhaka).
 * Includes all reps plus any manager who has leads or activities.
 */
export function computeTeamMetrics(
  profiles: Profile[],
  leads: Lead[],
  activities: Activity[],
  now: Date = new Date(),
): TeamRepMetric[] {
  const todayKey = getDhakaDateKey(now);
  const windowStartKey = addDhakaDays(todayKey, -14);

  const overdueByOwner = new Map<string, number>();
  const ownersWithAnyLead = new Set<string>();

  for (const lead of leads) {
    ownersWithAnyLead.add(lead.owner_id);
    if (lead.status === "open" && lead.next_followup_at) {
      const dueKey = getDhakaDateKey(lead.next_followup_at);
      if (dueKey < todayKey) {
        overdueByOwner.set(
          lead.owner_id,
          (overdueByOwner.get(lead.owner_id) ?? 0) + 1,
        );
      }
    }
  }

  const onTimeByAuthor = new Map<string, number>();
  const totalByAuthor = new Map<string, number>();
  const authorsWithActivity = new Set<string>();

  for (const act of activities) {
    const createdKey = getDhakaDateKey(act.created_at);
    if (createdKey < windowStartKey) continue;
    authorsWithActivity.add(act.author_id);

    const onTime = isActivityOnTime(act.created_at, act.due_at);
    if (onTime === null) continue;

    totalByAuthor.set(act.author_id, (totalByAuthor.get(act.author_id) ?? 0) + 1);
    if (onTime) {
      onTimeByAuthor.set(act.author_id, (onTimeByAuthor.get(act.author_id) ?? 0) + 1);
    }
  }

  const metrics: TeamRepMetric[] = profiles
    .filter(
      (p) =>
        p.role === "rep" ||
        ownersWithAnyLead.has(p.id) ||
        authorsWithActivity.has(p.id),
    )
    .map((profile) => {
      const overdueCount = overdueByOwner.get(profile.id) ?? 0;
      const totalLogged14d = totalByAuthor.get(profile.id) ?? 0;
      const onTimeCount = onTimeByAuthor.get(profile.id) ?? 0;
      const onTimePercent =
        totalLogged14d > 0
          ? Math.round((onTimeCount / totalLogged14d) * 100)
          : null;

      return {
        profile,
        overdueCount,
        onTimeCount,
        totalLogged14d,
        onTimePercent,
      };
    });

  metrics.sort((a, b) => {
    if (b.overdueCount !== a.overdueCount) {
      return b.overdueCount - a.overdueCount;
    }
    return (a.profile.full_name || a.profile.id).localeCompare(
      b.profile.full_name || b.profile.id,
    );
  });

  return metrics;
}
