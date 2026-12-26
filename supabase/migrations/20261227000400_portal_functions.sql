-- PARTICIPANT PORTAL, part 4: changes. Every write goes through these.

-- Three functions from the first release, extended for people with accounts and for payments.

create or replace function private.register(p_event public.events, p_number int, p_input jsonb, out registration_id uuid, out code text, out problem text)
language plpgsql set search_path = '' as $$
declare v_person uuid;
begin
  if exists (select 1 from public.event_registrations r
             where r.event_id = p_event.id and lower(r.registration_number) = lower(p_input ->> 'registrationNumber')) then
    problem := format('%s is already registered for this event.', p_input ->> 'registrationNumber');
    return;
  end if;

  -- Someone with an account may already have registered themselves in the portal.
  select r.code into code from public.event_registrations r join public.participants p on p.id = r.participant_id
  where r.event_id = p_event.id and p.user_id is not null
    and private.identity_key(r.registration_data ->> 'name', r.registration_data ->> 'email', null) = private.identity_key(p_input ->> 'name', p_input ->> 'email', null);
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
  insert into public.event_registrations (event_id, participant_id, registration_number, code)
  values (p_event.id, v_person, p_input ->> 'registrationNumber', code) returning id into registration_id;
end $$;

create or replace function public.update_registration(p_event_id uuid, p_registration_id uuid, p_input jsonb) returns void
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
    if v_status = 'CONFIRMED' and v_reg.payment_status in ('PENDING', 'REJECTED') then
      if v_reg.registration_status = 'PENDING' then
        perform private.fail('VALIDATION_ERROR', 'The payment isn''t approved yet. Approve it under Payments and the registration is confirmed with it.');
      end if;
      v_status := 'PENDING'; -- Brought back, but still to be paid for.
    end if;
    if v_status = 'CANCELLED' then perform private.require_no_history(p_registration_id, v_old.full_name);
    elsif private.places_left(v_event) <= 0 then
      perform private.fail('LIMIT_REACHED', format('The event is full (%s places).', v_event.capacity));
    end if;
    update public.event_registrations set registration_status = v_status where id = p_registration_id;
    if v_old.user_id is not null then
      perform private.notify(array[v_old.user_id], p_event_id, 'REGISTRATION', case v_status when 'CANCELLED' then 'Registration cancelled' else 'Registration restored' end,
        format(case v_status when 'CANCELLED' then 'Your registration for %s was cancelled. Contact the organisers if you think that''s a mistake.'
                             when 'PENDING' then 'Your registration for %s is back. It is confirmed once your payment is approved.'
                             else 'Your registration for %s is back, and your place is confirmed.' end, v_event.name), '/portal/my-events/' || p_event_id);
    end if;
  end if;

  -- Someone with an account: the event's own copy is corrected, and their profile stays theirs.
  if v_reg.registration_data ? 'name' then
    update public.event_registrations set registration_data = registration_data
      || (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(p_input) where key in ('name', 'email', 'phone', 'college', 'department', 'year'))
    where id = p_registration_id;
    perform private.log(p_event_id, 'PARTICIPANT_UPDATED', 'event_registration', p_registration_id,
      jsonb_build_object('name', coalesce(p_input ->> 'name', v_reg.registration_data ->> 'name'), 'code', v_reg.code, 'fields', (select jsonb_agg(k) from jsonb_object_keys(p_input) k)));
    return;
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

create or replace function public.remove_registration(p_event_id uuid, p_registration_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_reg public.event_registrations; v_name text;
begin
  perform private.require_admin();
  v_reg := private.lock_registration(p_event_id, p_registration_id);
  select full_name into v_name from public.participants where id = v_reg.participant_id;
  perform private.require_no_history(p_registration_id, v_name);
  if exists (select 1 from public.payment_submissions where registration_id = p_registration_id) then
    perform private.fail('VALIDATION_ERROR', format('%s has sent a payment receipt, so the record is kept. Cancel the registration instead.', v_name));
  end if;
  delete from public.event_registrations where id = p_registration_id;
  delete from public.participants p where p.id = v_reg.participant_id and p.user_id is null and not exists (select 1 from public.event_registrations r where r.participant_id = p.id);
  perform private.log(p_event_id, 'PARTICIPANT_REMOVED', 'event_registration', p_registration_id, jsonb_build_object('name', v_name, 'code', v_reg.code));
end $$;

-- Notifications ----------------------------------------------------------------------

create function private.notify(p_user_ids uuid[], p_event_id uuid, p_type text, p_title text, p_message text, p_url text) returns void
language sql set search_path = '' as $$
  insert into public.notifications (recipient_user_id, event_id, type, title, message, related_url)
  select u, p_event_id, p_type, p_title, p_message, p_url from unnest(p_user_ids) u
$$;

/** Everyone with an account who is registered for the event. */
create function private.audience(p_event_id uuid) returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct p.user_id), '{}') from public.event_registrations r
  join public.participants p on p.id = r.participant_id join public.profiles u on u.id = p.user_id and u.role = 'PARTICIPANT'
  where r.event_id = p_event_id and r.registration_status <> 'CANCELLED'
