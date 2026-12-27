"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

const listen = (change: () => void) => {
  addEventListener("online", change);
  addEventListener("offline", change);
  return () => {
    removeEventListener("online", change);
    removeEventListener("offline", change);
  };
};

/** What is on the screen stays readable without the internet, so it has to say that it may be out of date. */
export function OfflineNotice() {
  const online = useSyncExternalStore(listen, () => navigator.onLine, () => true);
  return (
    <div role="status">
      {!online && <p className="flex items-center justify-center gap-2 border-b border-edge bg-studio px-4 py-2.5 text-sm font-medium"><WifiOff size={16} className="shrink-0" aria-hidden />No internet. What you see may be out of date, and nothing can be saved until it is back.</p>}
    </div>
  );
}
