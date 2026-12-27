"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, isMock, messageOf } from "@/lib/api";
import { portalApi } from "@/lib/api/portal";
import { useAuth } from "@/lib/hooks/useAuth";
import { passwordProblem, safeNext, usePortalAuth } from "@/lib/hooks/portal";
import { useForm } from "@/lib/hooks/useForm";
import { useReady } from "@/lib/hooks/useReady";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/config";
import { signInForm } from "@/lib/validation";
import { mailProblem } from "@/lib/utils/mail";
import { forgotForm, newPasswordForm, signupInput } from "@/lib/validations/portal";
import type { Profile } from "@/types/portal";
import { FilledPrint } from "../ops/brand/FilledPrint";
import { MockBanner } from "../ops/layout/OpsShell";
import { Button, ButtonLink } from "../ops/ui/Button";
import { FormError, Input } from "../ops/ui/Input";
import { NeedsServer, PortalLogo } from "./PortalShell";

/** `demo` is for the one page that also works on demo data. */
function Frame({ title, line, wide, demo, children }: { title: string; line: string; wide?: boolean; demo?: boolean; children: ReactNode }) {
  if (isMock && !demo) return <NeedsServer />;
  return (
    <>
    <MockBanner />
    <div className="grid min-h-dvh max-lg:grid-rows-[auto_1fr] lg:grid-cols-[1fr_1.15fr]">
      <div className="relative flex flex-col justify-between gap-8 overflow-hidden bg-obsidian p-6 text-white lg:sticky lg:top-0 lg:h-dvh lg:p-12">
        <PortalLogo />
        <FilledPrint value={1} className="absolute top-1/2 -right-24 h-[125%] w-auto -translate-y-1/2 opacity-20 lg:-right-32 lg:opacity-30" />
        <p className="display relative max-w-[12ch] text-[clamp(1.9rem,4.4vw,4.4rem)]">{line}</p>
      </div>
      <main className="grid place-items-center bg-white px-6 py-10 lg:py-14">
        <div className={wide ? "w-full max-w-xl" : "w-full max-w-sm"}>
          <h1 className="text-3xl font-semibold">{title}</h1>
          {children}
        </div>
      </main>
    </div>
    </>
  );
}
const unset = isSupabaseConfigured ? undefined : "Accounts aren't set up on this site yet. The Supabase settings are missing.";

/** Asks for the confirmation email again, with a cooldown to prevent rate-limit spam. */
function Resend({ email }: { email: string }) {
  const { resend } = usePortalAuth();
  const [state, setState] = useState<{ pending?: boolean; text?: string; cooldown?: number }>({});
  useEffect(() => {
    if (!state.cooldown || state.cooldown <= 0) return;
    const timer = setTimeout(() => setState((prev) => ({ ...prev, cooldown: (prev.cooldown ?? 1) - 1 })), 1000);
    return () => clearTimeout(timer);
  }, [state.cooldown]);
  const wait = state.cooldown ?? 0;
  return (
    <div className="mt-4">
      <Button variant="secondary" size="sm" disabled={wait > 0} pending={state.pending && "Sending"} onClick={async () => {
        setState({ pending: true });
        try {
          await resend(email);
          setState({ text: `Sent a new verification link to ${email}.`, cooldown: 60 });
        } catch (error) {
          setState({ text: messageOf(error), cooldown: 15 });
        }
      }}>{wait > 0 ? `Resend in ${wait}s` : "Send the email again"}</Button>
      <p role="status" className="mt-2 text-sm text-muted">{state.text}</p>
    </div>
  );
}

const people = [["participant", "Participant"], ["organiser", "Organiser"], ["admin", "Admin"]] as const;
type Who = (typeof people)[number][0];
const about: Record<Who, string> = {
  participant: "Register for events, send your payment receipt and get your pass.",
  organiser: "For the organising committee. Check people in and hand out goodies.",
  admin: "Manage events, payments, announcements and staff.",
};
const lines: Record<Who, string> = { participant: "Register. Turn up. Capture the flag.", organiser: "Every event, from door to goodie bag.", admin: "The whole event, in one place." };

function DemoSignIn({ who }: { who: Who }) {
  const { signInToDemo } = useAuth();
  if (who === "participant") return <p className="mt-6">The participant portal needs the live server. This site is running on demo data.</p>;
  return (
    <div className="mt-6">
      <p className="mb-5 text-muted">There are no real accounts in the demo.</p>
      <Button size="lg" className="w-full" onClick={() => signInToDemo(who === "admin" ? "mock-admin" : "mock-staff-1")}>{who === "admin" ? "Continue as an admin" : "Continue as check-in staff"}</Button>
    </div>
  );
}

/**
 * One page for everyone. The choice only changes the words and links around the form: what
 * someone may do comes from their account's role, which the server checks.
 */
