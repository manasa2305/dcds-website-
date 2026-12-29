"use client";

import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { messageOf } from "@/lib/api";
import { usePass } from "@/lib/hooks/portal";

const QUIET = 4;
const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", second: "2-digit" });

function Code({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
    let d = "";
    for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    return { size: modules.size + QUIET * 2, path: d };
  }, [text]);
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="aspect-square w-full rounded-field bg-white" shapeRendering="crispEdges"><path d={path} fill="#050505" /></svg>;
}

/**
 * The code changes every 20 seconds and only the server can make one, so a picture of it is no
 * use to anyone else. An old one is taken off the screen rather than shown at the door.
 */
export function LivePass({ eventId, name, code }: { eventId: string; name: string; code: string }) {
  const pass = usePass(eventId);
  const [now, setNow] = useState<number>();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const fresh = pass.data && (now ?? 0) < pass.dataUpdatedAt + pass.data.validForMs ? pass.data : undefined;
  return (
    <div className="rounded-card bg-obsidian p-5 text-white">
      {fresh ? <div className="mx-auto max-w-72"><div key={fresh.code} className="new-code"><Code text={fresh.code} label={`QR pass for ${name}`} /></div></div> : (
        <div role="status" className="mx-auto grid aspect-square max-w-72 place-items-center rounded-field border-[1.5px] border-dashed border-silver p-6 text-center">
          {pass.error ? <span>{messageOf(pass.error)} Trying again.</span> : pass.fetchStatus === "paused" ? "No internet. Your code comes back when you are online." : "Getting your code"}
        </div>
      )}
      <div className="mt-4 flex items-baseline justify-between gap-4"><p className="figure text-2xl">{code}</p><p className="text-silver tabular-nums" aria-hidden>{now ? clock.format(now) : ""}</p></div>
      <p className="mt-1.5 text-sm text-silver">Open this page at the door. The code changes every 20 seconds, so a screenshot won&apos;t scan. Keep your internet on.</p>
    </div>
  );
}
