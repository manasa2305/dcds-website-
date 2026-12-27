import type {
  AttendanceRecord,
  CheckInResult,
  DashboardStats,
  Distribution,
  EventInput,
  EventInsightResponse,
  Goodie,
  GoodieInput,
  GoodieUpdate,
  ImportResult,
  IssueInput,
  OfflineRosterEntry,
  OfflineScanInput,
  OfflineSyncResponse,
  OpsEvent,
  Participant,
  ParticipantInput,
  Report,
  ReportFilter,
  RotatingQrToken,
  SessionUser,
  StaffInput,
  StaffMember,
} from "@/types";

/**
 * Everything the screens can ask for. The mock and live adapters both implement it,
 * so no component knows which one it is talking to.
 */
export interface EventOpsApi {
  getSession(): Promise<SessionUser>;

  listEvents(): Promise<OpsEvent[]>;
  getEvent(eventId: string): Promise<OpsEvent>;
  createEvent(input: EventInput): Promise<OpsEvent>;
  updateEvent(eventId: string, input: EventInput): Promise<OpsEvent>;

  listParticipants(eventId: string): Promise<Participant[]>;
  createParticipant(eventId: string, input: ParticipantInput): Promise<Participant>;
  updateParticipant(eventId: string, participantId: string, input: ParticipantInput): Promise<Participant>;
  deleteParticipant(eventId: string, participantId: string): Promise<void>;
  importParticipants(eventId: string, rows: ParticipantInput[]): Promise<ImportResult>;

  listAttendance(eventId: string): Promise<AttendanceRecord[]>;
  /** Recorded as MANUAL. */
  checkIn(eventId: string, participantId: string): Promise<CheckInResult>;
  /** Recorded as QR. `token` is the scanned text, unchanged. */
  scan(eventId: string, token: string): Promise<CheckInResult>;
  /** Minimal hashed roster for offline QR validation on the scanning device. */
  getOfflineRoster(eventId: string): Promise<OfflineRosterEntry[]>;
  /** Idempotent reconciliation of scans collected while offline. */
  syncOfflineScans(eventId: string, scans: OfflineScanInput[]): Promise<OfflineSyncResponse>;
  /** Issues a short-lived rotating QR token for a registration. */
  issueRotatingQr(registrationId: string): Promise<RotatingQrToken>;
  /** Server-grounded natural-language event insights. */
  askEventInsights(eventId: string, question: string): Promise<EventInsightResponse>;

  listGoodies(eventId: string): Promise<Goodie[]>;
  createGoodie(eventId: string, input: GoodieInput): Promise<Goodie>;
  updateGoodie(eventId: string, goodieId: string, input: GoodieUpdate): Promise<Goodie>;
  addStock(eventId: string, goodieId: string, quantity: number): Promise<Goodie>;
  issueGoodie(eventId: string, input: IssueInput): Promise<Distribution>;
  listDistributions(eventId: string): Promise<Distribution[]>;

  getDashboardStats(eventId: string): Promise<DashboardStats>;
  getReport(eventId: string, filter: ReportFilter): Promise<Report>;

  listStaff(): Promise<StaffMember[]>;
  createStaff(input: StaffInput): Promise<StaffMember>;
  updateStaff(staffId: string, input: StaffInput): Promise<StaffMember>;
}
