-- PARTICIPANT PORTAL, part 5: public event pages, accounts handed out by the organisers, and
-- payments for registrations that were imported.
--
-- People register on VIT's own site. Organisers import that list, then give each participant an
-- account (npm run participants:accounts). Nobody makes an account or registers for an event here.

-- Accounts ----------------------------------------------------------------------------

-- Set when organisers hand out a temporary password. Only a real change of the password clears it.
alter table public.profiles add column must_change_password boolean not null default false;

create function private.on_auth_password_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set must_change_password = false where id = new.id and must_change_password;
  return new;
end $$;
create trigger on_auth_password_changed after update of encrypted_password on auth.users for each row
  when (old.encrypted_password is distinct from new.encrypted_password) execute function private.on_auth_password_changed();

/**
 * Whether the caller may use the portal. An account counts only once the organisers have linked it to a
 * participant, so one that somebody made by calling Supabase directly opens nothing.
 */
create function public.portal_access() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when u.id is null or u.role <> 'PARTICIPANT' then 'NOT_PARTICIPANT'
    when not exists (select 1 from public.participants p where p.user_id = u.id) then 'NOT_LINKED'
    when u.must_change_password then 'PASSWORD_CHANGE'
    else 'OK' end
  from (select auth.uid() as me) x left join public.profiles u on u.id = x.me
$$;

-- Every policy and function for participants asks this, so they all follow the rule above.
create or replace function private.is_participant() returns boolean
language sql stable security definer set search_path = '' as $$ select public.portal_access() = 'OK' $$;

create or replace function private.require_participant() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  case public.portal_access()
    when 'OK' then return auth.uid();
    when 'PASSWORD_CHANGE' then perform private.fail('PASSWORD_CHANGE_REQUIRED', 'Choose a password of your own first.');
    when 'NOT_LINKED' then perform private.fail('FORBIDDEN', 'This account isn''t linked to a registration. Ask the organisers.');
    else perform private.fail('FORBIDDEN', 'This is for participant accounts.');
  end case;
end $$;

/** The caller's own record. It is never made or matched here any more: that is provision_participant's work. */
create or replace function private.my_participant() returns public.participants
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_participant(); v public.participants;
begin
  select * into v from public.participants where user_id = v_me;
  return v;
end $$;

/**
 * Gives a participant that organisers imported their account. For the service role only.
 * The link is what decides whose registrations, receipts and passes someone sees.
 */
