"use client";

import { useEffect, useRef, useState } from "react";
import { cx } from "@/lib/utils/cx";
import type { Pose, Robot } from "@/three/byte";

/** Wide screens get the moving robot. Phones, data saver, reduced motion and browsers that can't draw it keep the picture. */
const suits = () => matchMedia("(min-width: 64rem) and (prefers-reduced-motion: no-preference)").matches && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

/** Byte standing still. Pictures of the same scene that src/three/byte.ts draws. */
export function ByteStill({ pose, className }: { pose: Pose; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/byte/${pose}.webp`} alt="" width={900} height={900} decoding="async" draggable={false} className={cx("object-contain select-none", className)} />;
}

/**
 * Byte, the society's robot, as large as the place it is given. The 3D is fetched after the page has loaded, so nothing waits for it.
 * `facing` turns it towards what it stands beside, in radians: less than 0 is to the left.
 */
export function Byte({ pose = "idle", facing = -0.12, greets = true, edge, hint, className }: { pose?: Pose; facing?: number; greets?: boolean; /** Only for ByteHolding. */ edge?: number; /** Says that it can be turned round. */ hint?: boolean; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const robot = useRef<Robot>(undefined);
  const wanted = useRef(pose);
  const [live, setLive] = useState(false);

  useEffect(() => {
    wanted.current = pose;
    robot.current?.pose(pose);
  }, [pose]);

  useEffect(() => {
    if (!suits()) return;
    let gone = false;
    const start = async () => {
      try {
        const { startByte } = await import("@/three/byte");
        if (gone || !host.current || !canvas.current) return;
        robot.current = startByte(host.current, canvas.current, { pose: wanted.current, facing, greets, edge, onReady: () => setLive(true) });
      } catch {
        // The picture stays.
      }
    };
    if (document.readyState === "complete") void start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      gone = true;
      window.removeEventListener("load", start);
      robot.current?.stop();
      robot.current = undefined;
    };
  }, [facing, greets, edge]);

  return (
    <div className={cx("relative", className)}>
      <div ref={host} aria-hidden className="absolute inset-0 touch-pan-y select-none">
        <ByteStill pose={greets ? "wave" : pose} className={cx("absolute inset-0 size-full transition-opacity duration-300", live && "opacity-0")} />
        <canvas ref={canvas} className={cx("absolute inset-0 size-full transition-opacity duration-300", !live && "opacity-0")} />
      </div>
      {hint && live && <button type="button" onClick={() => robot.current?.flip()} className="absolute inset-x-0 bottom-0 mx-auto w-fit rounded-full px-4 py-2 text-sm hover:underline">Drag to turn Byte</button>}
    </div>
  );
}

/** How far down its place Byte's hands are. The picture public/byte/hold.webp has them there too. */
const EDGE = 0.41;

/**
 * Byte behind the card that follows, holding its top edge and looking over it. For a place that ends exactly where the card starts.
 * Its fingers lie over the card, which stays usable under them. `className` sets the size, as a square.
 */
export function ByteHolding({ className }: { className: string }) {
  return (
    <div className={cx("pointer-events-none absolute top-full z-10 aspect-square", className)} style={{ translate: `0 ${-EDGE * 100}%` }}>
      <Byte pose="hold" facing={0} greets={false} edge={EDGE} className="size-full" />
    </div>
  );
}
