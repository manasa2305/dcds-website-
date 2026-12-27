import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OfflineRosterEntry, OfflineScanInput, OfflineSyncResponse } from "@/types";
import { call } from "./database";

/** Returns minimal non-PII roster data (hashes only) for offline scanner validation. */
export async function getOfflineRoster(db: SupabaseClient, eventId: string): Promise<OfflineRosterEntry[]> {
  return call<OfflineRosterEntry[]>(db, "offline_roster", { p_event_id: eventId });
}

/**
 * Reconciles a batch of offline scans idempotently using each scan's clientScanId.
 * Conflict resolution (Station A offline vs Station B online) happens inside the
 * PostgreSQL transaction in `public.sync_offline_scans`.
 */
export async function syncOfflineScans(
  db: SupabaseClient,
  eventId: string,
  scans: OfflineScanInput[],
): Promise<OfflineSyncResponse> {
  return call<OfflineSyncResponse>(db, "sync_offline_scans", {
    p_event_id: eventId,
    p_scans: scans,
  });
}
