-- Dashboard figures. These run as the caller, so the policies decide what is counted.

create function public.event_stats(p_event_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'registered', (select count(*) from public.event_registrations where event_id = p_event_id and registration_status = 'CONFIRMED'),
    'present', (select count(*) from public.attendance where event_id = p_event_id),
    'checkIns', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'count', n) order by at), '[]') from (
      select date_bin('15 minutes', checked_in_at, timestamptz '2000-01-01 00:00+00') as at, count(*) as n
      from public.attendance where event_id = p_event_id group by 1) b),
    'goodies', (select coalesce(jsonb_agg(to_jsonb(g) order by g.created_at, g.id), '[]') from public.goodies g where g.event_id = p_event_id),
    'recentCheckIns', (select coalesce(jsonb_agg(to_jsonb(r) order by r.checked_in_at desc), '[]') from (
      select * from public.registration_details where event_id = p_event_id and checked_in_at is not null order by checked_in_at desc limit 6) r),
    'recentIssues', (select coalesce(jsonb_agg(to_jsonb(i) order by i.issued_at desc), '[]') from (
      select * from public.issue_details where event_id = p_event_id order by issued_at desc limit 6) i),
    -- Check-ins and issues have lists of their own.
    'activity', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]') from (
      select * from public.audit_details where event_id = p_event_id and action not in ('CHECKED_IN', 'GOODIE_ISSUED') order by created_at desc limit 6) l))
$$;

create function public.overall_stats() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'totalEvents', (select count(*) from public.events),
    'activeEvents', (select count(*) from public.events where status = 'ACTIVE'),
    'totalRegistrations', (select count(*) from public.event_registrations where registration_status = 'CONFIRMED'),
    'totalAttendance', (select count(*) from public.attendance),
    'totalGoodiesStock', (select coalesce(sum(total_stock), 0) from public.goodies),
    'totalGoodiesDistributed', (select coalesce(sum(total_stock - available_stock), 0) from public.goodies),
    'recentActivity', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]') from (
      select * from public.audit_details order by created_at desc limit 10) l))
$$;

-- Functions are open to everyone by default, so close ours and open the ones the API calls.
do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.proowner = current_user::regrole loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function private.is_admin(), private.my_event_ids(), private.person_name(uuid) to authenticated, service_role;
grant execute on function
  public.create_event(jsonb), public.update_event(uuid, jsonb),
  public.register_participant(uuid, jsonb), public.import_participants(uuid, jsonb),
  public.update_registration(uuid, uuid, jsonb), public.remove_registration(uuid, uuid),
  public.set_staff(uuid, text, text, uuid[]),
  public.check_in(uuid, uuid), public.check_in_by_qr(uuid, text),
  public.create_goodie(uuid, jsonb), public.update_goodie(uuid, uuid, jsonb), public.adjust_stock(uuid, uuid, int, text),
  public.issue_goodie(uuid, uuid, uuid, int, uuid),
  public.event_stats(uuid), public.overall_stats()
to authenticated;
