-- PARTICIPANT PORTAL, part 3: who may read what.
-- As before, nobody writes to a table directly. Every policy for participants asks for the
-- PARTICIPANT role first, so nothing here widens what staff can see.

create function private.my_registered_event_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.event_id from public.event_registrations r join public.participants p on p.id = r.participant_id
  where p.user_id = auth.uid() and r.registration_status <> 'CANCELLED' and private.is_participant()
$$;
create function private.my_confirmed_event_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.event_id from public.event_registrations r join public.participants p on p.id = r.participant_id
  where p.user_id = auth.uid() and r.registration_status = 'CONFIRMED' and private.is_participant()
$$;
create function private.my_registration_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.event_registrations r join public.participants p on p.id = r.participant_id
  where p.user_id = auth.uid() and private.is_participant()
$$;
/** Published events, for any participant, and the ones they are registered for. */
create function private.my_portal_event_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.id from public.events e join public.event_portal_settings s on s.event_id = e.id
  where s.is_published and e.status <> 'DRAFT' and private.is_participant()
  union select private.my_registered_event_ids()
$$;

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'STAFF')
$$;
/** The events a staff member may write announcements for. */
create function private.my_announcer_event_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select event_id from public.event_staff where staff_user_id = auth.uid() and can_announce and private.is_staff()
$$;

alter table public.event_portal_settings enable row level security;
alter table public.payment_submissions enable row level security;
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
alter table public.event_milestones enable row level security;
alter table public.event_schedule enable row level security;
alter table public.event_resources enable row level security;
alter table public.event_rules enable row level security;
alter table public.notifications enable row level security;

-- Participants, in the tables that were already here
create policy "portal events" on public.events for select to authenticated using (id in (select private.my_portal_event_ids()));
create policy "own registrations" on public.event_registrations for select to authenticated using (id in (select private.my_registration_ids()));
create policy "own participant record" on public.participants for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_participant()));
create policy "own attendance" on public.attendance for select to authenticated using (registration_id in (select private.my_registration_ids()));

-- Participants, admins and assigned staff, in the new ones
create policy "portal settings" on public.event_portal_settings for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()) or event_id in (select private.my_portal_event_ids()));

create policy "own payments, or all for admins" on public.payment_submissions for select to authenticated
  using ((select private.is_admin()) or registration_id in (select private.my_registration_ids()));

create policy "announcements for organisers" on public.announcements for select to authenticated
  using ((select private.is_admin())
    or event_id in (select private.my_announcer_event_ids())
    or (status = 'PUBLISHED' and published_at <= now() and (select private.is_staff()) and (event_id is null or event_id in (select private.my_event_ids()))));
create policy "published announcements" on public.announcements for select to authenticated
  using (status = 'PUBLISHED' and published_at <= now() and (select private.is_participant()) and (
    (visibility = 'PUBLIC' and (event_id is null or event_id in (select private.my_portal_event_ids())))
    or (visibility = 'EVENT' and event_id in (select private.my_portal_event_ids()))
    or (visibility = 'REGISTERED' and event_id in (select private.my_registered_event_ids()))));
create policy "own reads" on public.announcement_reads for select to authenticated using (user_id = (select auth.uid()));

create policy "milestones for organisers" on public.event_milestones for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));
create policy "published milestones" on public.event_milestones for select to authenticated
  using (is_published and event_id in (select private.my_portal_event_ids()));

create policy "schedule for organisers" on public.event_schedule for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));
create policy "published schedule of own events" on public.event_schedule for select to authenticated
  using (is_published and event_id in (select private.my_registered_event_ids()));

create policy "rules for organisers" on public.event_rules for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));
create policy "published rules" on public.event_rules for select to authenticated
  using (is_published and event_id in (select private.my_portal_event_ids()));

create policy "resources for organisers" on public.event_resources for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));
create policy "published resources" on public.event_resources for select to authenticated
  using (is_published and (
    (visibility = 'PUBLIC' and event_id in (select private.my_portal_event_ids()))
    or (visibility = 'REGISTERED' and event_id in (select private.my_registered_event_ids()))
    or (visibility = 'CONFIRMED' and event_id in (select private.my_confirmed_event_ids()))));

create policy "own notifications" on public.notifications for select to authenticated using (recipient_user_id = (select auth.uid()));

-- Receipts. Paths start with the owner's user ID. No policy lets anyone upload, change or delete.
create policy "receipts: own, or all for admins" on storage.objects for select to authenticated
  using (bucket_id = 'payment-receipts' and ((select private.is_admin()) or (storage.foldername(name))[1] = (select auth.uid())::text));

-- Payments are the admins' business, in the activity log too.
drop policy "audit log of assigned events" on public.audit_logs;
create policy "audit log of assigned events" on public.audit_logs for select to authenticated
  using ((select private.is_admin())
         or (event_id in (select private.my_event_ids()) and entity_type not in ('event_staff', 'payment_submission')));

-- Rules about records ----------------------------------------------------------------

/** Nobody is let in or given anything on a registration that isn't confirmed. */
create function private.require_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.event_registrations where id = new.registration_id and registration_status = 'PENDING') then
    perform private.fail('VALIDATION_ERROR', 'This registration isn''t confirmed yet. The payment has to be approved first.');
  end if;
  return new;
end $$;
create trigger require_confirmed before insert on public.attendance for each row execute function private.require_confirmed();
create trigger require_confirmed before insert on public.goodie_issues for each row execute function private.require_confirmed();

