"use client";

import { Download, RefreshCw, ShieldCheck } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Participant, RotatingQrToken } from "@/types";
import { Button } from "../ui/Button";

const QUIET = 4;
const REFRESH_BEFORE_EXPIRY_MS = 30_000;

type Props = {
  participant: Pick<Participant, "name" | "code" | "qrToken">;
  /** Optional loader that returns a short-lived rotating one-time token from the server. */
  loadRotatingToken?: () => Promise<RotatingQrToken>;
};

/**
 * The code holds only an opaque token (no name or number can be read from a photo of it).
 * When `loadRotatingToken` is provided, it displays a short-lived rotating pass that refreshes
 * automatically before expiry so screenshots stop working quickly.
 */
export function QRPass({ participant, loadRotatingToken }: Props) {
  const [rotating, setRotating] = useState<RotatingQrToken | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const activeToken = rotating?.token ?? participant.qrToken;

  const refresh = useCallback(async () => {
    if (!loadRotatingToken) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      const next = await loadRotatingToken();
      setRotating(next);
      setSecondsLeft(Math.max(0, Math.ceil((Date.parse(next.expiresAt) - Date.now()) / 1000)));
    } catch {
      setRefreshError("Offline or unable to rotate right now — showing last pass.");
    } finally {
      setRefreshing(false);
    }
  }, [loadRotatingToken]);

  useEffect(() => {
    if (!loadRotatingToken) return;
    let active = true;
    void loadRotatingToken()
      .then((next) => {
        if (!active) return;
        setRotating(next);
        setSecondsLeft(Math.max(0, Math.ceil((Date.parse(next.expiresAt) - Date.now()) / 1000)));
        setRefreshError(null);
      })
      .catch(() => {
        if (!active) return;
        setRefreshError("Offline or unable to rotate right now — showing last pass.");
      });
    return () => {
      active = false;
    };
  }, [loadRotatingToken]);

  useEffect(() => {
    if (!loadRotatingToken || !rotating) return;
    const expiryMs = Date.parse(rotating.expiresAt);
    const tick = () => {
      const left = Math.max(0, Math.ceil((expiryMs - Date.now()) / 1000));
      setSecondsLeft(left);
    };
    tick();
    const interval = setInterval(tick, 1000);
    const delay = Math.max(5_000, expiryMs - Date.now() - REFRESH_BEFORE_EXPIRY_MS);
    const auto = setTimeout(() => void refresh(), delay);
    return () => {
      clearInterval(interval);
      clearTimeout(auto);
    };
  }, [loadRotatingToken, rotating, refresh]);

  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(activeToken, { errorCorrectionLevel: "M" });
    let d = "";
    for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    return { size: modules.size + QUIET * 2, path: d };
  }, [activeToken]);

  const save = async () => {
    const href = await QRCode.toDataURL(activeToken, { width: 1024, margin: QUIET, errorCorrectionLevel: "M" });
    Object.assign(document.createElement("a"), { href, download: `${participant.code}-pass.png` }).click();
  };

  return (
    <div className="flex flex-wrap items-center gap-6 rounded-card bg-obsidian p-5 text-white">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR pass for ${participant.name}`} className="size-40 rounded-field bg-white" shapeRendering="crispEdges"><path d={path} fill="#050505" /></svg>
      <div className="min-w-0 flex-1">
        <p className="figure text-2xl">{participant.code}</p>
        {rotating ? (
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-silver">
            <ShieldCheck size={15} aria-hidden className="shrink-0" />
            <span>{secondsLeft !== null && secondsLeft > 0 ? `Live rotating pass · expires in ${secondsLeft}s` : "Refreshing live pass…"}</span>
          </p>
        ) : (
          <p className="mt-1.5 text-sm text-silver">Scanned at the door</p>
        )}
        {refreshError && <p className="mt-1 text-xs text-silver">{refreshError}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {loadRotatingToken ? (
            <Button variant="inverse" size="sm" pending={refreshing && "Refreshing"} onClick={() => void refresh()}>
              <RefreshCw size={15} aria-hidden />Refresh pass
            </Button>
          ) : (
            <Button variant="inverse" size="sm" onClick={() => void save()}><Download size={16} aria-hidden />Download</Button>
          )}
        </div>
        {rotating && <p className="mt-2.5 text-xs text-silver/80">Screenshots expire automatically to prevent sharing.</p>}
      </div>
    </div>
  );
}
