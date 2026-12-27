import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/config";

function safeRedirectPath(value: string | null, fallback = "/portal/login?confirmed=1") {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  return value;
}

/**
 * Handles Supabase Auth email confirmation, password recovery, and PKCE redirects.
 * Supports both `?code=...` (PKCE flow) and `?token_hash=...&type=...` (OTP email link flow).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextParam = searchParams.get("next");
  const errorParam = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  if (errorParam) {
    const dest = new URL("/portal/verify-email", origin);
    dest.searchParams.set("status", "error");
    dest.searchParams.set("message", errorDescription ?? "That verification link is invalid or has expired.");
    return NextResponse.redirect(dest);
  }

  if (!supabaseUrl || !supabaseKey) {
    const dest = new URL("/portal/login", origin);
    dest.searchParams.set("error", "Accounts aren't configured on this site yet.");
    return NextResponse.redirect(dest);
  }

  const defaultNext = type === "recovery" ? "/portal/reset-password" : "/portal/login?confirmed=1";
  const target = new URL(safeRedirectPath(nextParam, defaultNext), origin);
  let response = NextResponse.redirect(target);

  const client = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.redirect(target);
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  if (code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) return response;
    const dest = new URL("/portal/verify-email", origin);
    dest.searchParams.set("status", "error");
    dest.searchParams.set("message", "This confirmation link has expired or was already used.");
    return NextResponse.redirect(dest);
  }

  if (tokenHash && type) {
    const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) {
      if (type === "recovery") return response;
      const verified = new URL("/portal/verify-email", origin);
      verified.searchParams.set("status", "confirmed");
      const out = NextResponse.redirect(verified);
      response.cookies.getAll().forEach((cookie) => out.cookies.set(cookie));
      return out;
    }
    const dest = new URL("/portal/verify-email", origin);
    dest.searchParams.set("status", "error");
    dest.searchParams.set("message", "This confirmation link has expired or was already used.");
    return NextResponse.redirect(dest);
  }

  return NextResponse.redirect(new URL("/portal/login", origin));
}
