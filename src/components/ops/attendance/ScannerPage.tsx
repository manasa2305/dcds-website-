"use client";

import { CloudOff, RefreshCw, Sparkles, Trash2, UserRoundSearch, Wifi } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, getApi, messageOf } from "@/lib/api";
import { useScan } from "@/lib/hooks/mutations";
import {
  clearResolvedOfflineScans,
  enqueueOfflineScan,
  getLastSyncAt,
  getOfflineRoster,
  listOfflineScans,
  saveOfflineRoster,
  setLastSyncAt,
  sha256Hex,
  updateOfflineScans,
  type QueuedOfflineScan,
} from "@/lib/offline/scan-queue";
import { formatTime } from "@/lib/utils/format";
import type { OpsEvent } from "@/types";
import { Button, ButtonLink } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { CheckInOutcome, type Outcome } from "./CheckInOutcome";
import { EventNotice } from "./EventNotice";
import { QRScanner } from "./QRScanner";

/** How long the same pass is ignored after the camera last saw it, so holding it up counts once. */
const SAME_PASS_MS = 3000;

const statusLabel: Record<QueuedOfflineScan["status"], string> = {
  pending: "Pending sync",
  syncing: "Syncing…",
  accepted: "Synced — checked in",
  duplicate: "Duplicate (already in)",
  rejected: "Rejected",
  needs_review: "Needs review",
  failed: "Retry needed",
};

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function ScannerPage({ event }: { event: OpsEvent }) {
  const scan = useScan(event.id);
  const [result, setResult] = useState<Outcome>();
  const [done, setDone] = useState(0);
  const browserOnline = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [forcedOffline, setForcedOffline] = useState(false);
  const online = browserOnline && !forcedOffline;
  const [queue, setQueue] = useState<QueuedOfflineScan[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSync] = useState<string | null>(null);
  const [rosterCount, setRosterCount] = useState<number | null>(null);
  const [showLog, setShowLog] = useState(false);
  const last = useRef({ text: "", at: 0 });
  const sending = useRef(false);
  const syncingRef = useRef(false);

  const reloadQueue = useCallback(async () => {
    const [items, synced] = await Promise.all([listOfflineScans(event.id), getLastSyncAt(event.id)]);
    setQueue(items);
    setLastSync(synced);
  }, [event.id]);

  // Cache a minimal non-PII hashed roster so offline scans can recognise valid static passes.
  const cacheRoster = useCallback(async () => {
    try {
      const api = await getApi();
      const entries = await api.getOfflineRoster(event.id);
      await saveOfflineRoster(event.id, entries);
      setRosterCount(entries.length);
    } catch {
      const cached = await getOfflineRoster(event.id);
      if (cached) setRosterCount(cached.entries.length);
    }
  }, [event.id]);

  const syncQueue = useCallback(async () => {
    if (syncingRef.current) return;
    const items = await listOfflineScans(event.id);
    const pending = items.filter((s) => s.status === "pending" || s.status === "failed");
    if (!pending.length) return;

    syncingRef.current = true;
    setSyncing(true);
    try {
      await updateOfflineScans(pending.map((item) => ({ ...item, status: "syncing" })));
      await reloadQueue();

      const api = await getApi();
      const response = await api.syncOfflineScans(
        event.id,
        pending.map(({ clientScanId, token, scannerDeviceId, scannedAtDevice }) => ({
          clientScanId,
          token,
          scannerDeviceId,
          scannedAtDevice,
        })),
      );

      const byId = new Map(response.results.map((r) => [r.clientScanId, r]));
      const updated: QueuedOfflineScan[] = [];
      let newlyAccepted = 0;

      for (const item of pending) {
        const res = byId.get(item.clientScanId);
        if (!res) {
          updated.push({ ...item, status: "failed", attempts: item.attempts + 1, lastError: "No response returned for this scan." });
          continue;
        }
        const status = res.status.toLowerCase() as QueuedOfflineScan["status"];
        if (status === "accepted") newlyAccepted += 1;
        updated.push({
          ...item,
          status,
          attempts: item.attempts + 1,
          resolutionMessage: res.message,
          serverCheckedInAt: res.serverCheckedInAt,
          participantName: res.participantName,
          participantCode: res.participantCode,
          lastError: undefined,
        });
      }

      await updateOfflineScans(updated);
      const now = new Date().toISOString();
      await setLastSyncAt(event.id, now);
      setLastSync(now);
      if (newlyAccepted > 0) setDone((n) => n + newlyAccepted);
      await reloadQueue();
      void cacheRoster();
    } catch (error) {
      const msg = messageOf(error);
      await updateOfflineScans(pending.map((item) => ({ ...item, status: "failed", attempts: item.attempts + 1, lastError: msg })));
      await reloadQueue();
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [event.id, reloadQueue, cacheRoster]);

  useEffect(() => {
    void (async () => {
      const [items, synced] = await Promise.all([listOfflineScans(event.id), getLastSyncAt(event.id)]);
      setQueue(items);
      setLastSync(synced);
    })();
    void (async () => {
      try {
        const api = await getApi();
        const entries = await api.getOfflineRoster(event.id);
        await saveOfflineRoster(event.id, entries);
        setRosterCount(entries.length);
      } catch {
        const cached = await getOfflineRoster(event.id);
        if (cached) setRosterCount(cached.entries.length);
      }
    })();

    const goOnline = () => {
      setForcedOffline(false);
      void syncQueue();
    };
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("online", goOnline);
    };
  }, [event.id, syncQueue]);

  const queueLocally = async (token: string, reason?: string) => {
    const queued = await enqueueOfflineScan(event.id, token);
    let participantName: string | undefined;
    let participantCode: string | undefined;
    let note = reason;

    const cached = await getOfflineRoster(event.id);
    if (cached && !token.startsWith("rqr_")) {
      const digest = await sha256Hex(token);
      const match = cached.entries.find((e) => e.staticTokenHash === digest || e.staticTokenHash === token);
      if (match) {
        participantName = match.name;
        participantCode = match.code;
        if (match.checkedInAt) {
          note = `Offline cache shows already checked in at ${formatTime(match.checkedInAt)}. Server will confirm on sync.`;
        }
      } else {
        note = "Not found in cached offline roster — will verify with server on reconnect.";
      }
    } else if (token.startsWith("rqr_")) {
      note = "Rotating QR saved offline with timestamp. Server will validate and resolve conflicts on sync.";
    }

    await reloadQueue();
    setResult({
      outcome: "QUEUED_OFFLINE",
      participantName,
      participantCode,
      scannedAt: queued.scannedAtDevice,
      note,
    });
    navigator.vibrate?.([50, 40, 50]);
  };

  const send = async (text: string) => {
    if (sending.current) return;
    sending.current = true;
    try {
      if (!navigator.onLine) {
        setForcedOffline(true);
        await queueLocally(text, "Device is offline.");
        return;
      }
      const answer = await scan.mutateAsync(text);
      setForcedOffline(false);
      setResult(answer);
      if (answer.outcome === "CHECKED_IN") setDone((n) => n + 1);
      navigator.vibrate?.(answer.outcome === "CHECKED_IN" ? 80 : [80, 60, 80, 60, 80]);
    } catch (error) {
      if (error instanceof ApiError && error.code === "NETWORK") {
        setForcedOffline(true);
        await queueLocally(text, "Connection dropped while sending — saved to offline queue.");
      } else {
        setResult({ outcome: "FAILED", message: messageOf(error) });
        navigator.vibrate?.([80, 60, 80, 60, 80]);
      }
    } finally {
      // Counted from the answer, so a slow network doesn't use up the pause.
      last.current = { text, at: Date.now() };
      sending.current = false;
    }
  };

  const onCode = (text: string) => {
    if (sending.current) return;
    const same = text === last.current.text && Date.now() - last.current.at < SAME_PASS_MS;
    last.current = { text, at: Date.now() };
    if (!same) void send(text);
  };

  const pendingCount = queue.filter((s) => s.status === "pending" || s.status === "failed" || s.status === "syncing").length;
  const resolvedCount = queue.filter((s) => s.status === "accepted" || s.status === "duplicate" || s.status === "rejected").length;

  return (
    <>
      <PageHeader title="Scan passes" lead={`Checking people in to ${event.name}.`}>
        <span
          role="status"
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium ${online ? "border-line bg-white text-obsidian" : "border-obsidian bg-obsidian text-white"}`}
        >
          {online ? <Wifi size={15} aria-hidden /> : <CloudOff size={15} aria-hidden />}
          {online ? "Online" : "Offline mode"}
        </span>
        <ButtonLink href="/ops/attendance" variant="secondary"><UserRoundSearch size={18} aria-hidden />Search by name instead</ButtonLink>
      </PageHeader>
      <EventNotice event={event} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <QRScanner onCode={onCode} busy={scan.isPending} />
        <div className="space-y-4" aria-busy={scan.isPending}>
          {result ? (
            <CheckInOutcome
              result={result}
              action={
                result.outcome === "FAILED" ? <Button onClick={() => void send(last.current.text)} pending={scan.isPending && "Checking"}>Try this pass again</Button>
                : result.outcome === "INVALID" ? <ButtonLink href="/ops/attendance">Search by name instead</ButtonLink>
                : undefined
              }
            />
          ) : (
            <div className="rounded-card border-[1.5px] border-dashed border-edge p-6">
              <p className="text-lg font-medium">Nothing scanned yet</p>
              <p className="mt-1 text-muted">
                Each pass is checked in as soon as it is read. If Wi-Fi drops, scans are saved durably in IndexedDB on this device and synced when you reconnect.
              </p>
            </div>
          )}

          <Card
            title="Offline sync queue"
            action={
              <div className="flex flex-wrap items-center gap-2">
                {pendingCount > 0 && (
                  <Button size="sm" onClick={() => void syncQueue()} pending={syncing && "Syncing"} disabled={!online}>
                    <RefreshCw size={15} aria-hidden />Sync ({pendingCount})
                  </Button>
                )}
                {resolvedCount > 0 && (
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={async () => {
                      await clearResolvedOfflineScans(event.id);
                      await reloadQueue();
                    }}
                  >
                    <Trash2 size={15} aria-hidden />Clear resolved
                  </Button>
                )}
              </div>
            }
          >
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
              <span>Pending: <strong className="font-semibold text-obsidian">{pendingCount}</strong></span>
              <span>Cached roster: <strong className="font-semibold text-obsidian">{rosterCount ?? "—"}</strong></span>
              <span>Last synced: <strong className="font-semibold text-obsidian">{lastSyncAt ? formatTime(lastSyncAt) : "Not yet"}</strong></span>
            </div>
            {queue.length > 0 && (
              <div className="mt-4">
                <button type="button" className="link text-sm font-medium" onClick={() => setShowLog((v) => !v)}>
                  {showLog ? "Hide sync log" : `Show sync log (${queue.length})`}
                </button>
                {showLog && (
                  <ul className="mt-3 max-h-64 divide-y divide-line overflow-y-auto border-t border-line text-sm">
                    {queue.map((item) => (
                      <li key={item.clientScanId} className="py-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-medium">
                            {item.participantName ?? `${item.token.slice(0, 10)}…`}
                            {item.participantCode ? ` (${item.participantCode})` : ""}
                          </span>
                          <span className="shrink-0 rounded-full border border-line bg-wash px-2 py-0.5 text-xs font-medium">
                            {statusLabel[item.status]}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          Scanned on device at {formatTime(item.scannedAtDevice)}
                          {item.serverCheckedInAt ? ` · Server checked in at ${formatTime(item.serverCheckedInAt)}` : ""}
                        </p>
                        {(item.resolutionMessage || item.lastError) && (
                          <p className="mt-0.5 text-xs text-obsidian/80">{item.resolutionMessage ?? item.lastError}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <Sparkles size={13} aria-hidden />
              <span>Conflicts (offline Station A vs online Station B) are resolved atomically by PostgreSQL and preserved here for audit.</span>
            </p>
          </Card>

          <p className="px-1 text-muted">{done} checked in on this device since you opened this page.</p>
        </div>
      </div>
    </>
  );
}
