-- PARTICIPANT PORTAL, part 2: tables.

/** What participants see of an event, and how they register. An event without a row, or not published, isn't in the portal. */
create table public.event_portal_settings (
  event_id uuid primary key references public.events (id) on delete cascade,
  is_published boolean not null default false,
  -- Set by an admin. Registration is open only while this says REGISTRATION_OPEN, and within the dates below.
  portal_status text not null default 'UPCOMING' check (portal_status in
    ('UPCOMING', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'PAYMENT_VERIFICATION', 'BRIEFING', 'LIVE', 'PAUSED', 'COMPLETED', 'CANCELLED')),
  end_date date,
  banner_url text check (banner_url ~ '^https://'),
  objectives text,
  eligibility text,
  event_format text,
  organising_team text,
  links jsonb not null default '[]' check (jsonb_typeof(links) = 'array'),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  registration_fee numeric(10, 2) not null default 0 check (registration_fee >= 0),
  payment_method text,
  payment_upi_id text,
  payment_instructions text,
  payment_deadline timestamptz,
  require_student_number boolean not null default false,
  team_min integer not null default 1 check (team_min >= 1),
  team_max integer not null default 1 check (team_max between 1 and 20),
  -- Extra questions: [{ key, label, type, required, options, help }]
  registration_fields jsonb not null default '[]' check (jsonb_typeof(registration_fields) = 'array'),
  updated_at timestamptz not null default now(),
  constraint portal_team_sizes check (team_max >= team_min),
  constraint portal_registration_dates check (registration_closes_at > registration_opens_at)
);

-- PENDING: registered through the portal, waiting for the payment to be approved. It holds a place.
alter table public.event_registrations drop constraint event_registrations_registration_status_check;
alter table public.event_registrations add constraint event_registrations_registration_status_check check (registration_status in ('PENDING', 'CONFIRMED', 'CANCELLED'));
alter table public.event_registrations
  add column payment_status text not null default 'NOT_REQUIRED' check (payment_status in ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED')),
  add column amount_due numeric(10, 2) not null default 0,
  add column registration_source text not null default 'ORGANISER' check (registration_source in ('ORGANISER', 'PORTAL')),
  -- What was entered at the time. Later changes to the person's profile don't touch it.
  add column registration_data jsonb not null default '{}',
  add column submitted_at timestamptz,
  add column approved_at timestamptz;

create table public.payment_submissions (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.event_registrations (id) on delete restrict,
  amount numeric(10, 2) not null,
  payment_reference text,
  receipt_storage_path text not null unique,
  receipt_name text not null,
  receipt_type text not null,
  receipt_size integer not null,
  -- SUPERSEDED: replaced by the participant before anyone looked at it. Kept, like all the others.
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED')),
  rejection_reason text,
  uploaded_at timestamptz not null default clock_timestamp(),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  constraint payment_rejection_has_reason check (status <> 'REJECTED' or btrim(rejection_reason) <> '')
);
create index payment_submissions_registration_idx on public.payment_submissions (registration_id, uploaded_at desc);
-- One receipt at a time can be waiting or approved.
create unique index payment_submissions_current_key on public.payment_submissions (registration_id) where status in ('PENDING', 'APPROVED');

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  content text not null check (btrim(content) <> ''),
  category text not null default 'GENERAL' check (category in
    ('GENERAL', 'IMPORTANT', 'REGISTRATION', 'PAYMENT', 'CTF_UPDATE', 'CHALLENGE_UPDATE', 'SCHEDULE', 'VENUE', 'RESULTS', 'EMERGENCY')),
  priority text not null default 'NORMAL' check (priority in ('NORMAL', 'HIGH', 'URGENT')),
  -- PUBLIC: every participant. EVENT: anyone looking at the event. REGISTERED: its participants. INTERNAL: admins and its staff.
  visibility text not null default 'REGISTERED' check (visibility in ('PUBLIC', 'EVENT', 'REGISTERED', 'INTERNAL')),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  -- In the future for a scheduled announcement, which nobody but organisers sees until then.
  published_at timestamptz,
  notified_at timestamptz,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint announcements_need_event check (event_id is not null or visibility in ('PUBLIC', 'INTERNAL')),
  constraint announcements_published_when check (status <> 'PUBLISHED' or published_at is not null)
);
create index announcements_event_idx on public.announcements (event_id, published_at desc);
create index announcements_due_idx on public.announcements (published_at) where status = 'PUBLISHED' and notified_at is null;

