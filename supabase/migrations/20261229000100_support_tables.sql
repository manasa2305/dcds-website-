-- SUPPORT TICKETS, part 1: tables, who may read them, and the first categories.
-- As everywhere else, nobody writes to a table directly. Participants see their own tickets, admins all of
-- them, and staff the ones assigned to them or in a category that an admin has given them.

create table public.support_settings (
  id boolean primary key default true check (id),
  -- 4 MB is also the most that the site's host accepts in one request.
  max_file_mb integer not null default 4 check (max_file_mb between 1 and 4),
  max_files integer not null default 5 check (max_files between 0 and 10),
  -- A resolved ticket closes by itself after this many days. Empty: only by hand.
  auto_close_days integer default 7 check (auto_close_days between 1 and 90),
  -- For so many days a participant can reopen a closed ticket by replying. 0: never.
  reopen_days integer not null default 14 check (reopen_days between 0 and 365),
  -- What a participant's reply does to a ticket that waits for them, or was resolved.
  reply_status text not null default 'OPEN' check (reply_status in ('OPEN', 'IN_PROGRESS')),
  updated_at timestamptz not null default now()
);
insert into public.support_settings default values;

create table public.support_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  description text not null default '',
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index support_categories_name_key on public.support_categories (lower(name));

create table public.support_category_fields (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.support_categories (id) on delete cascade,
  field_label text not null check (btrim(field_label) <> ''),
  field_type text not null default 'TEXT' check (field_type in ('TEXT', 'LONG_TEXT', 'EMAIL', 'NUMBER', 'DATE', 'SELECT')),
  is_required boolean not null default false,
  help text,
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  -- { "min": 5, "max": 80 }: characters for text, the value for a number.
  validation_rules jsonb not null default '{}' check (jsonb_typeof(validation_rules) = 'object'),
  display_order integer not null default 0,
  constraint support_select_has_options check (field_type <> 'SELECT' or jsonb_array_length(options) > 0)
);
create index support_category_fields_idx on public.support_category_fields (category_id, display_order);

/** Which staff handle which category. Admins handle everything and aren't listed. */
create table public.support_category_agents (
  category_id uuid not null references public.support_categories (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (user_id, category_id)
);

create sequence public.support_ticket_number_seq;
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  -- Names and addresses are kept as they were, so a ticket still makes sense after an account is gone.
  user_id uuid references public.profiles (id) on delete set null,
  requester_name text not null,
  contact_email text not null,
  category_id uuid not null references public.support_categories (id) on delete restrict,
  subject text not null check (length(subject) between 5 and 120),
  description text not null check (length(description) between 20 and 5000),
  status text not null default 'OPEN' check (status in ('OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED')),
  priority text not null default 'NORMAL' check (priority in ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  assigned_agent_id uuid references public.profiles (id) on delete set null,
  -- Made by the form. Sending the same form twice gives the same ticket.
  request_id uuid not null,
  user_seen_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  closed_at timestamptz,
  unique (user_id, request_id)
);
create index support_tickets_user_idx on public.support_tickets (user_id, updated_at desc);
create index support_tickets_queue_idx on public.support_tickets (status, updated_at desc);
create index support_tickets_category_idx on public.support_tickets (category_id);
create index support_tickets_agent_idx on public.support_tickets (assigned_agent_id);

create table public.support_ticket_field_values (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  -- The question as it was asked. Changing or removing a field later doesn't touch old tickets.
  field_id uuid references public.support_category_fields (id) on delete set null,
  label text not null,
  value text not null,
  display_order integer not null default 0
);
create index support_ticket_field_values_idx on public.support_ticket_field_values (ticket_id, display_order);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  sender_role text not null check (sender_role in ('USER', 'SUPPORT')),
  message text not null check (length(message) between 1 and 5000),
  is_internal_note boolean not null default false,
  request_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (ticket_id, request_id),
  constraint support_notes_are_from_support check (sender_role = 'SUPPORT' or not is_internal_note)
);
create index support_messages_idx on public.support_messages (ticket_id, created_at);
create index support_messages_sender_idx on public.support_messages (sender_id, created_at desc);

create table public.support_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  -- Empty: sent with the ticket itself.
  message_id uuid references public.support_messages (id) on delete cascade,
  uploaded_by uuid references public.profiles (id) on delete set null,
  storage_path text not null unique,
  original_filename text not null,
  mime_type text not null,
  file_size integer not null,
  created_at timestamptz not null default clock_timestamp()
);
create index support_attachments_ticket_idx on public.support_attachments (ticket_id, created_at);
create index support_attachments_uploader_idx on public.support_attachments (uploaded_by, created_at desc);