create function public.provision_participant(p_participant_id uuid, p_user_id uuid, p_temporary boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.participants; v_own public.participants; v_user public.profiles;
begin
  select * into v from public.participants where id = p_participant_id for update;
  if not found then perform private.fail('NOT_FOUND', 'This participant doesn''t exist.'); end if;
  select * into v_user from public.profiles where id = p_user_id for update;
  if not found or v_user.role <> 'PARTICIPANT' then perform private.fail('FORBIDDEN', 'This isn''t a participant''s account.'); end if;

  if v.user_id is distinct from p_user_id then
    if v.user_id is not null then perform private.fail('DUPLICATE', 'This participant already has another account.'); end if;
    if lower(v_user.email) is distinct from lower(v.email) then perform private.fail('VALIDATION_ERROR', 'The account''s email isn''t the participant''s.'); end if;
    select * into v_own from public.participants where user_id = p_user_id for update;
    if not found then
      update public.participants set user_id = p_user_id where id = v.id;
      update public.profiles set full_name = v.full_name where id = p_user_id;
    else
      -- An account from when people could sign up. It gets the registrations only if it is this person's
      -- by name, and its owner opened the link that was sent to the address.
      if not v_own.from_account or private.identity_key(v_own.full_name, v_own.email, null) is distinct from private.identity_key(v.full_name, v.email, null)
         or not private.email_is_proven(p_user_id) then
        perform private.fail('DUPLICATE', 'This email already belongs to another participant''s account.');
      end if;
      update public.event_registrations r set participant_id = v_own.id, registration_data = private.snapshot(v) || r.registration_data
      where r.participant_id = v.id and not exists (select 1 from public.event_registrations m where m.event_id = r.event_id and m.participant_id = v_own.id);
      delete from public.participants p where p.id = v.id and not exists (select 1 from public.event_registrations r where r.participant_id = p.id);
    end if;
    perform private.log(null, 'ACCOUNT_LINKED', 'participant', coalesce(v_own.id, v.id), jsonb_build_object('name', v.full_name));
  end if;
  if p_temporary then update public.profiles set must_change_password = true where id = p_user_id; end if;
end $$;

/** Name, email and registration details come from the registration, so participants change only their phone number. */
create or replace function public.update_my_profile(p_input jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.participants := private.my_participant();
begin
  if p_input ? 'phone' then
    update public.participants set phone = private.clean(p_input ->> 'phone', 'a phone number', 16, true) where id = v.id;
  end if;
end $$;

create or replace function public.portal_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.participants := private.my_participant(); v_profile public.profiles;
begin
  select * into v_profile from public.profiles where id = v.user_id;
  return jsonb_build_object('id', v.user_id, 'name', v.full_name, 'email', v_profile.email, 'phone', coalesce(v.phone, ''), 'college', coalesce(v.college, ''),
    'department', coalesce(v.department, ''), 'year', coalesce(v.year, ''), 'studentNumber', coalesce(v.student_number, ''), 'createdAt', v_profile.created_at);
end $$;

-- Registrations -------------------------------------------------------------------------

/**
 * An imported registration for an event with a fee needs a receipt. It stays CONFIRMED, so organisers can
 * still check the person in by name; only the pass in the portal waits for the payment.
 */
create function private.on_registration_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_fee numeric;
begin
  if new.registration_source <> 'ORGANISER' then return new; end if;
  if tg_op = 'INSERT' then
    select registration_fee into v_fee from public.event_portal_settings where event_id = new.event_id;
    if v_fee > 0 and new.payment_status = 'NOT_REQUIRED' then new.payment_status := 'PENDING'; new.amount_due := v_fee; end if;
  elsif old.registration_status = 'CANCELLED' and new.registration_status = 'PENDING' then
    new.registration_status := 'CONFIRMED';
  end if;
  return new;
end $$;
create trigger payment_needed before insert or update of registration_status on public.event_registrations for each row execute function private.on_registration_payment();

/** Organisers may import first and set the fee afterwards. Whoever has sent a receipt keeps the amount it was for. */
create function private.apply_fee(p_event_id uuid, p_fee numeric) returns void
language sql security definer set search_path = '' as $$
  update public.event_registrations r set payment_status = case when p_fee > 0 then 'PENDING' else 'NOT_REQUIRED' end, amount_due = p_fee
  where r.event_id = p_event_id and r.registration_source = 'ORGANISER' and r.payment_status in ('NOT_REQUIRED', 'PENDING')
    and not exists (select 1 from public.payment_submissions s where s.registration_id = r.id)
$$;
create function private.on_fee_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.registration_fee <> old.registration_fee then perform private.apply_fee(new.event_id, new.registration_fee); end if;
  return new;
end $$;
create trigger fee_changed after insert or update of registration_fee on public.event_portal_settings for each row execute function private.on_fee_changed();

-- Events that are still to come and already have a fee.
select private.apply_fee(s.event_id, s.registration_fee)
from public.event_portal_settings s join public.events e on e.id = s.event_id
where s.registration_fee > 0 and e.status not in ('COMPLETED', 'CANCELLED') and s.portal_status not in ('COMPLETED', 'CANCELLED');

/** Tells someone who already has an account that organisers added them to another event. */
create function private.on_registration_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.registration_source = 'ORGANISER' and new.registration_status <> 'CANCELLED' then
    perform private.notify(array[p.user_id], new.event_id, 'REGISTRATION', 'Event added',
        format(case when new.payment_status = 'PENDING' then 'You''re registered for %s as %s. Send your payment receipt to get your ticket.' else 'You''re registered for %s as %s.' end, e.name, new.registration_number),
        '/portal/my-events/' || new.event_id)
    from public.participants p join public.events e on e.id = new.event_id where p.id = new.participant_id and p.user_id is not null;
  end if;
  return null;
end $$;
create trigger tell_participant after insert on public.event_registrations for each row execute function private.on_registration_added();

-- As before, and an import may name the team.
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
  insert into public.event_registrations (event_id, participant_id, registration_number, code, registration_data)
  values (p_event.id, v_person, p_input ->> 'registrationNumber', code, jsonb_strip_nulls(jsonb_build_object('teamName', nullif(btrim(p_input ->> 'teamName'), ''))))
  returning id into registration_id;
end $$;

create or replace function private.my_confirmed_event_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.event_id from public.event_registrations r join public.participants p on p.id = r.participant_id
  where p.user_id = auth.uid() and r.registration_status = 'CONFIRMED' and r.payment_status in ('NOT_REQUIRED', 'APPROVED') and private.is_participant()
$$;

-- The table itself has the pass of someone who hasn't paid, so participants read only this view, which
-- leaves it out. The view runs with its owner's rights and picks the caller's own rows itself.
drop policy "own registrations" on public.event_registrations;
drop view public.my_registrations;
create view public.my_registrations with (security_barrier = true) as
select r.id, r.event_id, r.code, r.registration_number, r.registration_status, r.payment_status, r.amount_due, r.registration_source, r.registration_data,
       r.submitted_at, r.approved_at, r.created_at,
       case when r.registration_status = 'CONFIRMED' and r.payment_status in ('NOT_REQUIRED', 'APPROVED') then r.qr_token end as qr_token,
       coalesce(r.registration_data ->> 'name', p.full_name) as full_name, a.checked_in_at,
       -- Names only, and only of people the organisers put in the same team.
       (select coalesce(jsonb_agg(coalesce(o.registration_data ->> 'name', q.full_name) order by o.code), '[]')
        from public.event_registrations o join public.participants q on q.id = o.participant_id
        where o.event_id = r.event_id and o.id <> r.id and o.registration_status <> 'CANCELLED'
          and lower(o.registration_data ->> 'teamName') = lower(r.registration_data ->> 'teamName')) as team_mates
from public.event_registrations r
join public.participants p on p.id = r.participant_id
left join public.attendance a on a.registration_id = r.id
where p.user_id = (select auth.uid()) and (select private.is_participant());
revoke all on public.my_registrations from anon, authenticated;
grant select on public.my_registrations to authenticated;
grant all on public.my_registrations to service_role;

-- Notifications ---------------------------------------------------------------------------

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('REGISTRATION', 'PAYMENT', 'ANNOUNCEMENT', 'SCHEDULE', 'EVENT_STATUS', 'CTF_UPDATE', 'REMINDER'));

/** Reminders for the caller's events. Like scheduled announcements they need no timer: they are made when the person looks. */
create function private.remind() returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v record;
begin
  -- Two pages asking at once must not make two.
  perform pg_advisory_xact_lock(hashtext('eventops.remind:' || v_me));
  for v in
    select e.id, x.title, x.message, x.url
    from public.event_registrations r
    join public.participants p on p.id = r.participant_id and p.user_id = v_me
    join public.events e on e.id = r.event_id and e.status not in ('DRAFT', 'COMPLETED', 'CANCELLED')
    left join public.event_portal_settings s on s.event_id = e.id
    cross join lateral (select (e.event_date + e.start_time) at time zone 'Asia/Kolkata' as starts) t
    cross join lateral (values
      (t.starts > now() and t.starts <= now() + interval '24 hours', 'Starting soon',
       format('%s starts on %s at %s, at %s.', e.name, to_char(e.event_date, 'FMDD FMMonth'), to_char(e.start_time, 'FMHH12:MI am'), e.venue), '/portal/my-events/' || e.id),
      (s.payment_deadline > now() and s.payment_deadline <= now() + interval '48 hours'
         and (r.payment_status = 'REJECTED' or (r.payment_status = 'PENDING' and not exists (select 1 from public.payment_submissions m where m.registration_id = r.id))),
       'Payment receipt needed', format('Send your receipt for %s by %s.', e.name, to_char(s.payment_deadline at time zone 'Asia/Kolkata', 'FMDD FMMonth, FMHH12:MI am')), '/portal/events/' || e.id || '/payment')
    ) x (due, title, message, url)
    where r.registration_status <> 'CANCELLED' and x.due
  loop
    -- The words hold the time, so moving the event reminds people again.
    if not exists (select 1 from public.notifications n where n.recipient_user_id = v_me and n.event_id = v.id and n.type = 'REMINDER' and n.message = v.message) then
      perform private.notify(array[v_me], v.id, 'REMINDER', v.title, v.message, v.url);
    end if;
  end loop;
end $$;

create or replace function public.deliver_announcements() returns void
language plpgsql security definer set search_path = '' as $$
declare v public.announcements;
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  for v in select * from public.announcements where status = 'PUBLISHED' and published_at <= now() and notified_at is null and visibility <> 'INTERNAL' for update skip locked loop
    perform private.notify(case when v.visibility = 'PUBLIC' then array(select u.id from public.profiles u join public.participants p on p.user_id = u.id where u.role = 'PARTICIPANT') else private.audience(v.event_id) end,
      v.event_id, case when v.category in ('CTF_UPDATE', 'CHALLENGE_UPDATE') then 'CTF_UPDATE' else 'ANNOUNCEMENT' end,
      v.title, left(v.content, 160) || case when length(v.content) > 160 then '...' else '' end, '/portal/announcements/' || v.id);
    update public.announcements set notified_at = now() where id = v.id;
  end loop;
  if private.is_participant() then perform private.remind(); end if;
end $$;

-- What anyone may see, without an account ----------------------------------------------------
-- Visitors still can't read a single table. These two functions give only what is listed in them:
-- no payment details, no numbers of people, and nothing that isn't published.

create function private.public_event_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.id from public.events e join public.event_portal_settings s on s.event_id = e.id where s.is_published and e.status <> 'DRAFT'
$$;

create function public.public_events(p_event_id uuid default null) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'name', e.name, 'description', e.description, 'event_date', e.event_date, 'end_date', s.end_date, 'start_time', e.start_time, 'end_time', e.end_time, 'venue', e.venue,
    'current_status', case when e.status in ('COMPLETED', 'CANCELLED') then e.status else s.portal_status end, 'registration_state', private.registration_state(e.id),
    'banner_url', s.banner_url, 'objectives', s.objectives, 'eligibility', s.eligibility, 'event_format', s.event_format, 'organising_team', s.organising_team, 'links', s.links,
    'registration_opens_at', s.registration_opens_at, 'registration_closes_at', s.registration_closes_at, 'registration_fee', s.registration_fee, 'team_min', s.team_min, 'team_max', s.team_max)
  from public.events e join public.event_portal_settings s on s.event_id = e.id
  where e.id in (select private.public_event_ids()) and (p_event_id is null or e.id = p_event_id)
  order by e.event_date, e.id
