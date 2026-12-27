import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RotatingQrToken } from "@/types";
import { call } from "./database";

const DEFAULT_TTL_SECONDS = 60;

/**
 * Issues a short-lived rotating one-time QR token stored hashed in Postgres.
 * Authorization is enforced in the database function `public.issue_qr_token`:
 * only the owning participant, an admin, or assigned event staff may call it.
 */
export async function issueRotatingQrToken(
  db: SupabaseClient,
  registrationId: string,
  ttlSeconds = DEFAULT_TTL_SECONDS,
): Promise<RotatingQrToken> {
  return call<RotatingQrToken>(db, "issue_qr_token", {
    p_registration_id: registrationId,
    p_ttl_seconds: ttlSeconds,
  });
}
