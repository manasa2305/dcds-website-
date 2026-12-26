-- Who may do what.
--
-- Reading:  signed-in people read the tables directly, filtered by the policies below.
-- Writing:  nobody may write to a table directly, not even an admin. Every change goes
--           through a function in the later migrations. Each one checks the caller's role
--           and event, applies the stock and duplicate rules, and writes the audit log.
--           So the rules hold even for someone calling Supabase with the public key.

-- Profiles ---------------------------------------------------------------------------

/** Every new account starts as STAFF with no events. Nothing in the sign-up data can change that. */
create function private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id,
          coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1), 'Unnamed'),
          coalesce(new.email, ''));
  return new;
end $$;
create trigger eventops_user_created after insert on auth.users for each row execute function private.on_auth_user_created();

create function private.on_auth_email_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;
create trigger eventops_email_changed after update of email on auth.users for each row
  when (old.email is distinct from new.email) execute function private.on_auth_email_changed();

-- Checks -----------------------------------------------------------------------------
-- The role is read from profiles each time, never from the token, so a change applies at once.

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'ADMIN')
$$;

create function private.my_event_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select event_id from public.event_staff where staff_user_id = auth.uid()
$$;

/** Lets staff see who recorded something without opening colleagues' profiles to them. */
create function private.person_name(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select full_name from public.profiles where id = p_id
$$;

/** Refuses with words for the organiser. The hint is the code the API returns. */
create function private.fail(p_code text, p_message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_message, hint = p_code;
end $$;

create function private.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  if not private.is_admin() then perform private.fail('FORBIDDEN', 'Only an admin can do this.'); end if;
  return auth.uid();
end $$;

create function private.require_event(p_event_id uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  if private.is_admin() then
    if not exists (select 1 from public.events where id = p_event_id) then
      perform private.fail('NOT_FOUND', 'This event doesn''t exist.');
    end if;
  elsif not exists (select 1 from public.event_staff where staff_user_id = auth.uid() and event_id = p_event_id) then
    perform private.fail('FORBIDDEN', 'You aren''t assigned to this event.');
  end if;
  return auth.uid();
end $$;

create function private.log(p_event_id uuid, p_action text, p_entity_type text, p_entity_id uuid, p_metadata jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (user_id, event_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), p_event_id, p_action, p_entity_type, p_entity_id, p_metadata)
$$;

-- Row level security -----------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.participants enable row level security;
alter table public.event_registrations enable row level security;
alter table public.attendance enable row level security;
alter table public.goodies enable row level security;
alter table public.goodie_issues enable row level security;
alter table public.event_staff enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.audit_logs enable row level security;

-- "(select ...)" makes Postgres work each check out once per query instead of once per row.
create policy "own profile, or all for admins" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "assigned events, or all for admins" on public.events for select to authenticated
  using ((select private.is_admin()) or id in (select private.my_event_ids()));

create policy "registrations of assigned events" on public.event_registrations for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));

create policy "participants of assigned events" on public.participants for select to authenticated
  using ((select private.is_admin()) or id in (
    select r.participant_id from public.event_registrations r where r.event_id in (select private.my_event_ids())));

create policy "attendance of assigned events" on public.attendance for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));

create policy "goodies of assigned events" on public.goodies for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));

create policy "issues of assigned events" on public.goodie_issues for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));

create policy "own assignments, or all for admins" on public.event_staff for select to authenticated
  using (staff_user_id = (select auth.uid()) or (select private.is_admin()));

create policy "stock movements for admins" on public.inventory_movements for select to authenticated
  using ((select private.is_admin()));

-- Staff see what happened in their own events, except who was assigned. The rest is for admins.
create policy "audit log of assigned events" on public.audit_logs for select to authenticated
  using ((select private.is_admin())
         or (event_id in (select private.my_event_ids()) and entity_type <> 'event_staff'));

-- Supabase grants every privilege on new tables to these roles. Take that back.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

revoke all on schema private from public;
revoke all on all functions in schema private from public;
grant usage on schema private to authenticated, service_role;
-- Only what the policies and views call. The rest runs inside functions that have checked the caller.
grant execute on function private.is_admin(), private.my_event_ids(), private.person_name(uuid) to authenticated, service_role;
