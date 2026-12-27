-- Events of several days with morning and evening attendance, and QR passes that keep changing.
-- The code that ran before this keeps working on it, except that passes shown by it no longer scan.

-- Days ------------------------------------------------------------------------------------

/** The last day used to be a setting of the portal only. Now it belongs to the event, like its first. Null: one day. */
alter table public.events add column end_date date, add column evening_from time not null default '14:00';
alter table public.events add constraint events_last_day_after_first check (end_date is null or end_date > event_date);
update public.events e set end_date = s.end_date from public.event_portal_settings s where s.event_id = e.id and s.end_date > e.event_date;
comment on column public.event_portal_settings.end_date is 'No longer used. See events.end_date.';

create function private.event_days(p_event public.events) returns int
language sql immutable set search_path = '' as $$ select coalesce(p_event.end_date, p_event.event_date) - p_event.event_date + 1 $$;

/** Which attendance it is time for at a moment in India. Before the event that is the first one, and after it the last. */
create function private.session_at(p_event public.events, p_at timestamptz, out day int, out slot text)
language sql stable set search_path = '' as $$
  select greatest(1, least(d.days, t.at::date - p_event.event_date + 1)),
         case when d.days > 1 and (t.at::date > p_event.end_date or (t.at::date >= p_event.event_date and t.at::time >= p_event.evening_from)) then 'EVENING' else 'MORNING' end
  from (select private.event_days(p_event) as days) d, (select p_at at time zone 'Asia/Kolkata' as at) t
$$;

create or replace function public.create_event(p_input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_me uuid := private.require_admin(); v_first date := (p_input ->> 'date')::date; v_last date := nullif((p_input ->> 'endDate')::date, (p_input ->> 'date')::date);
begin
  if v_last < v_first then perform private.fail('VALIDATION_ERROR', 'The last day can''t be before the first.'); end if;
  if v_last is not null and coalesce((p_input ->> 'eveningFrom')::time, '14:00') <= (p_input ->> 'startTime')::time then
    perform private.fail('VALIDATION_ERROR', 'Evening attendance must begin after the event starts.');
  end if;
  insert into public.events (name, description, event_date, end_date, start_time, end_time, evening_from, venue, capacity, status, code_prefix, created_by)
  values (p_input ->> 'name', coalesce(p_input ->> 'description', ''), v_first, v_last,
          (p_input ->> 'startTime')::time, (p_input ->> 'endTime')::time, coalesce((p_input ->> 'eveningFrom')::time, '14:00'), p_input ->> 'venue',
          (p_input ->> 'capacity')::int, p_input ->> 'status', private.code_prefix(p_input ->> 'name'), v_me)
  returning id into v_id;
  perform private.log(v_id, 'EVENT_CREATED', 'event', v_id, jsonb_build_object('name', p_input ->> 'name'));
  return v_id;
end $$;

/** Changes only the fields that were sent. An `endDate` of null, or the same as the first day, makes it one day. */
create or replace function public.update_event(p_event_id uuid, p_input jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old public.events; v_new public.events; v_days int;
begin
  perform private.require_admin();
  select * into v_old from public.events where id = p_event_id for no key update;
  if not found then perform private.fail('NOT_FOUND', 'This event doesn''t exist.'); end if;
  v_new := v_old;
  v_new.name := coalesce(p_input ->> 'name', v_old.name);
  v_new.description := coalesce(p_input ->> 'description', v_old.description);
  v_new.event_date := coalesce((p_input ->> 'date')::date, v_old.event_date);
  if p_input ? 'endDate' then v_new.end_date := (p_input ->> 'endDate')::date; end if;
  if v_new.end_date = v_new.event_date then v_new.end_date := null; end if;
  v_new.start_time := coalesce((p_input ->> 'startTime')::time, v_old.start_time);
  v_new.end_time := coalesce((p_input ->> 'endTime')::time, v_old.end_time);
  v_new.evening_from := coalesce((p_input ->> 'eveningFrom')::time, v_old.evening_from);
  v_new.venue := coalesce(p_input ->> 'venue', v_old.venue);
  v_new.capacity := coalesce((p_input ->> 'capacity')::int, v_old.capacity);
  v_new.status := coalesce(p_input ->> 'status', v_old.status);
  if v_new is not distinct from v_old then return; end if;
  if v_new.end_time <= v_new.start_time then perform private.fail('VALIDATION_ERROR', 'The end must be after the start.'); end if;
  if v_new.end_date < v_new.event_date then perform private.fail('VALIDATION_ERROR', 'The last day can''t be before the first.'); end if;
  if v_new.end_date is not null and v_new.evening_from <= v_new.start_time and (v_new.end_date, v_new.evening_from, v_new.start_time) is distinct from (v_old.end_date, v_old.evening_from, v_old.start_time) then
    perform private.fail('VALIDATION_ERROR', 'Evening attendance must begin after the event starts.');
  end if;
  -- Attendance belongs to "day 2, evening" and not to a date, so an event can move. It can't lose a day that has some.
  v_days := private.event_days(v_new);
  if exists (select 1 from public.attendance a where a.event_id = p_event_id and (a.day > v_days or (v_days = 1 and a.slot = 'EVENING'))) then
    perform private.fail('VALIDATION_ERROR', 'Attendance was already taken on a day or evening that this would remove.');
  end if;

  update public.events set name = v_new.name, description = v_new.description, event_date = v_new.event_date, end_date = v_new.end_date,
    start_time = v_new.start_time, end_time = v_new.end_time, evening_from = v_new.evening_from, venue = v_new.venue, capacity = v_new.capacity, status = v_new.status
  where id = p_event_id;
  perform private.log(p_event_id, 'EVENT_UPDATED', 'event', p_event_id, jsonb_build_object('name', v_new.name, 'changes',
    (select jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value))
     from jsonb_each(to_jsonb(v_new)) n join jsonb_each(to_jsonb(v_old)) o using (key) where n.value is distinct from o.value)));
