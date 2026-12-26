import "server-only";
import type { z } from "zod";
import { publicClient } from "@/lib/supabase/server";
import { Problem } from "@/lib/utils/errors";
import { mailProblem } from "@/lib/utils/mail";
import type { signupInput } from "@/lib/validations/portal";

/**
 * Makes a participant account with the public key, as Supabase intends. No role is sent, and the
 * database would ignore one: every account made this way is a PARTICIPANT.
 */
export async function signUp({ email, password, name, phone, college, department, year, studentNumber }: z.output<typeof signupInput>, origin: string) {
  const { data, error } = await publicClient().auth.signUp({
    email, password,
    options: { emailRedirectTo: `${origin}/portal/login?confirmed=1`, data: { full_name: name, phone, college, department, year, student_number: studentNumber ?? null } },
  });
  if (error) {
    if (error.code === "user_already_exists" || error.code === "email_exists") throw exists();
    if (error.code === "weak_password") throw new Problem("VALIDATION_ERROR", "This password is too easy to guess. Choose another one.");
    if (error.code === "email_address_invalid") throw new Problem("VALIDATION_ERROR", "This email address can't be used.");
    if (error.code === "signup_disabled") throw new Problem("NOT_IMPLEMENTED", "Sign-up isn't open. Ask the organisers.");
    const reason = mailProblem(error);
    if (reason) {
      // For the organisers, who can raise the limit or set up a mail service. No address is logged.
      console.error(`Sign-up refused by Supabase: ${error.code ?? error.status}`);
      throw new Problem("SERVICE_UNAVAILABLE", `Your account wasn't created. ${reason}`);
    }
    throw error;
  }
  // While emails are confirmed, Supabase answers a taken address with a made-up user that has no identities.
  if (data.user && !data.user.identities?.length) throw exists();
  return { confirmEmail: !data.session };
}
const exists = () => new Problem("DUPLICATE", "This email already has an account. Sign in, or reset your password.");
