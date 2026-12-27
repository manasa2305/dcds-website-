-- An event opens and closes by its own date and times. Like reminders this needs no timer: the status is worked
-- out whenever somebody looks, so it is never late. A status chosen by hand still counts, until it is set back to AUTO.
-- The code that ran before this keeps working on it, except the portal settings page of an event that is on AUTO.

alter table public.events drop constraint events_status_check, add constraint events_status_check check (status in ('AUTO', 'DRAFT', 'UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED'));
alter table public.events alter column status set default 'AUTO';
alter table public.event_portal_settings drop constraint event_portal_settings_portal_status_check, add constraint event_portal_settings_portal_status_check check (portal_status in
  ('AUTO', 'UPCOMING', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'PAYMENT_VERIFICATION', 'BRIEFING', 'LIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'));
alter table public.event_portal_settings alter column portal_status set default 'AUTO';

-- Events that were waiting or in progress follow their times from now on. This comes before the trigger below changes, so nobody is told about old events.
-- Registration opened by hand without any dates stays as it is, because there is nothing to work it out from.
update public.event_portal_settings s set portal_status = 'AUTO' from public.events e
where e.id = s.event_id and e.status in ('UPCOMING', 'ACTIVE')
  and (s.portal_status in ('UPCOMING', 'LIVE') or (s.portal_status = 'REGISTRATION_OPEN' and (s.registration_opens_at is not null or s.registration_closes_at is not null)));
update public.events set status = 'AUTO' where status in ('UPCOMING', 'ACTIVE');

/** In progress from the start on the first day until the end on the last, the nights between included. */
create function private.status_of(p_status text, p_first date, p_last date, p_start time, p_end time) returns text
language sql stable set search_path = '' as $$
  select case
    when p_status <> 'AUTO' then p_status
    when now() < (p_first + p_start) at time zone 'Asia/Kolkata' then 'UPCOMING'
    when now() < (coalesce(p_last, p_first) + p_end) at time zone 'Asia/Kolkata' then 'ACTIVE'
    else 'COMPLETED' end
$$;

/** What participants see. p_event is the answer of status_of, and p_follows says that it came from the times. */
create function private.portal_status_of(p_event text, p_portal text, p_follows boolean, p_opens timestamptz, p_closes timestamptz) returns text
language sql stable set search_path = '' as $$
  select case
    when p_event in ('COMPLETED', 'CANCELLED') then p_event
    when p_event = 'ACTIVE' and (p_portal = 'AUTO' or (p_follows and p_portal not in ('PAUSED', 'COMPLETED', 'CANCELLED'))) then 'LIVE'
    when p_portal <> 'AUTO' then p_portal
    when p_opens > now() then 'UPCOMING'
    when p_closes <= now() then 'REGISTRATION_CLOSED'
    when p_opens is not null or p_closes is not null then 'REGISTRATION_OPEN'
    else 'UPCOMING' end
$$;
-- The views below run with the caller's rights.
revoke execute on function private.status_of(text, date, date, time, time), private.portal_status_of(text, text, boolean, timestamptz, timestamptz) from public, anon;
grant execute on function private.status_of(text, date, date, time, time), private.portal_status_of(text, text, boolean, timestamptz, timestamptz) to authenticated, service_role;

