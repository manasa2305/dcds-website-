-- Who has been sent an invitation to set up their account. Supabase Auth makes the links, sends the emails
-- and keeps the passwords. This only remembers what was asked for and how it went, so that a list of 300
-- can be sent in parts, and nobody gets the same email twice by accident.

create table public.account_invitations (
  -- One row for each person, however often it is sent.
  participant_id uuid primary key references public.participants (id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING', 'SENDING', 'SENT', 'FAILED')),
  attempts integer not null default 0,
  error_message text,
  requested_by uuid references public.profiles (id) on delete set null,
  queued_at timestamptz not null default clock_timestamp(),
  attempted_at timestamptz,
  sent_at timestamptz
);
create index account_invitations_waiting_idx on public.account_invitations (queued_at) where status in ('PENDING', 'SENDING');
create index account_invitations_attempted_idx on public.account_invitations (attempted_at);

alter table public.account_invitations enable row level security;
revoke all on public.account_invitations from anon, authenticated;
grant select on public.account_invitations to authenticated;
create policy "admins see invitations" on public.account_invitations for select to authenticated using ((select private.is_admin()));

/**
 * An admin asks for invitations. Only for people who have an account and haven't set a password. One that is
 * waiting stays as it is, and one that was sent goes again only when `p_again` says so, five minutes later at the earliest.
 */
create function public.queue_account_invitations(p_participant_ids uuid[], p_again boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_admin(); v_count int;
begin
  insert into public.account_invitations as i (participant_id, requested_by)
  select p.id, v_me from public.participants p join public.profiles u on u.id = p.user_id
  where p.id = any (p_participant_ids) and u.role = 'PARTICIPANT' and u.must_change_password
  order by p.id
  on conflict (participant_id) do update
    set status = 'PENDING', error_message = null, requested_by = v_me, queued_at = clock_timestamp()
    where i.status = 'FAILED' or (i.status = 'SENDING' and i.attempted_at < now() - interval '5 minutes')
       or (i.status = 'SENT' and p_again and i.sent_at < now() - interval '5 minutes');
  get diagnostics v_count = row_count;
  if v_count > 0 then perform private.log(null, 'INVITATIONS_REQUESTED', 'participant', null, jsonb_build_object('count', v_count)); end if;
  return v_count;
end $$;

-- For the server alone --------------------------------------------------------------------

/** Takes invitations to send. Two servers never get the same one, and together they never start more than `p_per_minute`. */
create function public.claim_account_invitations(p_limit int, p_per_minute int)
returns table (participant_id uuid, user_id uuid, email text, full_name text, registration_ids text, event_names text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_room int;
begin
  perform pg_advisory_xact_lock(hashtext('account_invitations'));
  -- Cut short in the middle. It may have gone out, so a person decides whether to send it again.
  update public.account_invitations i set status = 'FAILED', error_message = 'Sending was interrupted, so it may have arrived.'
  where i.status = 'SENDING' and i.attempted_at < now() - interval '5 minutes';
  -- Set a password by another way since it was asked for.
  delete from public.account_invitations i using public.participants p left join public.profiles u on u.id = p.user_id
  where i.status = 'PENDING' and p.id = i.participant_id and u.must_change_password is not true;

  select p_per_minute - count(*) into v_room from public.account_invitations i where i.attempted_at > clock_timestamp() - interval '1 minute';
  return query
  with taken as (
    update public.account_invitations i set status = 'SENDING', attempts = i.attempts + 1, attempted_at = clock_timestamp()
    where i.participant_id in (select x.participant_id from public.account_invitations x where x.status = 'PENDING' order by x.queued_at, x.participant_id limit greatest(0, least(p_limit, v_room)))
    returning i.participant_id)
  select p.id, u.id, u.email, p.full_name, r.ids, r.names
  from taken t join public.participants p on p.id = t.participant_id join public.profiles u on u.id = p.user_id
  cross join lateral (
    select string_agg(distinct g.registration_number, ', ') as ids, string_agg(distinct e.name, ', ') as names
    from public.event_registrations g join public.events e on e.id = g.event_id
    where g.participant_id = p.id and g.registration_status <> 'CANCELLED' and e.status <> 'CANCELLED') r;
end $$;

/** `p_again`: nothing went out and it wasn't this person's fault, so it goes back in the line. */
create function public.finish_account_invitation(p_participant_id uuid, p_error text default null, p_again boolean default false) returns void
language sql security definer set search_path = '' as $$
  update public.account_invitations set
    status = case when p_again then 'PENDING' when p_error is null then 'SENT' else 'FAILED' end,
    attempts = case when p_again then attempts - 1 else attempts end,
    error_message = left(p_error, 300),
    sent_at = case when p_error is null and not p_again then clock_timestamp() else sent_at end
  where participant_id = p_participant_id and status = 'SENDING'
$$;

revoke execute on function public.queue_account_invitations(uuid[], boolean), public.claim_account_invitations(int, int), public.finish_account_invitation(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.queue_account_invitations(uuid[], boolean) to authenticated;
grant execute on function public.claim_account_invitations(int, int), public.finish_account_invitation(uuid, text, boolean) to service_role;
grant select on public.account_invitations to service_role;
