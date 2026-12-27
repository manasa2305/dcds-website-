-- DSCS EventOps hardening migration for the Four Hard Requirements:
--   1. Prevent duplicate check-ins & enforce capacity (adds OFFLINE_SYNC method)
--   2. Prevent QR sharing / screenshot abuse (short-lived rotating hashed one-time tokens)
--   3. Offline-first scanning & conflict reconciliation (offline_scans + idempotent sync RPC)
--   4. AI-powered event insights audit logging (no attendee PII stored)
--
-- Uses PostgreSQL built-in sha256(bytea) so no extra extensions are required.

-- 1. Attendance method + rotating-QR policy -----------------------------------------------

alter table public.attendance drop constraint if exists attendance_method_check;
alter table public.attendance add constraint attendance_method_check
  check (method in ('MANUAL', 'QR', 'OFFLINE_SYNC'));

alter table public.events
  add column if not exists require_rotating_qr boolean not null default false;

alter table public.event_registrations
  add column if not exists qr_token_used_at timestamptz;

-- 2. Rotating, short-lived, one-time-use QR tokens ----------------------------------------

create table if not exists public.qr_tokens (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null,
  event_id uuid not null,
  token_hash text not null unique,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  foreign key (registration_id, event_id)
    references public.event_registrations (id, event_id) on delete cascade
);
create index if not exists qr_tokens_registration_idx
  on public.qr_tokens (registration_id, expires_at desc);

alter table public.qr_tokens enable row level security;
-- Tokens are sensitive hashes; callers interact only via issue_qr_token / check_in_by_qr.
revoke all on public.qr_tokens from anon, authenticated;
grant all on public.qr_tokens to service_role;