$$;

/** One unread message per event is enough while an organiser is still editing. */
create function private.notify_schedule_change(p_event_id uuid, p_message text, p_url text) returns void
language sql set search_path = '' as $$
  select private.notify(array(select u from unnest(private.audience(p_event_id)) u where not exists (
      select 1 from public.notifications n where n.recipient_user_id = u and n.event_id = p_event_id and n.type = 'SCHEDULE' and not n.is_read and n.message = p_message)),
    p_event_id, 'SCHEDULE', 'Schedule changed', p_message, p_url)
$$;

create function private.on_event_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> old.status and new.status in ('COMPLETED', 'CANCELLED') then
    perform private.notify(private.audience(new.id), new.id, 'EVENT_STATUS', case new.status when 'CANCELLED' then 'Event cancelled' else 'Event completed' end,
      format(case new.status when 'CANCELLED' then '%s has been cancelled.' else '%s has finished. Thank you for taking part.' end, new.name), '/portal/my-events/' || new.id);
  end if;
  if (new.event_date, new.start_time, new.end_time, new.venue) is distinct from (old.event_date, old.start_time, old.end_time, old.venue) then
    perform private.notify_schedule_change(new.id, format('The date, time or venue of %s has changed.', new.name), '/portal/my-events/' || new.id);
  end if;
  return new;
end $$;
create trigger tell_participants after update on public.events for each row execute function private.on_event_changed();

/**
 * Sends the notifications of announcements that have come due. Called when one is published
 * and when a participant looks, so a scheduled one needs no timer.
 */
create function public.deliver_announcements() returns void
language plpgsql security definer set search_path = '' as $$
declare v public.announcements;
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  for v in select * from public.announcements where status = 'PUBLISHED' and published_at <= now() and notified_at is null and visibility <> 'INTERNAL' for update skip locked loop
    perform private.notify(case when v.visibility = 'PUBLIC' then array(select id from public.profiles where role = 'PARTICIPANT') else private.audience(v.event_id) end,
      v.event_id, 'ANNOUNCEMENT', v.title, left(v.content, 160) || case when length(v.content) > 160 then '...' else '' end, '/portal/announcements/' || v.id);
    update public.announcements set notified_at = now() where id = v.id;
  end loop;
end $$;

