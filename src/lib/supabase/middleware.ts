import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseKey, supabaseUrl } from "./config";

/** Pages for people who aren't signed in. */
const open = ["/ops/login", "/portal/login", "/portal/signup", "/portal/verify-email", "/portal/forgot-password", "/portal/reset-password"];

/**
 * Renews the session cookies and sends signed-out people to the sign-in page before
 * anything loads. A convenience only: every API route checks the person again.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  if (!supabaseUrl || !supabaseKey) return response;

  const client = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data, error } = await client.auth.getClaims();

  // No claims and no error means nobody is signed in. After an error, such as Supabase being
  // out of reach, let the page open and say so itself.
  const { pathname } = request.nextUrl;
  if (!data && !error && !open.includes(pathname)) {
    const login = new URL(pathname.startsWith("/portal") ? "/portal/login" : "/ops/login", request.url);
    if (pathname.startsWith("/portal/")) login.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(login);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}