create table public.support_ticket_activity (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  -- Empty: it happened by itself.
  actor_id uuid references public.profiles (id) on delete set null,
  activity_type text not null check (activity_type in ('CREATED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'ASSIGNED', 'USER_REPLIED', 'SUPPORT_REPLIED', 'NOTE_ADDED', 'FILE_ADDED')),
  old_value text,
  new_value text,
  created_at timestamptz not null default clock_timestamp()
);
create index support_ticket_activity_idx on public.support_ticket_activity (ticket_id, created_at);

/** Emails to send, and what became of them. Saved together with the change they are about, and sent afterwards. */
create table public.support_notification_logs (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  event_type text not null check (event_type in ('TICKET_CREATED', 'AGENT_REPLIED', 'INFO_REQUESTED', 'USER_REPLIED', 'STATUS_CHANGED', 'RESOLVED')),
  recipient text not null,
  subject text not null,
  body text not null,
  -- The page the email links to, without the site's address.
  link text not null,
  delivery_status text not null default 'PENDING' check (delivery_status in ('PENDING', 'SENDING', 'SENT', 'FAILED')),
  attempts integer not null default 0,
  error_message text,
  queued_at timestamptz not null default now(),
  attempted_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index support_notification_logs_waiting_idx on public.support_notification_logs (queued_at) where delivery_status <> 'SENT';

create trigger touch before update on public.support_settings for each row execute function private.touch_updated_at();
create trigger touch before update on public.support_categories for each row execute function private.touch_updated_at();

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('REGISTRATION', 'PAYMENT', 'ANNOUNCEMENT', 'SCHEDULE', 'EVENT_STATUS', 'CTF_UPDATE', 'REMINDER', 'SUPPORT'));

-- Who may read what ---------------------------------------------------------------------

create function private.own_support_ticket_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.support_tickets where user_id = auth.uid() and private.is_participant()
$$;
create function private.handled_support_ticket_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.support_tickets t
  where private.is_admin() or (private.is_staff() and (t.assigned_agent_id = auth.uid()
    or t.category_id in (select category_id from public.support_category_agents where user_id = auth.uid())))
$$;
create function private.is_support_note(p_message_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_internal_note from public.support_messages where id = p_message_id), false)
$$;
/** For a category that has since been switched off, which its participants can no longer read. */
create function private.support_category_name(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$ select name from public.support_categories where id = p_id $$;

do $$
declare t text;
begin
  foreach t in array array['support_settings', 'support_categories', 'support_category_fields', 'support_category_agents', 'support_tickets', 'support_ticket_field_values',
    'support_messages', 'support_attachments', 'support_ticket_activity', 'support_notification_logs'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy "support settings" on public.support_settings for select to authenticated using (true);
create policy "support categories" on public.support_categories for select to authenticated
  using ((select private.is_admin()) or (select private.is_staff()) or (is_active and (select private.is_participant())));
-- Follows the categories the reader can see.
create policy "support fields" on public.support_category_fields for select to authenticated using (category_id in (select id from public.support_categories));
create policy "support agents" on public.support_category_agents for select to authenticated using ((select private.is_admin()) or user_id = (select auth.uid()));

create policy "own tickets" on public.support_tickets for select to authenticated using (id in (select private.own_support_ticket_ids()));
create policy "handled tickets" on public.support_tickets for select to authenticated using (id in (select private.handled_support_ticket_ids()));
create policy "answers of visible tickets" on public.support_ticket_field_values for select to authenticated
  using (ticket_id in (select private.own_support_ticket_ids()) or ticket_id in (select private.handled_support_ticket_ids()));

create policy "own conversation, without notes" on public.support_messages for select to authenticated
  using (not is_internal_note and ticket_id in (select private.own_support_ticket_ids()));
create policy "handled conversations" on public.support_messages for select to authenticated using (ticket_id in (select private.handled_support_ticket_ids()));

create policy "own files, without those of notes" on public.support_attachments for select to authenticated
  using (ticket_id in (select private.own_support_ticket_ids()) and not private.is_support_note(message_id));
create policy "files of handled tickets" on public.support_attachments for select to authenticated using (ticket_id in (select private.handled_support_ticket_ids()));

create policy "own history" on public.support_ticket_activity for select to authenticated
  using (activity_type in ('CREATED', 'STATUS_CHANGED', 'USER_REPLIED', 'SUPPORT_REPLIED') and ticket_id in (select private.own_support_ticket_ids()));
create policy "history of handled tickets" on public.support_ticket_activity for select to authenticated using (ticket_id in (select private.handled_support_ticket_ids()));

create policy "support emails for admins" on public.support_notification_logs for select to authenticated using ((select private.is_admin()));

-- Private, like receipts: the server puts files here after checking them, and nobody else can.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-attachments', 'support-attachments', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- Whoever can see the attachment's record can open the file.
create policy "support files" on storage.objects for select to authenticated
  using (bucket_id = 'support-attachments' and exists (select 1 from public.support_attachments a where a.storage_path = objects.name));

-- Views ---------------------------------------------------------------------------------

create view public.support_ticket_details with (security_invoker = true) as
select t.id, t.ticket_number, t.requester_name, t.contact_email, t.category_id, private.support_category_name(t.category_id) as category_name, t.subject, t.description,
       t.status, t.priority, t.assigned_agent_id, case when not private.is_participant() then private.person_name(t.assigned_agent_id) end as assigned_agent_name,
       t.created_at, t.updated_at, t.resolved_at, t.closed_at,
       t.status <> 'CLOSED' or t.closed_at + make_interval(days => s.reopen_days) > now() as can_reply,
       exists (select 1 from public.support_messages m where m.ticket_id = t.id and m.sender_role = 'SUPPORT' and not m.is_internal_note and m.created_at > t.user_seen_at) as has_new_reply,
       coalesce((select m.sender_role from public.support_messages m where m.ticket_id = t.id and not m.is_internal_note order by m.created_at desc limit 1), 'USER') as last_message_from
from public.support_tickets t cross join public.support_settings s;

create view public.support_message_details with (security_invoker = true) as
select m.id, m.ticket_id, m.sender_role, m.message, m.is_internal_note, m.created_at, m.sender_id = (select auth.uid()) as is_mine,
       case when not private.is_participant() then private.person_name(m.sender_id) end as sender_name
from public.support_messages m;

create view public.support_activity_details with (security_invoker = true) as
select a.id, a.ticket_id, a.activity_type, a.old_value, a.new_value, a.created_at, case when not private.is_participant() then private.person_name(a.actor_id) end as actor_name
from public.support_ticket_activity a;

do $$
declare t text;
begin
  foreach t in array array['support_settings', 'support_categories', 'support_category_fields', 'support_category_agents', 'support_tickets', 'support_ticket_field_values',
    'support_messages', 'support_attachments', 'support_ticket_activity', 'support_notification_logs', 'support_ticket_details', 'support_message_details', 'support_activity_details'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
revoke all on sequence public.support_ticket_number_seq from anon, authenticated;

-- The first categories. From here on, admins change them in EventOps.
with c as (
  insert into public.support_categories (name, description, display_order) values
    ('Account & Login', 'Trouble with your account, password or profile', 1),
    ('Payments & Refunds', 'Failed or double payments, receipts and refund requests', 2),
    ('Technical Issues', 'Something on this site is broken or shows an error', 3),
    ('Privacy & Data', 'See, correct or delete the data we hold about you', 4),
    ('Age / Verification', 'Questions about proving your age or identity', 5),
    ('Other', 'Anything that doesn''t fit the other categories', 6)
  returning id, name)
insert into public.support_category_fields (category_id, field_label, field_type, is_required, help, options, validation_rules, display_order)
select c.id, f.label, f.type, f.required, f.help, f.options::jsonb, f.rules::jsonb, f.position
from c join (values
  ('Account & Login', 'VIT registration ID', 'TEXT', false, null, '[]', '{"max": 40}', 1),
  ('Account & Login', 'Registered email', 'EMAIL', true, null, '[]', '{}', 2),
  ('Account & Login', 'Error message', 'TEXT', false, 'Never write your password here.', '[]', '{"max": 300}', 3),
  ('Payments & Refunds', 'Transaction ID', 'TEXT', true, 'The UPI or bank reference. Never a PIN or card number.', '[]', '{"max": 80}', 1),
  ('Payments & Refunds', 'Payment date', 'DATE', true, null, '[]', '{}', 2),
  ('Payments & Refunds', 'Amount in rupees', 'NUMBER', true, null, '[]', '{"min": 1, "max": 1000000}', 3),
  ('Technical Issues', 'Platform', 'SELECT', true, null, '["Android phone", "iPhone or iPad", "Windows computer", "Mac", "Other"]', '{}', 1),
  ('Technical Issues', 'Browser', 'TEXT', false, 'For example: Chrome', '[]', '{"max": 80}', 2),
  ('Technical Issues', 'Steps to reproduce', 'LONG_TEXT', true, 'What did you do, and what happened then?', '[]', '{"max": 2000}', 3),
  ('Privacy & Data', 'Request type', 'SELECT', true, null, '["See my data", "Correct my data", "Delete my data"]', '{}', 1),
  ('Privacy & Data', 'Account email', 'EMAIL', true, null, '[]', '{}', 2),
  ('Age / Verification', 'Request type', 'SELECT', true, null, '["Age", "Identity", "Something else"]', '{}', 1),
  ('Age / Verification', 'Relevant reference', 'TEXT', false, 'Not a government ID number.', '[]', '{"max": 80}', 2),
  ('Other', 'Issue summary', 'TEXT', true, null, '[]', '{"max": 200}', 1)
) f (category, label, type, required, help, options, rules, position) on f.category = c.name;
