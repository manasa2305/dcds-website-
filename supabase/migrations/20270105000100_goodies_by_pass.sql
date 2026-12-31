-- Handing out goodies by scanning the same live pass that checks people in. Reading a pass moves into one function that
-- both use, so there is a single place that decides whether one is real. Checking in works as before.
-- The code that ran before this keeps working on it.

/**
 * Whose pass this is. `reason` says why it doesn't count, and is null when it does. A pass that is real but too old
 * still says whose it is, for the functions here alone.
 */
create function private.read_pass(p_event_id uuid, p_token text, out registration_id uuid, out reason text)
language plpgsql stable security definer set search_path = '' as $$
declare v_parts text[] := regexp_match(p_token, '^EO-([0-9A-F]{32})-([0-9]{1,12})-[0-9A-F]{24}$'); v_event uuid; v_now bigint := floor(extract(epoch from clock_timestamp()) / 20);
begin
  if v_parts is null then
    -- The passes from before, which never changed. People may still have one saved.
    reason := case when exists (select 1 from public.event_registrations where qr_token = p_token) then 'EXPIRED_CODE' else 'UNKNOWN_CODE' end;
    return;
  end if;
  reason := 'UNKNOWN_CODE';
  if p_token <> private.pass_code(v_parts[1]::uuid, v_parts[2]::bigint) then return; end if;
  select r.event_id into v_event from public.event_registrations r where r.id = v_parts[1]::uuid;
  if not found then return; end if;
  if v_event <> p_event_id then reason := 'WRONG_EVENT'; return; end if;
  registration_id := v_parts[1]::uuid;
  -- The one before still counts, for the moment between showing and scanning.
  reason := case when v_parts[2]::bigint not in (v_now, v_now - 1) then 'EXPIRED_CODE' end;
end $$;

create or replace function public.check_in_by_qr(p_event_id uuid, p_token text, p_day int default null, p_slot text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_event(p_event_id); v_pass record;
begin
  select * into v_pass from private.read_pass(p_event_id, p_token);
  if v_pass.reason is not null then return jsonb_build_object('outcome', 'INVALID', 'reason', v_pass.reason); end if;
  return private.record_check_in(p_event_id, v_pass.registration_id, 'QR', v_me, p_day, p_slot);
end $$;

/** Hands one of an item to whoever holds the pass. Stock, limits and who may issue it are decided by issue_goodie, as at the desk. */
create function public.issue_goodie_by_qr(p_event_id uuid, p_token text, p_goodie_id uuid, p_request_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_pass record;
begin
  perform private.require_event(p_event_id);
  select * into v_pass from private.read_pass(p_event_id, p_token);
  -- Asking again after a lost answer may take longer than a pass lasts. What was already handed over is then still told.
  if v_pass.reason = 'EXPIRED_CODE' and exists (select 1 from public.goodie_issues i where i.request_id = p_request_id and i.registration_id = v_pass.registration_id) then
    v_pass.reason := null;
  end if;
  if v_pass.reason is not null then return jsonb_build_object('outcome', 'INVALID', 'reason', v_pass.reason); end if;
  return public.issue_goodie(p_event_id, v_pass.registration_id, p_goodie_id, 1, p_request_id)
    || jsonb_build_object('outcome', 'ISSUED', 'present', exists (select 1 from public.attendance a where a.registration_id = v_pass.registration_id));
end $$;

revoke execute on function private.read_pass(uuid, text), public.issue_goodie_by_qr(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.issue_goodie_by_qr(uuid, text, uuid, uuid) to authenticated;
