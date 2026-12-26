-- Check-in, by hand or by QR code.

/**
 * The unique registration_id decides who was first when two desks press at once: the
 * second insert waits for the first, then does nothing. The original record is never changed.
 */
create function private.record_check_in(p_event_id uuid, p_registration_id uuid, p_method text, p_by uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare v_status text; v_attendance uuid;
begin
  -- "for share" lets desks work side by side but stops the registration being removed meanwhile.
  select registration_status into v_status from public.event_registrations where id = p_registration_id and event_id = p_event_id for share;
  if not found then perform private.fail('NOT_FOUND', 'This participant is no longer in the event.'); end if;
  if v_status = 'CANCELLED' then perform private.fail('VALIDATION_ERROR', 'This registration was cancelled.'); end if;

  insert into public.attendance (registration_id, event_id, checked_in_by, method)
  values (p_registration_id, p_event_id, p_by, p_method) on conflict (registration_id) do nothing returning id into v_attendance;
  if v_attendance is not null then
    perform private.log(p_event_id, 'CHECKED_IN', 'event_registration', p_registration_id, jsonb_build_object('method', p_method));
  end if;
  return jsonb_build_object('outcome', case when v_attendance is null then 'ALREADY_CHECKED_IN' else 'CHECKED_IN' end,
    'registration', (select to_jsonb(d) from public.registration_details d where d.id = p_registration_id));
end $$;

create function public.check_in(p_event_id uuid, p_registration_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return private.record_check_in(p_event_id, p_registration_id, 'MANUAL', private.require_event(p_event_id));
end $$;

create function public.check_in_by_qr(p_event_id uuid, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_event(p_event_id); v_reg public.event_registrations;
begin
  select * into v_reg from public.event_registrations where qr_token = p_token;
  if not found then return jsonb_build_object('outcome', 'INVALID', 'reason', 'UNKNOWN_CODE'); end if;
  if v_reg.event_id <> p_event_id then return jsonb_build_object('outcome', 'INVALID', 'reason', 'WRONG_EVENT'); end if;
  return private.record_check_in(p_event_id, v_reg.id, 'QR', v_me);
end $$;
