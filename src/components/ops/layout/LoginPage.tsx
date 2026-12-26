"use client";

import Link from "next/link";
import { isMock } from "@/lib/api";
import { useAuth } from "@/lib/hooks/useAuth";
import { useForm } from "@/lib/hooks/useForm";
import { useReady } from "@/lib/hooks/useReady";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { signInForm } from "@/lib/validation";
import { FilledPrint } from "../brand/FilledPrint";
import { Logo } from "../brand/Mark";
import { Button } from "../ui/Button";
import { FormError, Input } from "../ui/Input";
import { MockBanner } from "./OpsShell";

function SignIn() {
  const { signIn } = useAuth();
  const ready = useReady();
  const { errors, failure, pending, formProps } = useForm(signInForm, ({ email, password }) => signIn(email, password));
  return (
    <form {...formProps} className="mt-8 space-y-5">
      <Input label="Email" name="email" type="email" autoComplete="username" error={errors.email} />
      <Input label="Password" name="password" type="password" autoComplete="current-password" error={errors.password} />
      <FormError>{failure ?? (isSupabaseConfigured ? undefined : "Sign-in isn't set up on this site yet. The Supabase settings are missing.")}</FormError>
      <Button type="submit" size="lg" className="w-full" disabled={!isSupabaseConfigured || !ready} pending={pending && "Signing in"}>Sign in</Button>
      <p className="text-sm text-muted">Accounts are created by an admin. Ask one if you can&apos;t get in.</p>
    </form>
  );
}

function DemoSignIn() {
  const { signInToDemo } = useAuth();
  return (
    <div className="mt-8">
      <p className="text-muted">There are no real accounts yet. Choose whose view to see.</p>
      <div className="mt-6 grid gap-3">
        <Button size="lg" onClick={() => signInToDemo("mock-admin")}>Continue as an admin</Button>
        <Button size="lg" variant="secondary" onClick={() => signInToDemo("mock-staff-1")}>Continue as check-in staff</Button>
      </div>
    </div>
  );
}

export function LoginPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <MockBanner />
      <div className="grid flex-1 lg:grid-cols-[1.15fr_1fr]">
        <div className="relative flex flex-col justify-between gap-10 overflow-hidden bg-obsidian p-6 text-white lg:p-12">
          <Logo />
          <FilledPrint value={1} className="absolute top-1/2 -right-24 h-[125%] w-auto -translate-y-1/2 opacity-20 lg:-right-32 lg:opacity-30" />
          <p className="display relative max-w-[11ch] text-[clamp(2.3rem,5vw,5rem)]">Every event, from door to goodie bag.</p>
        </div>
        <main className="grid place-items-center bg-white px-6 py-12">
          <div className="w-full max-w-sm">
            <h1 className="text-3xl font-semibold">Organiser sign-in</h1>
            {isMock ? <DemoSignIn /> : <SignIn />}
            <p className="mt-8 border-t border-line pt-6">Taking part in an event? <Link href="/portal/login" className="link font-medium">Participant sign-in</Link></p>
          </div>
        </main>
      </div>
    </div>
  );
}
