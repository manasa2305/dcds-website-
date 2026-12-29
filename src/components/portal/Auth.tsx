"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, isMock } from "@/lib/api";
import { useAuth } from "@/lib/hooks/useAuth";
import { passwordProblem, safeNext, usePortalAuth } from "@/lib/hooks/portal";
import { useForm } from "@/lib/hooks/useForm";
import { useReady } from "@/lib/hooks/useReady";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/config";
import { signInForm } from "@/lib/validation";
import { mailProblem } from "@/lib/utils/mail";
import { forgotForm, newPasswordForm } from "@/lib/validations/portal";
import { Button, ButtonLink } from "../ops/ui/Button";
import { FormError, Input } from "../ops/ui/Input";
import { Frame } from "./Frame";

const unset = isSupabaseConfigured ? undefined : "Accounts aren't set up on this site yet. The Supabase settings are missing.";

function DemoSignIn() {
  const { signInToDemo } = useAuth();
  return (
    <div className="mt-6">
      <p className="mb-5 text-muted">There are no real accounts in the demo. Choose whose view to see.</p>
      <div className="grid gap-3">
        <Button size="lg" onClick={() => signInToDemo("mock-admin")}>Continue as an admin</Button>
        <Button size="lg" variant="secondary" onClick={() => signInToDemo("mock-staff-1")}>Continue as an organiser</Button>
      </div>
    </div>
  );
}

const sides = {
  participant: {
    title: "Participant login", line: "Your ticket, your team, your event.",
    about: "Use your email, and the password you chose from your invitation or were given by the organisers.",
    help: "No login yet? The organisers email one to everyone registered on VIT's site. Ask them if yours hasn't come.",
    other: <>Organising an event? <Link href="/ops/login" className="link font-medium">Organiser sign-in</Link></>,
  },
  organiser: {
    title: "Organiser sign-in", line: "Every event, from door to goodie bag.",
    about: "For admins and the organising committee.",
    help: "Accounts are made by an admin. Ask one if you can't get in.",
    other: <>Taking part in an event? <Link href="/portal/login" className="link font-medium">Participant login</Link></>,
  },
} as const;

/** What someone may do comes from their account's role, which the server checks. The page only refuses the wrong side early. */
export function LoginScreen({ side }: { side: keyof typeof sides }) {
  const text = sides[side];
  const query = useSearchParams();
  const { signIn } = useAuth();
  const ready = useReady();
  const { errors, failure, pending, formProps } = useForm(signInForm, ({ email, password }) => signIn(side, email, password, safeNext(query.get("next"))));
  return (
    <Frame title={text.title} line={text.line} demo={side === "organiser"} byte={side === "participant" ? "idle" : undefined}>
      {isMock ? <DemoSignIn /> : (
        <>
          <p className="mt-2 text-muted">{text.about}</p>
          {query.get("reset") && <p role="status" className="mt-6 border-l-2 border-obsidian py-1 pl-4 font-medium">Your password is changed. Sign in with the new one.</p>}
          <form {...formProps} className="mt-6 space-y-5">
            <Input label="Email" name="email" type="email" autoComplete="username" error={errors.email} />
            <Input label="Password" name="password" type="password" autoComplete="current-password" error={errors.password} />
            <p className="text-sm"><Link href="/portal/forgot-password" className="link">Forgot your password?</Link></p>
            <FormError>{failure ?? unset}</FormError>
            <Button type="submit" size="lg" className="w-full" disabled={!ready || !isSupabaseConfigured} pending={pending && "Signing in"}>Log in</Button>
          </form>
          <p className="mt-5 text-sm text-muted">{text.help}</p>
        </>
      )}
      <p className="mt-8 border-t border-line pt-6">{text.other}</p>
    </Frame>
  );
}

/** Shown in place of the portal until someone has replaced the password they were sent. The server refuses them everything until then. */
export function FirstPasswordScreen({ signOut }: { signOut: () => void }) {
  const { replaceTemporaryPassword } = usePortalAuth();
  const { errors, failure, pending, formProps } = useForm(newPasswordForm, ({ password }) => replaceTemporaryPassword(password));
  return (
    <Frame title="Choose your own password" line="One step first." byte="idle">
      <p className="mt-2 text-muted">The password you were sent is temporary. Choose one that only you know, and use it from now on.</p>
      <form {...formProps} className="mt-6 space-y-5">
        <Input label="New password" name="password" type="password" autoComplete="new-password" error={errors.password} hint="8 characters or more, with a letter and a number" />
        <Input label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
        <FormError>{failure}</FormError>
        <Button type="submit" size="lg" className="w-full" pending={pending && "Saving"}>Save and continue</Button>
      </form>
      <p className="mt-8 border-t border-line pt-6"><button type="button" onClick={signOut} className="link font-medium">Log out</button></p>
    </Frame>
  );
}

