-- SUPPORT TICKETS, part 2: everything that changes a record.

create function private.log_support(p_ticket_id uuid, p_type text, p_old text default null, p_new text default null, p_automatic boolean default false) returns void
language sql set search_path = '' as $$
  insert into public.support_ticket_activity (ticket_id, actor_id, activity_type, old_value, new_value) values (p_ticket_id, case when not p_automatic then auth.uid() end, p_type, p_old, p_new)
$$;

create function private.support_status_name(p_status text) returns text
language sql immutable set search_path = '' as $$
  select case p_status when 'OPEN' then 'Open' when 'IN_PROGRESS' then 'In progress' when 'WAITING_FOR_USER' then 'Waiting for you' when 'RESOLVED' then 'Resolved' else 'Closed' end
$$;

/** Tells the participant, in the portal and by email. */
create function private.tell_support_user(p public.support_tickets, p_event text, p_title text, p_text text) returns void
language plpgsql set search_path = '' as $$
declare v_link text := '/portal/support/tickets/' || p.id;
begin
  if p.user_id is not null then perform private.notify(array[p.user_id], null, 'SUPPORT', p_title, left(p.ticket_number || ': ' || p_text, 300), v_link); end if;
  insert into public.support_notification_logs (ticket_id, event_type, recipient, subject, body, link)
  values (p.id, p_event, p.contact_email, format('[%s] %s', p.ticket_number, p_title), format(E'Ticket %s\n\n%s', p.ticket_number, p_text), v_link);
end $$;

/** Changes the status with everything that belongs to it. Whoever calls this has locked the ticket. */
create function private.set_support_status(p public.support_tickets, p_status text, p_automatic boolean default false) returns public.support_tickets
language plpgsql set search_path = '' as $$
declare v public.support_tickets;
begin
  if p.status = p_status then return p; end if;
  update public.support_tickets set status = p_status, updated_at = clock_timestamp(),
    resolved_at = case when p_status = 'RESOLVED' then clock_timestamp() when p_status = 'CLOSED' then resolved_at end,
    closed_at = case when p_status = 'CLOSED' then clock_timestamp() end
  where id = p.id returning * into v;
  perform private.log_support(p.id, 'STATUS_CHANGED', p.status, p_status, p_automatic);
  return v;
end $$;

/** Closes tickets that were resolved long enough ago. Needs no timer: it runs whenever someone looks at tickets. */
create function public.close_resolved_support_tickets() returns void
language plpgsql security definer set search_path = '' as $$
declare v public.support_tickets; v_days int := (select auto_close_days from public.support_settings);
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  if v_days is null then return; end if;
  for v in select * from public.support_tickets where status = 'RESOLVED' and resolved_at <= now() - make_interval(days => v_days) for update skip locked loop
    v := private.set_support_status(v, 'CLOSED', true);
    perform private.tell_support_user(v, 'STATUS_CHANGED', 'Your ticket is closed', format('It was resolved %s days ago, so it has been closed.', v_days));
  end loop;
end $$;

