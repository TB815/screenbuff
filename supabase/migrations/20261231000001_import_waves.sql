-- Automatic safety checks: review bombing with imported ratings, and a wider low end.
--  * Imported ratings are looked at too, apart from those given in the app but with the same numbers. A wave
--    of them is only an alert: nearly everyone who imports at launch is new, so nothing is left out unless
--    staff choose "Keep them out". Then it works like any other hold (undo too).
--  * A title can have two open cases: one for ratings given in the app, one for imported ones.
--  * ratings_low is 2 now, for both kinds.
--
-- The rule for the score: a hold's ratings are left out when it is 'kept_out', or 'open' and not imported.
--
-- Backward-compatible: new columns with defaults. No existing log is rewritten. The functions re-created here
-- are their latest definitions (20261220000003_rating_holds.sql) with only the rules for imports added.

alter table public.check_settings alter column ratings_low set default 2;
-- Only where nobody has chosen another number.
update public.check_settings set ratings_low = 2 where ratings_low = 1;

alter table public.rating_holds add column imported boolean not null default false;
drop index public.rating_holds_one_open;
create unique index rating_holds_one_open on public.rating_holds (title_id, imported) where status = 'open';

-- When an import brought the rating the log has now. Set only by the trigger below. Null on logs imported
-- before this column: those go by when the log was made.
alter table public.logs add column imported_at timestamptz null;

-- The ratings people gave or imported, with when that was. Changing an imported rating by hand makes it one
-- given in the app. Replaces app_ratings. Internal.
create view public.dated_ratings with (security_invoker = true) as
  select l.id, l.user_id, l.title_id, l.rating, l.watched_on, l.created_at,
         l.source = 'import' and l.rated_at is null as imported,
         coalesce(l.rated_at, l.imported_at, l.created_at) as given_at
  from public.logs l
  where l.rating is not null and l.kind <> 'season';
revoke all on public.dated_ratings from anon, authenticated, service_role;

-- For the scan, as before. (The same expression as in the view.)
create index logs_given_idx on public.logs ((coalesce(rated_at, imported_at, created_at)))
  where rating is not null and kind <> 'season';
create index logs_title_given_idx on public.logs (title_id, (coalesce(rated_at, imported_at, created_at)))
  where rating is not null and kind <> 'season';