/** Whether someone could register now, and if not, why. */
create function private.registration_state(p_event_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when e.status in ('DRAFT', 'COMPLETED', 'CANCELLED') or not s.is_published then 'CLOSED'
    when s.portal_status = 'UPCOMING' then 'NOT_OPEN'
    when s.portal_status <> 'REGISTRATION_OPEN' then 'CLOSED'
    when s.registration_opens_at > now() then 'NOT_OPEN'
    when s.registration_closes_at <= now() then 'CLOSED'
    when private.places_left(e) <= 0 then 'FULL'
    else 'OPEN' end
  from public.events e join public.event_portal_settings s on s.event_id = e.id where e.id = p_event_id
$$;

/** Someone waiting for approval holds a place, or approving them could overfill the event. */
create or replace function private.places_left(p_event public.events) returns int
language sql stable set search_path = '' as $$
  select p_event.capacity - count(*)::int from public.event_registrations where event_id = p_event.id and registration_status <> 'CANCELLED'
$$;

-- Views ------------------------------------------------------------------------------

create view public.portal_events with (security_invoker = true) as
select e.id, e.name, e.description, e.event_date, e.start_time, e.end_time, e.venue,
       case when e.status in ('COMPLETED', 'CANCELLED') then e.status else s.portal_status end as current_status,
       private.registration_state(e.id) as registration_state,
       s.event_id, s.is_published, s.end_date, s.banner_url, s.objectives, s.eligibility, s.event_format, s.organising_team, s.links,
       s.registration_opens_at, s.registration_closes_at, s.registration_fee, s.payment_method, s.payment_upi_id, s.payment_instructions, s.payment_deadline,
       s.require_student_number, s.team_min, s.team_max, s.registration_fields
from public.events e join public.event_portal_settings s on s.event_id = e.id;

create view public.my_registrations with (security_invoker = true) as
select r.id, r.event_id, r.code, r.registration_number, r.registration_status, r.payment_status, r.amount_due, r.registration_source, r.registration_data,
       r.submitted_at, r.approved_at, r.created_at, case when r.registration_status = 'CONFIRMED' then r.qr_token end as qr_token,
       coalesce(r.registration_data ->> 'name', p.full_name) as full_name, a.checked_in_at
from public.event_registrations r
join public.participants p on p.id = r.participant_id
left join public.attendance a on a.registration_id = r.id
where p.user_id = (select auth.uid());

create view public.payment_details with (security_invoker = true) as
select s.id, s.registration_id, r.event_id, s.amount, s.payment_reference, s.receipt_storage_path, s.receipt_name, s.receipt_type, s.receipt_size, s.status,
       s.rejection_reason, s.uploaded_at, s.reviewed_at, case when private.is_admin() then private.person_name(s.reviewed_by) end as reviewed_by_name,
       r.code, r.registration_number, r.registration_status, r.registration_data,
       coalesce(r.registration_data ->> 'name', p.full_name) as full_name, coalesce(r.registration_data ->> 'email', p.email) as email,
       coalesce(r.registration_data ->> 'phone', p.phone) as phone, e.name as event_name
from public.payment_submissions s
join public.event_registrations r on r.id = s.registration_id
join public.participants p on p.id = r.participant_id
join public.events e on e.id = r.event_id;

create view public.announcement_details with (security_invoker = true) as
select a.*, e.name as event_name, case when not private.is_participant() then private.person_name(a.created_by) end as created_by_name,
       exists (select 1 from public.announcement_reads x where x.announcement_id = a.id and x.user_id = (select auth.uid())) as is_read
from public.announcements a left join public.events e on e.id = a.event_id;

create view public.notification_details with (security_invoker = true) as
select n.*, e.name as event_name from public.notifications n left join public.events e on e.id = n.event_id;

-- The organisers' lists show what was entered for the event, not what a profile says today.
create or replace view public.registration_details with (security_invoker = true) as
select r.id, r.event_id, r.participant_id, r.code, r.registration_number, r.qr_token, r.registration_status, r.created_at,
       d.full_name, d.email, d.phone, d.college, d.department, d.year,
       a.id as attendance_id, a.checked_in_at, a.method, private.person_name(a.checked_in_by) as checked_in_by_name,
       lower(concat_ws(' ', d.full_name, r.code, r.registration_number, d.email, d.phone, regexp_replace(d.phone, '\D', '', 'g'), r.registration_data ->> 'studentNumber')) as search_text,
       r.payment_status, r.amount_due, r.registration_source, r.registration_data
from public.event_registrations r
join public.participants p on p.id = r.participant_id
cross join lateral (select
  coalesce(r.registration_data ->> 'name', p.full_name) as full_name, coalesce(r.registration_data ->> 'email', p.email) as email,
  coalesce(r.registration_data ->> 'phone', p.phone) as phone, coalesce(r.registration_data ->> 'college', p.college) as college,
  coalesce(r.registration_data ->> 'department', p.department) as department, coalesce(r.registration_data ->> 'year', p.year) as year) d
left join public.attendance a on a.registration_id = r.id;

create or replace view public.issue_details with (security_invoker = true) as
select i.id, i.event_id, i.registration_id, i.goodie_id, i.quantity, i.issued_at,
       r.code, r.registration_number, coalesce(r.registration_data ->> 'name', p.full_name) as full_name, g.item_name, private.person_name(i.issued_by) as issued_by_name
from public.goodie_issues i
join public.event_registrations r on r.id = i.registration_id
join public.participants p on p.id = r.participant_id
join public.goodies g on g.id = i.goodie_id;

-- Supabase grants everything on new tables and views to these roles. Take that back.
do $$
declare t text;
begin
  foreach t in array array['event_portal_settings', 'payment_submissions', 'announcements', 'announcement_reads', 'event_milestones', 'event_schedule', 'event_resources',
    'event_rules', 'notifications', 'portal_events', 'my_registrations', 'payment_details', 'announcement_details', 'notification_details'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