end $$;

create or replace function private.on_event_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> old.status and new.status in ('COMPLETED', 'CANCELLED') then
    perform private.notify(private.audience(new.id), new.id, 'EVENT_STATUS', case new.status when 'CANCELLED' then 'Event cancelled' else 'Event completed' end,
      format(case new.status when 'CANCELLED' then '%s has been cancelled.' else '%s has finished. Thank you for taking part.' end, new.name), '/portal/my-events/' || new.id);
  end if;
  if (new.event_date, new.end_date, new.start_time, new.end_time, new.venue) is distinct from (old.event_date, old.end_date, old.start_time, old.end_time, old.venue) then
    perform private.notify_schedule_change(new.id, format('The date, time or venue of %s has changed.', new.name), '/portal/my-events/' || new.id);
  end if;
  return new;
end $$;

-- Attendance --------------------------------------------------------------------------------

/** An event of one day has only (1, MORNING), whatever the time. Longer ones have both on every day. */
alter table public.attendance add column day int not null default 1 check (day >= 1), add column slot text not null default 'MORNING' check (slot in ('MORNING', 'EVENING'));
do $$
declare v record;
begin
  for v in select a.id, (private.session_at(e, a.checked_in_at)).* from public.attendance a join public.events e on e.id = a.event_id where e.end_date is not null loop
    update public.attendance set day = v.day, slot = v.slot where id = v.id;
  end loop;
end $$;
alter table public.attendance alter column day drop default, alter column slot drop default;
alter table public.attendance drop constraint attendance_registration_id_key;
alter table public.attendance add constraint attendance_once_each_time unique (registration_id, day, slot);

create or replace view public.event_details with (security_invoker = true) as
select e.id, e.name, e.description, e.event_date, e.start_time, e.end_time, e.venue, e.capacity, e.status, e.code_prefix, e.last_code_number, e.created_by, e.created_at, e.updated_at,
       (select count(*) from public.event_registrations r where r.event_id = e.id and r.registration_status = 'CONFIRMED')::int as registered_count,
       (select count(distinct a.registration_id) from public.attendance a where a.event_id = e.id)::int as present_count,
       e.end_date, e.evening_from
from public.events e;

-- attendance_id and the three after it are the first check-in. check_ins has them all.
create or replace view public.registration_details with (security_invoker = true) as
select r.id, r.event_id, r.participant_id, r.code, r.registration_number, r.qr_token, r.registration_status, r.created_at,
       d.full_name, d.email, d.phone, d.college, d.department, d.year,
       a.id as attendance_id, a.checked_in_at, a.method, private.person_name(a.checked_in_by) as checked_in_by_name,
       lower(concat_ws(' ', d.full_name, r.code, r.registration_number, d.email, d.phone, regexp_replace(d.phone, '\D', '', 'g'), r.registration_data ->> 'studentNumber')) as search_text,
       r.payment_status, r.amount_due, r.registration_source, r.registration_data,
       (select coalesce(jsonb_agg(jsonb_build_object('day', c.day, 'slot', c.slot, 'checkedInAt', c.checked_in_at, 'method', c.method, 'checkedInBy', private.person_name(c.checked_in_by))
          order by c.day, c.slot desc), '[]') from public.attendance c where c.registration_id = r.id) as check_ins
