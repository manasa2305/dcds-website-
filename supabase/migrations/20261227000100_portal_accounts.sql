-- PARTICIPANT PORTAL, part 1: participant accounts.
--
-- Participants sign up by themselves through the same Supabase Auth, so a new account is
-- now a PARTICIPANT. Admins and staff are still made by an admin, which sets the role.

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('ADMIN', 'STAFF', 'PARTICIPANT'));
alter table public.profiles alter column role set default 'PARTICIPANT';

create or replace function private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The role never comes from the sign-up data, which the person signing up controls.
  insert into public.profiles (id, full_name, email, role)
  values (new.id,
          left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1), 'Unnamed'), 120),
          coalesce(new.email, ''), 'PARTICIPANT');
  return new;
end $$;

-- A person's record may belong to an account ----------------------------------------

alter table public.participants add column user_id uuid unique references auth.users (id) on delete set null;
alter table public.participants add column student_number text;

-- An account's record is known by the account alone, never by name and email. Otherwise someone
-- could sign up with another person's and be handed their registrations and passes. That stays
-- so after the account is deleted, when the record is kept for the event's history.
alter table public.participants add column from_account boolean not null default false;
alter table public.participants drop column identity_key;
alter table public.participants add column identity_key text
  generated always as (case when not from_account then private.identity_key(full_name, email, phone) end) stored unique;

/** True only when a confirmation message was sent to the address and its link was opened. */
create function private.email_is_proven(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = p_user_id and confirmation_sent_at is not null and email_confirmed_at >= confirmation_sent_at)
$$;

create function private.is_participant() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'PARTICIPANT')
$$;

create function private.require_participant() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  if not private.is_participant() then perform private.fail('FORBIDDEN', 'This is for participant accounts.'); end if;
  return auth.uid();
end $$;

/** Trims, turns an empty value into null and refuses one that is too long. Strangers can call the portal functions directly. */
create function private.clean(p_value text, p_label text, p_max int, p_required boolean default false) returns text
language plpgsql set search_path = '' as $$
declare v text := nullif(btrim(p_value), '');
begin
  if v is null and p_required then perform private.fail('VALIDATION_ERROR', format('Enter %s.', p_label)); end if;
  if length(v) > p_max then perform private.fail('VALIDATION_ERROR', format('Keep %s under %s characters.', p_label, p_max)); end if;
  return v;
end $$;

/** What a registration keeps of the person, so that later changes to a profile don't rewrite it. */
create function private.snapshot(p public.participants) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('name', p.full_name, 'email', p.email, 'phone', p.phone, 'college', p.college, 'department', p.department, 'year', p.year, 'studentNumber', p.student_number)
$$;

/** The caller's own record, made from the sign-up form the first time it is needed. */
create function private.my_participant() returns public.participants
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_participant(); v public.participants; v_other public.participants; v_profile public.profiles; v_meta jsonb;
begin
  select * into v_profile from public.profiles where id = v_me;
  select * into v from public.participants where user_id = v_me;
  if not found then
    -- Two pages opened at once must not make two.
    perform pg_advisory_xact_lock(hashtext('eventops.participant:' || v_me));
    select * into v from public.participants where user_id = v_me;
    if not found then
      -- Sign-up data can be sent to Supabase without our form, so what isn't valid is left out.
      select coalesce(raw_user_meta_data, '{}') into v_meta from auth.users where id = v_me;
      insert into public.participants (user_id, from_account, full_name, email, phone, college, department, year, student_number)
      values (v_me, true, v_profile.full_name, v_profile.email, case when v_meta ->> 'phone' ~ '^\+?[0-9 -]{7,16}$' then v_meta ->> 'phone' end,
              left(nullif(btrim(v_meta ->> 'college'), ''), 120), left(nullif(btrim(v_meta ->> 'department'), ''), 120),
              left(nullif(btrim(v_meta ->> 'year'), ''), 20), left(nullif(btrim(v_meta ->> 'student_number'), ''), 40))
      returning * into v;
    end if;
  end if;

  -- Registrations that organisers entered for the same name and email become this person's,
  -- but only once they have shown the email is theirs.
  if private.email_is_proven(v_me) then
    select * into v_other from public.participants
    where identity_key = private.identity_key(v_profile.full_name, v_profile.email, null) for update;
    if found then
      update public.event_registrations r set participant_id = v.id, registration_data = private.snapshot(v_other) || r.registration_data
      where r.participant_id = v_other.id and not exists (select 1 from public.event_registrations m where m.event_id = r.event_id and m.participant_id = v.id);
      delete from public.participants p where p.id = v_other.id and not exists (select 1 from public.event_registrations r where r.participant_id = p.id);
      perform private.log(null, 'ACCOUNT_LINKED', 'participant', v.id, jsonb_build_object('name', v.full_name));
    end if;
  end if;
  return v;
end $$;

/** An account's record follows its sign-in address. */
create or replace function private.on_auth_email_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  update public.participants set email = new.email where user_id = new.id;
  return new;
end $$;
