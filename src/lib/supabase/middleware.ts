import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseKey, supabaseUrl } from "./config";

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
  if (!data && !error && request.nextUrl.pathname !== "/ops/login") {
    const redirect = NextResponse.redirect(new URL("/ops/login", request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}