-- Same as before, plus: imported_at, when the importer brings a rating. An imported rating in a hold that is
-- open or kept out stays an imported one there when its owner changes it.
create or replace function public.logs_rating_time() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_held_import boolean;
  v_importing boolean := coalesce(pg_catalog.current_setting('screenbuff.importing', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not v_importing then
      new.source := 'app';
    end if;
    new.rated_at := case when new.rating is not null and not v_importing then new.created_at end;
    new.imported_at := case when new.rating is not null and v_importing then new.created_at end;
    return new;
  end if;
  new.rated_at := case when new.rating is not null and not v_importing then now() end;
  new.imported_at := case when new.rating is not null and v_importing then now() end;
  if new.rated_at is not null then
    select h.imported into v_held_import
      from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
      where hl.log_id = new.id and h.status <> 'counted';
    if found then
      new.rated_at := case when not v_held_import then coalesce(old.rated_at, old.created_at) end;
      new.imported_at := case when v_held_import then coalesce(old.imported_at, old.created_at) end;
      return new;
    end if;
  end if;
  delete from public.rating_hold_logs hl
    using public.rating_holds h
    where hl.log_id = new.id and h.id = hl.hold_id and h.status = 'counted';
  return new;
end;
$$;

-- ---------------------------------------------------------------- the scan (all internal)

drop function public.rating_flood(bigint, bigint, timestamptz, timestamptz, boolean);
drop function public.rating_hold_add(bigint, bigint, timestamptz, timestamptz);

-- Same as before, plus: p_imported, which kind of ratings to look at. The usual pace is of that kind too.
create function public.rating_flood(p_title bigint, p_imported boolean, p_hold bigint, p_from timestamptz, p_to timestamptz, p_all boolean default false)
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

  select count(*), count(*) filter (where p.rating <= s.ratings_low), count(*) filter (where p.rating >= s.ratings_high), max(p.given_at)
    into v_count, v_low, v_high, last_at
  from (
    select distinct on (l.user_id) l.rating, l.given_at
    from public.dated_ratings l
    where l.title_id = p_title and l.imported = p_imported and l.given_at > p_from and l.given_at <= p_to
      and coalesce((select hl.hold_id from public.rating_hold_logs hl where hl.log_id = l.id), p_hold) is not distinct from p_hold
    order by l.user_id, l.watched_on desc, l.created_at desc, l.id desc
  ) p;
  flagged := v_count >= s.ratings_min and greatest(v_low, v_high) * 100 >= s.ratings_end_percent * v_count;
  if not flagged and not p_all then
    return next;
    return;
  end if;

  select count(distinct l.user_id) into v_usual
  from public.dated_ratings l
  where l.title_id = p_title and l.imported = p_imported
    and l.given_at > p_from - make_interval(days => s.ratings_history_days) and l.given_at <= p_from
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
    from public.dated_ratings l
    where l.title_id = p_title and l.imported = p_imported and l.given_at > p_from and l.given_at <= p_to
      and coalesce((select hl.hold_id from public.rating_hold_logs hl where hl.log_id = l.id), p_hold) is not distinct from p_hold
    order by l.user_id, l.watched_on desc, l.created_at desc, l.id desc
  ) p
  where exists (select 1 from public.rating_hold_logs hl where hl.log_id = p.id) or public.is_new_account(p.user_id);
  flagged := flagged and v_new * 100 >= s.ratings_new_percent * v_count;

  stats := jsonb_build_object(
    'ratings', v_count, 'low', v_low, 'high', v_high, 'from_new', v_new,
    'usual_per_day', round(v_usual::numeric / s.ratings_history_days, 1),
    'low_max', s.ratings_low, 'high_min', s.ratings_high,
    'imported', p_imported
  );
  return next;
end;
$$;

-- Same as before, plus: p_imported.
create function public.rating_hold_add(p_hold bigint, p_title bigint, p_imported boolean, p_from timestamptz, p_to timestamptz)
returns table (added int, last_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  with found as (
    select l.id, l.given_at
    from public.dated_ratings l
    where l.title_id = p_title and l.imported = p_imported and l.given_at > p_from and l.given_at <= p_to
      and (select hl.hold_id from public.rating_hold_logs hl where hl.log_id = l.id) is null
      and public.is_new_account(l.user_id)
    for key share of l skip locked
  ), kept as (
    insert into public.rating_hold_logs (hold_id, log_id)
    select p_hold, f.id from found f
    on conflict do nothing
  )
  select count(*)::int, max(f.given_at) from found f
$$;

-- Same as before, plus: imported ratings, each title's two kinds on their own.
create or replace function public.ratings_scan() returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.check_settings;
  v_hold public.rating_holds;
  v_title bigint;
  v_imported boolean;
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
    select f.* into v_flood from public.rating_flood(v_hold.title_id, v_hold.imported, v_hold.id, v_from, now()) f;
    -- The rest of the wave: until a day after its last rating.
    select a.* into v_joined from public.rating_hold_add(
      v_hold.id, v_hold.title_id, v_hold.imported, v_hold.joins_from, v_hold.last_rating_at + make_interval(hours => s.ratings_window_hours)) a;
    -- It goes on, or started again: the last day too. Quiet days in between stay as they are.
    if v_flood.flagged then
      select a.* into v_again from public.rating_hold_add(v_hold.id, v_hold.title_id, v_hold.imported, v_from, now()) a;
      v_joined.added := v_joined.added + v_again.added;
      v_joined.last_at := greatest(v_joined.last_at, v_again.last_at);
      v_hold.last_rating_at := greatest(v_hold.last_rating_at, v_flood.last_at);
    end if;
    if v_joined.added > 0 or v_flood.flagged then
      v_hold.window_end := greatest(v_hold.window_end, v_joined.last_at);
      update public.rating_holds h
        set window_end = v_hold.window_end,
            last_rating_at = v_hold.last_rating_at,
            stats = (select f.stats from public.rating_flood(h.title_id, h.imported, h.id, h.window_start, v_hold.window_end, true) f)
        where h.id = v_hold.id;
    end if;
  end loop;

  for v_title, v_imported in
    select l.title_id, l.imported
    from public.dated_ratings l
    where l.given_at > v_since
      and not exists (select 1 from public.rating_holds h where h.title_id = l.title_id and h.imported = l.imported and h.status = 'open')
    group by l.title_id, l.imported
    having count(distinct l.user_id) >= s.ratings_min
    order by l.title_id, l.imported
  loop
    -- What staff have decided about is never looked at again.
    select greatest(v_since, max(h.decided_at)) into v_from from public.rating_holds h where h.title_id = v_title and h.imported = v_imported;
    select f.* into v_flood from public.rating_flood(v_title, v_imported, null, v_from, now()) f;
    continue when not v_flood.flagged;
    insert into public.rating_holds (title_id, imported, window_start, window_end, joins_from, last_rating_at, stats)
      values (v_title, v_imported, v_from, now(), v_from, v_flood.last_at, v_flood.stats)
      returning * into v_hold;
    perform public.rating_hold_add(v_hold.id, v_title, v_imported, v_from, now());
    v_flagged := v_flagged + 1;
  end loop;
  return v_flagged;
end;
$$;

-- ---------------------------------------------------------------- staff

-- Same as before, plus: imported ratings, and the title in the record says so.
create or replace function public.mod_ratings_decide(p_id bigint, p_count boolean) returns void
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
    select a.* into v_joined from public.rating_hold_add(v_hold.id, v_hold.title_id, v_hold.imported, v_hold.joins_from,
      v_hold.last_rating_at + (select make_interval(hours => s.ratings_window_hours) from public.check_settings s)) a;
    if v_joined.added > 0 then
      v_hold.window_end := greatest(v_hold.window_end, v_joined.last_at);
      select f.stats into v_hold.stats
        from public.rating_flood(v_hold.title_id, v_hold.imported, v_hold.id, v_hold.window_start, v_hold.window_end, true) f;
    end if;
  end if;
  update public.rating_holds h
    set status = case when p_count then 'counted' else 'kept_out' end, decided_at = now(),
        window_end = v_hold.window_end, stats = v_hold.stats
    where h.id = v_hold.id;
  insert into public.moderation_actions (staff_id, action, target_kind, rating_hold_id, snapshot)
  values (auth.uid(), case when p_count then 'count_ratings' else 'keep_out_ratings' end, 'ratings', v_hold.id,
          jsonb_build_object('title', public.rating_hold_title(v_hold.title_id) || case when v_hold.imported then ', imported ratings' else '' end, 'title_id', v_hold.title_id,
                             'window_start', v_hold.window_start, 'window_end', v_hold.window_end, 'stats', v_hold.stats));
end;
$$;

-- Same as before, plus: only holds of the same kind become one.
create or replace function public.rating_hold_reopen(p_hold bigint) returns void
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
  select h.* into v_other from public.rating_holds h where h.title_id = v_hold.title_id and h.imported = v_hold.imported and h.status = 'open' for update;
  if found then
    update public.rating_hold_logs hl set hold_id = v_hold.id
      where hl.hold_id = v_other.id;
    delete from public.rating_holds h where h.id = v_other.id;
    v_hold.window_start := least(v_hold.window_start, v_other.window_start);
    v_hold.window_end := greatest(v_hold.window_end, v_other.window_end);
    v_hold.joins_from := greatest(v_hold.joins_from, v_other.joins_from);
    v_hold.last_rating_at := greatest(v_hold.last_rating_at, v_other.last_rating_at);
    select f.stats into v_hold.stats from public.rating_flood(v_hold.title_id, v_hold.imported, v_hold.id, v_hold.window_start, v_hold.window_end, true) f;
  end if;
  select greatest(v_hold.joins_from, max(h.decided_at)) into v_hold.joins_from
    from public.rating_holds h where h.title_id = v_hold.title_id and h.imported = v_hold.imported and h.id <> v_hold.id;
  update public.rating_holds h
    set status = 'open', decided_at = null, stats = v_hold.stats,
        window_start = v_hold.window_start, window_end = v_hold.window_end,
        joins_from = v_hold.joins_from, last_rating_at = v_hold.last_rating_at
    where h.id = v_hold.id;
end;
$$;

-- Same as before, plus: the preview says when the ratings were imported.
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
    public.rating_hold_title(h.title_id) || ' · ' || (h.stats ->> 'ratings') || case when h.imported then ' imported ratings, ' else ' ratings, ' end || (h.stats ->> 'from_new') || ' from new accounts',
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

-- ---------------------------------------------------------------- the score

-- Same as before, plus: imported ratings in an open hold count.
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
      -- left out: ratings in a hold, unless staff counted them or it is only an alert
      and coalesce((
        select case when h.imported and h.status = 'open' then 'counted' else h.status end from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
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

-- Same as before, plus: imported ratings in an open hold count.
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
        -- left out: ratings in a hold, unless staff counted them or it is only an alert
        and coalesce((
          select case when h.imported and h.status = 'open' then 'counted' else h.status end from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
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

-- ---------------------------------------------------------------- what this replaces, and privileges

drop view public.app_ratings;
drop index public.logs_app_rated_idx;
drop index public.logs_title_app_rated_idx;

-- Only the functions above use these. (Re-created functions keep their grants.)
revoke execute on function
  public.rating_flood(bigint, boolean, bigint, timestamptz, timestamptz, boolean),
  public.rating_hold_add(bigint, bigint, boolean, timestamptz, timestamptz)
  from public, anon, authenticated;
