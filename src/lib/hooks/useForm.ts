"use client";

import { useState, type FormEvent } from "react";
import type { z } from "zod";
import { messageOf } from "@/lib/api";

/** Checks a form against a schema, then sends it. While it is being sent, pressing again does nothing. */
export function useForm<S extends z.ZodType>(schema: S, send: (values: z.output<S>) => Promise<unknown>) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [pending, setPending] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    const parsed = schema.safeParse(Object.fromEntries(new FormData(form)));
    setFailure(undefined);
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) found[String(issue.path[0])] ??= issue.message;
      setErrors(found);
      form.querySelector<HTMLElement>(Object.keys(found).map((name) => `[name="${name}"]`).join(","))?.focus();
      return;
    }
    setErrors({});
    setPending(true);
    try {
      await send(parsed.data);
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setPending(false);
    }
  };

  // "post" only matters if the browser sends the form itself, because this code hasn't loaded.
  // The default, "get", would put what was typed, passwords included, in the page's address.
  return { errors, failure, pending, formProps: { onSubmit, noValidate: true, method: "post" } };
}