/** One answer to a category's question: checked, or refused with the question's name. */
create function private.check_support_answer(f public.support_category_fields, p_value text) returns text
language plpgsql set search_path = '' as $$
declare v text; v_min numeric := (f.validation_rules ->> 'min')::numeric; v_max numeric := (f.validation_rules ->> 'max')::numeric; v_number numeric;
begin
  v := private.clean(p_value, f.field_label, case when f.field_type = 'LONG_TEXT' then 5000 else 500 end, f.is_required);
  if v is null then return null; end if;
  if f.field_type in ('TEXT', 'LONG_TEXT') then
    if length(v) < v_min then perform private.fail('VALIDATION_ERROR', format('%s: use %s characters or more.', f.field_label, v_min)); end if;
    if length(v) > v_max then perform private.fail('VALIDATION_ERROR', format('%s: keep this under %s characters.', f.field_label, v_max)); end if;
  elsif f.field_type = 'EMAIL' and v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform private.fail('VALIDATION_ERROR', format('%s: enter a valid email address.', f.field_label));
  elsif f.field_type = 'SELECT' and not f.options ? v then perform private.fail('VALIDATION_ERROR', format('%s: choose one of the options.', f.field_label));
  elsif f.field_type = 'DATE' then
    if v !~ '^\d{4}-\d{2}-\d{2}$' or not pg_input_is_valid(v, 'date') then perform private.fail('VALIDATION_ERROR', format('%s: enter a date.', f.field_label)); end if;
  elsif f.field_type = 'NUMBER' then
    if v !~ '^-?\d{1,12}(\.\d{1,4})?$' then perform private.fail('VALIDATION_ERROR', format('%s: enter a number.', f.field_label)); end if;
    v_number := v::numeric;
    if v_number < v_min then perform private.fail('VALIDATION_ERROR', format('%s: enter %s or more.', f.field_label, v_min)); end if;
    if v_number > v_max then perform private.fail('VALIDATION_ERROR', format('%s: enter %s or less.', f.field_label, v_max)); end if;
  end if;
  return v;
end $$;