/** Whether someone could register now, and if not, why. Without a closing date it closes when the event starts, if that follows its times. */
create or replace function private.registration_state(p_event_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when c.status in ('DRAFT', 'COMPLETED', 'CANCELLED') or not s.is_published then 'CLOSED'
    when c.status = 'ACTIVE' and s.registration_closes_at is null and (e.status = 'AUTO' or s.portal_status = 'AUTO') then 'CLOSED'
    when s.portal_status = 'UPCOMING' then 'NOT_OPEN'
    when s.portal_status not in ('AUTO', 'REGISTRATION_OPEN') then 'CLOSED'
    when s.registration_opens_at > now() then 'NOT_OPEN'
    when s.registration_closes_at <= now() then 'CLOSED'
    when s.portal_status = 'AUTO' and s.registration_opens_at is null and s.registration_closes_at is null then 'NOT_OPEN'
    when private.places_left(e) <= 0 then 'FULL'
    else 'OPEN' end
  from public.events e join public.event_portal_settings s on s.event_id = e.id
  cross join lateral (select private.status_of(e.status, e.event_date, e.end_date, e.start_time, e.end_time) as status) c
  where e.id = p_event_id
$$;

-- What shows a status. As before, but for that one column, and auto_status at the end of event_details.

create or replace view public.event_details with (security_invoker = true) as
select e.id, e.name, e.description, e.event_date, e.start_time, e.end_time, e.venue, e.capacity,
       private.status_of(e.status, e.event_date, e.end_date, e.start_time, e.end_time) as status, e.code_prefix, e.last_code_number, e.created_by, e.created_at, e.updated_at,
       (select count(*) from public.event_registrations r where r.event_id = e.id and r.registration_status = 'CONFIRMED')::int as registered_count,
       (select count(distinct a.registration_id) from public.attendance a where a.event_id = e.id)::int as present_count,
       e.end_date, e.evening_from, e.status = 'AUTO' as auto_status
from public.events e;

create or replace view public.portal_events with (security_invoker = true) as
select e.id, e.name, e.description, e.event_date, e.start_time, e.end_time, e.venue,
       private.portal_status_of(private.status_of(e.status, e.event_date, e.end_date, e.start_time, e.end_time), s.portal_status, e.status = 'AUTO', s.registration_opens_at, s.registration_closes_at) as current_status,
       private.registration_state(e.id) as registration_state,
       s.event_id, s.is_published, e.end_date, s.banner_url, s.objectives, s.eligibility, s.event_format, s.organising_team, s.links,
       s.registration_opens_at, s.registration_closes_at, s.registration_fee, s.payment_method, s.payment_upi_id, s.payment_instructions, s.payment_deadline,
       s.require_student_number, s.team_min, s.team_max, s.registration_fields
from public.events e join public.event_portal_settings s on s.event_id = e.id;

create or replace function public.public_events(p_event_id uuid default null) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'name', e.name, 'description', e.description, 'event_date', e.event_date, 'end_date', e.end_date, 'start_time', e.start_time, 'end_time', e.end_time, 'venue', e.venue,
    'current_status', private.portal_status_of(private.status_of(e.status, e.event_date, e.end_date, e.start_time, e.end_time), s.portal_status, e.status = 'AUTO', s.registration_opens_at, s.registration_closes_at), 'registration_state', private.registration_state(e.id),
    'banner_url', s.banner_url, 'objectives', s.objectives, 'eligibility', s.eligibility, 'event_format', s.event_format, 'organising_team', s.organising_team, 'links', s.links,
    'registration_opens_at', s.registration_opens_at, 'registration_closes_at', s.registration_closes_at, 'registration_fee', s.registration_fee, 'team_min', s.team_min, 'team_max', s.team_max)
  from public.events e join public.event_portal_settings s on s.event_id = e.id
  where e.id in (select private.public_event_ids()) and (p_event_id is null or e.id = p_event_id)
  order by e.event_date, e.id
$$;

create or replace function public.overall_stats() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'totalEvents', (select count(*) from public.events),
    'activeEvents', (select count(*) from public.events e where private.status_of(e.status, e.event_date, e.end_date, e.start_time, e.end_time) = 'ACTIVE'),
    'totalRegistrations', (select count(*) from public.event_registrations where registration_status = 'CONFIRMED'),
    'totalAttendance', (select count(distinct registration_id) from public.attendance),
    'totalGoodiesStock', (select coalesce(sum(total_stock), 0) from public.goodies),
    'totalGoodiesDistributed', (select coalesce(sum(total_stock - available_stock), 0) from public.goodies),
    'recentActivity', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]') from (
      select * from public.audit_details order by created_at desc limit 10) l))
$$;

-- What tells people about one. As before, but for what follows the times.

create or replace function private.on_event_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new text := private.status_of(new.status, new.event_date, new.end_date, new.start_time, new.end_time);
  v_old text := private.status_of(old.status, old.event_date, old.end_date, old.start_time, old.end_time);
begin
  if v_new <> v_old and v_new in ('COMPLETED', 'CANCELLED') then
    perform private.notify(private.audience(new.id), new.id, 'EVENT_STATUS', case v_new when 'CANCELLED' then 'Event cancelled' else 'Event completed' end,
      format(case v_new when 'CANCELLED' then '%s has been cancelled.' else '%s has finished. Thank you for taking part.' end, new.name), '/portal/my-events/' || new.id);
  end if;
  if (new.event_date, new.end_date, new.start_time, new.end_time, new.venue) is distinct from (old.event_date, old.end_date, old.start_time, old.end_time, old.venue) then
    perform private.notify_schedule_change(new.id, format('The date, time or venue of %s has changed.', new.name), '/portal/my-events/' || new.id);
  end if;
  return new;
end $$;

