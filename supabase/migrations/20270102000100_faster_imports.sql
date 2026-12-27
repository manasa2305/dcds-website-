-- Importing compared each new person with everyone already in the event, and worked out both sides anew every time.
-- 1,200 people took over six seconds, close to the eight after which the database gives up. Now it looks them up.

create index event_registrations_snapshot_key on public.event_registrations
  (event_id, private.identity_key(registration_data ->> 'name', registration_data ->> 'email', null)) where registration_data ? 'name';
-- Whoever writes to the table works out the index too. The server's own role could write here before, and still can.
grant execute on function private.identity_key(text, text, text) to service_role;

-- As before. Only the search for somebody who registered from their own account has changed.
create or replace function private.register(p_event public.events, p_number int, p_input jsonb, out registration_id uuid, out code text, out problem text)
language plpgsql set search_path = '' as $$
declare v_person uuid; v_key text := private.identity_key(p_input ->> 'name', p_input ->> 'email', null);
begin
  if exists (select 1 from public.event_registrations r
             where r.event_id = p_event.id and lower(r.registration_number) = lower(p_input ->> 'registrationNumber')) then
    problem := format('%s is already registered for this event.', p_input ->> 'registrationNumber');
    return;
  end if;

  -- Someone with an account may already have registered themselves in the portal.
  select r.code into code from public.event_registrations r join public.participants p on p.id = r.participant_id
  where r.event_id = p_event.id and p.user_id is not null and r.registration_data ? 'name'
    and private.identity_key(r.registration_data ->> 'name', r.registration_data ->> 'email', null) = v_key;
  if found then
    problem := format('%s is already registered for this event as %s.', p_input ->> 'name', code);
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
  insert into public.event_registrations (event_id, participant_id, registration_number, code, registration_data)
  values (p_event.id, v_person, p_input ->> 'registrationNumber', code, jsonb_strip_nulls(jsonb_build_object('teamName', nullif(btrim(p_input ->> 'teamName'), ''))))
  returning id into registration_id;
end $$;
