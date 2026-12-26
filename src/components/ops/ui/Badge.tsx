import type { ReactNode } from "react";
import { cx } from "@/lib/utils/cx";

const tones = {
  solid: "bg-obsidian text-white",
  outline: "shadow-[inset_0_0_0_1.5px_var(--color-edge)]",
  soft: "bg-wash",
  strong: "shadow-[inset_0_0_0_2px_var(--color-obsidian)]",
};

/** States are told apart by fill, border and wording, never by colour. */
export function Badge({ tone = "soft", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm leading-5 font-medium whitespace-nowrap", tones[tone])}>{children}</span>;
}