/** As before, and that an event has started or ended. */
create or replace function private.remind() returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v record;
begin
  -- Two pages asking at once must not make two.
  perform pg_advisory_xact_lock(hashtext('eventops.remind:' || v_me));
  for v in
    select e.id, x.type, x.title, x.message, x.url
    from public.event_registrations r
    join public.participants p on p.id = r.participant_id and p.user_id = v_me
    join public.events e on e.id = r.event_id and e.status not in ('DRAFT', 'CANCELLED')
    left join public.event_portal_settings s on s.event_id = e.id
    cross join lateral (select (e.event_date + e.start_time) at time zone 'Asia/Kolkata' as starts, (coalesce(e.end_date, e.event_date) + e.end_time) at time zone 'Asia/Kolkata' as ends) t
    cross join lateral (select private.status_of(e.status, e.event_date, e.end_date, e.start_time, e.end_time) as status) c
    cross join lateral (values
      (c.status <> 'COMPLETED' and t.starts > now() and t.starts <= now() + interval '24 hours', 'REMINDER', 'Starting soon',
       format('%s starts on %s at %s, at %s.', e.name, to_char(e.event_date, 'FMDD FMMonth'), to_char(e.start_time, 'FMHH12:MI am'), e.venue), '/portal/my-events/' || e.id),
      (c.status <> 'COMPLETED' and s.payment_deadline > now() and s.payment_deadline <= now() + interval '48 hours'
         and (r.payment_status = 'REJECTED' or (r.payment_status = 'PENDING' and not exists (select 1 from public.payment_submissions m where m.registration_id = r.id))),
       'REMINDER', 'Payment receipt needed', format('Send your receipt for %s by %s.', e.name, to_char(s.payment_deadline at time zone 'Asia/Kolkata', 'FMDD FMMonth, FMHH12:MI am')), '/portal/events/' || e.id || '/payment'),
      -- An event that follows its times starts and ends without anybody saving it, so this is where people are told.
      (e.status = 'AUTO' and c.status = 'ACTIVE', 'EVENT_STATUS', 'Event started', format('%s has started.', e.name), '/portal/my-events/' || e.id),
      (e.status = 'AUTO' and c.status = 'COMPLETED' and t.ends > now() - interval '2 days', 'EVENT_STATUS', 'Event completed',
       format('%s has finished. Thank you for taking part.', e.name), '/portal/my-events/' || e.id)
    ) x (due, type, title, message, url)
    where r.registration_status <> 'CANCELLED' and x.due
  loop
    -- The words hold the time, so moving the event reminds people again.
    if not exists (select 1 from public.notifications n where n.recipient_user_id = v_me and n.event_id = v.id and n.type = v.type and n.message = v.message) then
      perform private.notify(array[v_me], v.id, v.type, v.title, v.message, v.url);
    end if;
  end loop;
end $$;

create or replace function public.save_portal_settings(p_event_id uuid, p_input jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old text; v_new text; v_cols text; v_name text; v_was text; v_is text;
begin
  perform private.require_admin();
  perform private.require_event(p_event_id);
  v_cols := private.columns_of(p_input, array['is_published', 'portal_status', 'end_date', 'banner_url', 'objectives', 'eligibility', 'event_format', 'organising_team', 'links',
    'registration_opens_at', 'registration_closes_at', 'registration_fee', 'payment_method', 'payment_upi_id', 'payment_instructions', 'payment_deadline', 'require_student_number',
    'team_min', 'team_max', 'registration_fields']);
  insert into public.event_portal_settings (event_id) values (p_event_id) on conflict do nothing;
  select s.portal_status, private.portal_status_of(private.status_of(e.status, e.event_date, e.end_date, e.start_time, e.end_time), s.portal_status, e.status = 'AUTO', s.registration_opens_at, s.registration_closes_at) into v_old, v_was
  from public.event_portal_settings s join public.events e on e.id = s.event_id where s.event_id = p_event_id for update of s;
  execute format('update public.event_portal_settings t set (%1$s) = (select %1$s from jsonb_populate_record(null::public.event_portal_settings, $1)) where event_id = $2', v_cols) using p_input, p_event_id;
  select s.portal_status, private.portal_status_of(private.status_of(e.status, e.event_date, e.end_date, e.start_time, e.end_time), s.portal_status, e.status = 'AUTO', s.registration_opens_at, s.registration_closes_at) into v_new, v_is
  from public.event_portal_settings s join public.events e on e.id = s.event_id where s.event_id = p_event_id;
  perform private.log(p_event_id, 'PORTAL_SETTINGS_CHANGED', 'event', p_event_id, jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(p_input) k)));
  if v_new <> v_old and v_is <> v_was then
    select name into v_name from public.events where id = p_event_id;
    perform private.notify(private.audience(p_event_id), p_event_id, 'EVENT_STATUS', 'Event status changed', format('%s is now: %s.', v_name, lower(replace(v_is, '_', ' '))), '/portal/my-events/' || p_event_id);
  end if;
end $$;