create table public.announcement_reads (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  unique (user_id, announcement_id)
);

create table public.event_milestones (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  description text,
  milestone_type text not null default 'OTHER' check (milestone_type in
    ('REGISTRATION_OPENS', 'REGISTRATION_CLOSES', 'PAYMENT_DEADLINE', 'TEAM_CONFIRMATION', 'RULES_RELEASE', 'BRIEFING',
     'CTF_START', 'CHALLENGE_RELEASE', 'SUBMISSION_DEADLINE', 'RESULTS', 'PRIZES', 'OTHER')),
  start_at timestamptz not null,
  end_at timestamptz,
  display_order integer not null default 0,
  -- AUTO follows the dates. The others are for when the day doesn't go to plan.
  status text not null default 'AUTO' check (status in ('AUTO', 'UPCOMING', 'CURRENT', 'COMPLETED')),
  is_published boolean not null default false,
  check (end_at > start_at)
);
create index event_milestones_event_idx on public.event_milestones (event_id, display_order);

create table public.event_schedule (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  description text,
  start_at timestamptz not null,
  end_at timestamptz,
  venue text,
  category text not null default 'SESSION' check (category in ('CHECK_IN', 'CEREMONY', 'BRIEFING', 'CHALLENGE', 'SESSION', 'WORKSHOP', 'BREAK', 'DEADLINE', 'OTHER')),
  notes text,
  display_order integer not null default 0,
  is_published boolean not null default false,
  check (end_at > start_at)
);
create index event_schedule_event_idx on public.event_schedule (event_id, start_at);

create table public.event_resources (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  description text,
  resource_type text not null default 'LINK' check (resource_type in ('PLATFORM', 'COMMUNITY', 'HANDBOOK', 'INSTRUCTIONS', 'PREPARATION', 'DOCUMENT', 'LINK')),
  resource_url text not null check (resource_url ~ '^https://'),
  -- CONFIRMED leaves out people whose payment isn't approved, for things like the CTF platform's address.
  visibility text not null default 'REGISTERED' check (visibility in ('PUBLIC', 'REGISTERED', 'CONFIRMED')),
  display_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);
create index event_resources_event_idx on public.event_resources (event_id, display_order);

create table public.event_rules (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  content text not null check (btrim(content) <> ''),
  version integer not null default 1,
  display_order integer not null default 0,
  is_published boolean not null default false,
  updated_at timestamptz not null default now()
);
create index event_rules_event_idx on public.event_rules (event_id, display_order);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  title text not null,
  message text not null,
  type text not null check (type in ('REGISTRATION', 'PAYMENT', 'ANNOUNCEMENT', 'SCHEDULE', 'EVENT_STATUS')),
  related_url text,
  is_read boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index notifications_recipient_idx on public.notifications (recipient_user_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_user_id) where not is_read;

-- Staff may write announcements for an event only when an admin allows it.
alter table public.event_staff add column can_announce boolean not null default false;

create trigger touch before update on public.event_portal_settings for each row execute function private.touch_updated_at();
create trigger touch before update on public.announcements for each row execute function private.touch_updated_at();
create trigger touch before update on public.event_rules for each row execute function private.touch_updated_at();

-- Private: no public addresses. The server puts files here after checking them, so participants have no right to upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-receipts', 'payment-receipts', false, 4194304, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
