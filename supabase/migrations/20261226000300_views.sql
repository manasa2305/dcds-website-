-- What the API reads. security_invoker makes each view obey the policies of the person asking.

create view public.event_details with (security_invoker = true) as
select e.*,
       (select count(*) from public.event_registrations r where r.event_id = e.id and r.registration_status = 'CONFIRMED')::int as registered_count,
       (select count(*) from public.attendance a where a.event_id = e.id)::int as present_count
from public.events e;

create view public.registration_details with (security_invoker = true) as
select r.id, r.event_id, r.participant_id, r.code, r.registration_number, r.qr_token, r.registration_status, r.created_at,
       p.full_name, p.email, p.phone, p.college, p.department, p.year,
       a.id as attendance_id, a.checked_in_at, a.method, private.person_name(a.checked_in_by) as checked_in_by_name,
       lower(concat_ws(' ', p.full_name, r.code, r.registration_number, p.email, p.phone, regexp_replace(p.phone, '\D', '', 'g'))) as search_text
from public.event_registrations r
join public.participants p on p.id = r.participant_id
left join public.attendance a on a.registration_id = r.id;

create view public.issue_details with (security_invoker = true) as
select i.id, i.event_id, i.registration_id, i.goodie_id, i.quantity, i.issued_at,
       r.code, r.registration_number, p.full_name, g.item_name, private.person_name(i.issued_by) as issued_by_name
from public.goodie_issues i
join public.event_registrations r on r.id = i.registration_id
join public.participants p on p.id = r.participant_id
join public.goodies g on g.id = i.goodie_id;

create view public.audit_details with (security_invoker = true) as
select l.*, private.person_name(l.user_id) as user_name, e.name as event_name
from public.audit_logs l
left join public.events e on e.id = l.event_id;

revoke all on public.event_details, public.registration_details, public.issue_details, public.audit_details from anon, authenticated;
grant select on public.event_details, public.registration_details, public.issue_details, public.audit_details to authenticated, service_role;
