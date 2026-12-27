import type { z } from "zod";
import type * as s from "./schemas";

export type Role = z.infer<typeof s.roleSchema>;
export type SessionUser = z.infer<typeof s.sessionUserSchema>;
export type EventStatus = z.infer<typeof s.eventStatusSchema>;
export type OpsEvent = z.infer<typeof s.eventSchema>;
export type AttendanceMethod = z.infer<typeof s.attendanceMethodSchema>;
export type AttendanceRecord = z.infer<typeof s.attendanceRecordSchema>;
export type Participant = z.infer<typeof s.participantSchema>;
export type CheckInResult = z.infer<typeof s.checkInResultSchema>;
export type RotatingQrToken = z.infer<typeof s.rotatingQrTokenSchema>;
export type OfflineRosterEntry = z.infer<typeof s.offlineRosterEntrySchema>;
export type OfflineSyncResultItem = z.infer<typeof s.offlineSyncResultItemSchema>;
export type OfflineSyncResponse = z.infer<typeof s.offlineSyncResponseSchema>;
export type ComputedEventInsightsStats = z.infer<typeof s.computedEventInsightsStatsSchema>;
export type EventInsightResponse = z.infer<typeof s.eventInsightResponseSchema>;
export type OfflineScanInput = {
  clientScanId: string;
  token: string;
  scannerDeviceId: string;
  scannedAtDevice: string;
};
export type Goodie = z.infer<typeof s.goodieSchema>;
export type Distribution = z.infer<typeof s.distributionSchema>;
export type Activity = z.infer<typeof s.activitySchema>;
export type DashboardStats = z.infer<typeof s.dashboardStatsSchema>;
export type Report = z.infer<typeof s.reportSchema>;
export type StaffMember = z.infer<typeof s.staffMemberSchema>;
export type ImportResult = z.infer<typeof s.importResultSchema>;

/* What the frontend sends. */

export type EventInput = Pick<OpsEvent, "name" | "description" | "date" | "startTime" | "endTime" | "venue" | "capacity" | "status">;
export type ParticipantInput = Pick<Participant, "name" | "registrationNumber" | "email" | "phone" | "college">;
export type GoodieInput = Pick<Goodie, "name" | "description" | "initialStock" | "maxPerParticipant" | "lowStockAt" | "staffCanIssue">;
/** Stock is changed by adding to it, never by editing the opening figure. */
export type GoodieUpdate = Omit<GoodieInput, "initialStock">;
export type IssueInput = {
  participantId: string;
  goodieId: string;
  quantity: number;
  /** New for every deliberate issue and the same on a retry, so the backend can ignore repeats. */
  requestId: string;
};
export type StaffInput = Pick<StaffMember, "name" | "email" | "role" | "assignedEventIds" | "announcementEventIds"> & {
  /** Only sent, never answered. Left out: unchanged. */
  password?: string;
};
export type ReportFilter = {
  /** "YYYY-MM-DD" in India */
  date?: string;
  goodieId?: string;
  attendance?: "PRESENT" | "ABSENT";
};