from public.event_registrations r
join public.participants p on p.id = r.participant_id
cross join lateral (select
  coalesce(r.registration_data ->> 'name', p.full_name) as full_name, coalesce(r.registration_data ->> 'email', p.email) as email,
  coalesce(r.registration_data ->> 'phone', p.phone) as phone, coalesce(r.registration_data ->> 'college', p.college) as college,
  coalesce(r.registration_data ->> 'department', p.department) as department, coalesce(r.registration_data ->> 'year', p.year) as year) d
left join lateral (select f.* from public.attendance f where f.registration_id = r.id order by f.checked_in_at, f.id limit 1) a on true;

/** One row for each check-in. As in registration_details, `id` is the registration. */
create view public.attendance_details with (security_invoker = true) as
select r.id, a.event_id, a.id as attendance_id, a.day, a.slot, a.checked_in_at, a.method, private.person_name(a.checked_in_by) as checked_in_by_name,
       r.code, coalesce(r.registration_data ->> 'name', p.full_name) as full_name
from public.attendance a
join public.event_registrations r on r.id = a.registration_id
join public.participants p on p.id = r.participant_id;
revoke all on public.attendance_details from anon, authenticated;
grant select on public.attendance_details to authenticated, service_role;

/** The day and slot may be left out, for whichever it is time for. A later one can't be taken early, but a missed one can be added. */
create function private.record_check_in(p_event_id uuid, p_registration_id uuid, p_method text, p_by uuid, p_day int, p_slot text) returns jsonb
language plpgsql set search_path = '' as $$
declare v_event public.events; v_status text; v_attendance uuid; v_days int; v_day int; v_slot text; v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  -- Both "for share": desks work side by side, but the days and the registration stay as they are meanwhile.
  select * into v_event from public.events where id = p_event_id for share;
  select registration_status into v_status from public.event_registrations where id = p_registration_id and event_id = p_event_id for share;
  if not found then perform private.fail('NOT_FOUND', 'This participant is no longer in the event.'); end if;
  if v_status = 'CANCELLED' then perform private.fail('VALIDATION_ERROR', 'This registration was cancelled.'); end if;

  v_days := private.event_days(v_event);
  if p_day is null and p_slot is null then
    select s.day, s.slot into v_day, v_slot from private.session_at(v_event, now()) s;
  else
    v_day := p_day; v_slot := p_slot;
    if v_day is null or v_slot is null or v_day not between 1 and v_days or v_slot not in ('MORNING', 'EVENING') or (v_days = 1 and v_slot <> 'MORNING') then
      perform private.fail('VALIDATION_ERROR', 'This event has no attendance at that time.');
    end if;
    if v_event.event_date + v_day - 1 > greatest(v_today, v_event.event_date) then perform private.fail('VALIDATION_ERROR', format('Day %s hasn''t started yet.', v_day)); end if;
  end if;

  insert into public.attendance (registration_id, event_id, day, slot, checked_in_by, method)
  values (p_registration_id, p_event_id, v_day, v_slot, p_by, p_method) on conflict (registration_id, day, slot) do nothing returning id into v_attendance;
  if v_attendance is not null then
    perform private.log(p_event_id, 'CHECKED_IN', 'event_registration', p_registration_id,
      jsonb_build_object('method', p_method) || case when v_days > 1 then jsonb_build_object('day', v_day, 'slot', v_slot) else '{}' end);
  end if;
  return jsonb_build_object('outcome', case when v_attendance is null then 'ALREADY_CHECKED_IN' else 'CHECKED_IN' end, 'session', jsonb_build_object('day', v_day, 'slot', v_slot),
    'registration', (select to_jsonb(d) from public.registration_details d where d.id = p_registration_id));
end $$;

