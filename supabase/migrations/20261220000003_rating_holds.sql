-- Automatic safety checks, part 4: review bombing
-- (docs/superpowers/specs/2026-12-19-automatic-checks-design.md).
--  * A title is flagged when all of this is true of its app ratings in the last 24 hours: there are many,
--    they come far faster than usual, they pile up at one end, and an unusual share is from new accounts.
--    The numbers are in check_settings.
--  * Then there is a hold: the ratings by new accounts in that time are left out of the title's score.
--    Everyone else's count, and nobody sees a difference on their own pages.
--  * Staff get a case ('ratings:<id>') and count them or keep them out. mod_undo opens it again.
--  * "New" is decided when a rating is put in the hold, so an account getting older changes nothing.
--  * A person counts once, as in title_rating_summary: their latest rated log of the film, or their rated
--    log of the whole show. Seasons and imported ratings never count here.
--
-- Nothing is stored about a title's score: title_rating_summary works it out from the logs and the holds
-- each time, so it can't drift. Any new place that averages or counts ratings must leave out the same
-- ones (see "left out" in the two functions at the end).
--
-- No client can read these tables, and nothing names a hold or whose ratings are in it. (Someone who
-- compares the public ratings with a lower count can guess that some are left out. That is accepted.)
--
-- Backward-compatible: new tables and columns, and one column that may now be null. No existing log is
-- rewritten. The functions re-created here are their latest definitions with only the rules for holds added.

-- ---------------------------------------------------------------- tables

alter table public.check_settings
  add column ratings_window_hours int not null default 24,
  -- The least number of people.
  add column ratings_min int not null default 30,
  -- How many times the title's usual day: its average over the ratings_history_days before the window.
  add column ratings_times numeric not null default 5,
  add column ratings_history_days int not null default 28,
  -- The least share at one end: ratings_low stars or less, or ratings_high and above.
  add column ratings_end_percent int not null default 70,
  add column ratings_low numeric not null default 1,
  add column ratings_high numeric not null default 4.5,
  -- The least share from new accounts (is_new_account, the same as for text).
  add column ratings_new_percent int not null default 50;

-- joins_from: only ratings after it can still join. The start of the window, or later when the hold was
-- reopened: what was rated before the decision about another wave stays as it is.
-- stats: what staff read, for the whole window (see rating_flood). last_rating_at: the last rating of the
-- wave so far. New accounts' ratings join an open hold until ratings_window_hours after it.
create table public.rating_holds (
  id bigint generated always as identity primary key,
  title_id bigint not null references public.titles (id) on delete cascade,
  window_start timestamptz not null,
  window_end timestamptz not null,
  joins_from timestamptz not null,
  status text not null default 'open' constraint rating_holds_status check (status in ('open', 'counted', 'kept_out')),
  stats jsonb not null default '{}',
  last_rating_at timestamptz not null,
  created_at timestamptz not null default now(),
  decided_at timestamptz null
);
create unique index rating_holds_one_open on public.rating_holds (title_id) where status = 'open';
create index rating_holds_title_idx on public.rating_holds (title_id);

-- The ratings by new accounts in it. They go with the log, so a hold never stops anyone deleting.
create table public.rating_hold_logs (
  hold_id bigint not null references public.rating_holds (id) on delete cascade,
  log_id bigint not null references public.logs (id) on delete cascade,
  primary key (hold_id, log_id)
);
-- A rating is in one hold at most, so a decision about one wave never touches another's. The functions
-- below look it up one rating at a time, not with a join or "not exists": these tables are usually empty
-- and fill up all at once, and a plan made for empty ones would compare every rating with every other.
create unique index rating_hold_logs_log_idx on public.rating_hold_logs (log_id);

alter table public.rating_holds enable row level security;
alter table public.rating_hold_logs enable row level security;
revoke all on public.rating_holds, public.rating_hold_logs from anon, authenticated;

-- When the person gave the rating the log has now. Set only by the trigger below. Null without a rating,
-- when an import filled it in, and on logs from before this column.
alter table public.logs add column rated_at timestamptz null;

-- The ratings that people gave in the app, for the functions below, with when they did. An imported
-- rating has no time and isn't here, unless its owner has changed it since. Internal.
create view public.app_ratings with (security_invoker = true) as
  select l.id, l.user_id, l.title_id, l.rating, l.watched_on, l.created_at,
         coalesce(l.rated_at, case when l.source = 'app' then l.created_at end) as rated_at
  from public.logs l
  where l.rating is not null and l.kind <> 'season'
    and coalesce(l.rated_at, case when l.source = 'app' then l.created_at end) is not null;
