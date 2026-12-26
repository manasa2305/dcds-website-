-- Inventory and distribution. Every change of stock leaves an inventory movement.

create function private.lock_goodie(p_event_id uuid, p_goodie_id uuid) returns public.goodies
language plpgsql set search_path = '' as $$
declare v public.goodies;
begin
  select * into v from public.goodies where id = p_goodie_id and event_id = p_event_id for no key update;
  if not found then perform private.fail('NOT_FOUND', 'This item is no longer in the inventory.'); end if;
  return v;
end $$;

create function public.create_goodie(p_event_id uuid, p_input jsonb) returns public.goodies
language plpgsql security definer set search_path = '' as $$
declare v public.goodies; v_me uuid := private.require_admin(); v_stock int := (p_input ->> 'initialStock')::int;
begin
  perform private.require_event(p_event_id);
  insert into public.goodies (event_id, item_name, description, initial_stock, total_stock, available_stock, max_per_person, low_stock_at, staff_can_issue)
  values (p_event_id, p_input ->> 'name', coalesce(p_input ->> 'description', ''), v_stock, v_stock, v_stock,
          (p_input ->> 'maxPerParticipant')::int, (p_input ->> 'lowStockAt')::int, (p_input ->> 'staffCanIssue')::boolean)
  on conflict (event_id, lower(item_name)) do nothing returning * into v;
  if v.id is null then perform private.fail('DUPLICATE', format('%s is already in the inventory.', p_input ->> 'name')); end if;
  if v_stock > 0 then
    insert into public.inventory_movements (goodie_id, movement_type, quantity, reason, performed_by) values (v.id, 'STOCK_IN', v_stock, 'Opening stock', v_me);
  end if;
  perform private.log(p_event_id, 'GOODIE_CREATED', 'goodie', v.id, jsonb_build_object('name', v.item_name, 'quantity', v_stock));
  return v;
end $$;

/** Settings only, and only the ones that were sent. Stock changes go through adjust_stock. */
create function public.update_goodie(p_event_id uuid, p_goodie_id uuid, p_input jsonb) returns public.goodies
language plpgsql security definer set search_path = '' as $$
declare v public.goodies;
begin
  perform private.require_admin();
  v := private.lock_goodie(p_event_id, p_goodie_id);
  if exists (select 1 from public.goodies where event_id = p_event_id and id <> p_goodie_id and lower(item_name) = lower(p_input ->> 'name')) then
    perform private.fail('DUPLICATE', format('%s is already in the inventory.', p_input ->> 'name'));
  end if;
  update public.goodies set
    item_name = coalesce(p_input ->> 'name', item_name), description = coalesce(p_input ->> 'description', description),
    max_per_person = coalesce((p_input ->> 'maxPerParticipant')::int, max_per_person),
    low_stock_at = coalesce((p_input ->> 'lowStockAt')::int, low_stock_at),
    staff_can_issue = coalesce((p_input ->> 'staffCanIssue')::boolean, staff_can_issue)
  where id = p_goodie_id returning * into v;
  perform private.log(p_event_id, 'GOODIE_UPDATED', 'goodie', v.id, jsonb_build_object('name', v.item_name, 'fields', (select jsonb_agg(k) from jsonb_object_keys(p_input) k)));
  return v;
end $$;

/** A positive quantity is a delivery, a negative one a correction for items lost or miscounted. */
create function public.adjust_stock(p_event_id uuid, p_goodie_id uuid, p_quantity int, p_reason text default null) returns public.goodies
language plpgsql security definer set search_path = '' as $$
declare v public.goodies; v_me uuid := private.require_admin();
begin
  v := private.lock_goodie(p_event_id, p_goodie_id);
  if p_quantity = 0 then perform private.fail('VALIDATION_ERROR', 'Enter a quantity other than 0.'); end if;
  if v.available_stock + p_quantity < 0 then
    perform private.fail('OUT_OF_STOCK', format('Only %s of %s left, so %s can''t be taken away.', v.available_stock, v.item_name, -p_quantity));
  end if;
  update public.goodies set total_stock = total_stock + p_quantity, available_stock = available_stock + p_quantity where id = p_goodie_id returning * into v;
  insert into public.inventory_movements (goodie_id, movement_type, quantity, reason, performed_by)
  values (v.id, case when p_quantity > 0 then 'STOCK_IN' else 'ADJUSTMENT' end, p_quantity, p_reason, v_me);
  perform private.log(p_event_id, 'STOCK_CHANGED', 'goodie', v.id, jsonb_build_object('name', v.item_name, 'quantity', p_quantity, 'reason', p_reason));
  return v;