drop function public.check_in(uuid, uuid);
create function public.check_in(p_event_id uuid, p_registration_id uuid, p_day int default null, p_slot text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return private.record_check_in(p_event_id, p_registration_id, 'MANUAL', private.require_event(p_event_id), p_day, p_slot);
end $$;

-- Passes ------------------------------------------------------------------------------------
-- A pass is a signed note that says "this registration, in these 20 seconds". Only the database has the
-- key, so nobody can make one or work out the next, and a picture of one is soon worth nothing.

create table private.pass_key (
  only_one boolean primary key default true check (only_one),
  key bytea not null default sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'))
);
insert into private.pass_key default values;
revoke all on private.pass_key from public, anon, authenticated, service_role;

/** Capitals, digits and dashes only: a QR code holds those in fewer squares, which scan faster. */
create function private.pass_code(p_registration_id uuid, p_window bigint) returns text
language sql stable set search_path = '' as $$
  select upper(format('EO-%s-%s-%s', replace(p_registration_id::text, '-', ''), p_window,
    left(encode(sha256(k.key || sha256(k.key || convert_to(p_registration_id::text || ':' || p_window, 'UTF8'))), 'hex'), 24)))
  from private.pass_key k
$$;

/** The caller's own pass for the next few seconds. */
create function public.my_pass(p_event_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_now numeric := extract(epoch from clock_timestamp()); v_window bigint := floor(v_now / 20);
begin
  perform private.require_participant();
  select id into v_id from public.my_registrations where event_id = p_event_id and ticket_ready;
  if not found then perform private.fail('NOT_FOUND', 'You have no ticket for this event yet.'); end if;
  return jsonb_build_object('code', private.pass_code(v_id, v_window), 'refreshInMs', ceil(((v_window + 1) * 20 - v_now) * 1000)::int, 'validForMs', ceil(((v_window + 2) * 20 - v_now) * 1000)::int);
end $$;

drop function public.check_in_by_qr(uuid, text);
create function public.check_in_by_qr(p_event_id uuid, p_token text, p_day int default null, p_slot text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_event(p_event_id); v_parts text[] := regexp_match(p_token, '^EO-([0-9A-F]{32})-([0-9]{1,12})-[0-9A-F]{24}$');
        v_reg public.event_registrations; v_now bigint := floor(extract(epoch from clock_timestamp()) / 20);
begin
  if v_parts is null then
    -- The passes from before this, which never changed. People may still have one saved.
    return jsonb_build_object('outcome', 'INVALID', 'reason', case when exists (select 1 from public.event_registrations where qr_token = p_token) then 'EXPIRED_CODE' else 'UNKNOWN_CODE' end);
  end if;
  if p_token <> private.pass_code(v_parts[1]::uuid, v_parts[2]::bigint) then return jsonb_build_object('outcome', 'INVALID', 'reason', 'UNKNOWN_CODE'); end if;
  select * into v_reg from public.event_registrations where id = v_parts[1]::uuid;
  if not found then return jsonb_build_object('outcome', 'INVALID', 'reason', 'UNKNOWN_CODE'); end if;
  if v_reg.event_id <> p_event_id then return jsonb_build_object('outcome', 'INVALID', 'reason', 'WRONG_EVENT'); end if;
  -- The one before still counts, for the moment between showing and scanning.
  if v_parts[2]::bigint not in (v_now, v_now - 1) then return jsonb_build_object('outcome', 'INVALID', 'reason', 'EXPIRED_CODE'); end if;
  return private.record_check_in(p_event_id, v_reg.id, 'QR', v_me, p_day, p_slot);
end $$;
drop function private.record_check_in(uuid, uuid, text, uuid);

-- qr_token is still here for the code that ran before. It opens nothing any more.
create or replace view public.my_registrations with (security_barrier = true) as
select r.id, r.event_id, r.code, r.registration_number, r.registration_status, r.payment_status, r.amount_due, r.registration_source, r.registration_data,
       r.submitted_at, r.approved_at, r.created_at,
       case when t.ready then r.qr_token end as qr_token,
       coalesce(r.registration_data ->> 'name', p.full_name) as full_name,
       (select min(a.checked_in_at) from public.attendance a where a.registration_id = r.id) as checked_in_at,
       (select coalesce(jsonb_agg(coalesce(o.registration_data ->> 'name', q.full_name) order by o.code), '[]')
        from public.event_registrations o join public.participants q on q.id = o.participant_id
        where o.event_id = r.event_id and o.id <> r.id and o.registration_status <> 'CANCELLED'
          and lower(o.registration_data ->> 'teamName') = lower(r.registration_data ->> 'teamName')) as team_mates,
       t.ready as ticket_ready,
       (select coalesce(jsonb_agg(jsonb_build_object('day', a.day, 'slot', a.slot, 'checkedInAt', a.checked_in_at) order by a.day, a.slot desc), '[]') from public.attendance a where a.registration_id = r.id) as check_ins
from public.event_registrations r
join public.participants p on p.id = r.participant_id
cross join lateral (select r.registration_status = 'CONFIRMED' and r.payment_status in ('NOT_REQUIRED', 'APPROVED') as ready) t
where p.user_id = (select auth.uid()) and (select private.is_participant());

-- What reads the last day ---------------------------------------------------------------------

create or replace view public.portal_events with (security_invoker = true) as
select e.id, e.name, e.description, e.event_date, e.start_time, e.end_time, e.venue,
       case when e.status in ('COMPLETED', 'CANCELLED') then e.status else s.portal_status end as current_status,
       private.registration_state(e.id) as registration_state,
       s.event_id, s.is_published, e.end_date, s.banner_url, s.objectives, s.eligibility, s.event_format, s.organising_team, s.links,
       s.registration_opens_at, s.registration_closes_at, s.registration_fee, s.payment_method, s.payment_upi_id, s.payment_instructions, s.payment_deadline,
       s.require_student_number, s.team_min, s.team_max, s.registration_fields
from public.events e join public.event_portal_settings s on s.event_id = e.id;

create or replace function public.public_events(p_event_id uuid default null) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'name', e.name, 'description', e.description, 'event_date', e.event_date, 'end_date', e.end_date, 'start_time', e.start_time, 'end_time', e.end_time, 'venue', e.venue,
    'current_status', case when e.status in ('COMPLETED', 'CANCELLED') then e.status else s.portal_status end, 'registration_state', private.registration_state(e.id),
    'banner_url', s.banner_url, 'objectives', s.objectives, 'eligibility', s.eligibility, 'event_format', s.event_format, 'organising_team', s.organising_team, 'links', s.links,
    'registration_opens_at', s.registration_opens_at, 'registration_closes_at', s.registration_closes_at, 'registration_fee', s.registration_fee, 'team_min', s.team_min, 'team_max', s.team_max)
  from public.events e join public.event_portal_settings s on s.event_id = e.id
  where e.id in (select private.public_event_ids()) and (p_event_id is null or e.id = p_event_id)
  order by e.event_date, e.id
$$;

-- Figures: "present" counts people, however often they checked in ------------------------------

create or replace function public.event_stats(p_event_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'registered', (select count(*) from public.event_registrations where event_id = p_event_id and registration_status = 'CONFIRMED'),
    'present', (select count(distinct registration_id) from public.attendance where event_id = p_event_id),
    'checkIns', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'count', n) order by at), '[]') from (
      select date_bin('15 minutes', checked_in_at, timestamptz '2000-01-01 00:00+00') as at, count(*) as n
      from public.attendance where event_id = p_event_id group by 1) b),
    'goodies', (select coalesce(jsonb_agg(to_jsonb(g) order by g.created_at, g.id), '[]') from public.goodies g where g.event_id = p_event_id),
    'recentCheckIns', (select coalesce(jsonb_agg(to_jsonb(r) order by r.checked_in_at desc), '[]') from (
      select * from public.attendance_details where event_id = p_event_id order by checked_in_at desc limit 6) r),
    'recentIssues', (select coalesce(jsonb_agg(to_jsonb(i) order by i.issued_at desc), '[]') from (
      select * from public.issue_details where event_id = p_event_id order by issued_at desc limit 6) i),
    'activity', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]') from (
      select * from public.audit_details where event_id = p_event_id and action not in ('CHECKED_IN', 'GOODIE_ISSUED') order by created_at desc limit 6) l))
$$;

create or replace function public.overall_stats() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'totalEvents', (select count(*) from public.events),
    'activeEvents', (select count(*) from public.events where status = 'ACTIVE'),
    'totalRegistrations', (select count(*) from public.event_registrations where registration_status = 'CONFIRMED'),
    'totalAttendance', (select count(distinct registration_id) from public.attendance),
    'totalGoodiesStock', (select coalesce(sum(total_stock), 0) from public.goodies),
    'totalGoodiesDistributed', (select coalesce(sum(total_stock - available_stock), 0) from public.goodies),
    'recentActivity', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]') from (
      select * from public.audit_details order by created_at desc limit 10) l))
$$;

-- Who may call what ---------------------------------------------------------------------------

do $$
declare f text;
begin
  foreach f in array array['private.event_days(public.events)', 'private.session_at(public.events, timestamptz)', 'private.record_check_in(uuid, uuid, text, uuid, int, text)', 'private.pass_code(uuid, bigint)',
    'public.check_in(uuid, uuid, int, text)', 'public.check_in_by_qr(uuid, text, int, text)', 'public.my_pass(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.check_in(uuid, uuid, int, text), public.check_in_by_qr(uuid, text, int, text), public.my_pass(uuid) to authenticated;