export function LoginScreen({ start, home }: { start: Who; /** The front page, which people also open while signed in. */ home?: boolean }) {
  const [who, setWho] = useState<Who>(start);
  const query = useSearchParams();
  const { signIn, resume } = useAuth();
  const resumed = useRef(false);
  useEffect(() => {
    if (!home || resumed.current) return;
    resumed.current = true;
    void resume("/portal/dashboard");
  }, [home, resume]);
  const ready = useReady();
  const [unconfirmed, setUnconfirmed] = useState<string>();
  const { errors, failure, pending, formProps } = useForm(signInForm, async ({ email, password }) => {
    setUnconfirmed(undefined);
    try {
      await signIn(email, password, safeNext(query.get("next")));
    } catch (error) {
      if (error instanceof ApiError && error.code === "FORBIDDEN") setUnconfirmed(email);
      throw error;
    }
  });
  const urlError = query.get("error_description") ?? query.get("error");
  const notice = query.get("confirmed") ? "Your email is confirmed. Sign in to continue." : query.get("reset") ? "Your password is changed. Sign in with the new one." : undefined;
  return (
    <Frame title="Sign in" line={lines[who]} demo>
      <div role="group" aria-label="Sign in as" className="mt-6 grid grid-cols-3 gap-1 rounded-full bg-wash p-1">
        {people.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={who === id} onClick={() => setWho(id)} className="min-h-11 rounded-full px-2 transition-colors hover:bg-white aria-pressed:bg-obsidian aria-pressed:font-medium aria-pressed:text-white">{label}</button>
        ))}
      </div>
      <p className="mt-4 min-h-12 text-muted">{about[who]}</p>
      {notice && <p role="status" className="mt-6 border-l-2 border-obsidian py-1 pl-4 font-medium">{notice}</p>}
      {urlError && <p role="alert" className="mt-6 border-l-2 border-obsidian bg-wash py-2 pl-4 pr-3 text-sm font-medium">{urlError}</p>}
      {isMock ? <DemoSignIn who={who} /> : (
        <>
          <form {...formProps} className="mt-6 space-y-5">
            <Input label="Email" name="email" type="email" autoComplete="username" error={errors.email} />
            <Input label="Password" name="password" type="password" autoComplete="current-password" error={errors.password} />
            <p className="text-sm"><Link href="/portal/forgot-password" className="link">Forgot your password?</Link></p>
            <FormError>{failure ?? unset}</FormError>
            <Button type="submit" size="lg" className="w-full" disabled={!ready || !isSupabaseConfigured} pending={pending && "Signing in"}>Sign in</Button>
          </form>
          {unconfirmed && <Resend email={unconfirmed} />}
          <p className="mt-8 border-t border-line pt-6">
            {who === "participant" ? <>New here? <Link href="/portal/signup" className="link font-medium">Create an account</Link></>
            : who === "organiser" ? "Organising committee accounts are made by an admin. Ask one if you can't get in."
            : "Admin accounts are made by another admin."}
          </p>
        </>
      )}
    </Frame>
  );
}

/** Shared by signing up, the profile and registering, so the three ask for the same things in the same words. */
export function PersonalFields({ values, errors, studentNumberRequired }: { values?: Partial<Pick<Profile, "phone" | "college" | "department" | "year" | "studentNumber">>; errors: Record<string, string>; studentNumberRequired?: boolean }) {
  return (
    <>
      <Input label="Phone number" name="phone" type="tel" autoComplete="tel" defaultValue={values?.phone} error={errors.phone} />
      <Input label="College or institution" name="college" autoComplete="organization" defaultValue={values?.college} error={errors.college} />
      <Input label="Department" name="department" defaultValue={values?.department} error={errors.department} />
      <Input label="Year of study" name="year" defaultValue={values?.year} error={errors.year} hint="For example 2, or Final year" />
      <Input label={studentNumberRequired ? "Student registration number" : "Student registration number (optional)"} name="studentNumber" autoComplete="off" defaultValue={values?.studentNumber} error={errors.studentNumber} />
    </>
  );
}

