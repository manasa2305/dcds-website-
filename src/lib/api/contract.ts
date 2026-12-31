import type {
  AttendanceRecord,
  CheckInResult,
  DashboardStats,
  Distribution,
  EventInput,
  Goodie,
  GoodieScanInput,
  GoodieScanResult,
  GoodieInput,
  GoodieUpdate,
  ImportResult,
  IssueInput,
  OpsEvent,
  Participant,
  ParticipantInput,
  Report,
  ReportFilter,
  Session,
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
  /** Recorded as MANUAL. Without a session, for the one it is time for. */
  checkIn(eventId: string, participantId: string, session?: Session): Promise<CheckInResult>;
  /** Recorded as QR. `token` is the scanned text, unchanged. */
  scan(eventId: string, token: string, session?: Session): Promise<CheckInResult>;

  listGoodies(eventId: string): Promise<Goodie[]>;
  createGoodie(eventId: string, input: GoodieInput): Promise<Goodie>;
  updateGoodie(eventId: string, goodieId: string, input: GoodieUpdate): Promise<Goodie>;
  addStock(eventId: string, goodieId: string, quantity: number): Promise<Goodie>;
  issueGoodie(eventId: string, input: IssueInput): Promise<Distribution>;
  /** One of an item, for whoever holds the pass. */
  scanGoodie(eventId: string, input: GoodieScanInput): Promise<GoodieScanResult>;
  listDistributions(eventId: string): Promise<Distribution[]>;

  getDashboardStats(eventId: string): Promise<DashboardStats>;
  getReport(eventId: string, filter: ReportFilter): Promise<Report>;

  listStaff(): Promise<StaffMember[]>;
  createStaff(input: StaffInput): Promise<StaffMember>;
  updateStaff(staffId: string, input: StaffInput): Promise<StaffMember>;
}
