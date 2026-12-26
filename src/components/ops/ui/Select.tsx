import type { ComponentProps } from "react";
import { Field } from "./Input";

export type Option = readonly [value: string, label: string];

export function Select({ label, error, hint, options, className, ...rest }: ComponentProps<"select"> & { label: string; error?: string; hint?: string; options: readonly Option[] }) {
  return (
    <Field {...{ label, error, hint, className }}>
      {(control) => (
        <select className="field" {...control} {...rest}>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      )}
    </Field>
  );
}
