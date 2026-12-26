import "server-only";
import { createClient } from "@supabase/supabase-js";
import { Problem } from "@/lib/utils/errors";
import { supabaseUrl } from "./config";

/**
 * The service-role key ignores every security policy, so it is used for two things only:
 * managing sign-in accounts, after requireAdmin, and putting a receipt that has been checked
 * into its owner's folder, after requireParticipant. Never for reading or writing records.
 */
function service(missing: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !key) throw new Problem("NOT_IMPLEMENTED", missing);
  return createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
export const accounts = () => service("This server isn't set up to manage sign-in accounts yet. It needs its service-role key.").auth.admin;

export const RECEIPTS = "payment-receipts";
export const receiptStore = () => service("This server isn't set up to store receipts yet. It needs its service-role key.").storage.from(RECEIPTS);