/** SHA-256 hex digest using built-in Postgres sha256(). */
create or replace function private.token_hash(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
$$;

/**
 * Issues a short-lived rotating QR token for a confirmed registration.
 * Only the token's SHA-256 hash is persisted in qr_tokens.
 * The previous active token keeps a 10s overlap window to avoid false rejections
 * if the scanner reads the screen right as the pass rotates; older tokens are revoked.
 */
create or replace function public.issue_qr_token(p_registration_id uuid, p_ttl_seconds int default 60)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_reg public.event_registrations;
  v_owner uuid;
  v_ttl int := least(greatest(coalesce(p_ttl_seconds, 60), 20), 300);
  v_token text;
  v_expires timestamptz;
  v_prev uuid;
begin
  if v_me is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;

  select r.* into v_reg
  from public.event_registrations r
  where r.id = p_registration_id
  for update;
  if not found then perform private.fail('NOT_FOUND', 'This registration doesn''t exist.'); end if;

  select p.user_id into v_owner from public.participants p where p.id = v_reg.participant_id;
  if not (
    private.is_admin()
    or (v_owner is not null and v_owner = v_me and private.is_participant())
    or (private.is_staff() and exists (select 1 from public.event_staff where staff_user_id = v_me and event_id = v_reg.event_id))
  ) then
    perform private.fail('FORBIDDEN', 'You don''t have access to this pass.');
  end if;

  if v_reg.registration_status <> 'CONFIRMED' then
    perform private.fail('VALIDATION_ERROR', 'A QR pass is only available once registration is confirmed.');
  end if;

  -- Keep at most the single most recent unused token alive for a brief 10s rotation grace window.
  select id into v_prev
  from public.qr_tokens
  where registration_id = v_reg.id and used_at is null and revoked_at is null and expires_at > now()
  order by issued_at desc
  limit 1;

  update public.qr_tokens
  set revoked_at = now()
  where registration_id = v_reg.id and used_at is null and revoked_at is null
    and (v_prev is null or id <> v_prev);

  if v_prev is not null then
    update public.qr_tokens
    set expires_at = least(expires_at, now() + interval '10 seconds')
    where id = v_prev;
  end if;

  v_token := 'rqr_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expires := now() + make_interval(secs => v_ttl);

  insert into public.qr_tokens (registration_id, event_id, token_hash, expires_at)
  values (v_reg.id, v_reg.event_id, private.token_hash(v_token), v_expires);

  return jsonb_build_object(
    'token', v_token,
    'expiresAt', v_expires,
    'ttlSeconds', v_ttl,
    'registrationId', v_reg.id,
    'eventId', v_reg.event_id
  );
end $$;

/**
 * Checks a participant in using either:
 *   - a rotating short-lived one-time token (prefix `rqr_`), validated by SHA-256 hash, expiry, revocation and use;
 *   - a legacy static `event_registrations.qr_token` (rejected if event requires rotating QR), enforced as one-time-use.
 * Consuming the token and inserting attendance happen atomically in the same transaction.
 */
create or replace function public.check_in_by_qr(p_event_id uuid, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.require_event(p_event_id);
  v_tok public.qr_tokens;
  v_reg public.event_registrations;
  v_require_rotating boolean := false;
  v_answer jsonb;
begin
  if p_token is null or btrim(p_token) = '' then
    return jsonb_build_object('outcome', 'INVALID', 'reason', 'UNKNOWN_CODE');
  end if;

  if starts_with(p_token, 'rqr_') then
    select * into v_tok
    from public.qr_tokens
    where token_hash = private.token_hash(p_token)
    for update;

    if not found then
      return jsonb_build_object('outcome', 'INVALID', 'reason', 'UNKNOWN_CODE');
    end if;
    if v_tok.event_id <> p_event_id then
      return jsonb_build_object('outcome', 'INVALID', 'reason', 'WRONG_EVENT');
    end if;

    -- Already used: prefer telling the scanner the original check-in timestamp if attendance exists.
    if v_tok.used_at is not null then
      if exists (select 1 from public.attendance where registration_id = v_tok.registration_id) then
        return jsonb_build_object(
          'outcome', 'ALREADY_CHECKED_IN',
          'registration', (select to_jsonb(d) from public.registration_details d where d.id = v_tok.registration_id)
        );
      end if;
      return jsonb_build_object('outcome', 'INVALID', 'reason', 'TOKEN_USED');
    end if;

    if v_tok.revoked_at is not null then
      return jsonb_build_object('outcome', 'INVALID', 'reason', 'TOKEN_REVOKED');
    end if;
    if v_tok.expires_at <= now() then
      return jsonb_build_object('outcome', 'INVALID', 'reason', 'TOKEN_EXPIRED');
    end if;

    v_answer := private.record_check_in(p_event_id, v_tok.registration_id, 'QR', v_me);
    if v_answer ->> 'outcome' = 'CHECKED_IN' then
      update public.qr_tokens set used_at = now() where id = v_tok.id;
      update public.qr_tokens set revoked_at = now()
      where registration_id = v_tok.registration_id and id <> v_tok.id and used_at is null and revoked_at is null;
      update public.event_registrations set qr_token_used_at = now()
      where id = v_tok.registration_id and qr_token_used_at is null;
    end if;
    return v_answer;
  end if;

  -- Legacy static pass path (also protected as one-time-use, and blockable per event).
  select * into v_reg
  from public.event_registrations
  where qr_token = p_token
  for update;

  if not found then
    return jsonb_build_object('outcome', 'INVALID', 'reason', 'UNKNOWN_CODE');
  end if;
  if v_reg.event_id <> p_event_id then
    return jsonb_build_object('outcome', 'INVALID', 'reason', 'WRONG_EVENT');
  end if;

  select require_rotating_qr into v_require_rotating from public.events where id = p_event_id;
  if coalesce(v_require_rotating, false) then
    return jsonb_build_object('outcome', 'INVALID', 'reason', 'TOKEN_EXPIRED');
  end if;

  v_answer := private.record_check_in(p_event_id, v_reg.id, 'QR', v_me);
  if v_answer ->> 'outcome' = 'CHECKED_IN' then
    update public.event_registrations set qr_token_used_at = now() where id = v_reg.id and qr_token_used_at is null;
    update public.qr_tokens set revoked_at = now()
    where registration_id = v_reg.id and used_at is null and revoked_at is null;
  end if;
  return v_answer;
end $$;

-- 3. Offline-first scanning & conflict reconciliation -------------------------------------

create table if not exists public.offline_scans (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  registration_id uuid references public.event_registrations (id) on delete set null,
  client_scan_id uuid not null unique,
  scanner_device_id text not null check (length(btrim(scanner_device_id)) between 1 and 120),
  scanned_at_device timestamptz not null,
  received_at_server timestamptz not null default now(),
  sync_status text not null check (sync_status in ('ACCEPTED', 'DUPLICATE', 'REJECTED', 'NEEDS_REVIEW')),
  resolution_message text not null,
  server_checked_in_at timestamptz,
  synced_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists offline_scans_event_idx on public.offline_scans (event_id, received_at_server desc);

alter table public.offline_scans enable row level security;
create policy "offline scans of assigned events" on public.offline_scans for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));

revoke all on public.offline_scans from anon, authenticated;
grant select on public.offline_scans to authenticated;
grant all on public.offline_scans to service_role;

/**
 * Minimal offline validation snapshot for an authorised scanner station.
 * Contains no email, phone, or plaintext tokens — only SHA-256 token hashes.
 */
create or replace function public.offline_roster(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_event(p_event_id);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'registrationId', r.id,
      'code', r.code,
      'name', coalesce(r.registration_data ->> 'name', p.full_name),
      'staticTokenHash', private.token_hash(r.qr_token),
      'registrationStatus', r.registration_status,
      'checkedInAt', a.checked_in_at
    ) order by r.code), '[]')
    from public.event_registrations r
    join public.participants p on p.id = r.participant_id
    left join public.attendance a on a.registration_id = r.id
    where r.event_id = p_event_id and r.registration_status = 'CONFIRMED'
  );
