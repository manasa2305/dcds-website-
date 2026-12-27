import { z } from "zod";
import { requireEventAccess } from "@/lib/auth/require-event-access";
import { getOfflineRoster, syncOfflineScans } from "@/lib/services/offline-sync-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";

const offlineSyncBody = z.object({
  scans: z
    .array(
      z.object({
        clientScanId: z.guid(),
        token: z.string().min(1).max(300),
        scannerDeviceId: z.string().min(1).max(120),
        scannedAtDevice: z.iso.datetime({ offset: true }),
      }),
    )
    .min(1)
    .max(200),
});

/** Downloads minimal hashed roster data for offline scanner validation. */
export const GET = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  const roster = await getOfflineRoster(db, eventId);
  return ok(roster, "Offline roster ready.");
});

/** Reconciles scans collected while offline, idempotently by clientScanId. */
export const POST = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  const { scans } = await bodyOf(request, offlineSyncBody);
  const result = await syncOfflineScans(db, eventId, scans);
  return ok(result, `Reconciled ${result.results.length} offline scan${result.results.length === 1 ? "" : "s"}.`);
});
