-- Automatic safety checks, part 3: spoilers that weren't marked, and sorting reports
-- (docs/superpowers/specs/2026-12-19-automatic-checks-design.md).
--  * A review of a recent title that passed the safety check, and isn't marked as a spoiler, may be read
--    by Claude once more before it is shown. If it gives something away it appears blurred, from the
--    first moment. Without an answer (off, at a limit, failed) it is shown as it is.
--  * Our mark (logs.spoiler_auto) is separate from the author's own (contains_spoilers), which is never
--    changed here. A review is blurred when either is true. Its author can take ours off, for good.
--  * Claude may read a report case once, to add a note for staff and up to 30 points to its place in the
--    queue. It never closes, hides or sends anything.
--  * claude_asked is what keeps this within budget: every call is written down there, in the same
--    transaction as claude_reserve and before it is made, for exactly those words. The same words are
--    never asked about again for the same purpose, also after a crash or an edit and an edit back. The
--    rows outlive the post, so one person's calls in 24 hours can be counted and limited too.
--
-- Lock order: the post, its check (check_lock), then check_settings, then claude_asked.
--
-- Backward-compatible: a column and two tables, one more optional argument for checks_finish, and
-- mod_queue returns one more column. feed and title_reviews say "contains_spoilers" for either mark, so
-- every version of the app blurs. The re-created functions are their latest definitions with only that
-- added.

-- ---------------------------------------------------------------- tables

-- Clients can read this but have no grant to write it.
alter table public.logs add column spoiler_auto boolean not null default false;

-- Every question Claude was asked: about what (the check's or case's key), why, and a fingerprint of the
-- words. Every row is one call, and deleting the post leaves it here (claude_person_ok counts them).
-- answer stays null when none came. For a spoiler it is {"spoiler": true or false}, and
-- {"spoiler": false, "cleared": true} once the author said it isn't one.
create table public.claude_asked (
  target_key text not null,
  purpose text not null constraint claude_asked_purpose check (purpose in ('unclear', 'spoiler', 'triage')),
  text_hash text not null,
  -- Who wrote the words, so this goes when their account does.
  user_id uuid not null references public.profiles (id) on delete cascade,
  answer jsonb null,
  asked_at timestamptz not null default now(),
  primary key (target_key, purpose, text_hash)
);
create index claude_asked_user_idx on public.claude_asked (user_id, purpose, asked_at);

-- What Claude thought of a report case, for the words it read. It counts while the case is about those.
create table public.case_triage (
  case_key text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  text_hash text not null,
  note text not null constraint case_triage_note_length check (char_length(note) <= 300),
  severity int not null constraint case_triage_severity check (severity between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (case_key, text_hash)
);
create index case_triage_user_idx on public.case_triage (user_id);

alter table public.claude_asked enable row level security;
alter table public.case_triage enable row level security;
revoke all on public.claude_asked, public.case_triage from anon, authenticated;

-- ---------------------------------------------------------------- helpers (all internal)

create function public.text_hash(p_text text) returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_text, 'UTF8')), 'hex')
$$;

-- The words a report is about, as triage reads them. For a profile its name and bio, never the username.
create function public.case_text(p_kind text, p_snapshot jsonb) returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(case
    when p_kind = 'profile' then concat_ws(E'\n', p_snapshot ->> 'display_name', p_snapshot ->> 'bio')
    else public.report_text(p_kind, p_snapshot)
  end, E' \t\r\n'), '')
$$;

-- Is this a review that may need a spoiler check? A new one that others can't see yet (so imports, posts
-- from before the checks and posts shown early are out), not marked by its author, about a title
-- released in the last 730 days or a show that is still going. No date known: no.
create function public.spoiler_worth_asking(p_check public.content_checks) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_check.kind = 'review' and p_check.priority = 0 and p_check.held_body is not null and coalesce((
    select not l.contains_spoilers and (
        t.release_date >= current_date - 730
        or (t.media_type = 'tv' and (
          t.last_air_date >= current_date - 730
          or (t.status in ('Returning Series', 'In Production') and coalesce(t.release_date, t.last_air_date) is not null)
        )))
    from public.logs l join public.titles t on t.id = l.title_id
    where l.id = p_check.log_id
  ), false)
