"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "@/lib/utils/cx";
import { messageOf } from "@/lib/api";
import { Button, IconButton } from "./Button";
import { FormError } from "./Input";

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** A panel at the right-hand edge, for reading details beside the list. */
  side?: boolean;
  wide?: boolean;
  /** While something is being saved the window can't be closed. */
  busy?: boolean;
};

/** Open for as long as it is rendered. The browser's own dialog handles focus, Escape and the page behind. */
export function Modal({ title, onClose, children, side, wide, busy }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onCancel={(e) => {
        // Closing is left to the parent, which stops rendering this.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!busy) onClose();
      }}
      onPointerDown={(e) => side && !busy && e.target === e.currentTarget && onClose()}
      className={cx(
        "sheet flex-col overflow-hidden bg-white text-obsidian open:flex",
        side
          ? "my-0 mr-0 ml-auto h-dvh max-h-none w-full max-w-[34rem] [--from:2rem_0]"
          : cx("m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] rounded-card max-sm:mb-4", wide ? "max-w-[46rem]" : "max-w-[34rem]"),
      )}
    >
      <header className="flex items-center justify-between gap-4 border-b border-line py-3 pr-3 pl-6">
        <h2 id={heading} className="text-xl font-semibold">{title}</h2>
        <IconButton label="Close" onClick={onClose} disabled={busy}><X size={20} /></IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6">{children}</div>
    </dialog>
  );
}

export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="mt-8 flex flex-wrap justify-end gap-3 max-sm:[&>*]:flex-1">{children}</div>;
}

/** Asks before something that can't be undone. `pending` and `error` come from the mutation. */
export function ConfirmDialog({ title, children, confirm, working, onConfirm, onClose, pending, error }: {
  title: string;
  children: ReactNode;
  confirm: string;
  working: string;
  onConfirm: () => void;
  onClose: () => void;
  pending: boolean;
  error: unknown;
}) {
  return (
    <Modal title={title} onClose={onClose} busy={pending}>
      <div>{children}</div>
      {error ? <FormError>{messageOf(error)}</FormError> : null}
      <ModalActions>
        <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button onClick={onConfirm} pending={pending && working}>{confirm}</Button>
      </ModalActions>
    </Modal>
  );
}
