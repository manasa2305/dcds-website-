-- Events, registrations and staff. The API has already checked formats; these functions
-- check permission and everything that depends on other records.

/** "Mock CTF Night" gives MCN, "Hackathon" gives HAC. */
create function private.code_prefix(p_name text) returns text
language sql immutable set search_path = '' as $$
  with words as (select w, n from regexp_split_to_table(upper(regexp_replace(p_name, '[^A-Za-z ]', '', 'g')), '\s+') with ordinality as t (w, n) where w <> '')
  select case
    when count(*) >= 2 then left(string_agg(left(w, 1), '' order by n), 4)
    when count(*) = 1 and length(min(w)) >= 2 then left(min(w), 3)
    else 'EVT' end
  from words
$$;

create function public.create_event(p_input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_me uuid := private.require_admin();
begin
  insert into public.events (name, description, event_date, start_time, end_time, venue, capacity, status, code_prefix, created_by)
  values (p_input ->> 'name', coalesce(p_input ->> 'description', ''), (p_input ->> 'date')::date,
          (p_input ->> 'startTime')::time, (p_input ->> 'endTime')::time, p_input ->> 'venue',
          (p_input ->> 'capacity')::int, p_input ->> 'status', private.code_prefix(p_input ->> 'name'), v_me)
  returning id into v_id;
  perform private.log(v_id, 'EVENT_CREATED', 'event', v_id, jsonb_build_object('name', p_input ->> 'name'));
  return v_id;
end $$;

/** Changes only the fields that were sent. */
create function public.update_event(p_event_id uuid, p_input jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old public.events; v_new public.events;
begin
  perform private.require_admin();
  select * into v_old from public.events where id = p_event_id for no key update;
  if not found then perform private.fail('NOT_FOUND', 'This event doesn''t exist.'); end if;
  v_new := v_old;
  v_new.name := coalesce(p_input ->> 'name', v_old.name);
  v_new.description := coalesce(p_input ->> 'description', v_old.description);
  v_new.event_date := coalesce((p_input ->> 'date')::date, v_old.event_date);
  v_new.start_time := coalesce((p_input ->> 'startTime')::time, v_old.start_time);
  v_new.end_time := coalesce((p_input ->> 'endTime')::time, v_old.end_time);
  v_new.venue := coalesce(p_input ->> 'venue', v_old.venue);
  v_new.capacity := coalesce((p_input ->> 'capacity')::int, v_old.capacity);
  v_new.status := coalesce(p_input ->> 'status', v_old.status);
  if v_new.end_time <= v_new.start_time then perform private.fail('VALIDATION_ERROR', 'The end must be after the start.'); end if;
  if v_new is not distinct from v_old then return; end if;

  update public.events set name = v_new.name, description = v_new.description, event_date = v_new.event_date,
    start_time = v_new.start_time, end_time = v_new.end_time, venue = v_new.venue, capacity = v_new.capacity, status = v_new.status
  where id = p_event_id;
  perform private.log(p_event_id, 'EVENT_UPDATED', 'event', p_event_id, jsonb_build_object('name', v_new.name, 'changes',
    (select jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value))
     from jsonb_each(to_jsonb(v_new)) n join jsonb_each(to_jsonb(v_old)) o using (key) where n.value is distinct from o.value)));
end $$;

-- Registrations ----------------------------------------------------------------------

/**
 * Adds one person to an event the caller has already locked. A problem is returned, not
 * raised, so an import can carry on with the next row.
 */
create function private.register(p_event public.events, p_number int, p_input jsonb, out registration_id uuid, out code text, out problem text)
language plpgsql set search_path = '' as $$
declare v_person uuid;
begin
  if exists (select 1 from public.event_registrations r
             where r.event_id = p_event.id and lower(r.registration_number) = lower(p_input ->> 'registrationNumber')) then
    problem := format('%s is already registered for this event.', p_input ->> 'registrationNumber');
    return;
  end if;

  insert into public.participants (full_name, email, phone, college, department, year)
  values (p_input ->> 'name', p_input ->> 'email', p_input ->> 'phone', p_input ->> 'college', p_input ->> 'department', p_input ->> 'year')
  on conflict (identity_key) do nothing returning id into v_person;

  if v_person is null then -- Someone we know from another event, or from this one.
    select p.id into v_person from public.participants p
    where p.identity_key = private.identity_key(p_input ->> 'name', p_input ->> 'email', p_input ->> 'phone') for update;
    select r.code into code from public.event_registrations r where r.event_id = p_event.id and r.participant_id = v_person;
    if found then
      problem := format('%s is already registered for this event as %s.', p_input ->> 'name', code);
      return;
    end if;
    update public.participants p set
      phone = coalesce(p_input ->> 'phone', p.phone), college = coalesce(p_input ->> 'college', p.college),
      department = coalesce(p_input ->> 'department', p.department), year = coalesce(p_input ->> 'year', p.year)
    where p.id = v_person;
  end if;

  code := p_event.code_prefix || '-' || case when p_number < 1000 then lpad(p_number::text, 3, '0') else p_number::text end;
  insert into public.event_registrations (event_id, participant_id, registration_number, code)
  values (p_event.id, v_person, p_input ->> 'registrationNumber', code) returning id into registration_id;
