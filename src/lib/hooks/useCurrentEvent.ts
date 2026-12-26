"use client";

import { useSyncExternalStore } from "react";
import type { OpsEvent } from "@/types";
import { useEvents } from "./queries";

const KEY = "eventops-event";
const CHANGED = "eventops-event-changed";

const subscribe = (notify: () => void) => {
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
};

/** Kept on the device, so a phone at the door stays on its event after a reload. */
export function selectEvent(id: string) {
  if (localStorage.getItem(KEY) === id) return;
  localStorage.setItem(KEY, id);
  window.dispatchEvent(new Event(CHANGED));
}

/** The event every page is about. Without a choice: the one in progress, else the first. */
export function useCurrentEvent() {
  const events = useEvents();
  const chosen = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => null);
  const list = events.data;
  const event: OpsEvent | undefined = list?.find((e) => e.id === chosen) ?? list?.find((e) => e.status === "LIVE") ?? list?.[0];
  return { ...events, events: list ?? [], event };
}