end $$;

/**
 * Reconciles a batch of offline scans idempotently using client_scan_id.
 *
 * Conflict policy (Station A offline vs Station B online):
 *   - The database transaction is authoritative.
 *   - If Station B already checked the attendee in online, Station A's scan is
 *     persisted in offline_scans with sync_status = 'DUPLICATE' and returns the
 *     original server_checked_in_at (never silently dropped, never duplicated).
 *   - Re-sending the same client_scan_id returns the stored outcome unchanged.
 */
create or replace function public.sync_offline_scans(p_event_id uuid, p_scans jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.require_event(p_event_id);
  v_item jsonb;
  v_client_id uuid;
  v_device_id text;
  v_token text;
  v_scanned_at timestamptz;
  v_existing public.offline_scans;
  v_tok public.qr_tokens;
  v_reg public.event_registrations;
  v_att public.attendance;
  v_name text;
  v_code text;
  v_status text;
  v_msg text;
  v_server_at timestamptz;
  v_reg_id uuid;
  v_answer jsonb;
  v_results jsonb := '[]';
begin
  if jsonb_typeof(p_scans) <> 'array' then
    perform private.fail('VALIDATION_ERROR', 'Expected an array of offline scans.');
  end if;

  for v_item in select value from jsonb_array_elements(p_scans) loop
    v_client_id := (v_item ->> 'clientScanId')::uuid;
    v_device_id := left(coalesce(nullif(btrim(v_item ->> 'scannerDeviceId'), ''), 'unknown-device'), 120);
    v_token := coalesce(v_item ->> 'token', '');
    v_scanned_at := (v_item ->> 'scannedAtDevice')::timestamptz;

    v_status := null;
    v_msg := null;
    v_server_at := null;
    v_reg_id := null;
    v_name := null;
    v_code := null;

    -- 1. Idempotency check: if already processed, return the exact previous result.
    select * into v_existing from public.offline_scans where client_scan_id = v_client_id;
    if found then
      if v_existing.registration_id is not null then
        select coalesce(r.registration_data ->> 'name', p.full_name), r.code
        into v_name, v_code
        from public.event_registrations r join public.participants p on p.id = r.participant_id
        where r.id = v_existing.registration_id;
      end if;
      v_results := v_results || jsonb_build_object(
        'clientScanId', v_existing.client_scan_id,
        'status', v_existing.sync_status,
        'message', v_existing.resolution_message,
        'serverCheckedInAt', v_existing.server_checked_in_at,
        'registrationId', v_existing.registration_id,
        'participantName', v_name,
        'participantCode', v_code,
        'replayed', true
      );
      continue;
    end if;

    -- 2. Resolve registration from rotating token hash or static pass token.
    if starts_with(v_token, 'rqr_') then
      select * into v_tok from public.qr_tokens where token_hash = private.token_hash(v_token) for update;
      if not found then
        v_status := 'REJECTED';
        v_msg := 'Invalid or unknown QR pass.';
      elsif v_tok.event_id <> p_event_id then
        v_status := 'REJECTED';
        v_msg := 'This pass belongs to a different event.';
      else
        v_reg_id := v_tok.registration_id;
        select * into v_reg from public.event_registrations where id = v_reg_id for share;
        if v_scanned_at > now() + interval '5 minutes' then
          v_status := 'NEEDS_REVIEW';
          v_msg := 'Device clock was ahead of server time. Verify manually.';
        elsif v_tok.revoked_at is not null and v_tok.revoked_at <= v_scanned_at then
          v_status := 'REJECTED';
          v_msg := 'This rotating pass had already been revoked when scanned.';
        elsif v_tok.expires_at < v_scanned_at then
          v_status := 'REJECTED';
          v_msg := 'This rotating pass had already expired when scanned offline.';
        end if;
      end if;
    else
      select * into v_reg from public.event_registrations where qr_token = v_token for share;
      if not found then
        v_status := 'REJECTED';
        v_msg := 'Invalid or unknown QR pass.';
      elsif v_reg.event_id <> p_event_id then
        v_status := 'REJECTED';
        v_msg := 'This pass belongs to a different event.';
      else
        v_reg_id := v_reg.id;
      end if;
    end if;

    -- Fetch display info if registration was matched.
    if v_reg_id is not null then
      select coalesce(r.registration_data ->> 'name', p.full_name), r.code
      into v_name, v_code
      from public.event_registrations r join public.participants p on p.id = r.participant_id
      where r.id = v_reg_id;
    end if;

    -- 3. Check for existing attendance (Station B online win) or record atomically.
    if v_status is null and v_reg_id is not null then
      if v_reg.registration_status = 'CANCELLED' then
        v_status := 'REJECTED';
        v_msg := 'This registration was cancelled.';
      elsif v_reg.registration_status = 'PENDING' then
        v_status := 'REJECTED';
        v_msg := 'This registration is pending payment approval.';
      else
        select * into v_att from public.attendance where registration_id = v_reg_id;
        if found then
          v_status := 'DUPLICATE';
          v_server_at := v_att.checked_in_at;
          v_msg := 'Already checked in on server before this offline scan synced.';
        else
          v_answer := private.record_check_in(p_event_id, v_reg_id, 'OFFLINE_SYNC', v_me);
          select * into v_att from public.attendance where registration_id = v_reg_id;
          v_server_at := v_att.checked_in_at;
          if v_answer ->> 'outcome' = 'CHECKED_IN' then
            v_status := 'ACCEPTED';
            v_msg := case
              when starts_with(v_token, 'rqr_') and v_tok.expires_at <= now()
                then 'Synced offline scan (pass was valid when scanned on device).'
              else 'Synced and checked in.'
            end;
            if starts_with(v_token, 'rqr_') then
              update public.qr_tokens set used_at = now() where id = v_tok.id;
              update public.qr_tokens set revoked_at = now()
              where registration_id = v_reg_id and id <> v_tok.id and used_at is null and revoked_at is null;
            end if;
            update public.event_registrations set qr_token_used_at = now()
            where id = v_reg_id and qr_token_used_at is null;
          else
            v_status := 'DUPLICATE';
            v_msg := 'Already checked in on server before this offline scan synced.';
          end if;
        end if;
      end if;
    end if;

    insert into public.offline_scans (
      event_id, registration_id, client_scan_id, scanner_device_id,
      scanned_at_device, sync_status, resolution_message, server_checked_in_at, synced_by
    ) values (
      p_event_id, v_reg_id, v_client_id, v_device_id,
      v_scanned_at, v_status, v_msg, v_server_at, v_me
    )
    on conflict (client_scan_id) do nothing;

    -- Re-read in case two retries raced on the same client_scan_id.
    select * into v_existing from public.offline_scans where client_scan_id = v_client_id;
    v_results := v_results || jsonb_build_object(
      'clientScanId', v_existing.client_scan_id,
      'status', v_existing.sync_status,
      'message', v_existing.resolution_message,
      'serverCheckedInAt', v_existing.server_checked_in_at,
      'registrationId', v_existing.registration_id,
      'participantName', v_name,
      'participantCode', v_code,
      'replayed', false
    );
  end loop;

  return jsonb_build_object('results', v_results);
end $$;

-- 4. AI insight audit log (no personal attendee data) ------------------------------------

create table if not exists public.ai_insight_logs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  question text not null check (length(btrim(question)) between 1 and 300),
  ai_used boolean not null default false,
  fallback_reason text,
  created_at timestamptz not null default now()
);
create index if not exists ai_insight_logs_event_idx on public.ai_insight_logs (event_id, created_at desc);