end $$;

/**
 * Hands an item over. Locking the goodie makes everyone issuing it take turns, so the
 * stock, the person's limit and a repeated request are all judged on settled figures.
 */
create function public.issue_goodie(p_event_id uuid, p_registration_id uuid, p_goodie_id uuid, p_quantity int, p_request_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.require_event(p_event_id); v_goodie public.goodies; v_repeat public.goodie_issues; v_status text; v_name text; v_code text; v_had int; v_id uuid;
begin
  v_goodie := private.lock_goodie(p_event_id, p_goodie_id);

  if p_request_id is not null then
    select * into v_repeat from public.goodie_issues where request_id = p_request_id;
    if found then
      if (v_repeat.registration_id, v_repeat.goodie_id, v_repeat.quantity, v_repeat.issued_by) is distinct from (p_registration_id, p_goodie_id, p_quantity, v_me) then
        perform private.fail('DUPLICATE', 'This request ID was already used for something else.');
      end if;
      return jsonb_build_object('repeated', true, 'issue', (select to_jsonb(d) from public.issue_details d where d.id = v_repeat.id));
    end if;
  end if;

  select r.registration_status, r.code, p.full_name into v_status, v_code, v_name
  from public.event_registrations r join public.participants p on p.id = r.participant_id
  where r.id = p_registration_id and r.event_id = p_event_id for share of r;
  if not found then perform private.fail('NOT_FOUND', 'This participant is no longer in the event.'); end if;
  if v_status = 'CANCELLED' then perform private.fail('VALIDATION_ERROR', 'This registration was cancelled.'); end if;
  if not v_goodie.staff_can_issue and not private.is_admin() then perform private.fail('FORBIDDEN', format('Only an admin can issue %s.', v_goodie.item_name)); end if;
  if p_quantity is null or p_quantity < 1 then perform private.fail('VALIDATION_ERROR', 'Enter 1 or more.'); end if;
  if p_quantity > v_goodie.available_stock then perform private.fail('OUT_OF_STOCK', format('Only %s of %s left.', v_goodie.available_stock, v_goodie.item_name)); end if;
  select coalesce(sum(quantity), 0) into v_had from public.goodie_issues where goodie_id = p_goodie_id and registration_id = p_registration_id;
  if v_had + p_quantity > v_goodie.max_per_person then
    perform private.fail('LIMIT_REACHED', case when v_had = 0 then format('Each person may have %s of %s.', v_goodie.max_per_person, v_goodie.item_name)
      else format('%s has already received %s of %s allowed.', v_name, v_had, v_goodie.max_per_person) end);
  end if;

  insert into public.goodie_issues (registration_id, goodie_id, event_id, quantity, issued_by, request_id)
  values (p_registration_id, p_goodie_id, p_event_id, p_quantity, v_me, coalesce(p_request_id, gen_random_uuid())) returning id into v_id;
  update public.goodies set available_stock = available_stock - p_quantity where id = p_goodie_id;
  insert into public.inventory_movements (goodie_id, movement_type, quantity, reason, performed_by)
  values (p_goodie_id, 'DISTRIBUTION', -p_quantity, format('Issued to %s', v_code), v_me);
  perform private.log(p_event_id, 'GOODIE_ISSUED', 'goodie_issue', v_id, jsonb_build_object('name', v_goodie.item_name, 'quantity', p_quantity, 'code', v_code));
  return jsonb_build_object('repeated', false, 'issue', (select to_jsonb(d) from public.issue_details d where d.id = v_id));
end $$;
