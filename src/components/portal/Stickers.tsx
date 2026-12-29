"use client";

import Image from "next/image";
import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { cx } from "@/lib/utils/cx";
import bat from "./stickers/bat.webp";
import flag from "./stickers/flag.webp";
import peer from "./stickers/peer-reviewed.webp";
import source from "./stickers/source.webp";
import trust from "./stickers/trust-no-input.webp";

/** The society's own stickers, from the DSCS website's repository. They already have their white border. */
const art = { bat, flag, peer, source, trust };
export type StickerName = keyof typeof art;

/** Decoration only: nothing is ever said by a sticker alone. */
export function Sticker({ name, className, sizes = "240px", eager }: { name: StickerName; className?: string; sizes?: string; eager?: boolean }) {
  return <Image src={art[name]} alt="" sizes={sizes} loading={eager ? "eager" : "lazy"} draggable={false} className={cx("sticker-art", className)} />;
}

/** `at` is where it lies, `turn` how crooked, `order` when it is stuck on. */
function Loose({ name, className, turn, order, sizes }: { name: StickerName; className: string; turn: number; order: number; sizes: string }) {
  const place = useRef({ x: 0, y: 0 });
  const hold = (e: PointerEvent<HTMLDivElement>) => {
    // A finger scrolls the page.
    if (e.pointerType !== "mouse" || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.dataset.held = "";
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.dataset.held === undefined) return;
    place.current = { x: place.current.x + e.movementX, y: place.current.y + e.movementY };
    e.currentTarget.style.setProperty("--x", `${place.current.x}px`);
    e.currentTarget.style.setProperty("--y", `${place.current.y}px`);
  };
  const drop = (e: PointerEvent<HTMLDivElement>) => { delete e.currentTarget.dataset.held; };
  return (
    <div className={cx("loose", className)} style={{ "--turn": `${turn}deg`, "--at": `${0.1 + order * 0.13}s` } as CSSProperties} onPointerDown={hold} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop}>
      <Sticker name={name} sizes={sizes} eager />
    </div>
  );
}

export function StickerSheet({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cx("relative", className)}>
      <Loose name="source" turn={-9} order={1} className="bottom-[3%] left-0 w-[37%]" sizes="(min-width: 64rem) 230px, 38vw" />
      <Loose name="bat" turn={3} order={0} className="top-0 right-[2%] w-[74%]" sizes="(min-width: 64rem) 460px, 74vw" />
      <Loose name="trust" turn={-4} order={2} className="right-0 bottom-0 w-[46%]" sizes="(min-width: 64rem) 280px, 46vw" />
    </div>
  );
}

/** An empty page with a sticker beside what it says. */
export function WithSticker({ name, children }: { name: StickerName; children: ReactNode }) {
  return (
    <div className="flex items-center gap-8 max-sm:flex-col-reverse max-sm:items-start max-sm:gap-5">
      <div className="min-w-0 flex-1">{children}</div>
      <Sticker name={name} className="h-auto w-36 shrink-0 rotate-3 sm:w-44" />
    </div>
  );
}