revoke all on public.app_ratings from anon, authenticated, service_role;

-- For the scan: the latest of all titles, and those of one title. (The same expression as in the view.)
create index logs_app_rated_idx on public.logs ((coalesce(rated_at, case when source = 'app' then created_at end)))
  where rating is not null and kind <> 'season';
create index logs_title_app_rated_idx on public.logs (title_id, (coalesce(rated_at, case when source = 'app' then created_at end)))
  where rating is not null and kind <> 'season';

-- What the server decides about a log, whatever was sent:
--  * source. The API lets people send it (no app of ours ever has), and 'import' would hide a rating from
--    this scan and the feed. Only the importer makes imported logs; anything else is quietly saved as 'app'.
--  * rated_at: when a rating appears or its value changes, but not when the importer fills one in.
-- A rating that is left out and changes stays where it is: in its hold, with its time. If staff counted it,
-- the new value is a new rating: it leaves that hold, so a new wave can take it.
create function public.logs_rating_time() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_importing boolean := coalesce(pg_catalog.current_setting('screenbuff.importing', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not v_importing then
      new.source := 'app';
    end if;
    new.rated_at := case when new.rating is not null and not v_importing then new.created_at end;
    return new;
  end if;
  new.rated_at := case when new.rating is not null and not v_importing then now() end;
  if new.rated_at is not null and exists (
    select 1 from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
    where hl.log_id = new.id and h.status <> 'counted'
  ) then
    new.rated_at := coalesce(old.rated_at, old.created_at);
    return new;
  end if;
  delete from public.rating_hold_logs hl
    using public.rating_holds h
    where hl.log_id = new.id and h.id = hl.hold_id and h.status = 'counted';
  return new;
end;
$$;
create trigger logs_rating_time_insert
  before insert on public.logs
  for each row execute function public.logs_rating_time();
create trigger logs_rating_time_update
  before update of rating on public.logs
  for each row
  when (old.rating is distinct from new.rating)
  execute function public.logs_rating_time();
revoke execute on function public.logs_rating_time() from public, anon, authenticated;

-- Decisions about a hold are about no person. rating_hold_id has no foreign key, like log_id here.
alter table public.moderation_actions
  alter column target_user_id drop not null,
  add column rating_hold_id bigint null,
  drop constraint moderation_actions_action,
  add constraint moderation_actions_action check (
    action in ('dismiss', 'remove', 'warn', 'limit', 'suspend', 'ban', 'undo', 'count_ratings', 'keep_out_ratings')
  ),
  add constraint moderation_actions_person check (target_user_id is not null or target_kind is not distinct from 'ratings');

-- ---------------------------------------------------------------- the scan (all internal)

-- Whether a title's app ratings after p_from, up to p_to, look like review bombing, and the numbers.
-- Each person counts once, with their latest one. Ratings in another hold than p_hold (null: a new wave)
-- belong to that one and aren't looked at. The usual pace comes from the days before p_from, without
-- ratings that are left out. Finding out who is new is the slow part, so that is skipped when the other
-- signs are missing, unless p_all.
create function public.rating_flood(p_title bigint, p_hold bigint, p_from timestamptz, p_to timestamptz, p_all boolean default false)
returns table (flagged boolean, last_at timestamptz, stats jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  s public.check_settings;
  v_count int;
  v_low int;
  v_high int;
  v_new int := 0;
  v_usual int;
begin
  select c.* into s from public.check_settings c;

  select count(*), count(*) filter (where p.rating <= s.ratings_low), count(*) filter (where p.rating >= s.ratings_high), max(p.rated_at)
    into v_count, v_low, v_high, last_at
  from (
    select distinct on (l.user_id) l.rating, l.rated_at
    from public.app_ratings l
    where l.title_id = p_title and l.rated_at > p_from and l.rated_at <= p_to
      and coalesce((select hl.hold_id from public.rating_hold_logs hl where hl.log_id = l.id), p_hold) is not distinct from p_hold
    order by l.user_id, l.watched_on desc, l.created_at desc, l.id desc
  ) p;
  flagged := v_count >= s.ratings_min and greatest(v_low, v_high) * 100 >= s.ratings_end_percent * v_count;
  if not flagged and not p_all then
    return next;
    return;
  end if;

  select count(distinct l.user_id) into v_usual
  from public.app_ratings l
  where l.title_id = p_title
    and l.rated_at > p_from - make_interval(days => s.ratings_history_days) and l.rated_at <= p_from
    and coalesce((
      select h.status from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
      where hl.log_id = l.id
    ), 'counted') = 'counted';
  flagged := flagged and v_count * s.ratings_history_days >= s.ratings_times * v_usual;
  if not flagged and not p_all then
    return next;
    return;
  end if;

  -- New now, or already written down as new.
  select count(*) into v_new
  from (
    select distinct on (l.user_id) l.id, l.user_id
    from public.app_ratings l
    where l.title_id = p_title and l.rated_at > p_from and l.rated_at <= p_to
      and coalesce((select hl.hold_id from public.rating_hold_logs hl where hl.log_id = l.id), p_hold) is not distinct from p_hold
    order by l.user_id, l.watched_on desc, l.created_at desc, l.id desc
  ) p
  where exists (select 1 from public.rating_hold_logs hl where hl.log_id = p.id) or public.is_new_account(p.user_id);
  flagged := flagged and v_new * 100 >= s.ratings_new_percent * v_count;

  stats := jsonb_build_object(
    'ratings', v_count, 'low', v_low, 'high', v_high, 'from_new', v_new,
    'usual_per_day', round(v_usual::numeric / s.ratings_history_days, 1),
    'low_max', s.ratings_low, 'high_min', s.ratings_high
  );
  return next;
end;
$$;

-- Puts the new accounts' ratings after p_from, up to p_to, in a hold (every one, also when a person has
-- several), except those already in any hold, whatever was decided about it. Returns how many, and when
-- the last was made. A log that is being deleted right now is skipped, so this never waits for a person or
-- stands in their way.
create function public.rating_hold_add(p_hold bigint, p_title bigint, p_from timestamptz, p_to timestamptz)
returns table (added int, last_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  with found as (
    select l.id, l.rated_at
    from public.app_ratings l
    where l.title_id = p_title and l.rated_at > p_from and l.rated_at <= p_to
      and (select hl.hold_id from public.rating_hold_logs hl where hl.log_id = l.id) is null
      and public.is_new_account(l.user_id)
    for key share of l skip locked
  ), kept as (
    insert into public.rating_hold_logs (hold_id, log_id)
    select p_hold, f.id from found f
    on conflict do nothing
  )
  select count(*)::int, max(f.rated_at) from found f
$$;

-- Only one of these at a time: a sweep, a decision or an undo. Until the end of the transaction.
create function public.rating_holds_lock() returns void
language sql
set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('rating_holds', 0)) $$;

-- Each regular sweep: lets later ratings join the open holds, then looks for new waves among the titles
-- with enough recent ratings. Returns how many titles were flagged. Does nothing while the checks are off,
-- or while another sweep is at it.
create function public.ratings_scan() returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.check_settings;
  v_hold public.rating_holds;
  v_title bigint;
  v_since timestamptz;
  v_from timestamptz;
  v_flood record;
  v_joined record;
  v_again record;
  v_flagged int := 0;
begin
  select c.* into s from public.check_settings c;
  if not coalesce(s.enabled, false) or not pg_try_advisory_xact_lock(hashtextextended('rating_holds', 0)) then
    return 0;
  end if;
  v_since := now() - make_interval(hours => s.ratings_window_hours);

  for v_hold in select h.* from public.rating_holds h where h.status = 'open' order by h.id loop
    v_from := greatest(v_since, v_hold.joins_from);
    select f.* into v_flood from public.rating_flood(v_hold.title_id, v_hold.id, v_from, now()) f;
    -- The rest of the wave: until a day after its last rating.
    select a.* into v_joined from public.rating_hold_add(
      v_hold.id, v_hold.title_id, v_hold.joins_from, v_hold.last_rating_at + make_interval(hours => s.ratings_window_hours)) a;
    -- It goes on, or started again: the last day too. Quiet days in between stay as they are.
    if v_flood.flagged then
      select a.* into v_again from public.rating_hold_add(v_hold.id, v_hold.title_id, v_from, now()) a;
      v_joined.added := v_joined.added + v_again.added;
      v_joined.last_at := greatest(v_joined.last_at, v_again.last_at);
      v_hold.last_rating_at := greatest(v_hold.last_rating_at, v_flood.last_at);
    end if;
    if v_joined.added > 0 or v_flood.flagged then
      v_hold.window_end := greatest(v_hold.window_end, v_joined.last_at);
      update public.rating_holds h
        set window_end = v_hold.window_end,
            last_rating_at = v_hold.last_rating_at,
            stats = (select f.stats from public.rating_flood(h.title_id, h.id, h.window_start, v_hold.window_end, true) f)
        where h.id = v_hold.id;
    end if;
  end loop;

  for v_title in
    select l.title_id
    from public.app_ratings l
    where l.rated_at > v_since
      and not exists (select 1 from public.rating_holds h where h.title_id = l.title_id and h.status = 'open')
    group by l.title_id
    having count(distinct l.user_id) >= s.ratings_min
    order by l.title_id
  loop
    -- What staff have decided about is never looked at again.
    select greatest(v_since, max(h.decided_at)) into v_from from public.rating_holds h where h.title_id = v_title;
    select f.* into v_flood from public.rating_flood(v_title, null, v_from, now()) f;
    continue when not v_flood.flagged;
    insert into public.rating_holds (title_id, window_start, window_end, joins_from, last_rating_at, stats)
      values (v_title, v_from, now(), v_from, v_flood.last_at, v_flood.stats)
      returning * into v_hold;
    perform public.rating_hold_add(v_hold.id, v_title, v_from, now());
    v_flagged := v_flagged + 1;
  end loop;
  return v_flagged;
end;
$$;

-- ---------------------------------------------------------------- staff

-- "Heat (1995)", for the staff screens.
create function public.rating_hold_title(p_title bigint) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.name || coalesce(' (' || extract(year from t.release_date)::int || ')', '') from public.titles t where t.id = p_title
$$;

-- Staff's answer: count the ratings, or keep them out for good. Raises case_not_found when someone else
-- was first.
create function public.mod_ratings_decide(p_id bigint, p_count boolean) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hold public.rating_holds;
  v_joined record;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if p_count is null then
    raise exception 'invalid_action';
  end if;
  perform public.rating_holds_lock();
  select h.* into v_hold from public.rating_holds h where h.id = p_id and h.status = 'open' for update;
  if not found then
    raise exception 'case_not_found';
  end if;
  -- Ratings of the same wave since the last sweep, also in the numbers written down: from here on nothing
  -- joins.
  if not p_count then
    select a.* into v_joined from public.rating_hold_add(v_hold.id, v_hold.title_id, v_hold.joins_from,
      v_hold.last_rating_at + (select make_interval(hours => s.ratings_window_hours) from public.check_settings s)) a;
    if v_joined.added > 0 then
      v_hold.window_end := greatest(v_hold.window_end, v_joined.last_at);
      select f.stats into v_hold.stats
        from public.rating_flood(v_hold.title_id, v_hold.id, v_hold.window_start, v_hold.window_end, true) f;
    end if;
  end if;
  update public.rating_holds h
    set status = case when p_count then 'counted' else 'kept_out' end, decided_at = now(),
        window_end = v_hold.window_end, stats = v_hold.stats
    where h.id = v_hold.id;
  insert into public.moderation_actions (staff_id, action, target_kind, rating_hold_id, snapshot)
  values (auth.uid(), case when p_count then 'count_ratings' else 'keep_out_ratings' end, 'ratings', v_hold.id,
          jsonb_build_object('title', public.rating_hold_title(v_hold.title_id), 'title_id', v_hold.title_id,
                             'window_start', v_hold.window_start, 'window_end', v_hold.window_end, 'stats', v_hold.stats));
end;
$$;

-- What mod_undo does for a decision about ratings: the hold is open again. If the title has another open
-- one, the two become one, because a title has one open case at most. Ratings from before the decision about
-- any other wave, or before the start of the open one, don't join any more: they were counted all along.
create function public.rating_hold_reopen(p_hold bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hold public.rating_holds;
  v_other public.rating_holds;
begin
  perform public.rating_holds_lock();
  select h.* into v_hold from public.rating_holds h where h.id = p_hold and h.status <> 'open' for update;
  if not found then
    raise exception 'nothing_to_undo';
  end if;
  select h.* into v_other from public.rating_holds h where h.title_id = v_hold.title_id and h.status = 'open' for update;
  if found then
    update public.rating_hold_logs hl set hold_id = v_hold.id
      where hl.hold_id = v_other.id;
    delete from public.rating_holds h where h.id = v_other.id;
    v_hold.window_start := least(v_hold.window_start, v_other.window_start);
    v_hold.window_end := greatest(v_hold.window_end, v_other.window_end);
    v_hold.joins_from := greatest(v_hold.joins_from, v_other.joins_from);
    v_hold.last_rating_at := greatest(v_hold.last_rating_at, v_other.last_rating_at);
    select f.stats into v_hold.stats from public.rating_flood(v_hold.title_id, v_hold.id, v_hold.window_start, v_hold.window_end, true) f;
  end if;
  select greatest(v_hold.joins_from, max(h.decided_at)) into v_hold.joins_from
    from public.rating_holds h where h.title_id = v_hold.title_id and h.id <> v_hold.id;
  update public.rating_holds h
    set status = 'open', decided_at = null, stats = v_hold.stats,
        window_start = v_hold.window_start, window_end = v_hold.window_end,
        joins_from = v_hold.joins_from, last_rating_at = v_hold.last_rating_at
    where h.id = v_hold.id;
end;
$$;

-- Same as 20261220000002_checks_spoilers_triage.sql, plus: a case for each open hold. It has no person and no
-- reports, and its preview is the title and the numbers.
create or replace function public.mod_queue()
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
  union all
  -- Above spam (30), below harassment and sexual (60).
  select
    'ratings:' || h.id, 'ratings', null, null, 40, 0, 'unusual_ratings',
    public.rating_hold_title(h.title_id) || ' · ' || (h.stats ->> 'ratings') || ' ratings, ' || (h.stats ->> 'from_new') || ' from new accounts',
    h.created_at, null, false
  from public.rating_holds h
  where h.status = 'open'
  )
  select q.q_key, q.q_kind, q.q_owner, q.q_username, q.q_score, q.q_n, q.q_top, q.q_preview, q.q_oldest, q.q_note
  from queue q
  -- Someone at risk, then the score, then the oldest, then the key.
  order by q.q_at_risk desc, q.q_score desc, q.q_oldest, q.q_key;
end;
$$;

-- Same as 20261220000001_checks_results.sql, plus: open holds.
create or replace function public.mod_open_count() returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return (
    select count(distinct r.target_kind || ':' || (r.snapshot ->> 'id'))::int
    from public.reports r
    where r.status = 'open'
  ) + (
    select count(*)::int from public.content_checks k where k.status = 'needs_staff'
  ) + (
    select count(*)::int from public.rating_holds h where h.status = 'open'
  );
end;
$$;

-- Same as 20261220000002_checks_spoilers_triage.sql, plus: 'ratings:<id>', for an open hold. What it is about is
-- in ratings; the parts about a person and their words are empty.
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
  if v_kind = 'ratings' then
    select jsonb_build_object(
      'target', jsonb_build_object('case_key', p_case_key, 'kind', 'ratings', 'id', v_key),
      'current_content', null, 'snapshot', null, 'reports', '[]'::jsonb, 'author', null, 'suggested_action', null,
      'ratings', jsonb_build_object(
        'title_name', t.name,
        'year', extract(year from t.release_date)::int,
        'window_start', h.window_start,
        'window_end', h.window_end,
        'stats', h.stats,
        'left_out', (
          select count(distinct l.user_id)::int
          from public.rating_hold_logs hl join public.logs l on l.id = hl.log_id
          where hl.hold_id = h.id and l.rating is not null
        )
      )
    ) into v_current
    from public.rating_holds h join public.titles t on t.id = h.title_id
    where h.id = case when v_key ~ '^[0-9]{1,18}$' then v_key::bigint end and h.status = 'open';
    if v_current is null then
      raise exception 'case_not_found';
    end if;
    return v_current;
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

-- Same as 20261220000001_checks_results.sql, plus: for a decision about ratings, preview is the title.
create or replace function public.mod_recent(p_limit int default 50)
returns table (
  id bigint,
  action text,
  username text,
  target_kind text,
  reason text,
  created_at timestamptz,
  undone_at timestamptz,
  automatic boolean,
  preview text,
  check_id bigint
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
  select m.id, m.action, coalesce(p.username::text, m.snapshot ->> 'username'), m.target_kind, m.reason,
         m.created_at, m.undone_at, m.automatic,
         left(case when m.target_kind = 'ratings' then m.snapshot ->> 'title' when m.target_kind = 'username' then m.snapshot ->> 'username' else public.check_body(k) end, 200),
         case when m.automatic and m.undone_at is null and not public.check_has_strike(k) then k.id end
  from public.moderation_actions m
  left join public.content_checks k
    on k.id = m.check_id and m.action = 'remove' and k.status = 'rejected' and k.version = (m.snapshot ->> 'version')::int
  left join public.profiles p on p.id = m.target_user_id
  order by m.created_at desc, m.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Same as 20261220000001_checks_results.sql, plus: decisions about ratings.
create or replace function public.mod_undo(p_action_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  a public.moderation_actions;
  v_old text;
  v_check public.content_checks;
  v_checks_on boolean := coalesce((select s.enabled from public.check_settings s), false);
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  select m.* into a from public.moderation_actions m where m.id = p_action_id for update;
  if not found or a.action in ('dismiss', 'undo') then
    raise exception 'nothing_to_undo';
  end if;
  if a.undone_at is not null then
    raise exception 'already_undone';
  end if;

  update public.moderation_actions m set undone_at = now() where m.id = a.id;

  if a.target_kind = 'ratings' then
    -- About no person: no notice either.
    perform public.rating_hold_reopen(a.rating_hold_id);
    insert into public.moderation_actions (staff_id, action, target_kind, rating_hold_id, snapshot)
    values (me, 'undo', 'ratings', a.rating_hold_id,
            jsonb_build_object('undid', a.id, 'action', a.action, 'title', a.snapshot ->> 'title'));
    return;
  end if;

  if a.action = 'remove' then
    if a.check_id is not null and a.target_kind <> 'username' then
      v_check := public.check_lock(a.check_id);
      if v_check.id is null or v_check.status <> 'rejected' or v_check.version <> (a.snapshot ->> 'version')::int then
        raise exception 'nothing_to_undo';
      end if;
      perform public.check_approve(v_check);
    elsif a.target_kind = 'review' and v_checks_on and coalesce((a.snapshot ->> 'held')::boolean, false) then
      perform public.enqueue_check('review', l.user_id, a.snapshot ->> 'review', l.id)
        from public.logs l where l.id = a.log_id and l.review is null;
      delete from public.log_review_removals rr where rr.log_id = a.log_id;
    elsif a.target_kind = 'review' then
      update public.logs l
        set review = a.snapshot ->> 'review',
            contains_spoilers = coalesce((a.snapshot ->> 'contains_spoilers')::boolean, l.contains_spoilers)
        where l.id = a.log_id and l.review is null;
      delete from public.log_review_removals rr where rr.log_id = a.log_id;
    elsif a.target_kind = 'comment' then
      update public.comments c set removed_at = null where c.id = a.comment_id;
    elsif a.target_kind = 'list' then
      update public.lists li set removed_at = null where li.id = a.list_id;
    elsif a.target_kind = 'idea' then
      update public.ideas i set removed_at = null, updated_at = now() where i.id = a.idea_id;
    elsif a.target_kind in ('profile', 'username') then
      v_old := a.snapshot ->> 'username';
      if coalesce((a.snapshot ->> 'reserved_added')::boolean, false) then
        delete from public.reserved_usernames r where r.name operator(extensions.=) v_old::extensions.citext;
      end if;
      update public.profiles p
        set username = case
              when p.username is null and v_old is not null
                   and not exists (
                     select 1 from public.profiles o
                     where o.username operator(extensions.=) v_old::extensions.citext and o.id <> p.id
                   )
                then v_old::extensions.citext
              else p.username
            end
        where p.id = a.target_user_id;
      -- One column at a time, and only where there is something to put back and nothing newer.
      update public.profiles p
        set display_name = coalesce(a.snapshot ->> 'display_name', case when not v_checks_on then a.snapshot ->> 'held_display_name' end)
        where p.id = a.target_user_id and p.display_name is null
          and public.held_text('display_name', p.id) is null;
      update public.profiles p
        set bio = coalesce(a.snapshot ->> 'bio', case when not v_checks_on then a.snapshot ->> 'held_bio' end)
        where p.id = a.target_user_id and p.bio is null
          and public.held_text('bio', p.id) is null;
      if v_checks_on then
        perform public.enqueue_check(h.kind, p.id, h.body)
          from public.profiles p
          cross join lateral (values
            ('display_name', p.display_name, a.snapshot ->> 'held_display_name'),
            ('bio', p.bio, a.snapshot ->> 'held_bio')
          ) as h (kind, shown, body)
          where p.id = a.target_user_id and h.shown is null and h.body is not null
            and public.held_text(h.kind, p.id) is null;
      end if;
    end if;
  elsif a.action = 'limit' then
    update public.account_standings s
      set limited_until = (
        select max(m.ends_at) from public.moderation_actions m
        where m.target_user_id = s.user_id and m.action = 'limit' and m.undone_at is null and m.ends_at > now()
      )
      where s.user_id = a.target_user_id;
  elsif a.action in ('suspend', 'ban') then
    update public.account_standings s
      set suspended_until = (
        select max(m.ends_at) from public.moderation_actions m
        where m.target_user_id = s.user_id and m.action in ('suspend', 'ban') and m.undone_at is null and m.ends_at > now()
      )
      where s.user_id = a.target_user_id;
    perform public.mod_sync_sign_in(a.target_user_id);
  end if;

  insert into public.moderation_actions (staff_id, target_user_id, action, target_kind, log_id, comment_id, list_id, idea_id, snapshot)
  values (me, a.target_user_id, 'undo', a.target_kind, a.log_id, a.comment_id, a.list_id, a.idea_id,
          jsonb_build_object('undid', a.id, 'action', a.action));

  if a.action = 'remove' and a.target_kind = 'username' and not exists (
    select 1 from public.profiles p where p.id = a.target_user_id and p.username::text = v_old
  ) then
    return;
  end if;
  insert into public.account_notices (user_id, message)
  values (a.target_user_id, 'We looked again and put things back. Sorry about that.');
end;
$$;

-- ---------------------------------------------------------------- the score

-- Same as 20261127000000_logs.sql, plus: without the ratings that are left out. Someone whose latest rating is
-- left out counts with the one before it, if they have one.
create or replace function public.title_rating_summary(p_title_id bigint)
returns table (average numeric, total int, histogram int[])
language sql
stable
security definer
set search_path = ''
as $$
  with per_person as (
    select distinct on (l.user_id) l.user_id, l.rating
    from public.logs l
    join public.titles t on t.id = l.title_id
    where l.title_id = p_title_id
      and l.rating is not null
      and l.kind = case t.media_type when 'movie' then 'movie' else 'show' end
      -- left out: ratings in a hold, unless staff counted them
      and coalesce((
        select h.status from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
        where hl.log_id = l.id
      ), 'counted') = 'counted'
    order by l.user_id, l.watched_on desc, l.created_at desc, l.id desc
  )
  select
    round(avg(pp.rating), 2),
    count(*)::int,
    array(
      select count(pp2.rating)::int
      from generate_series(1, 10) as s
      left join per_person pp2 on (pp2.rating * 2)::int = s
      group by s
      order by s
    )
  from per_person pp
$$;

-- Same as 20261218000000_supporters.sql, plus: everyone else's average leaves out the same ratings.
create or replace function public.supporter_stats(p_year int default null) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_result jsonb;
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;
  if not coalesce((select p.supporter from public.profiles p where p.id = me), false) then
    raise exception 'supporters_only';
  end if;

  with lg as (
    select l.id, l.title_id, l.season_id, l.kind, l.rating, l.watched_on, l.is_rewatch,
           t.name, t.media_type, t.release_date, t.original_language
    from public.logs l
    join public.titles t on t.id = l.title_id
    where l.user_id = me
      and (p_year is null or extract(year from l.watched_on) = p_year)
  ),
  decades as (
    select coalesce(jsonb_agg(jsonb_build_object('decade', d.decade, 'count', d.n) order by d.decade), '[]'::jsonb) as v
    from (
      select (extract(year from x.release_date)::int / 10) * 10 as decade, count(*)::int as n
      from (select distinct title_id, release_date from lg where release_date is not null) x
      group by 1
    ) d
  ),
  countries as (
    select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'count', c.n) order by c.n desc, c.code), '[]'::jsonb) as v
    from (
      select x.code, count(distinct x.title_id)::int as n
      from (
        select distinct lg.title_id, unnest(e.origin_countries) as code
        from lg join public.title_extras e on e.title_id = lg.title_id
      ) x
      group by x.code
      order by 2 desc, 1
      limit 10
    ) c
  ),
  languages as (
    select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'count', g.n) order by g.n desc, g.code), '[]'::jsonb) as v
    from (
      select lg.original_language as code, count(distinct lg.title_id)::int as n
      from lg
      where lg.original_language is not null and lg.original_language <> ''
      group by 1
      order by 2 desc, 1
      limit 10
    ) g
  ),
  rewatch_logs as (
    select lg.title_id, lg.name
    from lg
    where lg.is_rewatch
       or exists (
         select 1 from public.logs e
         where e.user_id = me
           and e.title_id = lg.title_id
           and e.kind = lg.kind
           and e.season_id is not distinct from lg.season_id
           and (e.watched_on, e.id) < (lg.watched_on, lg.id)
       )
  ),
  rewatches as (
    select jsonb_build_object(
      'count', (select count(*)::int from rewatch_logs),
      'titles', coalesce((
        select jsonb_agg(jsonb_build_object('title_id', r.title_id, 'name', r.name, 'count', r.n) order by r.n desc, r.name, r.title_id)
        from (
          select rl.title_id, rl.name, count(*)::int as n
          from rewatch_logs rl
          group by rl.title_id, rl.name
          order by 3 desc, 2, 1
          limit 5
        ) r
      ), '[]'::jsonb)
    ) as v
  ),
  years as (
    select coalesce(jsonb_agg(jsonb_build_object('year', y.yr, 'films', y.films, 'shows', y.shows) order by y.yr), '[]'::jsonb) as v
    from (
      select extract(year from lg.watched_on)::int as yr,
             count(distinct lg.title_id) filter (where lg.kind = 'movie')::int as films,
             count(distinct lg.title_id) filter (where lg.kind in ('show', 'season'))::int as shows
      from lg
      group by 1
    ) y
  ),
  -- My rating per title: my latest rated movie log (films) or show log (TV) in range.
  mine as (
    select distinct on (lg.title_id) lg.title_id, lg.rating
    from lg
    where lg.rating is not null
      and lg.kind = case lg.media_type when 'movie' then 'movie' else 'show' end
    order by lg.title_id, lg.watched_on desc, lg.id desc
  ),
  -- Everyone else's rating per title, each person once (as in title_rating_summary), averaged.
  others as (
    select pp.title_id, avg(pp.rating) as average
    from (
      select distinct on (l.title_id, l.user_id) l.title_id, l.user_id, l.rating
      from public.logs l
      join public.titles t on t.id = l.title_id
      where l.title_id in (select m.title_id from mine m)
        and l.user_id <> me
        and l.rating is not null
        and l.kind = case t.media_type when 'movie' then 'movie' else 'show' end
        -- left out: ratings in a hold, unless staff counted them
        and coalesce((
          select h.status from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
          where hl.log_id = l.id
        ), 'counted') = 'counted'
      order by l.title_id, l.user_id, l.watched_on desc, l.created_at desc, l.id desc
    ) pp
    group by pp.title_id
  ),
  vs as (
    select jsonb_build_object(
      'mine', round(avg(m.rating), 2),
      'everyone', round(avg(o.average), 2),
      'titles', count(*)::int
    ) as v
    from mine m
    join others o on o.title_id = m.title_id
  ),
  weekdays as (
    select jsonb_agg(coalesce(w.n, 0) order by b.i) as v
    from generate_series(1, 7) b (i)
    left join (
      select extract(isodow from lg.watched_on)::int as i, count(*)::int as n from lg group by 1
    ) w on w.i = b.i
  )
  select jsonb_build_object(
    'decades', decades.v,
    'countries', countries.v,
    'languages', languages.v,
    'rewatches', rewatches.v,
    'years', years.v,
    'vsEveryone', vs.v,
    'weekdays', weekdays.v
  )
  into v_result
  from decades, countries, languages, rewatches, years, vs, weekdays;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------- privileges

-- Only the functions above use these. (Re-created functions keep their grants.)
revoke execute on function
  public.rating_flood(bigint, bigint, timestamptz, timestamptz, boolean),
  public.rating_hold_add(bigint, bigint, timestamptz, timestamptz),
  public.rating_holds_lock(),
  public.rating_hold_title(bigint),
  public.rating_hold_reopen(bigint)
  from public, anon, authenticated;

-- Only the checking service.
revoke execute on function public.ratings_scan() from public, anon, authenticated;
grant execute on function public.ratings_scan() to service_role;

-- Signed-in people can call this, and it checks is_staff() first.
revoke execute on function public.mod_ratings_decide(bigint, boolean) from public, anon;
grant execute on function public.mod_ratings_decide(bigint, boolean) to authenticated;
