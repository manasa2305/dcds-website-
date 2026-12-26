import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { percent } from "@/lib/utils/format";
import type { DashboardStats } from "@/types";
import { toRecord } from "./attendance-service";
import { toActivity, type AuditRow } from "./audit-service";
import { call } from "./database";
import { toDistribution, type IssueRow } from "./distribution-service";
import { toGoodie, type GoodieRow } from "./goodies-service";
import type { RegistrationRow } from "./participant-service";

/** One event, for the overview page. */
export async function eventStats(db: SupabaseClient, eventId: string): Promise<DashboardStats> {
  const raw = await call<{
    registered: number; present: number; checkIns: { at: string; count: number }[]; goodies: GoodieRow[];
    recentCheckIns: RegistrationRow[]; recentIssues: IssueRow[]; activity: AuditRow[];
  }>(db, "event_stats", { p_event_id: eventId });
  const goodies = raw.goodies.map(toGoodie);
  const total = (key: "totalStock" | "distributed" | "remaining") => goodies.reduce((sum, goodie) => sum + goodie[key], 0);
  return {
    eventId,
    totalParticipants: raw.registered, present: raw.present, absent: raw.registered - raw.present,
    totalStock: total("totalStock"), distributed: total("distributed"), remaining: total("remaining"),
    checkInsOverTime: raw.checkIns,
    goodies: goodies.map(({ id, name, distributed, remaining }) => ({ goodieId: id, name, distributed, remaining })),
    recentCheckIns: raw.recentCheckIns.map(toRecord),
    recentDistributions: raw.recentIssues.map(toDistribution),
    activity: raw.activity.map(toActivity),
  };
}

/** Everything the caller may see: all events for an admin, assigned ones for staff. */
export async function overallStats(db: SupabaseClient) {
  const { recentActivity, ...totals } = await call<{
    totalEvents: number; activeEvents: number; totalRegistrations: number; totalAttendance: number;
    totalGoodiesStock: number; totalGoodiesDistributed: number; recentActivity: AuditRow[];
  }>(db, "overall_stats");
  return {
    ...totals,
    attendancePercentage: percent(totals.totalAttendance, totals.totalRegistrations),
    recentActivity: recentActivity.map((row) => ({ ...toActivity(row), eventId: row.event_id, eventName: row.event_name })),
  };
}
