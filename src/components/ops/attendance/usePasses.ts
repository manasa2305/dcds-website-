"use client";

import { useRef } from "react";

/** How long the same pass is ignored after the camera last saw it, so holding it up counts once. */
const SAME_PASS_MS = 3000;
const nothing = { text: "", at: 0, settled: false };

/** The code on a pass keeps changing. This part says whose it is and stays. */
export const ownerOf = (text: string) => /^EO-[0-9A-F]{32}/.exec(text)?.[0] ?? text;

/**
 * Turns what the camera reports, many times a second, into one `send` for each pass that is held up.
 * `send` answers whether this person is dealt with, and never throws.
 */
export function usePasses(send: (text: string) => Promise<boolean>) {
  const last = useRef(nothing);
  const sending = useRef(false);

  const deliver = async (text: string) => {
    if (sending.current) return;
    sending.current = true;
    const settled = await send(text);
    // Counted from the answer, so a slow network doesn't use up the pause.
    last.current = { text, at: Date.now(), settled };
    sending.current = false;
  };
  const onCode = (text: string) => {
    if (sending.current) return;
    const { text: before, at, settled } = last.current;
    // Somebody dealt with who keeps holding up the phone shows a new code, and mustn't be told they were already.
    const same = Date.now() - at < SAME_PASS_MS && (text === before || (settled && ownerOf(text) === ownerOf(before)));
    if (same) last.current.at = Date.now();
    else void deliver(text);
  };
  return { onCode, again: () => void deliver(last.current.text), forget: () => { last.current = nothing; } };
}

/** Short for yes, three times for no. */
export const buzz = (good: boolean) => navigator.vibrate?.(good ? 80 : [80, 60, 80, 60, 80]);