$$;

-- Remembers that the author says these words, which we blurred, give nothing away.
create function public.spoiler_cleared(p_log_id bigint, p_text text) returns void
language sql
security definer
set search_path = ''
as $$
  update public.claude_asked a set answer = '{"spoiler": false, "cleared": true}'
    where a.target_key = 'review:' || p_log_id and a.purpose = 'spoiler' and a.text_hash = public.text_hash(p_text)
$$;

-- Has this person's share of Claude's calls in the last 24 hours room for one more? Counted from what
-- was written down, so deleting and posting again changes nothing. It takes the lock that claude_reserve
-- takes, and keeps it until the call is written down, so two runs can't both take a person's last one.
create function public.claude_person_ok(p_user uuid, p_purpose text) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int;
begin
  select case p_purpose when 'unclear' then s.claude_person_unclear when 'spoiler' then s.claude_person_spoiler
                        when 'triage' then s.claude_person_triage end
    into v_limit
  from public.check_settings s for update;
  return coalesce((
    select count(*) < v_limit from public.claude_asked a
    where a.user_id = p_user and a.purpose = p_purpose and a.asked_at > now() - interval '24 hours'
  ), false);
end;
$$;

-- ---------------------------------------------------------------- reviews

-- Letting a review through, or changing our own mark, isn't the author's edit.
drop trigger logs_set_updated_at on public.logs;
create trigger logs_set_updated_at
  before update on public.logs
  for each row
  when (coalesce(current_setting('screenbuff.releasing', true), '') <> 'on')
  execute function public.set_updated_at();

-- The author takes their own mark off a review that we blurred as well, without changing the words: they
-- have decided, so ours goes too. Where we hadn't, there is nothing to take off or remember.
create function public.logs_spoiler_choice() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not distinct from new.user_id and new.review is not distinct from old.review then
    perform public.spoiler_cleared(new.id, new.review);
    new.spoiler_auto := false;
  end if;
  return new;
end;
$$;
create trigger logs_spoiler_choice
  before update of contains_spoilers on public.logs
  for each row
  when (old.contains_spoilers and not new.contains_spoilers and old.spoiler_auto)
  execute function public.logs_spoiler_choice();

-- Our mark belongs to the words that are public. When they change it becomes what is remembered about
-- the new ones, so a review and its blur always appear in one update, whoever lets it through. With
-- Claude off nothing new is blurred; staff putting a review back put it back as it was.
-- Runs after logs_text_hold.
create function public.logs_text_spoiler() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.review is null then
    new.spoiler_auto := false;
  elsif new.review is distinct from old.review then
    new.spoiler_auto := coalesce((
      select (a.answer ->> 'spoiler')::boolean from public.claude_asked a
      where a.target_key = 'review:' || new.id and a.purpose = 'spoiler' and a.text_hash = public.text_hash(new.review)
        and (public.is_staff() or exists (select 1 from public.check_settings s where s.enabled and s.claude_enabled))
    ), false);
  end if;
  return new;
end;
$$;
create trigger logs_text_spoiler
  before update of review on public.logs
  for each row execute function public.logs_text_spoiler();

