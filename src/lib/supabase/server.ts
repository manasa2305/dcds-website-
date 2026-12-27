import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { Problem } from "@/lib/utils/errors";
import { supabaseKey, supabaseUrl } from "./config";

function settings() {
  if (!supabaseUrl || !supabaseKey) throw new Problem("SERVICE_UNAVAILABLE", "The server isn't connected to its database yet.");
  return { url: supabaseUrl, key: supabaseKey };
}

/** The access token from the Authorization header, or else from the session cookies, refreshed if it has expired. */
export async function accessTokenFrom(request: Request): Promise<string | undefined> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (bearer) return bearer;
  const { url, key } = settings();
  const store = await cookies();
  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
    },
  });
  return (await client.auth.getSession()).data.session?.access_token;
}

/** Talks to Supabase as the person who owns the token, so row level security applies to every query. */
export function clientFor(accessToken: string): SupabaseClient {
  const { url, key } = settings();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/** Talks to Supabase as nobody in particular, for what anyone may see. */
export function publicClient(): SupabaseClient {
  const { url, key } = settings();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