/** One notification, or all of them. */
create function public.mark_notifications_read(p_id uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  update public.notifications set is_read = true where recipient_user_id = private.require_participant() and (p_id is null or id = p_id);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create function private.mark_announcement_read(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.announcement_reads (announcement_id, user_id) values (p_id, private.require_participant()) on conflict do nothing;
  update public.notifications set is_read = true where recipient_user_id = auth.uid() and related_url = '/portal/announcements/' || p_id;
end $$;
/** Runs as the caller, so the policies decide whether the announcement is there to be read. */
create function public.read_announcement(p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.announcements where id = p_id) then perform private.fail('NOT_FOUND', 'This announcement isn''t available.'); end if;
  perform private.mark_announcement_read(p_id);
end $$;

-- The participant's own details --------------------------------------------------------

create function public.portal_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.participants := private.my_participant(); v_profile public.profiles;
begin
  select * into v_profile from public.profiles where id = v.user_id;
  return jsonb_build_object('id', v.user_id, 'name', v_profile.full_name, 'email', v_profile.email, 'phone', coalesce(v.phone, ''), 'college', coalesce(v.college, ''),
    'department', coalesce(v.department, ''), 'year', coalesce(v.year, ''), 'studentNumber', coalesce(v.student_number, ''),
    'emailConfirmed', private.email_is_proven(v.user_id), 'createdAt', v_profile.created_at);
end $$;

/** Changes the fields that were sent. Registrations keep the details they were made with. */
create function public.update_my_profile(p_input jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.participants := private.my_participant();
begin
  if p_input ? 'name' then v.full_name := private.clean(p_input ->> 'name', 'your name', 120, true); end if;
  if p_input ? 'phone' then v.phone := private.clean(p_input ->> 'phone', 'a phone number', 16, true); end if;
  if p_input ? 'college' then v.college := private.clean(p_input ->> 'college', 'your college', 120, true); end if;
  if p_input ? 'department' then v.department := private.clean(p_input ->> 'department', 'your department', 120, true); end if;
  if p_input ? 'year' then v.year := private.clean(p_input ->> 'year', 'your year', 20, true); end if;
  if p_input ? 'studentNumber' then v.student_number := private.clean(p_input ->> 'studentNumber', 'your student number', 40); end if;
  update public.participants set full_name = v.full_name, phone = v.phone, college = v.college, department = v.department, year = v.year, student_number = v.student_number where id = v.id;
  update public.profiles set full_name = v.full_name where id = v.user_id and full_name <> v.full_name;
end $$;

-- Registering --------------------------------------------------------------------------

/** Checks the answers to an event's own questions. They are stored with the question's wording, which may change later. */
create function private.check_answers(p_fields jsonb, p_answers jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare f jsonb; v text; v_label text; v_all jsonb := '[]';
begin
  for f in select value from jsonb_array_elements(p_fields) loop
    v_label := f ->> 'label';
    v := nullif(btrim(p_answers ->> (f ->> 'key')), '');
    if f ->> 'type' = 'CHECKBOX' then v := case when v = 'true' then 'Yes' when (f ->> 'required')::boolean then null else 'No' end; end if;
    if v is null then
      if (f ->> 'required')::boolean then perform private.fail('VALIDATION_ERROR', format('Answer "%s".', v_label)); end if;
      continue;
    end if;
    if length(v) > (case f ->> 'type' when 'LONG_TEXT' then 2000 else 300 end)
       or (f ->> 'type' = 'NUMBER' and v !~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$')
       or (f ->> 'type' = 'URL' and v !~* '^https?://')
       or (f ->> 'type' = 'SELECT' and not coalesce(f -> 'options' ? v, false)) then
      perform private.fail('VALIDATION_ERROR', format('The answer to "%s" isn''t valid.', v_label));
    end if;
    v_all := v_all || jsonb_build_object('key', f ->> 'key', 'label', v_label, 'value', v);
  end loop;
  return v_all;
end $$;

/** Registers the caller. Nothing about price, status, number or pass is taken from what they sent. */
create function public.register_for_event(p_event_id uuid, p_input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.require_participant(); v_event public.events; v_set public.event_portal_settings; v_person public.participants; v_old public.event_registrations;
  v_state text; v_data jsonb; v_members jsonb := '[]'; m jsonb; v_paid boolean; v_code text; v_number text; v_id uuid;
begin
  select * into v_set from public.event_portal_settings where event_id = p_event_id;
  if not found or not v_set.is_published or not exists (select 1 from public.events where id = p_event_id and status <> 'DRAFT') then
    perform private.fail('NOT_FOUND', 'This event isn''t available.');
  end if;
  v_event := private.lock_event(p_event_id);
  v_person := private.my_participant();

  select * into v_old from public.event_registrations where event_id = p_event_id and participant_id = v_person.id;
  if found then
    perform private.fail('DUPLICATE', case when v_old.registration_status = 'CANCELLED' then 'Your registration for this event was cancelled. Contact the organisers to have it restored.'
      else format('You''re already registered for this event as %s.', v_old.registration_number) end);
  end if;
  v_state := private.registration_state(p_event_id);
  if v_state = 'FULL' then perform private.fail('LIMIT_REACHED', 'This event is full.');
  elsif v_state = 'NOT_OPEN' then perform private.fail('VALIDATION_ERROR', 'Registration hasn''t opened yet.');
  elsif v_state <> 'OPEN' then perform private.fail('VALIDATION_ERROR', 'Registration for this event is closed.');
  end if;

  v_person.full_name := private.clean(p_input ->> 'name', 'your name', 120, true);
  v_person.phone := private.clean(p_input ->> 'phone', 'a phone number', 16, true);
  v_person.college := private.clean(p_input ->> 'college', 'your college', 120, true);
  v_person.department := private.clean(p_input ->> 'department', 'your department', 120, true);
  v_person.year := private.clean(p_input ->> 'year', 'your year', 20, true);
  v_person.student_number := private.clean(p_input ->> 'studentNumber', 'your student number', 40, v_set.require_student_number);
  v_data := private.snapshot(v_person);

  if v_set.team_max > 1 then
    if jsonb_typeof(p_input -> 'teamMembers') = 'array' then
      for m in select value from jsonb_array_elements(p_input -> 'teamMembers') loop
        v_members := v_members || jsonb_build_object('name', private.clean(m ->> 'name', 'every team member''s name', 120, true), 'email', private.clean(m ->> 'email', 'the email', 200));
      end loop;
    end if;
    if jsonb_array_length(v_members) + 1 not between v_set.team_min and v_set.team_max then
      perform private.fail('VALIDATION_ERROR', case when v_set.team_min = v_set.team_max then format('A team has %s people, including you.', v_set.team_max)
        else format('A team has %s to %s people, including you.', v_set.team_min, v_set.team_max) end);
    end if;
    v_data := v_data || jsonb_build_object('teamName', private.clean(p_input ->> 'teamName', 'a team name', 80, v_set.team_min > 1 or jsonb_array_length(v_members) > 0), 'teamMembers', v_members);
  end if;
  v_data := v_data || jsonb_build_object('answers', private.check_answers(v_set.registration_fields, coalesce(p_input -> 'answers', '{}')));

  v_paid := v_set.registration_fee > 0;
  v_code := v_event.code_prefix || '-' || case when v_event.last_code_number < 999 then lpad((v_event.last_code_number + 1)::text, 3, '0') else (v_event.last_code_number + 1)::text end;
  v_number := v_code;
  -- An organiser could have typed the same thing as somebody's registration number.
  if exists (select 1 from public.event_registrations where event_id = p_event_id and lower(registration_number) = lower(v_number)) then v_number := v_code || '-P'; end if;

  insert into public.event_registrations (event_id, participant_id, registration_number, code, registration_status, payment_status, amount_due, registration_source, registration_data, submitted_at, approved_at)
  values (p_event_id, v_person.id, v_number, v_code, case when v_paid then 'PENDING' else 'CONFIRMED' end, case when v_paid then 'PENDING' else 'NOT_REQUIRED' end,
          v_set.registration_fee, 'PORTAL', v_data, now(), case when not v_paid then now() end) returning id into v_id;
  update public.events set last_code_number = last_code_number + 1 where id = p_event_id;
  update public.participants set phone = v_person.phone, college = v_person.college, department = v_person.department, year = v_person.year,
    student_number = coalesce(v_person.student_number, student_number) where id = v_person.id;
  perform private.log(p_event_id, 'PORTAL_REGISTERED', 'event_registration', v_id, jsonb_build_object('name', v_person.full_name, 'code', v_code));
  if v_paid then
    perform private.notify(array[v_me], p_event_id, 'REGISTRATION', 'Registration submitted', format('You''re registered for %s as %s. Send your payment receipt to confirm your place.', v_event.name, v_number),
      '/portal/events/' || p_event_id || '/payment');
  else
    perform private.notify(array[v_me], p_event_id, 'REGISTRATION', 'Registration confirmed', format('You have a place at %s. Your registration number is %s.', v_event.name, v_number), '/portal/my-events/' || p_event_id);
  end if;
  return v_id;
end $$;

-- Payments -----------------------------------------------------------------------------

/**
 * Records a receipt that the server has checked and stored. The file must be in the caller's
 * own folder, where only the server can put one, so calling this directly gains nothing.
 */
create function public.submit_payment(p_event_id uuid, p_path text, p_file_name text, p_reference text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_participant(); v_reg public.event_registrations; v_file record; v_id uuid; v_deadline timestamptz; v_name text;
begin
  select r.* into v_reg from public.event_registrations r join public.participants p on p.id = r.participant_id
  where r.event_id = p_event_id and p.user_id = v_me for update of r;
  if not found then perform private.fail('NOT_FOUND', 'You aren''t registered for this event.'); end if;
  if v_reg.registration_status = 'CANCELLED' then perform private.fail('VALIDATION_ERROR', 'This registration was cancelled.'); end if;
  if v_reg.payment_status = 'NOT_REQUIRED' then perform private.fail('VALIDATION_ERROR', 'There is nothing to pay for this registration.'); end if;
  if v_reg.payment_status = 'APPROVED' then perform private.fail('VALIDATION_ERROR', 'Your payment is already approved.'); end if;
  select payment_deadline into v_deadline from public.event_portal_settings where event_id = p_event_id;
  if v_deadline <= now() and not exists (select 1 from public.payment_submissions where registration_id = v_reg.id) then
    perform private.fail('VALIDATION_ERROR', 'The payment deadline has passed. Contact the organisers.');
  end if;
  if (select count(*) from public.payment_submissions where registration_id = v_reg.id) >= 10 then
    perform private.fail('LIMIT_REACHED', 'You have sent 10 receipts for this registration. Contact the organisers.');
  end if;
  select metadata ->> 'mimetype' as type, (metadata ->> 'size')::int as size into v_file from storage.objects
  where bucket_id = 'payment-receipts' and name = p_path and starts_with(name, v_me || '/' || v_reg.id || '/');
  if not found then perform private.fail('VALIDATION_ERROR', 'The receipt wasn''t stored. Upload it again.'); end if;

  update public.payment_submissions set status = 'SUPERSEDED' where registration_id = v_reg.id and status = 'PENDING';
  insert into public.payment_submissions (registration_id, amount, payment_reference, receipt_storage_path, receipt_name, receipt_type, receipt_size)
  values (v_reg.id, v_reg.amount_due, private.clean(p_reference, 'the reference', 80), p_path, left(coalesce(nullif(btrim(p_file_name), ''), 'receipt'), 120), v_file.type, v_file.size)
  returning id into v_id;
  update public.event_registrations set payment_status = 'PENDING' where id = v_reg.id;
  select name into v_name from public.events where id = p_event_id;
  perform private.log(p_event_id, 'PAYMENT_SUBMITTED', 'payment_submission', v_id, jsonb_build_object('code', v_reg.code));
  perform private.notify(array[v_me], p_event_id, 'PAYMENT', 'Receipt received', format('Your receipt for %s is waiting to be checked by the organisers.', v_name), '/portal/events/' || p_event_id || '/payment');
  return v_id;
end $$;

create function public.review_payment(p_payment_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_admin(); v public.payment_submissions; v_reg public.event_registrations; v_user uuid; v_event text; v_reason text;
begin
  if not p_approve then v_reason := private.clean(p_reason, 'a reason, so the participant knows what to fix', 500, true); end if;
  -- The registration first, in the same order as submit_payment.
  select r.* into v_reg from public.event_registrations r join public.payment_submissions s on s.registration_id = r.id where s.id = p_payment_id for update of r;
  if not found then perform private.fail('NOT_FOUND', 'This payment doesn''t exist.'); end if;
  select * into v from public.payment_submissions where id = p_payment_id for update;
  if v.status = 'SUPERSEDED' then perform private.fail('DUPLICATE', 'The participant has replaced this receipt. Open the new one.'); end if;
  if v.status <> 'PENDING' then perform private.fail('DUPLICATE', 'This payment has already been ' || lower(v.status) || '.'); end if;
  if v_reg.registration_status = 'CANCELLED' then perform private.fail('VALIDATION_ERROR', 'This registration was cancelled.'); end if;

  update public.payment_submissions set status = case when p_approve then 'APPROVED' else 'REJECTED' end, rejection_reason = v_reason, reviewed_by = v_me, reviewed_at = clock_timestamp()
  where id = p_payment_id;
  if p_approve then update public.event_registrations set payment_status = 'APPROVED', registration_status = 'CONFIRMED', approved_at = now() where id = v_reg.id;
  else update public.event_registrations set payment_status = 'REJECTED' where id = v_reg.id;
  end if;
  perform private.log(v_reg.event_id, case when p_approve then 'PAYMENT_APPROVED' else 'PAYMENT_REJECTED' end, 'payment_submission', p_payment_id, jsonb_build_object('code', v_reg.code, 'reason', v_reason));

  select p.user_id into v_user from public.participants p where p.id = v_reg.participant_id;
  if v_user is null then return; end if;
  select name into v_event from public.events where id = v_reg.event_id;
  if p_approve then
    perform private.notify(array[v_user], v_reg.event_id, 'PAYMENT', 'Payment approved', format('Your payment for %s has been approved.', v_event), '/portal/events/' || v_reg.event_id || '/payment');
    perform private.notify(array[v_user], v_reg.event_id, 'REGISTRATION', 'Registration confirmed', format('You have a place at %s. Your pass is ready.', v_event), '/portal/my-events/' || v_reg.event_id);
  else
    perform private.notify(array[v_user], v_reg.event_id, 'PAYMENT', 'Payment not approved', format('Your receipt for %s wasn''t accepted: %s Send a new one.', v_event, rtrim(v_reason, '. ') || '.'),
      '/portal/events/' || v_reg.event_id || '/payment');
  end if;
end $$;

-- What organisers publish -----------------------------------------------------------------

/** The columns of p_input that may be written, as a list for "insert" and "update". */
create function private.columns_of(p_input jsonb, p_allowed text[]) returns text
language plpgsql set search_path = '' as $$
declare v text;
begin
  select string_agg(format('%I', k), ', ' order by k) into v from jsonb_object_keys(p_input) k where k = any (p_allowed);
  if v is null then perform private.fail('VALIDATION_ERROR', 'There is nothing to save.'); end if;
  return v;
end $$;

create function public.save_portal_settings(p_event_id uuid, p_input jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old text; v_new text; v_cols text; v_name text;
begin
  perform private.require_admin();
  perform private.require_event(p_event_id);
  v_cols := private.columns_of(p_input, array['is_published', 'portal_status', 'end_date', 'banner_url', 'objectives', 'eligibility', 'event_format', 'organising_team', 'links',
    'registration_opens_at', 'registration_closes_at', 'registration_fee', 'payment_method', 'payment_upi_id', 'payment_instructions', 'payment_deadline', 'require_student_number',
    'team_min', 'team_max', 'registration_fields']);
  insert into public.event_portal_settings (event_id) values (p_event_id) on conflict do nothing;
  select portal_status into v_old from public.event_portal_settings where event_id = p_event_id for update;
  execute format('update public.event_portal_settings t set (%1$s) = (select %1$s from jsonb_populate_record(null::public.event_portal_settings, $1)) where event_id = $2', v_cols) using p_input, p_event_id;
  select portal_status into v_new from public.event_portal_settings where event_id = p_event_id;
  perform private.log(p_event_id, 'PORTAL_SETTINGS_CHANGED', 'event', p_event_id, jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(p_input) k)));
  if v_new <> v_old then
    select name into v_name from public.events where id = p_event_id;
    perform private.notify(private.audience(p_event_id), p_event_id, 'EVENT_STATUS', 'Event status changed', format('%s is now: %s.', v_name, lower(replace(v_new, '_', ' '))), '/portal/my-events/' || p_event_id);
  end if;
end $$;

create function private.content_table(p_kind text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_kind not in ('milestones', 'schedule', 'resources', 'rules') then perform private.fail('NOT_FOUND', 'There is nothing of this kind.'); end if;
  return 'event_' || p_kind;
end $$;

/** Adds an item, or changes the fields sent of the one given. */
create function public.save_event_content(p_event_id uuid, p_kind text, p_id uuid, p_input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_table text := private.content_table(p_kind); v_cols text; v_id uuid; v_old jsonb; v_new jsonb; v_name text;
begin
  perform private.require_admin();
  perform private.require_event(p_event_id);
  v_cols := private.columns_of(p_input, case p_kind
    when 'milestones' then array['title', 'description', 'milestone_type', 'start_at', 'end_at', 'status', 'is_published']
    when 'schedule' then array['title', 'description', 'start_at', 'end_at', 'venue', 'category', 'notes', 'is_published']
    when 'resources' then array['title', 'description', 'resource_type', 'resource_url', 'visibility', 'is_published']
    else array['title', 'content', 'is_published'] end);
  if p_id is null then
    execute format('insert into public.%1$I (event_id, display_order, %2$s) select $2, (select coalesce(max(display_order), 0) + 1 from public.%1$I where event_id = $2), %2$s
      from jsonb_populate_record(null::public.%1$I, $1) returning id, to_jsonb(%1$I)', v_table, v_cols) into v_id, v_new using p_input, p_event_id;
  else
    execute format('select to_jsonb(t) from public.%I t where id = $1 and event_id = $2 for update', v_table) into v_old using p_id, p_event_id;
    if v_old is null then perform private.fail('NOT_FOUND', 'This has been removed.'); end if;
    execute format('update public.%1$I set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where id = $2 returning id, to_jsonb(%1$I)', v_table, v_cols) into v_id, v_new using p_input, p_id;
    if p_kind = 'rules' and (v_new ->> 'title', v_new ->> 'content') is distinct from (v_old ->> 'title', v_old ->> 'content') then
      update public.event_rules set version = version + 1 where id = v_id;
    end if;
  end if;
  perform private.log(p_event_id, 'CONTENT_SAVED', v_table, v_id, jsonb_build_object('kind', p_kind, 'title', v_new ->> 'title', 'published', v_new -> 'is_published'));
  if p_kind = 'schedule' and v_new is distinct from v_old and ((v_new ->> 'is_published')::boolean or (v_old ->> 'is_published')::boolean) then
    select name into v_name from public.events where id = p_event_id;
    perform private.notify_schedule_change(p_event_id, format('The schedule of %s has been updated.', v_name), '/portal/schedule/' || p_event_id);
  end if;
  return v_id;
end $$;

create function public.delete_event_content(p_event_id uuid, p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_name text;
begin
  perform private.require_admin();
  execute format('delete from public.%1$I where id = $1 and event_id = $2 returning to_jsonb(%1$I)', private.content_table(p_kind)) into v_old using p_id, p_event_id;
  if v_old is null then perform private.fail('NOT_FOUND', 'This has been removed already.'); end if;
  -- The whole record goes into the log, because nothing else will have it.
  perform private.log(p_event_id, 'CONTENT_REMOVED', 'event_' || p_kind, p_id, jsonb_build_object('kind', p_kind, 'title', v_old ->> 'title', 'record', v_old));
  if p_kind = 'schedule' and (v_old ->> 'is_published')::boolean then
    select name into v_name from public.events where id = p_event_id;
    perform private.notify_schedule_change(p_event_id, format('The schedule of %s has been updated.', v_name), '/portal/schedule/' || p_event_id);
  end if;
end $$;

create function public.reorder_event_content(p_event_id uuid, p_kind text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  execute format('update public.%I t set display_order = o.n from unnest($1) with ordinality as o (id, n) where t.id = o.id and t.event_id = $2', private.content_table(p_kind)) using p_ids, p_event_id;
  perform private.log(p_event_id, 'CONTENT_REORDERED', 'event_' || p_kind, null, jsonb_build_object('kind', p_kind));
end $$;

-- Announcements ----------------------------------------------------------------------------

/** Admins, and staff who were given the right for that event. */
create function private.require_announcer(p_event_id uuid, p_visibility text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  if private.is_admin() then return auth.uid(); end if;
  if p_event_id is null or p_event_id not in (select private.my_announcer_event_ids()) then
    perform private.fail('FORBIDDEN', 'You can''t write announcements for this event. Ask an admin.');
  end if;
  if p_visibility = 'PUBLIC' then perform private.fail('FORBIDDEN', 'Only an admin can write to every participant.'); end if;
  return auth.uid();
end $$;

create function private.lock_announcement(p_id uuid) returns public.announcements
language plpgsql set search_path = '' as $$
declare v public.announcements;
begin
  select * into v from public.announcements where id = p_id for update;
  -- The same answer for one that doesn't exist and one that isn't theirs.
  if not found or not (private.is_admin() or coalesce(v.event_id in (select private.my_announcer_event_ids()), false)) then
    perform private.fail('NOT_FOUND', 'This announcement doesn''t exist.');
  end if;
  return v;
end $$;

create function public.save_announcement(p_id uuid, p_input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.announcements; v_id uuid; v_me uuid;
begin
  if p_id is not null then
    v := private.lock_announcement(p_id);
    perform private.require_announcer(v.event_id, v.visibility);
  end if;
  v := jsonb_populate_record(v, (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(p_input) where key in ('event_id', 'title', 'content', 'category', 'priority', 'visibility')));
  v_me := private.require_announcer(v.event_id, v.visibility);
  if v.event_id is null and v.visibility in ('EVENT', 'REGISTERED') then perform private.fail('VALIDATION_ERROR', 'Choose the event this is about.'); end if;
  if p_id is null then
    insert into public.announcements (event_id, title, content, category, priority, visibility, created_by)
    values (v.event_id, v.title, v.content, coalesce(v.category, 'GENERAL'), coalesce(v.priority, 'NORMAL'), coalesce(v.visibility, 'REGISTERED'), v_me) returning id into v_id;
  else
    update public.announcements set event_id = v.event_id, title = v.title, content = v.content, category = v.category, priority = v.priority, visibility = v.visibility where id = p_id;
    v_id := p_id;
  end if;
  perform private.log(v.event_id, case when p_id is null then 'ANNOUNCEMENT_CREATED' else 'ANNOUNCEMENT_EDITED' end, 'announcement', v_id, jsonb_build_object('title', v.title));
  return v_id;
end $$;

/** Now, or at a time to come. */
create function public.publish_announcement(p_id uuid, p_at timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.announcements := private.lock_announcement(p_id);
begin
  perform private.require_announcer(v.event_id, v.visibility);
  if v.status = 'PUBLISHED' and v.published_at <= now() then perform private.fail('DUPLICATE', 'This announcement is already published.'); end if;
  if p_at <= now() then perform private.fail('VALIDATION_ERROR', 'Choose a time in the future.'); end if;
  update public.announcements set status = 'PUBLISHED', published_at = coalesce(p_at, now()) where id = p_id;
  perform private.log(v.event_id, case when p_at is null then 'ANNOUNCEMENT_PUBLISHED' else 'ANNOUNCEMENT_SCHEDULED' end, 'announcement', p_id, jsonb_build_object('title', v.title, 'at', p_at));
  perform public.deliver_announcements();
end $$;

create function public.archive_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.announcements := private.lock_announcement(p_id);
begin
  perform private.require_announcer(v.event_id, v.visibility);
  update public.announcements set status = 'ARCHIVED' where id = p_id;
  perform private.log(v.event_id, 'ANNOUNCEMENT_ARCHIVED', 'announcement', p_id, jsonb_build_object('title', v.title));
end $$;

/** Sets the complete list of events, among those a staff member is assigned to, that they may write announcements for. */
create function public.set_announcer(p_user_id uuid, p_event_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  perform private.require_admin();
  for v in update public.event_staff set can_announce = event_id = any (p_event_ids)
           where staff_user_id = p_user_id and can_announce <> (event_id = any (p_event_ids)) returning event_id, can_announce loop
    perform private.log(v.event_id, 'ANNOUNCER_CHANGED', 'event_staff', p_user_id, jsonb_build_object('allowed', v.can_announce));
  end loop;
end $$;

-- Functions are open to everyone by default. Close the new ones too, then open what is meant to be called.
do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.proowner = current_user::regrole loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function private.is_admin(), private.my_event_ids(), private.person_name(uuid),
  private.is_participant(), private.is_staff(), private.my_announcer_event_ids(), private.my_registered_event_ids(), private.my_confirmed_event_ids(),
  private.my_registration_ids(), private.my_portal_event_ids(), private.registration_state(uuid), private.fail(text, text), private.mark_announcement_read(uuid)
to authenticated, service_role;
grant execute on function
  public.create_event(jsonb), public.update_event(uuid, jsonb),
  public.register_participant(uuid, jsonb), public.import_participants(uuid, jsonb),
  public.update_registration(uuid, uuid, jsonb), public.remove_registration(uuid, uuid),
  public.set_staff(uuid, text, text, uuid[]),
  public.check_in(uuid, uuid), public.check_in_by_qr(uuid, text),
  public.create_goodie(uuid, jsonb), public.update_goodie(uuid, uuid, jsonb), public.adjust_stock(uuid, uuid, int, text),
  public.issue_goodie(uuid, uuid, uuid, int, uuid),
  public.event_stats(uuid), public.overall_stats(),
  public.portal_me(), public.update_my_profile(jsonb), public.register_for_event(uuid, jsonb), public.submit_payment(uuid, text, text, text),
  public.review_payment(uuid, boolean, text), public.deliver_announcements(), public.mark_notifications_read(uuid), public.read_announcement(uuid),
  public.save_portal_settings(uuid, jsonb), public.save_event_content(uuid, text, uuid, jsonb), public.delete_event_content(uuid, text, uuid),
  public.reorder_event_content(uuid, text, uuid[]), public.save_announcement(uuid, jsonb), public.publish_announcement(uuid, timestamptz),
  public.archive_announcement(uuid), public.set_announcer(uuid, uuid[])
to authenticated;
