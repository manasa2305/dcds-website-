-- INVENTED sample data for trying things out. Don't run it in the project you use for real events.
-- Needs an admin account first (npm run user:create). It adds the records through the same
-- functions as the API, as that admin, so the audit log and stock movements are there too.
do $$
declare v_admin uuid; v_event uuid;
begin
  select id into v_admin from public.profiles where role = 'ADMIN' order by created_at limit 1;
  if v_admin is null then raise exception 'Create an admin first: npm run user:create'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  v_event := public.create_event(jsonb_build_object('name', 'Sample CTF Night', 'description', 'Invented sample event.',
    'date', (now() at time zone 'Asia/Kolkata')::date, 'startTime', '09:00', 'endTime', '18:00', 'venue', 'Sample Auditorium', 'capacity', 350, 'status', 'ACTIVE'));
  perform public.import_participants(v_event, (
    select jsonb_agg(jsonb_build_object('row', n, 'name', 'Sample Person ' || n, 'registrationNumber', 'SAMPLE' || lpad(n::text, 4, '0'),
      'email', 'person' || n || '@example.com', 'phone', '00000' || lpad(n::text, 5, '0'), 'college', 'Sample College'))
    from generate_series(1, 300) n));
  perform public.create_goodie(v_event, '{"name": "T-shirt", "initialStock": 260, "maxPerParticipant": 1, "lowStockAt": 40, "staffCanIssue": true}');
  perform public.create_goodie(v_event, '{"name": "Pen", "initialStock": 600, "maxPerParticipant": 2, "lowStockAt": 80, "staffCanIssue": true}');
  perform public.create_goodie(v_event, '{"name": "Goodie kit", "initialStock": 40, "maxPerParticipant": 1, "lowStockAt": 10, "staffCanIssue": false}');
end $$;
