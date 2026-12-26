import { CircleAlert, Search } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cx } from "@/lib/utils/cx";

type FieldProps = { label: string; error?: string; hint?: string };

/** The label, hint and error around a control, joined up for screen readers. */
export function Field({ label, error, hint, children, className }: FieldProps & {
  className?: string;
  children: (control: { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}</label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note ? `${id}-note` : undefined })}
      {note && (
        <p id={`${id}-note`} className={cx("mt-1.5 flex gap-1.5 text-sm", error ? "font-medium" : "text-muted")}>
          {error && <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />}
          {note}
        </p>
      )}
    </div>
  );
}

export function Input({ label, error, hint, className, ...rest }: FieldProps & ComponentProps<"input">) {
  return <Field {...{ label, error, hint, className }}>{(control) => <input className="field" {...control} {...rest} />}</Field>;
}

export function Textarea({ label, error, hint, className, ...rest }: FieldProps & ComponentProps<"textarea">) {
  return <Field {...{ label, error, hint, className }}>{(control) => <textarea className="field" rows={3} {...control} {...rest} />}</Field>;
}

export function SearchInput({ label, className, ...rest }: ComponentProps<"input"> & { label: string }) {
  return (
    <div className={cx("relative", className)}>
      <Search size={18} aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
      <input type="search" aria-label={label} placeholder={label} autoComplete="off" className="field pl-10.5!" {...rest} />
    </div>
  );
}

export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-5 flex gap-2.5 rounded-field border-[1.5px] border-obsidian px-4 py-3 font-medium">
      <CircleAlert size={20} className="mt-0.5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}
