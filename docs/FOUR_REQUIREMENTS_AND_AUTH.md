# DSCS EventOps — Authentication & Four Hard Requirements

This document summarizes the implementation, design trade-offs, verification steps, and known limitations for **Authentication** and the **Four Hard Requirements** (MIC Development Department Recruitment Stage 2).

---

## 0. Authentication & Authorization

### How it works
- **Provider:** Supabase Auth via `@supabase/ssr` with cookie-based SSR sessions and Bearer token support on API routes.
- **Session middleware:** `src/proxy.ts` calls `updateSession()` (`src/lib/supabase/middleware.ts`) on `/ops/:path*` and `/portal/:path*` to renew cookies and redirect signed-out visitors to the right login page.
- **Unified sign-in page:** `/`, `/portal/login`, and `/ops/login` share `LoginScreen` with a Participant / Organiser / Admin toggle. What a user can access is **never** decided by the toggle — it comes from `profiles.role` in PostgreSQL.
- **Self-signup:** `POST /api/portal/signup` uses the public anon client. The database trigger `private.on_auth_user_created()` unconditionally assigns `role = 'PARTICIPANT'` — any role supplied by the client is ignored.
- **Email verification & callback:**
  - `src/app/auth/callback/route.ts` handles both PKCE (`?code=...`) and OTP (`?token_hash=...&type=...`) email confirmation and password recovery links.
  - `src/app/(portal)/portal/verify-email/page.tsx` displays clear confirmation, expired-link recovery, and resend controls.
  - The `Resend` button enforces a 60-second cooldown to respect SMTP rate limits.
  - Login pages surface `?error=` / `?error_description=` parameters clearly when a link is expired or denied.
- **Password reset:** `/portal/forgot-password` and `/portal/reset-password` use an isolated implicit-flow client so links opened on a different browser/device still work, followed by `signOut({ scope: "global" })`.
- **RBAC & RLS:** Every table has Row Level Security enabled. Direct table writes are revoked; mutations run through `SECURITY DEFINER` PostgreSQL RPCs that check `auth.uid()`, `profiles.role`, and `event_staff` assignments.

### Hosted Supabase Setup Checklist
1. **Environment variables** (set in Vercel & `.env.local`, never commit secrets):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
   - `SUPABASE_SERVICE_ROLE_KEY` *(server-only)*
   - `AI_API_KEY` *(server-only, optional — falls back to deterministic computed stats)*
2. **Auth URL configuration:**
   - Set **Site URL** to your production domain (e.g. `https://your-app.vercel.app`).
   - Add redirect URLs:
     - `https://your-app.vercel.app/auth/callback`
     - `https://your-app.vercel.app/portal/login`
     - `https://your-app.vercel.app/portal/verify-email`
     - `https://your-app.vercel.app/portal/reset-password`
     - `http://localhost:3000/**`
3. **Email confirmations & SMTP:**
   - Keep **Confirm email** enabled so `private.email_is_proven()` can safely link organiser-imported registrations.
   - Configure custom SMTP for production to avoid Supabase's free-tier hourly email cap.
4. **Apply migrations:** Run `supabase db push` (or apply `supabase/migrations/20261227000500_eventops_hardening.sql` on top of existing migrations).

---

## 1. Prevent Duplicate Check-Ins — and Prove It

### Database-level guarantees
- **Duplicate check-ins:** `public.attendance.registration_id` has a PostgreSQL `UNIQUE` constraint. `private.record_check_in()` locks the registration row (`FOR SHARE`) and executes `INSERT ... ON CONFLICT (registration_id) DO NOTHING RETURNING id`.
  - When a duplicate scan occurs (even from two separate server processes racing at the exact same millisecond), exactly one insert succeeds and all others return `ALREADY_CHECKED_IN` with the original `checked_in_at` timestamp and message: `"Already checked in at 6:42 PM."`
- **Event capacity:** `private.lock_event()` takes `FOR NO KEY UPDATE` on the `public.events` row inside the registration transaction before checking `private.places_left()`. Capacity 50 with 500 concurrent requests lets exactly 50 succeed (`201`) and returns `409 LIMIT_REACHED` for the remaining 450.

### Running the concurrency proof (two server processes)
1. Start two separate server instances pointing at the same Supabase database:
   ```bash
   PORT=3001 npm run start
   PORT=3002 npm run start
   ```
2. Run the proof script with an admin JWT:
   ```bash
   npm run test:concurrency -- \
     --urls http://localhost:3001,http://localhost:3002 \
     --token "<ADMIN_JWT>" \
     --checkin-requests 120 \
     --capacity 50 \
     --reg-requests 500 \
     --out concurrency-proof-report.json
   ```
3. Verify the output shows:
   - `CHECKED_IN: 1`, `ALREADY_CHECKED_IN: 119`, `Unique checkedInAt timestamps: 1`
   - `HTTP_201: 49` (+ 1 seed = `50 / 50`), `LIMIT_REACHED: 451`
   - `Duplicate check-in prevention: PASS` and `Capacity enforcement: PASS`

---

## 2. Prevent QR Sharing / Screenshot Abuse

