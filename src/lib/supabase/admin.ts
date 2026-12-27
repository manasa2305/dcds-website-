import "server-only";
import { createClient } from "@supabase/supabase-js";
import { Problem } from "@/lib/utils/errors";
import { supabaseUrl } from "./config";

/**
 * The service-role key ignores every security policy, so it is used for three things only:
 * managing sign-in accounts and who they belong to, after requireAdmin; storing a receipt, a support file or a poster that has
 * been checked, after finding that the caller may add it; and taking waiting support emails from the database to send them,
 * through two functions that do nothing else. Never for reading or writing other records.
 */
function service(missing: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !key) throw new Problem("NOT_IMPLEMENTED", missing);
  return createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
const forAccounts = () => service("This server isn't set up to manage sign-in accounts yet. It needs its service-role key.");
export const accounts = () => forAccounts().auth.admin;
/** For tying an account to a participant, and for sending invitations: functions that nobody else may call. */
export const accountLinks = forAccounts;

export const RECEIPTS = "payment-receipts";
const forFiles = () => service("This server isn't set up to store files yet. It needs its service-role key.").storage;
export const receiptStore = () => forFiles().from(RECEIPTS);
export const SUPPORT_FILES = "support-attachments";
export const supportStore = () => forFiles().from(SUPPORT_FILES);
export const posterStore = () => forFiles().from("event-posters");
export const supportOutbox = () => service("This server isn't set up to send support emails yet. It needs its service-role key.");
