"use client";

import { Check, X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { isMock } from "@/lib/api";

type Toast = { id: number; text: string };
const Context = createContext<(text: string) => void>(() => {});

/** Say that something was done. Call it only after the API has confirmed it. */
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const drop = (id: number) => setToasts((list) => list.filter((toast) => toast.id !== id));
  const show = useCallback((text: string) => {
    const id = next.current++;
    setToasts((list) => [...list.slice(-2), { id, text }]);
    setTimeout(() => drop(id), 5000);
  }, []);

  return (
    <Context value={show}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2">
        {toasts.map(({ id, text }) => (
          <div key={id} className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card bg-obsidian py-3 pr-2 pl-4 text-white shadow-[0_0_0_1px_rgb(255_255_255/0.2)]">
            <Check size={20} className="mt-0.5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{text}</p>
              {isMock && <p className="text-sm text-silver">Demo only. Nothing was sent to a server.</p>}
            </div>
            <button type="button" aria-label="Dismiss" onClick={() => drop(id)} className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/15"><X size={16} /></button>
          </div>
        ))}
      </div>
    </Context>
  );
}