-- "Not a spoiler": the author takes our mark off. These words are never blurred by us again.
create function public.clear_auto_spoiler(p_log_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_review text;
  v_auto boolean;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  select l.review, l.spoiler_auto into v_review, v_auto
  from public.logs l where l.id = p_log_id and l.user_id = uid
  for no key update;
  if not found then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if not v_auto or v_review is null then
    return;
  end if;
  perform public.spoiler_cleared(p_log_id, v_review);
  perform pg_catalog.set_config('screenbuff.releasing', 'on', true);
  update public.logs l set spoiler_auto = false where l.id = p_log_id;
  perform pg_catalog.set_config('screenbuff.releasing', 'off', true);
end;
$$;

-- ---------------------------------------------------------------- the checking service

-- May Claude be asked about this check, now? The only way to ask about a post. "ask": true means the
-- call has been counted and written down: make it exactly once. Otherwise "why":
--   stale  the text has changed, or it isn't waiting for that question
--   used   it was asked before; "answer" is what it said then, null if nothing came back
--   skip   not for this text: it doesn't need the question, or its writer had their share for today
--          (claude_person_ok). Other people's texts go on.
--   limit  Claude is off, or everyone's allowance is used up. Nothing is written down.
-- Purposes: 'unclear' (does it break a rule?) and 'spoiler' (after it passed, before it is shown).
create function public.checks_ask_claude(p_id bigint, p_version int, p_purpose text) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check public.content_checks;
  v_hash text;
  v_answer jsonb;
begin
  if p_purpose is null or p_purpose not in ('unclear', 'spoiler') then
    raise exception 'invalid_purpose';
  end if;
  v_check := public.check_lock(p_id);
  v_hash := public.text_hash(public.check_body(v_check));
  if v_check.id is null or v_check.version is distinct from p_version or v_hash is null
     or v_check.status not in ('pending', 'needs_claude')
     or (p_purpose = 'unclear' and v_check.status <> 'needs_claude')
     or not coalesce((select s.enabled from public.check_settings s), false) then
    return '{"ask": false, "why": "stale", "answer": null}';
  end if;
  select a.answer into v_answer from public.claude_asked a
  where a.target_key = v_check.target_key and a.purpose = p_purpose and a.text_hash = v_hash;
  if found then
    return jsonb_build_object('ask', false, 'why', 'used', 'answer', v_answer);
  end if;
  if (p_purpose = 'spoiler' and not public.spoiler_worth_asking(v_check))
     or not public.claude_person_ok(v_check.user_id, p_purpose) then
    return '{"ask": false, "why": "skip", "answer": null}';
  end if;
  if not public.claude_reserve(p_purpose) then
    return '{"ask": false, "why": "limit", "answer": null}';
  end if;
  insert into public.claude_asked (target_key, purpose, text_hash, user_id)
  values (v_check.target_key, p_purpose, v_hash, v_check.user_id);
  return '{"ask": true}';
end;
$$;

-- Same as 20261220000001_checks_results.sql, plus: what Claude answered is kept for these exact words.
-- p_spoiler: Claude's answer about spoilers, with an approval. It counts only if checks_ask_claude said
-- the question could be asked, and the review and its blur appear in the same update.
drop function public.checks_finish(bigint, int, text, text);
create function public.checks_finish(
  p_id bigint,
  p_version int,
  p_outcome text,
  p_reason text,
  p_spoiler boolean default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check public.content_checks;
  v_outcome text := p_outcome;
begin
  if p_outcome is null or p_outcome not in ('approve', 'reject', 'claude', 'staff', 'retry', 'busy', 'failed') then
    raise exception 'invalid_outcome';
  end if;
  -- Someone at risk is never treated as breaking a rule: no removal, no notice, only a person.
  if v_outcome = 'reject' and public.check_report_reason(p_reason) = 'self_harm' then
    v_outcome := 'staff';
  end if;

  v_check := public.check_lock(p_id);
  if v_check.id is null or v_check.version is distinct from p_version
     or v_check.status not in ('pending', 'needs_claude')
     or (v_outcome = 'claude' and v_check.status <> 'pending')
     or not coalesce((select s.enabled from public.check_settings s), false) then
    return false;
  end if;

  -- What Claude said about these words, if it was asked (checks_ask_claude), before they are shown.
  if v_check.status = 'needs_claude' and v_outcome in ('approve', 'reject', 'staff') then
    update public.claude_asked a set answer = jsonb_build_object('outcome', v_outcome, 'reason', p_reason)
      where a.target_key = v_check.target_key and a.purpose = 'unclear'
        and a.text_hash = public.text_hash(public.check_body(v_check)) and a.answer is null;
  end if;
  if v_outcome = 'approve' and p_spoiler is not null then
    update public.claude_asked a set answer = jsonb_build_object('spoiler', p_spoiler)
      where a.target_key = v_check.target_key and a.purpose = 'spoiler'
        and a.text_hash = public.text_hash(public.check_body(v_check)) and a.answer is null;
  end if;

  case v_outcome
    when 'approve' then
      perform public.check_approve(v_check);
    when 'reject' then
      perform public.check_reject(v_check, p_reason, null);
    when 'staff' then
      perform public.check_to_staff(v_check, p_reason);
    when 'claude' then
      update public.content_checks k
        set status = 'needs_claude', reason = p_reason, lease_until = null, attempts = 0
        where k.id = v_check.id;
    when 'retry', 'busy', 'failed' then
      if v_check.status = 'needs_claude' then
        perform public.check_to_staff(v_check, coalesce(p_reason, v_check.reason, 'failed'));
      else
        update public.content_checks k
          set lease_until = now() + interval '1 minute',
              attempts = case when v_outcome = 'failed' then k.attempts else greatest(k.attempts - 1, 0) end,
              busy_retries = k.busy_retries + (case when v_outcome = 'busy' then 1 else 0 end)
          where k.id = v_check.id;
      end if;
  end case;
  return true;
end;
$$;

-- The next report case for Claude to read, already counted and written down: ask exactly once, then
-- answer with checks_triage_save. Null when there is none, or Claude is off or out of allowance. Each
-- case is handed out once for the words in its newest report, however many reports it gets, and cases
-- about an author who had their share for today are passed over. Only the words, their kind, the title,
-- the reasons and how many reports there are: no comments, and nobody's name or id.
create function public.checks_triage_next() returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case record;
begin
  if not exists (select 1 from public.check_settings s where s.enabled and s.claude_enabled) then
    return null;
  end if;
  -- One at a time (this also keeps the count for one person right): another run that is choosing now will
  -- take care of it.
  if not pg_try_advisory_xact_lock(hashtextextended('checks_triage_next', 0)) then
    return null;
  end if;

  select x.*, public.text_hash(x.words) as hash into v_case
  from (
    select distinct on (r.target_kind || ':' || (r.snapshot ->> 'id'))
      r.target_kind || ':' || (r.snapshot ->> 'id') as key, r.target_kind as kind, r.target_user_id as owner,
      public.case_text(r.target_kind, r.snapshot) as words, r.snapshot as snap, r.id as report_id
    from public.reports r
    where r.status = 'open'
    order by r.target_kind || ':' || (r.snapshot ->> 'id'), r.created_at desc, r.id desc
  ) x
  where x.words is not null and x.key is not null and not exists (
    select 1 from public.claude_asked a
    where a.target_key = x.key and a.purpose = 'triage' and a.text_hash = public.text_hash(x.words)
  ) and public.claude_person_ok(x.owner, 'triage')
  order by x.report_id
  limit 1;
  if not found or not public.claude_reserve('triage') then
    return null;
  end if;
  insert into public.claude_asked (target_key, purpose, text_hash, user_id)
  values (v_case.key, 'triage', v_case.hash, v_case.owner);

  return (
    select jsonb_strip_nulls(jsonb_build_object(
      'case_key', v_case.key, 'hash', v_case.hash, 'kind', v_case.kind, 'text', v_case.words,
      'title_name', t.name, 'year', extract(year from t.release_date)::int, 'type', t.media_type))
    from (select 1) one
    left join public.titles t on t.id = coalesce(
      (v_case.snap ->> 'title_id')::bigint,
      (select l.title_id from public.logs l where l.id = (v_case.snap ->> 'log_id')::bigint))
  ) || (
    select jsonb_build_object(
      'reasons', jsonb_agg(distinct r.reason),
      'reports', count(*))
    from public.reports r
    where r.status = 'open' and r.target_kind = v_case.kind and r.snapshot ->> 'id' = v_case.snap ->> 'id'
  );
end;
$$;

-- Claude's answer about a case. False, and nothing is saved, without a number, or when that question
-- wasn't asked or already has an answer. It only ever adds a note and a number.
create function public.checks_triage_save(p_case_key text, p_hash text, p_severity int, p_note text) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_severity int := least(100, greatest(0, p_severity));
  v_note text := left(btrim(coalesce(p_note, ''), E' \t\r\n'), 300);
  v_user uuid;
begin
  if p_severity is null then
    return false;
  end if;
  update public.claude_asked a set answer = jsonb_build_object('severity', v_severity)
    where a.target_key = p_case_key and a.purpose = 'triage' and a.text_hash = p_hash and a.answer is null
    returning a.user_id into v_user;
  if not found then
    return false;
  end if;
  insert into public.case_triage as c (case_key, user_id, text_hash, note, severity)
  values (p_case_key, v_user, p_hash, v_note, v_severity)
  on conflict (case_key, text_hash) do update
    set note = excluded.note, severity = excluded.severity, updated_at = now();
  return true;
end;
$$;

-- ---------------------------------------------------------------- reading reviews

-- Same as 20261211000000_blocks_mutes.sql, plus: contains_spoilers is true for our mark as well.
create or replace function public.feed(
  p_before_at timestamptz default null,
  p_before_key text default null,
  p_limit int default 20
)
returns table (
  kind text,
  at timestamptz,
  key text,
  actor_id uuid,
  username text,
  display_name text,
  avatar_url text,
  title_id bigint,
  media_type text,
  tmdb_id int,
  title_name text,
  poster_path text,
  rating numeric,
  review text,
  contains_spoilers boolean,
  log_id bigint,
  list_id bigint,
  list_name text,
  list_count int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with followees as (
    select f.followee_id as id
    from public.follows f
    where f.follower_id = (select auth.uid())
      and f.status = 'accepted'
      and f.followee_id <> (select auth.uid())
      and not public.is_muted_by_me(f.followee_id)
  ),
  items as (
    -- Each branch takes only its newest page-worth past the cursor; the outer query merges them.
    (
      select x.* from (
        select
          case when l.review is null then 'logged' else 'reviewed' end as kind,
          l.created_at as at,
          case when l.review is null then 'logged:' else 'reviewed:' end || l.id as key,
          l.user_id as actor_id, l.title_id, l.rating, l.review,
          (l.contains_spoilers or l.spoiler_auto) as contains_spoilers,
          l.id as log_id, null::bigint as list_id, null::text as list_name, null::int as list_count
        from public.logs l
        join followees fo on fo.id = l.user_id
        where l.source = 'app' and l.kind in ('movie', 'show')
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
    union all
    (
      select x.* from (
        select
          'ranked'::text as kind,
          max(tp.created_at) as at,
          'ranked:' || l.id as key,
          l.user_id as actor_id, l.title_id, l.rating, null::text as review, null::boolean as contains_spoilers,
          l.id as log_id, null::bigint as list_id, null::text as list_name, null::int as list_count
        from public.logs l
        join followees fo on fo.id = l.user_id
        join public.top5_picks tp on tp.log_id = l.id
        group by l.id
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
    union all
    (
      select x.* from (
        select
          'listed'::text as kind,
          li.created_at as at,
          'listed:' || li.id as key,
          li.owner_id as actor_id, null::bigint as title_id, null::numeric as rating, null::text as review,
          null::boolean as contains_spoilers, null::bigint as log_id, li.id as list_id, li.name as list_name,
          (select count(*)::int from public.list_entries e where e.list_id = li.id) as list_count
        from public.lists li
        join followees fo on fo.id = li.owner_id
        where li.source = 'app'
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
  )
  select
    i.kind, i.at, i.key, i.actor_id,
    pr.username::text, pr.display_name, pr.avatar_url,
    i.title_id, t.media_type, t.tmdb_id, t.name, t.poster_path,
    i.rating, i.review, i.contains_spoilers,
    i.log_id, i.list_id, i.list_name, i.list_count
  from items i
  join public.profiles pr on pr.id = i.actor_id
  left join public.titles t on t.id = i.title_id
  order by i.at desc, i.key collate "C" desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

-- Same as 20261211000000_blocks_mutes.sql, plus: contains_spoilers is true for our mark as well.
create or replace function public.title_reviews(p_title_id bigint, p_limit int default 20, p_offset int default 0)
returns table (
  log_id bigint,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  rating numeric,
  review text,
  contains_spoilers boolean,
  is_rewatch boolean,
  watched_on date,
  source text,
  like_count int,
  liked_by_me boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select q.id, q.user_id, q.username, q.display_name, q.avatar_url, q.rating, q.review,
         q.contains_spoilers, q.is_rewatch, q.watched_on, q.source, q.like_count, q.liked_by_me
  from (
    select
      l.id, l.user_id, p.username::text as username, p.display_name, p.avatar_url, l.rating, l.review,
      (l.contains_spoilers or l.spoiler_auto) as contains_spoilers, l.is_rewatch, l.watched_on, l.source, l.created_at,
      public.review_like_count(l.id) as like_count,
      exists (
        select 1 from public.review_likes rl
        where rl.log_id = l.id and rl.user_id = (select auth.uid())
      ) as liked_by_me
    from public.logs l
    join public.profiles p on p.id = l.user_id
    where l.title_id = p_title_id
      and l.kind in ('movie', 'show')
      and l.review is not null
      and not public.is_muted_by_me(l.user_id)
  ) q
  order by q.like_count desc, q.created_at desc, q.id desc
  limit least(greatest(coalesce(p_limit, 20), 0), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- ---------------------------------------------------------------- staff

-- Same as 20261220000001_checks_results.sql, plus: Claude's note, and up to 30 points for how serious it
-- thinks the case is. Both count only for the words in the newest report. Whatever the points say, cases
-- where someone may be at risk come before all others: a report or a check that says so.
drop function public.mod_queue();
create function public.mod_queue()
returns table (
  case_key text,
  target_kind text,
  target_user_id uuid,
  username text,
  score int,
  report_count int,
  top_reason text,
  preview text,
  oldest_at timestamptz,
  claude_note text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
  with cases as (
    select
      r.target_kind || ':' || (r.snapshot ->> 'id') as k,
      min(r.target_kind) as kind,
      (array_agg(r.target_user_id))[1] as owner,
      count(*)::int as n,
      max(public.report_reason_weight(r.reason)) as top_weight,
      (array_agg(r.reason order by public.report_reason_weight(r.reason) desc, r.created_at))[1] as top,
      (array_agg(r.snapshot order by r.created_at, r.id))[1] as snap,
      (array_agg(r.snapshot order by r.created_at desc, r.id desc))[1] as latest,
      min(r.created_at) as oldest,
      bool_or(r.reason = 'self_harm') as at_risk
    from public.reports r
    where r.status = 'open'
    group by 1
  ), queue as (
  select
    c.k as q_key, c.kind as q_kind, c.owner as q_owner, p.username::text as q_username,
    (c.top_weight + 5 * (c.n - 1) + coalesce(least(30, greatest(0, round(ct.severity * 0.3))), 0))::int as q_score,
    c.n as q_n, c.top as q_top,
    left(coalesce(
      case when c.kind = 'idea' then concat_ws(' · ', c.snap ->> 'title', c.snap ->> 'body') end,
      c.snap ->> 'review', c.snap ->> 'body', c.snap ->> 'name',
      nullif(concat_ws(' · ', c.snap ->> 'display_name', c.snap ->> 'bio'), ''),
      c.snap ->> 'username'
    ), 200) as q_preview,
    c.oldest as q_oldest, ct.note as q_note,
    c.at_risk or exists (
      select 1 from public.content_checks k
      where k.needs_support and k.status = 'needs_staff'
        and (k.target_key = c.k or (c.kind = 'profile' and k.user_id = c.owner and k.kind in ('display_name', 'bio')))
    ) as q_at_risk
  from cases c
  left join public.profiles p on p.id = c.owner
  left join public.case_triage ct on ct.case_key = c.k and ct.text_hash = public.text_hash(public.case_text(c.kind, c.latest))
  union all
  select
    'check:' || k.id, k.kind, k.user_id, p.username::text,
    public.report_reason_weight(public.check_report_reason(k.reason)), 0, public.check_report_reason(k.reason),
    left(public.check_body(k), 200),
    k.updated_at, null, k.needs_support
  from public.content_checks k
  left join public.profiles p on p.id = k.user_id
  where k.status = 'needs_staff'
  )
  select q.q_key, q.q_kind, q.q_owner, q.q_username, q.q_score, q.q_n, q.q_top, q.q_preview, q.q_oldest, q.q_note
  from queue q
  -- Someone at risk, then the score, then the oldest, then the key.
  order by q.q_at_risk desc, q.q_score desc, q.q_oldest, q.q_key;
end;
$$;

-- Same as 20261220000001_checks_results.sql, plus: triage, Claude's note and severity for a report case (null
-- without one).
create or replace function public.mod_case(p_case_key text) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text := split_part(coalesce(p_case_key, ''), ':', 1);
  v_key text := substr(coalesce(p_case_key, ''), char_length(split_part(coalesce(p_case_key, ''), ':', 1)) + 2);
  v_num bigint;
  v_user uuid;
  v_strikes int;
  v_current jsonb;
  v_check public.content_checks;
  v_hidden_parts jsonb;
  v_open_parts jsonb;
  -- Which reports belong to the case.
  v_report_kind text := v_kind;
  v_report_key text := v_key;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_kind = 'check' then
    select k.* into v_check from public.content_checks k
    where k.id = case when v_key ~ '^[0-9]{1,18}$' then v_key::bigint end
      and (k.status = 'needs_staff' or public.check_auto_removal(k) is not null);
    v_user := v_check.user_id;
    v_report_kind := split_part(v_check.target_key, ':', 1);
    v_report_key := split_part(v_check.target_key, ':', 2);
  else
    select r.target_user_id into v_user
    from public.reports r
    where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
    order by r.created_at
    limit 1;
    select k.* into v_check from public.content_checks k where k.target_key = p_case_key;
  end if;
  if v_user is null then
    raise exception 'case_not_found';
  end if;
  if v_kind <> 'profile' and v_key ~ '^[0-9]{1,18}$' then
    v_num := v_key::bigint;
  end if;

  v_current := case v_kind
    when 'review' then (
      select jsonb_build_object('review', coalesce(l.review, public.held_text('review', l.user_id, l.id)), 'rating', l.rating, 'contains_spoilers', l.contains_spoilers,
                                'title_name', t.name,
                                'removed', exists (select 1 from public.log_review_removals rr where rr.log_id = l.id))
      from public.logs l join public.titles t on t.id = l.title_id where l.id = v_num)
    when 'comment' then (
      select jsonb_build_object('body', c.body, 'log_id', c.log_id, 'list_id', c.list_id, 'removed', c.removed_at is not null)
      from public.comments c where c.id = v_num)
    when 'list' then (
      select jsonb_build_object('name', li.name, 'description', li.description, 'removed', li.removed_at is not null)
      from public.lists li where li.id = v_num)
    when 'idea' then (
      select jsonb_build_object('title', i.title, 'body', i.body, 'status', i.status, 'removed', i.removed_at is not null)
      from public.ideas i where i.id = v_num)
    when 'profile' then (
      select jsonb_build_object('username', p.username::text, 'display_name', coalesce(p.display_name, public.held_text('display_name', p.id)),
                                'bio', coalesce(p.bio, public.held_text('bio', p.id)))
      from public.profiles p where p.id = v_user)
    when 'check' then jsonb_build_object('text', public.check_body(v_check)) || public.check_context(v_check)
  end;

  select coalesce(jsonb_agg(x.kind order by x.kind) filter (where x.hidden), '[]'),
         coalesce(jsonb_agg(x.kind order by x.kind) filter (where not x.hidden and x.status in ('pending', 'needs_claude', 'needs_staff')), '[]')
    into v_hidden_parts, v_open_parts
  from (
    select k.kind, k.status, public.check_hidden(k) as hidden
    from public.content_checks k
    where k.user_id = v_user and k.kind in ('display_name', 'bio') and (v_kind = 'profile' or k.id = v_check.id)
  ) x;

  select count(*)::int into v_strikes
  from public.moderation_actions m
  where m.target_user_id = v_user
    and m.action in ('warn', 'limit', 'suspend', 'ban')
    and m.undone_at is null
    and m.created_at > now() - interval '12 months';

  return jsonb_build_object(
    'target', jsonb_build_object('case_key', p_case_key, 'kind', coalesce(v_check.kind, v_kind), 'id', v_key),
    'current_content', v_current,
    'snapshot', case when v_kind = 'check' then v_current else (
      select r.snapshot from public.reports r
      where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
      order by r.created_at, r.id
      limit 1
    ) end,
    'check', case when v_check.id is not null then
      jsonb_build_object('id', v_check.id, 'version', v_check.version, 'status', v_check.status, 'reason', v_check.reason) end,
    'hidden', case when v_kind = 'profile' then v_hidden_parts <> '[]' else v_check.id is not null and public.check_hidden(v_check) end,
    'hidden_parts', v_hidden_parts,
    'open_parts', v_open_parts,
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
        'reason', r.reason, 'note', r.note, 'reporter_username', rp.username::text, 'created_at', r.created_at
      ) order by r.created_at, r.id)
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      where r.status = 'open' and r.target_kind = v_report_kind and r.snapshot ->> 'id' = v_report_key
    ), '[]'::jsonb),
    'triage', (
      select jsonb_build_object('note', ct.note, 'severity', ct.severity)
      from public.case_triage ct
      where ct.case_key = p_case_key and ct.text_hash = (
        select public.text_hash(public.case_text(r.target_kind, r.snapshot)) from public.reports r
        where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
        order by r.created_at desc, r.id desc
        limit 1)
    ),
    'author', (
      select jsonb_build_object(
        'username', p.username::text,
        'joined_at', p.created_at,
        'strikes_12mo', v_strikes,
        'standing', public.account_standing(p.id),
        'open_cases', (
          select count(distinct r.target_kind || ':' || (r.snapshot ->> 'id'))::int
          from public.reports r
          where r.status = 'open' and r.target_user_id = p.id
            and r.target_kind || ':' || (r.snapshot ->> 'id') <> p_case_key
        ) + (
          select count(*)::int from public.content_checks k
          where k.status = 'needs_staff' and k.user_id = p.id and 'check:' || k.id <> p_case_key
        )
      )
      from public.profiles p where p.id = v_user
    ),
    'suggested_action', case
      when v_strikes = 0 then 'warn'
      when v_strikes = 1 then 'limit'
      when v_strikes = 2 then 'suspend'
      else 'ban'
    end
  );
end;
$$;

-- ---------------------------------------------------------------- privileges

-- Only the functions and triggers above use these. (Functions replaced in place keep their grants.)
revoke execute on function
  public.text_hash(text),
  public.case_text(text, jsonb),
  public.spoiler_worth_asking(public.content_checks),
  public.spoiler_cleared(bigint, text),
  public.claude_person_ok(uuid, text),
  public.logs_spoiler_choice(),
  public.logs_text_spoiler()
  from public, anon, authenticated;

-- Only the checking service.
revoke execute on function
  public.checks_ask_claude(bigint, int, text),
  public.checks_finish(bigint, int, text, text, boolean),
  public.checks_triage_next(),
  public.checks_triage_save(text, text, int, text)
  from public, anon, authenticated;
grant execute on function
  public.checks_ask_claude(bigint, int, text),
  public.checks_finish(bigint, int, text, text, boolean),
  public.checks_triage_next(),
  public.checks_triage_save(text, text, int, text)
  to service_role;

-- Signed-in people: clear_auto_spoiler checks whose review it is, mod_queue that they are staff.
revoke execute on function public.clear_auto_spoiler(bigint), public.mod_queue() from public, anon;
grant execute on function public.clear_auto_spoiler(bigint), public.mod_queue() to authenticated;