### Selected approach: Short-lived rotating, hashed, one-time-use tokens
- **Storage:** `public.qr_tokens` stores only the **SHA-256 hash** (via PostgreSQL built-in `sha256()`) of each opaque `rqr_<hex>` token — plaintext rotating tokens are never stored in the database.
- **Rotation & expiry:**
  - `POST /api/portal/events/[eventId]/qr` (and `/api/registrations/[registrationId]/qr`) issues a fresh token valid for **60 seconds**.
  - The attendee's `QRPass` UI auto-refreshes before expiry with a live countdown.
  - To prevent false rejections when a scanner reads a screen right as the pass rotates, the single immediately preceding unused token keeps a **10-second overlap window**; all older tokens are revoked immediately.
- **Atomic one-time consumption:** `public.check_in_by_qr()` locks the token row `FOR UPDATE`, validates event, revocation, expiry, and use, records attendance, marks `used_at = now()`, and revokes sibling tokens in the **same transaction**.
- **Per-event strictness:** `events.require_rotating_qr` can be enabled to reject static `event_registrations.qr_token` passes outright. When disabled (default for backward compatibility with admin-imported passes without accounts), static passes are still enforced as one-time-use via `qr_token_used_at`.

### Security trade-offs & limitations
- **Rotating tokens** sharply reduce the window in which a screenshot can be forwarded and reused, but require the attendee's phone to have connectivity to refresh the code at the entrance.
- **One-time-use static fallback** works offline without refreshing, but a screenshot shared *before* the real attendee scans could let someone else claim the check-in first.
- Neither mechanism proves physical identity; high-security events should pair QR scanning with ID verification.

---

## 3. Offline-First Scanning

### Architecture
- **Durable queue:** `src/lib/offline/scan-queue.ts` stores scans in browser **IndexedDB** (`dscs-eventops-offline`), not memory or `localStorage`, so pending scans survive page reloads and tab closures.
- **Idempotency:** Each offline scan gets a stable `clientScanId` (UUID) sent to `POST /api/events/[eventId]/attendance/sync`. Re-sending the same item returns the stored result unchanged (`replayed: true`).
- **Cached minimal roster:** While online, `/ops/attendance/scanner` downloads `GET /api/events/[eventId]/attendance/sync` containing only `registrationId`, `code`, `name`, `staticTokenHash`, and `checkedInAt` — no emails, phone numbers, or plaintext QR secrets.
- **Clear state distinction:** Offline scans display **"Saved locally — pending sync"** (dashed border) rather than pretending to be server-confirmed check-ins. When connectivity returns, the queue syncs automatically and also exposes a manual **Sync** button and expandable sync log.

### Conflict Resolution Reasoning: Station A (offline) vs Station B (online)
Suppose Station A scans Attendee X while offline at 6:40 PM, and before Station A reconnects, Station B scans Attendee X online at 6:42 PM.

- **Winner:** **Station B** becomes the authoritative check-in record because the PostgreSQL transaction that commits first establishes global truth. A device-local timestamp cannot reliably establish global ordering (clocks drift and can be tampered with).
- **What happens when Station A syncs:**
  - Station A's scan is **not silently dropped** and does **not create a duplicate attendance row**.
  - It is recorded in `public.offline_scans` with `sync_status = 'DUPLICATE'`, `resolution_message = "Already checked in on server before this offline scan synced."`, and Station B's authoritative `server_checked_in_at`.
  - Station A's UI displays the resolved duplicate status and timestamp in the sync log for audit and debugging.
- **Rotating QR offline edge case:** If Station A scanned a rotating token while offline that later expired *before* reconnection, `sync_offline_scans` validates whether `scanned_at_device <= expires_at` and wasn't revoked before `scanned_at_device` (with a 5-minute future clock-skew check that flags suspicious timestamps as `NEEDS_REVIEW`).

---

## 4. AI-Powered Event Insights

### Architecture
- **Endpoint:** `POST /api/events/[eventId]/insights` (protected by `requireEventAccess`, Zod length validation max 300 chars, lightweight per-user rate limit).
- **Server-computed ground truth:** `computeEventInsightStats()` queries PostgreSQL directly to compute `capacity`, `registeredCount`, `checkedInCount`, `notCheckedInCount`, `remainingSpots`, `attendancePercentage`, `noShowCount`, `noShowPercentage`, `checkInsByTimeBucket`, and `peakCheckInPeriod`.
- **Zero-hallucination guardrails:**
  - The AI provider (`AI_API_KEY`, Gemini REST default or OpenAI-compatible via `AI_PROVIDER=openai`) is called **server-side only** — the key never reaches the browser.
  - Only the pre-computed JSON stats and the organiser's question are sent (no attendee PII, no SQL access).
  - The UI renders the **authoritative computed DB stats** in separate cards alongside the AI prose.
- **Graceful fallback:** With a 10-second `AbortController` timeout, if `AI_API_KEY` is unset, times out, rate-limits, or errors, `buildFallbackInsightAnswer()` answers directly from the computed DB stats and sets `aiUsed: false` with a clear `fallbackReason` instead of crashing.
- **Audit logging:** Non-PII query metadata is recorded best-effort in `public.ai_insight_logs`.
