import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/utils/cx";

type Variant = "primary" | "secondary" | "quiet" | "inverse";
type Size = "md" | "sm" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-obsidian text-white shadow-[inset_0_0_0_1.5px_var(--color-obsidian)] hover:bg-transparent hover:text-obsidian",
  secondary: "bg-white shadow-[inset_0_0_0_1.5px_var(--color-edge)] hover:shadow-[inset_0_0_0_1.5px_var(--color-obsidian)]",
  quiet: "hover:bg-wash",
  inverse: "bg-white text-obsidian shadow-[inset_0_0_0_1.5px_#fff] hover:bg-transparent hover:text-white",
};
const sizes: Record<Size, string> = {
  sm: "min-h-10 px-4 text-sm",
  md: "min-h-11 px-5",
  lg: "min-h-14 px-7 text-lg",
};
const look = (variant: Variant, size: Size, className?: string) =>
  cx(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-[560] whitespace-nowrap transition-colors duration-200 disabled:pointer-events-none disabled:opacity-40",
    variants[variant], sizes[size], className,
  );

type Looks = { variant?: Variant; size?: Size };

/** `pending` disables the button and says what is happening in place of its label. */
export function Button({ variant = "primary", size = "md", pending, className, children, disabled, ...rest }: ComponentProps<"button"> & Looks & { pending?: string | false }) {
  return (
    <button type="button" disabled={disabled || Boolean(pending)} className={look(variant, size, className)} {...rest}>
      {pending || children}
    </button>
  );
}

export function ButtonLink({ variant = "primary", size = "md", className, ...rest }: ComponentProps<typeof Link> & Looks) {
  return <Link className={look(variant, size, className)} {...rest} />;
}

export function IconButton({ label, className, children, ...rest }: ComponentProps<"button"> & { label: string; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx("grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-wash", className)} {...rest}>
      {children}
    </button>
  );
}
