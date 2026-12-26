import "server-only";
import { createClient } from "@supabase/supabase-js";
import { Problem } from "@/lib/utils/errors";
import { supabaseUrl } from "./config";

/**
 * Uses the service-role key, which ignores every security policy. Only for managing sign-in
 * accounts, which Supabase allows no other way, and only after requireAdmin. Never for records.
 */
export function accounts() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !key) throw new Problem("NOT_IMPLEMENTED", "This server isn't set up to manage sign-in accounts yet. It needs its service-role key.");
  return createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }).auth.admin;
}
