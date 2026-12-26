-- DSCS EventOps: tables, constraints and indexes.
--
-- Two additions repeat a column on purpose: attendance and goodie_issues carry event_id,
-- tied to their registration by a composite foreign key. That lets the database itself
-- refuse a record that mixes two events, and keeps the security policies simple.

create schema if not exists private;
comment on schema private is 'Helpers for policies and functions. Not exposed through the API.';

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

/** Tells whether two entries are the same person. A team may share one email, so the name counts too. */
create function private.identity_key(p_name text, p_email text, p_phone text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_email is not null then 'email:' || lower(p_email)
    when p_phone is not null then 'phone:' || right(regexp_replace(p_phone, '\D', '', 'g'), 10)
  end || '|' || lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g'))
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  email text not null,
  role text not null default 'STAFF' check (role in ('ADMIN', 'STAFF')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  description text not null default '',
  event_date date not null,
  start_time time not null default '09:00',
  end_time time not null default '18:00',
  venue text not null,
  capacity integer not null check (capacity > 0),
  status text not null default 'UPCOMING' check (status in ('DRAFT', 'UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  -- Together these make the short participant code, such as CTF-001. Numbers are never reused.
  code_prefix text not null,
  last_code_number integer not null default 0,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_end_after_start check (end_time > start_time)
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (btrim(full_name) <> ''),
  email text check (email like '%_@_%'),
  phone text check (phone ~ '^\+?[0-9 -]{7,16}$'),
  college text,
  department text,
  year text,
  -- Null when there is neither an email nor a phone number, because a name alone proves nothing.
  identity_key text generated always as (private.identity_key(full_name, email, phone)) stored unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete restrict,
  participant_id uuid not null references public.participants (id) on delete restrict,
  registration_number text not null check (btrim(registration_number) <> ''),
  code text not null,
  -- 244 random bits. Holds nothing about the person and grants nothing by itself.
  qr_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  registration_status text not null default 'CONFIRMED' check (registration_status in ('CONFIRMED', 'CANCELLED')),
  created_at timestamptz not null default clock_timestamp(), -- keeps the order of an imported list
  unique (event_id, participant_id),
  unique (event_id, code),
  unique (id, event_id)
);
create unique index event_registrations_number_key on public.event_registrations (event_id, lower(registration_number));
create index event_registrations_participant_idx on public.event_registrations (participant_id);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique,
  event_id uuid not null,
  checked_in_at timestamptz not null default now(),
  checked_in_by uuid not null references public.profiles (id),
  method text not null check (method in ('MANUAL', 'QR')),
  created_at timestamptz not null default now(),
  foreign key (registration_id, event_id) references public.event_registrations (id, event_id) on delete restrict
);
create index attendance_event_idx on public.attendance (event_id, checked_in_at desc);

create table public.goodies (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete restrict,
  item_name text not null check (btrim(item_name) <> ''),
  description text not null default '',
  initial_stock integer not null check (initial_stock >= 0),
  -- Everything ever received. What has been handed out is total_stock - available_stock.
  total_stock integer not null check (total_stock >= 0),
  available_stock integer not null,
  max_per_person integer not null default 1 check (max_per_person > 0),
  low_stock_at integer not null default 0 check (low_stock_at >= 0),
  staff_can_issue boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, event_id),
  constraint goodies_stock_never_negative check (available_stock between 0 and total_stock)
);
create unique index goodies_name_key on public.goodies (event_id, lower(item_name));

create table public.goodie_issues (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null,
  goodie_id uuid not null,
  event_id uuid not null,
  quantity integer not null check (quantity > 0),
  issued_by uuid not null references public.profiles (id),
  issued_at timestamptz not null default now(),
  -- Sent again on a retry, so a lost connection can't hand the same thing out twice.
  request_id uuid not null unique default gen_random_uuid(),
  foreign key (registration_id, event_id) references public.event_registrations (id, event_id) on delete restrict,
  foreign key (goodie_id, event_id) references public.goodies (id, event_id) on delete restrict
);
create index goodie_issues_event_idx on public.goodie_issues (event_id, issued_at desc);
create index goodie_issues_entitlement_idx on public.goodie_issues (goodie_id, registration_id);
create index goodie_issues_registration_idx on public.goodie_issues (registration_id);

create table public.event_staff (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  staff_user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (staff_user_id, event_id)
);
create index event_staff_event_idx on public.event_staff (event_id);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  goodie_id uuid not null references public.goodies (id) on delete restrict,
  movement_type text not null check (movement_type in ('STOCK_IN', 'ADJUSTMENT', 'DISTRIBUTION')),
  -- Signed: what came in is positive, what went out is negative. They add up to available_stock.
  quantity integer not null check (quantity <> 0),
  reason text,
  performed_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);
create index inventory_movements_goodie_idx on public.inventory_movements (goodie_id, created_at desc);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  event_id uuid references public.events (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_event_idx on public.audit_logs (event_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

create trigger touch before update on public.profiles for each row execute function private.touch_updated_at();
create trigger touch before update on public.events for each row execute function private.touch_updated_at();
create trigger touch before update on public.participants for each row execute function private.touch_updated_at();
create trigger touch before update on public.goodies for each row execute function private.touch_updated_at();