end $$;

/** Locks the event, so capacity and codes stay right when two admins add people at once. */
create function private.lock_event(p_event_id uuid) returns public.events
language plpgsql set search_path = '' as $$
declare v public.events;
begin
  select * into v from public.events where id = p_event_id for no key update;
  if not found then perform private.fail('NOT_FOUND', 'This event doesn''t exist.'); end if;
  return v;
end $$;

create function private.places_left(p_event public.events) returns int
language sql stable set search_path = '' as $$
  select p_event.capacity - count(*)::int from public.event_registrations where event_id = p_event.id and registration_status = 'CONFIRMED'
$$;

create function public.register_participant(p_event_id uuid, p_input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_event public.events; v record;
begin
  perform private.require_admin();
  v_event := private.lock_event(p_event_id);
  if private.places_left(v_event) <= 0 then
    perform private.fail('LIMIT_REACHED', format('The event is full (%s places).', v_event.capacity));
  end if;
  select * into v from private.register(v_event, v_event.last_code_number + 1, p_input);
  if v.problem is not null then perform private.fail('DUPLICATE', v.problem); end if;
  update public.events set last_code_number = last_code_number + 1 where id = p_event_id;
  perform private.log(p_event_id, 'PARTICIPANT_ADDED', 'event_registration', v.registration_id,
    jsonb_build_object('name', p_input ->> 'name', 'code', v.code));
  return v.registration_id;
end $$;

/**
 * Adds a list in one transaction. Rows that can't be added are reported by their "row"
 * number and don't stop the others; an unexpected error undoes the whole import.
 */
create function public.import_participants(p_event_id uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_event public.events; v record; v_row jsonb; v_places int; v_number int; v_imported int := 0; v_skipped jsonb[] := '{}';
begin
  perform private.require_admin();
  v_event := private.lock_event(p_event_id);
  v_places := private.places_left(v_event);
  v_number := v_event.last_code_number;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    if v_places <= 0 then
      v_skipped := v_skipped || jsonb_build_object('row', v_row -> 'row', 'code', 'LIMIT_REACHED', 'registrationNumber', v_row ->> 'registrationNumber',
        'reason', format('The event is full (%s places).', v_event.capacity));
      continue;
    end if;
    select * into v from private.register(v_event, v_number + 1, v_row);
    if v.problem is not null then
      v_skipped := v_skipped || jsonb_build_object('row', v_row -> 'row', 'code', 'DUPLICATE', 'registrationNumber', v_row ->> 'registrationNumber', 'reason', v.problem);
    else
      v_imported := v_imported + 1; v_number := v_number + 1; v_places := v_places - 1;
    end if;
  end loop;
  update public.events set last_code_number = v_number where id = p_event_id;
  perform private.log(p_event_id, 'PARTICIPANTS_IMPORTED', 'event', p_event_id,
    jsonb_build_object('imported', v_imported, 'skipped', cardinality(v_skipped)));
  return jsonb_build_object('imported', v_imported, 'skipped', to_jsonb(v_skipped));
end $$;

create function private.lock_registration(p_event_id uuid, p_registration_id uuid) returns public.event_registrations
language plpgsql set search_path = '' as $$
declare v public.event_registrations;
begin
  select * into v from public.event_registrations where id = p_registration_id and event_id = p_event_id for update;
  if not found then perform private.fail('NOT_FOUND', 'This participant is no longer in the event.'); end if;
  return v;
end $$;

/** What stops a registration being cancelled or removed: the record of what really happened. */
create function private.require_no_history(p_registration_id uuid, p_name text) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.goodie_issues where registration_id = p_registration_id) then
    perform private.fail('VALIDATION_ERROR', format('%s has received goodies, so the record is kept to match the stock count.', p_name));
  elsif exists (select 1 from public.attendance where registration_id = p_registration_id) then
    perform private.fail('VALIDATION_ERROR', format('%s has checked in, so the record is kept.', p_name));
  end if;
end $$;

/**
 * Changes only the fields that were sent; an explicit null clears an optional one.
 * Personal details belong to the person, so they change in every event they registered for.
 */
create function public.update_registration(p_event_id uuid, p_registration_id uuid, p_input jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event public.events; v_reg public.event_registrations; v_old public.participants; v_new public.participants; v_other uuid; v_status text;
begin
  perform private.require_admin();
  v_event := private.lock_event(p_event_id);
  v_reg := private.lock_registration(p_event_id, p_registration_id);
  select * into v_old from public.participants where id = v_reg.participant_id for update;
  v_new := v_old;
  if p_input ? 'name' then v_new.full_name := p_input ->> 'name'; end if;
  if p_input ? 'email' then v_new.email := p_input ->> 'email'; end if;
  if p_input ? 'phone' then v_new.phone := p_input ->> 'phone'; end if;
  if p_input ? 'college' then v_new.college := p_input ->> 'college'; end if;
  if p_input ? 'department' then v_new.department := p_input ->> 'department'; end if;
  if p_input ? 'year' then v_new.year := p_input ->> 'year'; end if;

  if p_input ? 'registrationNumber' and p_input ->> 'registrationNumber' <> v_reg.registration_number then
    if exists (select 1 from public.event_registrations where event_id = p_event_id and id <> p_registration_id
               and lower(registration_number) = lower(p_input ->> 'registrationNumber')) then
      perform private.fail('DUPLICATE', format('%s is already registered for this event.', p_input ->> 'registrationNumber'));
    end if;
    update public.event_registrations set registration_number = p_input ->> 'registrationNumber' where id = p_registration_id;
  end if;

  v_status := coalesce(p_input ->> 'registrationStatus', v_reg.registration_status);
  if v_status <> v_reg.registration_status then
    if v_status = 'CANCELLED' then perform private.require_no_history(p_registration_id, v_old.full_name);
    elsif private.places_left(v_event) <= 0 then
      perform private.fail('LIMIT_REACHED', format('The event is full (%s places).', v_event.capacity));
    end if;
    update public.event_registrations set registration_status = v_status where id = p_registration_id;
  end if;

  -- The corrected details may turn out to be someone already known from another event.
  select id into v_other from public.participants
  where identity_key = private.identity_key(v_new.full_name, v_new.email, v_new.phone) and id <> v_old.id for update;
  if v_other is not null then
    if exists (select 1 from public.event_registrations where event_id = p_event_id and participant_id = v_other) then
      perform private.fail('DUPLICATE', format('%s is already registered for this event.', v_new.full_name));
    end if;
    update public.event_registrations set participant_id = v_other where id = p_registration_id;
    delete from public.participants p where p.id = v_old.id and not exists (select 1 from public.event_registrations r where r.participant_id = p.id);
  end if;
  update public.participants set full_name = v_new.full_name, email = v_new.email, phone = v_new.phone,
    college = v_new.college, department = v_new.department, year = v_new.year
  where id = coalesce(v_other, v_old.id);

  perform private.log(p_event_id, 'PARTICIPANT_UPDATED', 'event_registration', p_registration_id,
    jsonb_build_object('name', v_new.full_name, 'code', v_reg.code, 'fields', (select jsonb_agg(k) from jsonb_object_keys(p_input) k)));
end $$;

/** Only for someone who never turned up. The person goes too when no other event has them. */
create function public.remove_registration(p_event_id uuid, p_registration_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_reg public.event_registrations; v_name text;
begin
  perform private.require_admin();
  v_reg := private.lock_registration(p_event_id, p_registration_id);
  select full_name into v_name from public.participants where id = v_reg.participant_id;
  perform private.require_no_history(p_registration_id, v_name);
  delete from public.event_registrations where id = p_registration_id;
  delete from public.participants p where p.id = v_reg.participant_id and not exists (select 1 from public.event_registrations r where r.participant_id = p.id);
  perform private.log(p_event_id, 'PARTICIPANT_REMOVED', 'event_registration', p_registration_id, jsonb_build_object('name', v_name, 'code', v_reg.code));
end $$;

-- Staff ------------------------------------------------------------------------------

/** Sets someone's name, role and complete list of events. Admins can open every event, so they have no list. */
create function public.set_staff(p_user_id uuid, p_name text, p_role text, p_event_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_admin(); v_old public.profiles; v_events uuid[] := case when p_role = 'ADMIN' then '{}' else p_event_ids end; v_event uuid;
begin
  -- One change at a time, so two admins can't remove each other and leave none.
  perform pg_advisory_xact_lock(hashtext('eventops.set_staff'));
  perform private.require_admin();
  select * into v_old from public.profiles where id = p_user_id for update;
  if not found then perform private.fail('NOT_FOUND', 'This person no longer has an account.'); end if;
  if p_user_id = v_me and p_role <> 'ADMIN' then perform private.fail('VALIDATION_ERROR', 'You can''t remove your own admin access.'); end if;
  if exists (select 1 from unnest(v_events) e where not exists (select 1 from public.events where id = e)) then
    perform private.fail('VALIDATION_ERROR', 'One of these events no longer exists.');
  end if;

  update public.profiles set full_name = p_name, role = p_role where id = p_user_id and (full_name, role) is distinct from (p_name, p_role);
  if v_old.role <> p_role then
    perform private.log(null, 'ROLE_CHANGED', 'profile', p_user_id, jsonb_build_object('name', p_name, 'from', v_old.role, 'to', p_role));
  end if;
  for v_event in delete from public.event_staff where staff_user_id = p_user_id and event_id <> all (v_events) returning event_id loop
    perform private.log(v_event, 'STAFF_REMOVED', 'event_staff', p_user_id, jsonb_build_object('name', p_name));
  end loop;
  for v_event in insert into public.event_staff (event_id, staff_user_id, assigned_by) select distinct e, p_user_id, v_me from unnest(v_events) e
                 on conflict do nothing returning event_id loop
    perform private.log(v_event, 'STAFF_ASSIGNED', 'event_staff', p_user_id, jsonb_build_object('name', p_name));
  end loop;
end $$;