$$;

/** Announcements about no event in particular when there is no ID. A schedule's notes are for those taking part. */
create function public.public_event_content(p_event_id uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'milestones', (select coalesce(jsonb_agg(to_jsonb(m) order by m.start_at, m.display_order), '[]') from public.event_milestones m where m.event_id = v.id and m.is_published),
    'schedule', (select coalesce(jsonb_agg(to_jsonb(c) || '{"notes": null}' order by c.start_at, c.display_order), '[]') from public.event_schedule c where c.event_id = v.id and c.is_published),
    'rules', (select coalesce(jsonb_agg(to_jsonb(r) order by r.display_order), '[]') from public.event_rules r where r.event_id = v.id and r.is_published),
    'resources', (select coalesce(jsonb_agg(to_jsonb(d) order by d.display_order), '[]') from public.event_resources d where d.event_id = v.id and d.is_published and d.visibility = 'PUBLIC'),
    'announcements', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'content', a.content, 'category', a.category, 'priority', a.priority, 'published_at', a.published_at) order by a.published_at desc), '[]')
      from public.announcements a where a.status = 'PUBLISHED' and a.published_at <= now() and a.visibility in ('PUBLIC', 'EVENT') and a.event_id is not distinct from v.id))
  from (select p_event_id as id where p_event_id is null or p_event_id in (select private.public_event_ids())) v
$$;

-- Who may call what ---------------------------------------------------------------------------

do $$
declare f text;
begin
  foreach f in array array['private.on_auth_password_changed()', 'private.on_registration_payment()', 'private.apply_fee(uuid, numeric)', 'private.on_fee_changed()', 'private.on_registration_added()',
    'private.remind()', 'private.public_event_ids()', 'public.portal_access()', 'public.provision_participant(uuid, uuid, boolean)', 'public.public_events(uuid)', 'public.public_event_content(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.portal_access() to authenticated;
grant execute on function public.public_events(uuid), public.public_event_content(uuid) to anon, authenticated;
grant execute on function public.provision_participant(uuid, uuid, boolean) to service_role;

-- Registering happens on VIT's site. The function stays, for the records it made, but nobody can call it.
revoke execute on function public.register_for_event(uuid, jsonb) from authenticated;