alter table public.ai_insight_logs enable row level security;
create policy "ai insight logs of assigned events" on public.ai_insight_logs for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));

revoke all on public.ai_insight_logs from anon, authenticated;
grant select on public.ai_insight_logs to authenticated;
grant all on public.ai_insight_logs to service_role;

create or replace function public.log_ai_insight(
  p_event_id uuid, p_question text, p_ai_used boolean, p_fallback_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_event(p_event_id);
  insert into public.ai_insight_logs (event_id, user_id, question, ai_used, fallback_reason)
  values (p_event_id, auth.uid(), left(btrim(p_question), 300), coalesce(p_ai_used, false), left(p_fallback_reason, 200));
end $$;

-- Function grants ------------------------------------------------------------------------

revoke execute on function private.token_hash(text) from public, anon, authenticated;
revoke execute on function public.issue_qr_token(uuid, int) from public, anon, authenticated;
revoke execute on function public.offline_roster(uuid) from public, anon, authenticated;
revoke execute on function public.sync_offline_scans(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.log_ai_insight(uuid, text, boolean, text) from public, anon, authenticated;

grant execute on function
  public.issue_qr_token(uuid, int),
  public.check_in_by_qr(uuid, text),
  public.offline_roster(uuid),
  public.sync_offline_scans(uuid, jsonb),
  public.log_ai_insight(uuid, text, boolean, text)
to authenticated;
