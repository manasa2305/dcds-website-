"use client";

/**
 * Durable browser IndexedDB queue for offline-first QR scanning.
 *
 * Every scan gets a stable `clientScanId` (UUID) used as an idempotency key on the server,
 * so retries never create duplicate attendance records and scans survive reloads/tab closes.
 */

export type OfflineScanStatus = "pending" | "syncing" | "accepted" | "duplicate" | "rejected" | "needs_review" | "failed";

export type QueuedOfflineScan = {
  clientScanId: string;
  eventId: string;
  token: string;
  scannerDeviceId: string;
  scannedAtDevice: string;
  status: OfflineScanStatus;
  attempts: number;
  resolutionMessage?: string;
  serverCheckedInAt?: string | null;
  participantName?: string | null;
  participantCode?: string | null;
  lastError?: string;
};

export type CachedRosterEntry = {
  registrationId: string;
  code: string;
  name: string;
  staticTokenHash: string;
  registrationStatus: string;
  checkedInAt: string | null;
};

const DB_NAME = "dscs-eventops-offline";
const DB_VERSION = 1;
const STORE_QUEUE = "scans";
const STORE_ROSTER = "rosters";
const STORE_META = "meta";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        const store = db.createObjectStore(STORE_QUEUE, { keyPath: "clientScanId" });
        store.createIndex("by_event", "eventId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ROSTER)) {
        db.createObjectStore(STORE_ROSTER, { keyPath: "eventId" });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open IndexedDB."));
  });
}

function txPromise<T>(tx: IDBTransaction, result?: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(result ? result() : (undefined as T));
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted."));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed."));
  });
}

export async function getScannerDeviceId(): Promise<string> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, "readonly");
    const existing = await reqPromise<{ key: string; value: string } | undefined>(tx.objectStore(STORE_META).get("deviceId"));
    db.close();
    if (existing?.value) return existing.value;

    const id = `desk-${crypto.randomUUID().slice(0, 8)}`;
    const db2 = await openDb();
    const tx2 = db2.transaction(STORE_META, "readwrite");
    tx2.objectStore(STORE_META).put({ key: "deviceId", value: id });
    await txPromise(tx2);
    db2.close();
    return id;
  } catch {
    return "desk-browser";
  }
}

export async function enqueueOfflineScan(eventId: string, token: string): Promise<QueuedOfflineScan> {
  const scannerDeviceId = await getScannerDeviceId();
  const entry: QueuedOfflineScan = {
    clientScanId: crypto.randomUUID(),
    eventId,
    token,
    scannerDeviceId,
    scannedAtDevice: new Date().toISOString(),
    status: "pending",
    attempts: 0,
  };
  const db = await openDb();
  const tx = db.transaction(STORE_QUEUE, "readwrite");
  tx.objectStore(STORE_QUEUE).put(entry);
  await txPromise(tx);
  db.close();
  return entry;
}

export async function listOfflineScans(eventId: string): Promise<QueuedOfflineScan[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_QUEUE, "readonly");
    const index = tx.objectStore(STORE_QUEUE).index("by_event");
    const rows = await reqPromise<QueuedOfflineScan[]>(index.getAll(eventId));
    db.close();
    return rows.sort((a, b) => b.scannedAtDevice.localeCompare(a.scannedAtDevice));
  } catch {
    return [];
  }
}

export async function updateOfflineScans(items: QueuedOfflineScan[]): Promise<void> {
  if (!items.length) return;
  const db = await openDb();
  const tx = db.transaction(STORE_QUEUE, "readwrite");
  const store = tx.objectStore(STORE_QUEUE);
  for (const item of items) store.put(item);
  await txPromise(tx);
  db.close();
}

export async function clearResolvedOfflineScans(eventId: string): Promise<void> {
  const all = await listOfflineScans(eventId);
  const toDelete = all.filter((s) => s.status === "accepted" || s.status === "duplicate" || s.status === "rejected");
  if (!toDelete.length) return;
  const db = await openDb();
  const tx = db.transaction(STORE_QUEUE, "readwrite");
  const store = tx.objectStore(STORE_QUEUE);
  for (const item of toDelete) store.delete(item.clientScanId);
  await txPromise(tx);
  db.close();
}

export async function saveOfflineRoster(eventId: string, entries: CachedRosterEntry[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_ROSTER, "readwrite");
  tx.objectStore(STORE_ROSTER).put({ eventId, cachedAt: new Date().toISOString(), entries });
  await txPromise(tx);
  db.close();
}

export async function getOfflineRoster(eventId: string): Promise<{ cachedAt: string; entries: CachedRosterEntry[] } | undefined> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_ROSTER, "readonly");
    const data = await reqPromise<{ eventId: string; cachedAt: string; entries: CachedRosterEntry[] } | undefined>(
      tx.objectStore(STORE_ROSTER).get(eventId),
    );
    db.close();
    return data;
  } catch {
    return undefined;
  }
}

/** Computes SHA-256 hex digest in the browser using SubtleCrypto. */
export async function sha256Hex(value: string): Promise<string> {
  if (!globalThis.crypto?.subtle) return value;
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function getLastSyncAt(eventId: string): Promise<string | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, "readonly");
    const row = await reqPromise<{ key: string; value: string } | undefined>(tx.objectStore(STORE_META).get(`lastSync:${eventId}`));
    db.close();
    return row?.value ?? null;
  } catch {
    return null;
  }
}

export async function setLastSyncAt(eventId: string, at: string): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, "readwrite");
    tx.objectStore(STORE_META).put({ key: `lastSync:${eventId}`, value: at });
    await txPromise(tx);
    db.close();
  } catch {
    // Non-fatal
  }
}
