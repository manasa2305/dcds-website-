import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(url && key);

let client: SupabaseClient | undefined;

/**
 * The browser client, used only to sign in and out. Records always go through /api.
 * It keeps the session in cookies, so Person 2's server code can read it as well.
 */
export function supabase(): SupabaseClient | undefined {
  if (!url || !key) return undefined;
  return (client ??= createBrowserClient(url, key));
}

export async function accessToken(): Promise<string | undefined> {
  const { data } = (await supabase()?.auth.getSession()) ?? {};
  return data?.session?.access_token;
}
