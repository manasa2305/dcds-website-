"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { cx } from "@/lib/utils/cx";
import { Mark } from "../../ops/brand/Mark";
import still from "./byte.webp";
import { stage, type SlotConfig, type SlotEntry } from "./stage";
import { turn } from "./turn";

/**
 * A place in the layout where 3D appears. Decoration only: it is hidden from screen readers.
 * The scene is active while the element marked data-zone around it, or else the slot itself,
 * is nearest the middle of the screen. Where there is no 3D, a still picture takes its place.
 */
export function Slot({ config, className }: { config: SlotConfig; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const entry = useRef<SlotEntry | null>(null);

  useEffect(() => {
    const el = ref.current!;
    const slot: SlotEntry = { el, zone: el.closest<HTMLElement>("[data-zone]") ?? el, config, weight: 0, removed: false, at: [0, 0, 1], progress: 0.5, top: 0 };
    entry.current = slot;
    stage.slots.add(slot);
    stage.wake();
    const sight = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      stage.want();
      sight.disconnect();
    }, { rootMargin: "40% 0px" });
    sight.observe(el);
    return () => {
      sight.disconnect();
      // Left in the set to fade out, so page changes blend instead of cutting.
      slot.removed = true;
      turn.lookAway(false);
    };
    // Registered once. Changes of the config are passed on below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (entry.current) entry.current.config = config;
  }, [config]);

  return (
    <div ref={ref} aria-hidden data-slot data-byte={config.byte ? "" : undefined} className={cx(config.byte && "touch-pan-y", className)}>
      {config.byte ? <Image src={still} alt="" sizes="500px" className="stage-still" /> : <Mark className={cx("stage-still", config.tone === "dark" && "text-white")} />}
    </div>
  );
}
