"use client";

import { Download } from "lucide-react";
import QRCode from "qrcode";
import { useMemo } from "react";
import type { Participant } from "@/types";
import { Button } from "../ui/Button";

const QUIET = 4;

/** The code holds only the token: no name or number can be read from a photo of it. */
export function QRPass({ participant }: { participant: Pick<Participant, "name" | "code" | "qrToken"> }) {
  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(participant.qrToken, { errorCorrectionLevel: "M" });
    let d = "";
    for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    return { size: modules.size + QUIET * 2, path: d };
  }, [participant.qrToken]);

  const save = async () => {
    const href = await QRCode.toDataURL(participant.qrToken, { width: 1024, margin: QUIET, errorCorrectionLevel: "M" });
    Object.assign(document.createElement("a"), { href, download: `${participant.code}-pass.png` }).click();
  };

  return (
    <div className="flex flex-wrap items-center gap-6 rounded-card bg-obsidian p-5 text-white">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR pass for ${participant.name}`} className="size-40 rounded-field bg-white" shapeRendering="crispEdges"><path d={path} fill="#050505" /></svg>
      <div>
        <p className="figure text-2xl">{participant.code}</p>
        <p className="mt-1.5 mb-4 text-sm text-silver">Scanned at the door</p>
        <Button variant="inverse" size="sm" onClick={() => void save()}><Download size={16} aria-hidden />Download</Button>
      </div>
    </div>
  );
}