/** Answers are { "<field id>": "value" }. The same request ID gives the same ticket, however often it is sent. */
create function public.create_support_ticket(p_request_id uuid, p_category_id uuid, p_input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_participant(); v public.support_tickets; f public.support_category_fields; v_value text; v_email text; v_subject text; v_text text;
begin
  if p_request_id is null then perform private.fail('VALIDATION_ERROR', 'The form has no request ID.'); end if;
  perform pg_advisory_xact_lock(hashtext('eventops.support:' || v_me));
  select * into v from public.support_tickets where user_id = v_me and request_id = p_request_id;
  if found then return v.id; end if;
  if (select count(*) from public.support_tickets where user_id = v_me and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.support_tickets where user_id = v_me and created_at > now() - interval '1 day') >= 15 then
    perform private.fail('LIMIT_REACHED', 'You have sent several tickets in a short time. Add to one of them, or try again later.');
  end if;
  perform 1 from public.support_categories where id = p_category_id and is_active for share;
  if not found then perform private.fail('VALIDATION_ERROR', 'This category isn''t available any more. Choose another one.'); end if;

  v_subject := private.clean(regexp_replace(p_input ->> 'subject', '[[:cntrl:]]+', ' ', 'g'), 'a subject', 120, true);
  if length(v_subject) < 5 then perform private.fail('VALIDATION_ERROR', 'Use 5 characters or more for the subject.'); end if;
  v_text := private.clean(p_input ->> 'description', 'a description', 5000, true);
  if length(v_text) < 20 then perform private.fail('VALIDATION_ERROR', 'Describe the problem in 20 characters or more.'); end if;
  v_email := lower(private.clean(p_input ->> 'contactEmail', 'a contact email', 200, true));
  if v_email !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then perform private.fail('VALIDATION_ERROR', 'Enter a valid email address.'); end if;

  insert into public.support_tickets (ticket_number, user_id, requester_name, contact_email, category_id, subject, description, request_id)
  values (format('SUP-%s-%s', to_char(now() at time zone 'Asia/Kolkata', 'YYYY'), lpad(nextval('public.support_ticket_number_seq')::text, 6, '0')),
    v_me, private.person_name(v_me), v_email, p_category_id, v_subject, v_text, p_request_id) returning * into v;
  for f in select * from public.support_category_fields where category_id = p_category_id order by display_order loop
    v_value := private.check_support_answer(f, p_input -> 'answers' ->> f.id::text);
    if v_value is not null then insert into public.support_ticket_field_values (ticket_id, field_id, label, value, display_order) values (v.id, f.id, f.field_label, v_value, f.display_order); end if;
  end loop;
  perform private.log_support(v.id, 'CREATED', null, 'OPEN');
  perform private.tell_support_user(v, 'TICKET_CREATED', 'We received your ticket', 'The support team will look at it and answer on the ticket''s page.');
  return v.id;
end $$;

/** The ticket, locked, if the caller handles it. Otherwise the same answer as for one that doesn't exist. */
create function private.require_support_ticket(p_ticket_id uuid) returns public.support_tickets
language plpgsql set search_path = '' as $$
declare v public.support_tickets;
begin
  if auth.uid() is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  if not (private.is_admin() or private.is_staff()) then perform private.fail('FORBIDDEN', 'This is for organisers.'); end if;
  select * into v from public.support_tickets where id = p_ticket_id and id in (select private.handled_support_ticket_ids()) for update;
  if not found then perform private.fail('NOT_FOUND', 'This ticket doesn''t exist, or you don''t handle it.'); end if;
  return v;
end $$;

/** A participant's reply on their own ticket. */
create function public.reply_to_my_support_ticket(p_ticket_id uuid, p_request_id uuid, p_message text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_participant(); v public.support_tickets; s public.support_settings; v_id uuid; v_text text; v_to text[];
begin
  if p_request_id is null then perform private.fail('VALIDATION_ERROR', 'The reply has no request ID.'); end if;
  perform public.close_resolved_support_tickets();
  select * into v from public.support_tickets where id = p_ticket_id and user_id = v_me for update;
  if not found then perform private.fail('NOT_FOUND', 'This ticket doesn''t exist.'); end if;
  select id into v_id from public.support_messages where ticket_id = v.id and request_id = p_request_id and sender_id = v_me;
  if found then return v_id; end if;
  if (select count(*) from public.support_messages where sender_id = v_me and created_at > now() - interval '1 hour') >= 20 then
    perform private.fail('LIMIT_REACHED', 'You have sent many replies in a short time. Try again later.');
  end if;
  select * into s from public.support_settings;
  if v.status = 'CLOSED' and v.closed_at + make_interval(days => s.reopen_days) <= now() then perform private.fail('VALIDATION_ERROR', 'This ticket is closed. Submit a new one.'); end if;
  v_text := private.clean(p_message, 'a message', 5000, true);

  insert into public.support_messages (ticket_id, sender_id, sender_role, message, request_id) values (v.id, v_me, 'USER', v_text, p_request_id) returning id into v_id;
  perform private.log_support(v.id, 'USER_REPLIED');
  update public.support_tickets set updated_at = clock_timestamp(), user_seen_at = clock_timestamp() where id = v.id;
  if v.status in ('WAITING_FOR_USER', 'RESOLVED', 'CLOSED') then perform private.set_support_status(v, s.reply_status); end if;

  -- To the person who has it, or whoever handles the category, or the admins when nobody does.
  select array_agg(email) into v_to from public.profiles where id = v.assigned_agent_id and role in ('ADMIN', 'STAFF');
  if v_to is null then
    select array_agg(p.email) into v_to from public.support_category_agents a join public.profiles p on p.id = a.user_id and p.role = 'STAFF' where a.category_id = v.category_id;
  end if;
  if v_to is null then select array_agg(email) into v_to from (select email from public.profiles where role = 'ADMIN' order by created_at limit 10) x; end if;
  insert into public.support_notification_logs (ticket_id, event_type, recipient, subject, body, link)
  select v.id, 'USER_REPLIED', r, format('[%s] New reply from the participant', v.ticket_number), format('Ticket %s has a new reply. Open it to read and answer.', v.ticket_number), '/ops/support/' || v.id from unnest(v_to) r;
  return v_id;
end $$;

/** A public reply, or a note that only organisers see. `p_status` is what the ticket becomes with it. */
create function public.answer_support_ticket(p_ticket_id uuid, p_request_id uuid, p_message text, p_internal boolean default false, p_status text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.support_tickets := private.require_support_ticket(p_ticket_id); v_id uuid; v_text text; v_new text; v_preview text;
begin
  if p_request_id is null then perform private.fail('VALIDATION_ERROR', 'The reply has no request ID.'); end if;
  select id into v_id from public.support_messages where ticket_id = v.id and request_id = p_request_id and sender_id = auth.uid();
  if found then return v_id; end if;
  if p_internal and p_status is not null then perform private.fail('VALIDATION_ERROR', 'A note doesn''t change the status.'); end if;
  if p_status is not null and p_status not in ('IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED') then perform private.fail('VALIDATION_ERROR', 'Choose one of the statuses.'); end if;
  if v.status = 'CLOSED' and not p_internal then perform private.fail('VALIDATION_ERROR', 'This ticket is closed. Change its status first.'); end if;
  v_text := private.clean(p_message, 'a message', 5000, true);

  insert into public.support_messages (ticket_id, sender_id, sender_role, message, is_internal_note, request_id) values (v.id, auth.uid(), 'SUPPORT', v_text, p_internal, p_request_id) returning id into v_id;
  perform private.log_support(v.id, case when p_internal then 'NOTE_ADDED' else 'SUPPORT_REPLIED' end);
  -- A note leaves no trace that the participant could notice, not even a changed date.
  if p_internal then return v_id; end if;
  update public.support_tickets set updated_at = clock_timestamp() where id = v.id;
  v_new := coalesce(p_status, case when v.status = 'OPEN' then 'IN_PROGRESS' else v.status end);
  v := private.set_support_status(v, v_new);
  v_preview := left(v_text, 200) || case when length(v_text) > 200 then '...' else '' end;
  if p_status = 'WAITING_FOR_USER' then perform private.tell_support_user(v, 'INFO_REQUESTED', 'We need more information', v_preview);
  elsif p_status = 'RESOLVED' then perform private.tell_support_user(v, 'RESOLVED', 'Your ticket is resolved', v_preview || E'\n\nIf it still isn''t solved, reply on the ticket''s page.');
  else perform private.tell_support_user(v, 'AGENT_REPLIED', 'New reply from support', v_preview);
  end if;
  return v_id;
end $$;

/** Changes any of { status, priority, assigneeId }. Admins assign to anyone; staff can take a ticket nobody has, and give back their own. */
create function public.update_support_ticket(p_ticket_id uuid, p_changes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.support_tickets := private.require_support_ticket(p_ticket_id); v_status text := p_changes ->> 'status'; v_priority text := p_changes ->> 'priority'; v_to uuid; v_old text;
begin
  if p_changes ? 'assigneeId' then
    v_to := (p_changes ->> 'assigneeId')::uuid;
    if v_to is distinct from v.assigned_agent_id then
      if not private.is_admin() and not ((v.assigned_agent_id is null and v_to = auth.uid()) or (v.assigned_agent_id = auth.uid() and v_to is null)) then
        perform private.fail('FORBIDDEN', 'Only an admin can give a ticket to someone else.');
      end if;
      if v_to is not null and not exists (select 1 from public.profiles where id = v_to and role in ('ADMIN', 'STAFF')) then perform private.fail('VALIDATION_ERROR', 'Choose an organiser.'); end if;
      v_old := private.person_name(v.assigned_agent_id);
      update public.support_tickets set assigned_agent_id = v_to where id = v.id;
      perform private.log_support(v.id, 'ASSIGNED', v_old, private.person_name(v_to));
    end if;
  end if;
  if v_priority is not null and v_priority <> v.priority then
    if v_priority not in ('LOW', 'NORMAL', 'HIGH', 'URGENT') then perform private.fail('VALIDATION_ERROR', 'Choose one of the priorities.'); end if;
    update public.support_tickets set priority = v_priority where id = v.id;
    perform private.log_support(v.id, 'PRIORITY_CHANGED', v.priority, v_priority);
  end if;
  if v_status is not null and v_status <> v.status then
    if v_status not in ('OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED') then perform private.fail('VALIDATION_ERROR', 'Choose one of the statuses.'); end if;
    v := private.set_support_status(v, v_status);
    if v_status = 'RESOLVED' then perform private.tell_support_user(v, 'RESOLVED', 'Your ticket is resolved', 'If it still isn''t solved, reply on the ticket''s page.');
    else perform private.tell_support_user(v, 'STATUS_CHANGED', 'Your ticket changed', format('Its status is now: %s.', private.support_status_name(v_status)));
    end if;
  end if;
end $$;

/** Records a file that the server has checked and stored. Only with one's own ticket or message, soon after sending it. */
create function public.attach_support_file(p_ticket_id uuid, p_message_id uuid, p_path text, p_file_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v public.support_tickets; v_file record; v_id uuid; s public.support_settings; v_sent timestamptz;
begin
  if v_me is null then perform private.fail('UNAUTHENTICATED', 'Sign in first.'); end if;
  if private.is_admin() or private.is_staff() then v := private.require_support_ticket(p_ticket_id);
  else
    perform private.require_participant();
    select * into v from public.support_tickets where id = p_ticket_id and user_id = v_me for update;
    if not found then perform private.fail('NOT_FOUND', 'This ticket doesn''t exist.'); end if;
  end if;
  if p_message_id is null then v_sent := case when v.user_id = v_me then v.created_at end;
  else select created_at into v_sent from public.support_messages where id = p_message_id and ticket_id = v.id and sender_id = v_me;
  end if;
  if v_sent is null then perform private.fail('NOT_FOUND', 'The message this file belongs to doesn''t exist.'); end if;
  if v_sent < now() - interval '1 hour' then perform private.fail('VALIDATION_ERROR', 'Send the file with a new reply.'); end if;
  select * into s from public.support_settings;
  if (select count(*) from public.support_attachments where ticket_id = v.id and message_id is not distinct from p_message_id) >= s.max_files then
    perform private.fail('LIMIT_REACHED', format('The most is %s files at a time.', s.max_files));
  end if;
  if (select count(*) from public.support_attachments where uploaded_by = v_me and created_at > now() - interval '1 hour') >= 40 then
    perform private.fail('LIMIT_REACHED', 'You have sent many files in a short time. Try again later.');
  end if;
  select metadata ->> 'mimetype' as type, (metadata ->> 'size')::int as size into v_file from storage.objects where bucket_id = 'support-attachments' and name = p_path and starts_with(name, v.id || '/');
  if not found then perform private.fail('VALIDATION_ERROR', 'The file wasn''t stored. Upload it again.'); end if;
  if v_file.size > s.max_file_mb * 1024 * 1024 then perform private.fail('VALIDATION_ERROR', format('The file is larger than %s MB.', s.max_file_mb)); end if;
  insert into public.support_attachments (ticket_id, message_id, uploaded_by, storage_path, original_filename, mime_type, file_size)
  values (v.id, p_message_id, v_me, p_path, left(coalesce(nullif(btrim(regexp_replace(p_file_name, '[[:cntrl:]]+', '', 'g')), ''), 'file'), 120), v_file.type, v_file.size) returning id into v_id;
  perform private.log_support(v.id, 'FILE_ADDED');
  return v_id;
end $$;

/** The participant has the ticket open, so its replies aren't new any more. */
create function public.see_support_ticket(p_ticket_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.support_tickets set user_seen_at = clock_timestamp() where id = p_ticket_id and id in (select private.own_support_ticket_ids())
$$;

-- For admins ------------------------------------------------------------------------------

/** { name, description, isActive, displayOrder, fields: [{ id?, label, type, required, help, options, min, max }] }. Fields that aren't in the list are removed; old tickets keep their answers. */
create function public.save_support_category(p_id uuid, p_input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_id; x record; v_field uuid; v_kept uuid[] := '{}'; v_name text;
begin
  perform private.require_admin();
  v_name := private.clean(p_input ->> 'name', 'a name', 60, true);
  if exists (select 1 from public.support_categories where lower(name) = lower(v_name) and id is distinct from p_id) then perform private.fail('DUPLICATE', 'There is already a category with this name.'); end if;
  if p_id is null then
    insert into public.support_categories (name, description, is_active, display_order)
    values (v_name, coalesce(private.clean(p_input ->> 'description', 'the description', 200), ''), coalesce((p_input ->> 'isActive')::boolean, true), coalesce((p_input ->> 'displayOrder')::int, 0)) returning id into v_id;
  else
    update public.support_categories set name = v_name, description = coalesce(private.clean(p_input ->> 'description', 'the description', 200), ''),
      is_active = coalesce((p_input ->> 'isActive')::boolean, is_active), display_order = coalesce((p_input ->> 'displayOrder')::int, display_order) where id = p_id;
    if not found then perform private.fail('NOT_FOUND', 'This category doesn''t exist.'); end if;
  end if;
  if jsonb_array_length(coalesce(p_input -> 'fields', '[]')) > 20 then perform private.fail('VALIDATION_ERROR', 'The most is 20 questions.'); end if;
  for x in select value as f, ordinality::int as position from jsonb_array_elements(coalesce(p_input -> 'fields', '[]')) with ordinality loop
    update public.support_category_fields set field_label = private.clean(x.f ->> 'label', 'the question', 80, true), field_type = x.f ->> 'type', is_required = coalesce((x.f ->> 'required')::boolean, false),
      help = private.clean(x.f ->> 'help', 'the help text', 200), options = coalesce(nullif(x.f -> 'options', 'null'), '[]'), validation_rules = jsonb_strip_nulls(jsonb_build_object('min', x.f -> 'min', 'max', x.f -> 'max')), display_order = x.position
    where id = (x.f ->> 'id')::uuid and category_id = v_id returning id into v_field;
    if not found then
      insert into public.support_category_fields (category_id, field_label, field_type, is_required, help, options, validation_rules, display_order)
      values (v_id, private.clean(x.f ->> 'label', 'the question', 80, true), x.f ->> 'type', coalesce((x.f ->> 'required')::boolean, false), private.clean(x.f ->> 'help', 'the help text', 200),
        coalesce(nullif(x.f -> 'options', 'null'), '[]'), jsonb_strip_nulls(jsonb_build_object('min', x.f -> 'min', 'max', x.f -> 'max')), x.position) returning id into v_field;
    end if;
    v_kept := v_kept || v_field;
  end loop;
  delete from public.support_category_fields where category_id = v_id and id <> all (v_kept);
  perform private.log(null, 'SUPPORT_CATEGORY_SAVED', 'support_category', v_id, jsonb_build_object('name', v_name));
  return v_id;
end $$;

/** The categories a staff member handles. */
create function public.set_support_agent(p_user_id uuid, p_category_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform 1 from public.profiles where id = p_user_id and role = 'STAFF' for share;
  if not found then perform private.fail('NOT_FOUND', 'This staff member doesn''t exist.'); end if;
  if exists (select 1 from unnest(p_category_ids) c where c not in (select id from public.support_categories)) then perform private.fail('NOT_FOUND', 'This category doesn''t exist.'); end if;
  delete from public.support_category_agents where user_id = p_user_id and category_id <> all (p_category_ids);
  insert into public.support_category_agents (user_id, category_id) select p_user_id, c from unnest(p_category_ids) c on conflict do nothing;
  perform private.log(null, 'SUPPORT_AGENT_CHANGED', 'support_agent', p_user_id, jsonb_build_object('name', private.person_name(p_user_id), 'categories', cardinality(p_category_ids)));
end $$;

create function public.save_support_settings(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.support_settings set max_file_mb = (p ->> 'maxFileMb')::int, max_files = (p ->> 'maxFiles')::int, auto_close_days = (p ->> 'autoCloseDays')::int,
    reopen_days = (p ->> 'reopenDays')::int, reply_status = p ->> 'replyStatus' where id;
  perform private.log(null, 'SUPPORT_SETTINGS_CHANGED', 'support_settings', null);
end $$;

create function public.support_metrics() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object(
    'total', count(*), 'open', count(*) filter (where status = 'OPEN'), 'inProgress', count(*) filter (where status = 'IN_PROGRESS'), 'waiting', count(*) filter (where status = 'WAITING_FOR_USER'),
    'resolved', count(*) filter (where status = 'RESOLVED'), 'closed', count(*) filter (where status = 'CLOSED'),
    'unassigned', count(*) filter (where assigned_agent_id is null and status not in ('RESOLVED', 'CLOSED')),
    -- In hours, and the middle one of all: a single forgotten ticket doesn't hide how it usually goes.
    'firstReplyHours', (percentile_cont(0.5) within group (order by extract(epoch from r.at - t.created_at) / 3600))::float8,
    'resolutionHours', (percentile_cont(0.5) within group (order by extract(epoch from t.resolved_at - t.created_at) / 3600))::float8,
    'byCategory', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'total', n.total, 'active', n.active) order by n.total desc, c.name), '[]')
      from public.support_categories c join (select category_id, count(*) as total, count(*) filter (where status not in ('RESOLVED', 'CLOSED')) as active from public.support_tickets group by 1) n on n.category_id = c.id))
  from public.support_tickets t left join lateral (select min(created_at) as at from public.support_messages m where m.ticket_id = t.id and m.sender_role = 'SUPPORT' and not m.is_internal_note) r on true);
end $$;

create function public.retry_support_email(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.support_notification_logs set delivery_status = 'PENDING', attempts = 0, queued_at = now(), attempted_at = null where id = p_id and delivery_status in ('PENDING', 'FAILED');
  if not found then perform private.fail('NOT_FOUND', 'There is no unsent email like this.'); end if;
end $$;

-- For the server alone --------------------------------------------------------------------

/** Takes emails to send, so that two servers never send the same one. Three tries each; after a day an email is old news and waits for an admin. */
create function public.claim_support_emails(p_limit int default 10) returns table (id uuid, recipient text, subject text, body text, link text)
language sql security definer set search_path = '' as $$
  update public.support_notification_logs l set delivery_status = 'SENDING', attempts = l.attempts + 1, attempted_at = now()
  where l.id in (
    select x.id from public.support_notification_logs x
    where x.queued_at > now() - interval '1 day' and x.attempts < 3 and (x.delivery_status = 'PENDING' or (x.delivery_status in ('FAILED', 'SENDING') and x.attempted_at < now() - interval '2 minutes'))
    order by x.queued_at limit p_limit for update skip locked)
  returning l.id, l.recipient, l.subject, l.body, l.link
$$;
create function public.finish_support_email(p_id uuid, p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update public.support_notification_logs set delivery_status = case when p_error is null then 'SENT' else 'FAILED' end, error_message = left(p_error, 300) where id = p_id
$$;

-- Every function here has "support" in its name. Functions are open to everyone by default: close them, then open what is meant to be called.
do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.proname like '%support%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function private.own_support_ticket_ids(), private.handled_support_ticket_ids(), private.is_support_note(uuid), private.support_category_name(uuid) to authenticated, service_role;
grant execute on function
  public.close_resolved_support_tickets(), public.create_support_ticket(uuid, uuid, jsonb), public.reply_to_my_support_ticket(uuid, uuid, text), public.see_support_ticket(uuid),
  public.answer_support_ticket(uuid, uuid, text, boolean, text), public.update_support_ticket(uuid, jsonb), public.attach_support_file(uuid, uuid, text, text),
  public.save_support_category(uuid, jsonb), public.set_support_agent(uuid, uuid[]), public.save_support_settings(jsonb), public.support_metrics(), public.retry_support_email(uuid)
to authenticated;
revoke execute on function public.claim_support_emails(int), public.finish_support_email(uuid, text) from anon, authenticated;
grant execute on function public.claim_support_emails(int), public.finish_support_email(uuid, text) to service_role;
