-- Every question to the assistant costs money, so there is a limit for each person and for everyone together.
-- Only who asked and when is kept, for two days. Never the question or the answer.

create table public.assistant_questions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  asked_at timestamptz not null default clock_timestamp()
);
create index assistant_questions_asked_idx on public.assistant_questions (asked_at, user_id);
alter table public.assistant_questions enable row level security;
revoke all on public.assistant_questions from anon, authenticated;

/** Counts a question before it is answered. Fails when the person, or everyone together, has asked too many. */
create function public.count_assistant_question() returns void
language plpgsql security definer set search_path = '' as $$
declare v_recent int; v_mine int; v_all int;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role in ('ADMIN', 'STAFF')) then
    perform private.fail('FORBIDDEN', 'The assistant is for organisers.');
  end if;
  perform pg_advisory_xact_lock(hashtext('assistant_questions'));
  delete from public.assistant_questions where asked_at < now() - interval '2 days';
  select count(*) filter (where user_id = auth.uid() and asked_at > now() - interval '5 minutes'), count(*) filter (where user_id = auth.uid()), count(*)
    into v_recent, v_mine, v_all from public.assistant_questions where asked_at > now() - interval '1 day';
  if v_recent >= 15 then perform private.fail('LIMIT_REACHED', 'That''s a lot of questions at once. Wait a few minutes and ask again.'); end if;
  if v_mine >= 100 then perform private.fail('LIMIT_REACHED', 'You''ve asked 100 questions in a day, which is the limit. The figures are also on the Overview and Reports pages.'); end if;
  if v_all >= 500 then perform private.fail('LIMIT_REACHED', 'The assistant has reached its limit for the day. The figures are also on the Overview and Reports pages.'); end if;
  insert into public.assistant_questions (user_id) values (auth.uid());
end $$;
revoke execute on function public.count_assistant_question() from public, anon, authenticated;
grant execute on function public.count_assistant_question() to authenticated;