/**
 * A separate client for password links. The site's usual one ties a link to the browser that
 * asked for it, and people often open their email somewhere else.
 */
const linkClient = (detect: boolean): SupabaseClient | undefined =>
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: detect, storageKey: "portal-reset" } }) : undefined;

export function ForgotScreen() {
  const ready = useReady();
  const [sent, setSent] = useState<string>();
  const { errors, failure, pending, formProps } = useForm(forgotForm, async ({ email }) => {
    const { error } = (await linkClient(false)?.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/portal/reset-password` })) ?? {};
    if (error) throw new ApiError("SERVER", mailProblem(error) ?? "The email couldn't be sent. Try again in a moment.");
    setSent(email);
  });
  return (
    <Frame title="Reset your password" line="It happens." byte="think">
      {sent ? (
        // The same words whether or not there is an account, so nobody can find out who has one.
        <p role="status" className="mt-5">If <strong className="font-semibold [overflow-wrap:anywhere]">{sent}</strong> has an account, a link to choose a new password is on its way.</p>
      ) : (
        <form {...formProps} className="mt-8 space-y-5">
          <Input label="Email" name="email" type="email" autoComplete="username" error={errors.email} />
          <FormError>{failure ?? unset}</FormError>
          <Button type="submit" size="lg" className="w-full" disabled={!ready || !isSupabaseConfigured} pending={pending && "Sending"}>Send me a link</Button>
        </form>
      )}
      <p className="mt-8 border-t border-line pt-6"><Link href="/portal/login" className="link font-medium">Back to login</Link></p>
    </Frame>
  );
}

/** `invited`: they come from an invitation, choose their first password and go straight in. */
export function ResetScreen({ invited = false }: { invited?: boolean }) {
  const { signIn } = useAuth();
  const [client, setClient] = useState<SupabaseClient | null>();
  const [email, setEmail] = useState("");
  useEffect(() => {
    let gone = false;
    // Reads the link's own session from the address, and takes it out of the address.
    const reset = linkClient(true);
    void (reset?.auth.getSession() ?? Promise.resolve(undefined)).then((answer) => {
      if (gone) return;
      setEmail(answer?.data.session?.user.email ?? "");
      setClient(answer?.data.session && reset ? reset : null);
    });
    return () => void (gone = true);
  }, []);
  const { errors, failure, pending, formProps } = useForm(newPasswordForm, async ({ password }) => {
    if (!client) return;
    const { error } = await client.auth.updateUser({ password });
    if (error) throw passwordProblem(error);
    // Whoever else was signed in with the old password no longer is.
    await client.auth.signOut({ scope: "global" });
    if (invited && email) await signIn("participant", email, password, "/portal/dashboard").catch(() => location.replace("/portal/login?reset=1"));
    else location.replace("/portal/login?reset=1");
  });
  return (
    <Frame title={invited ? "Set up your account" : "Choose a new password"} line={invited ? "Welcome to DSCS." : "Almost there."} byte={invited ? "wave" : "idle"}>
      {client === undefined ? <p role="status" className="mt-5 text-muted">Checking the link</p>
      : client === null ? (
        <>
          <p className="mt-5 mb-6">{invited ? "This link has expired or was already used. Get a new one with the email you registered with, or log in if you have chosen a password." : "This link has expired or was already used."}</p>
          <div className="flex flex-wrap gap-3"><ButtonLink href="/portal/forgot-password">Ask for a new one</ButtonLink>{invited && <ButtonLink href="/portal/login" variant="secondary">Log in</ButtonLink>}</div>
        </>
      ) : (
        <form {...formProps} className="mt-8 space-y-5">
          {invited && <p className="text-muted">Choose a password for <strong className="font-semibold text-obsidian [overflow-wrap:anywhere]">{email}</strong>. You log in with both from now on.</p>}
          <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
          <Input label="New password" name="password" type="password" autoComplete="new-password" error={errors.password} hint="8 characters or more, with a letter and a number" />
          <Input label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
          <FormError>{failure}</FormError>
          <Button type="submit" size="lg" className="w-full" pending={pending && "Saving"}>{invited ? "Save and open the portal" : "Save password"}</Button>
        </form>
      )}
    </Frame>
  );
}