export function SignupScreen() {
  const ready = useReady();
  const [sent, setSent] = useState<{ email: string; confirm: boolean }>();
  const { errors, failure, pending, formProps } = useForm(signupInput, async (values) => {
    const { confirmEmail } = await portalApi.signUp(values);
    setSent({ email: values.email, confirm: confirmEmail });
  });
  const line = "One account for every DSCS event.";
  if (sent) {
    return sent.confirm ? (
      <Frame title="Check your email" line={line}>
        <p className="mt-5">We sent a link to <strong className="font-semibold [overflow-wrap:anywhere]">{sent.email}</strong>. Open it to finish creating your account, then sign in.</p>
        <p className="mt-3 text-muted">Nothing after a few minutes? Look in the spam folder.</p>
        <Resend email={sent.email} />
        <p className="mt-8 border-t border-line pt-6"><Link href="/portal/login" className="link font-medium">Go to sign in</Link></p>
      </Frame>
    ) : (
      <Frame title="Account created" line={line}><p className="mt-5 mb-6">You can sign in now.</p><ButtonLink href="/portal/login">Sign in</ButtonLink></Frame>
    );
  }
  return (
    <Frame title="Create an account" line={line} wide>
      <form {...formProps} className="mt-8">
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="Full name" name="name" autoComplete="name" error={errors.name} hint="As it should appear on your pass" />
          <Input label="Email" name="email" type="email" autoComplete="email" error={errors.email} />
          <PersonalFields errors={errors} />
          <span className="max-sm:hidden" />
          <Input label="Password" name="password" type="password" autoComplete="new-password" error={errors.password} hint="8 characters or more, with a letter and a number" />
          <Input label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
        </div>
        <FormError>{failure ?? unset}</FormError>
        <Button type="submit" size="lg" className="mt-7 w-full" disabled={!ready || !isSupabaseConfigured} pending={pending && "Creating your account"}>Create account</Button>
      </form>
      <p className="mt-8 border-t border-line pt-6">Already have an account? <Link href="/portal/login" className="link font-medium">Sign in</Link></p>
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
    <Frame title="Reset your password" line="It happens.">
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
      <p className="mt-8 border-t border-line pt-6"><Link href="/portal/login" className="link font-medium">Back to sign in</Link></p>
    </Frame>
  );
}

export function ResetScreen() {
  const [client, setClient] = useState<SupabaseClient | null>();
  useEffect(() => {
    let gone = false;
    // Reads the link's own session from the address, and takes it out of the address.
    const reset = linkClient(true);
    void (reset?.auth.getSession() ?? Promise.resolve(undefined)).then((answer) => !gone && setClient(answer?.data.session && reset ? reset : null));
    return () => void (gone = true);
  }, []);
  const { errors, failure, pending, formProps } = useForm(newPasswordForm, async ({ password }) => {
    if (!client) return;
    const { error } = await client.auth.updateUser({ password });
    if (error) throw passwordProblem(error);
    // Whoever else was signed in with the old password no longer is.
    await client.auth.signOut({ scope: "global" });
    location.replace("/portal/login?reset=1");
  });
  return (
    <Frame title="Choose a new password" line="Almost there.">
      {client === undefined ? <p role="status" className="mt-5 text-muted">Checking the link</p>
      : client === null ? (
        <><p className="mt-5 mb-6">This link has expired or was already used.</p><ButtonLink href="/portal/forgot-password">Ask for a new one</ButtonLink></>
      ) : (
        <form {...formProps} className="mt-8 space-y-5">
          <Input label="New password" name="password" type="password" autoComplete="new-password" error={errors.password} hint="8 characters or more, with a letter and a number" />
          <Input label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
          <FormError>{failure}</FormError>
          <Button type="submit" size="lg" className="w-full" pending={pending && "Saving"}>Save password</Button>
        </form>
      )}
    </Frame>
  );
}

/** Dedicated verification status page for expired links, successful confirmation, or manual resend. */
export function VerifyEmailScreen() {
  const query = useSearchParams();
  const status = query.get("status");
  const message = query.get("message");
  const email = query.get("email") ?? "";
  const [address, setAddress] = useState(email);
  const confirmed = status === "confirmed";
  const failed = status === "error";
  return (
    <Frame title={confirmed ? "Email verified" : failed ? "Verification link problem" : "Verify your email"} line="One account for every DSCS event.">
      {confirmed ? (
        <>
          <p role="status" className="mt-5">Your email address has been confirmed. You can now sign in and register for events.</p>
          <ButtonLink href="/portal/login?confirmed=1" className="mt-6 w-full">Go to sign in</ButtonLink>
        </>
      ) : (
        <>
          <p role={failed ? "alert" : "status"} className={failed ? "mt-5 border-l-2 border-obsidian bg-wash py-2 pl-4 pr-3 font-medium" : "mt-5 text-muted"}>
            {message ?? "Open the confirmation link sent to your inbox to activate your account."}
          </p>
          <div className="mt-6 space-y-3">
            <Input label="Email address" name="verifyEmail" type="email" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="email" placeholder="you@college.edu" />
            {address.includes("@") ? (
              <Resend email={address.trim()} />
            ) : (
              <p className="text-sm text-muted">Enter your email above to request a fresh confirmation link.</p>
            )}
          </div>
          <p className="mt-8 border-t border-line pt-6"><Link href="/portal/login" className="link font-medium">Back to sign in</Link></p>
        </>
      )}
    </Frame>
  );
}
