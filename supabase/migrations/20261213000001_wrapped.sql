-- Wrapped: one person's year in review, for the person themself only. It opens on 1 December (US
-- Eastern) of its year and stays open afterwards; staff can open the current year early.

-- ---------------------------------------------------------------- today

-- "Today" in US Eastern. A direct SQL session can set screenbuff.today (the app's requests can't),
-- which is how the tests pick the day. Internal (not granted).
create function public.wrapped_today() returns date
language sql
stable
set search_path = ''
as $$
  select coalesce(
    nullif(current_setting('screenbuff.today', true), '')::date,
    (now() at time zone 'America/New_York')::date
  )
$$;

revoke execute on function public.wrapped_today() from public, anon, authenticated;

-- ---------------------------------------------------------------- years

-- The years the caller can open now, newest first.
create function public.my_wrapped_years() returns int[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := public.wrapped_today();
  v_staff boolean := public.is_staff();
  v_result int[];
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  select coalesce(array_agg(y.yr order by y.yr desc), '{}'::int[])
  into v_result
  from (
    select distinct extract(year from l.watched_on)::int as yr
    from public.logs l
    where l.user_id = v_user
  ) y
  where y.yr < extract(year from v_today)::int
     or (y.yr = extract(year from v_today)::int and (v_today >= make_date(y.yr, 12, 1) or v_staff));

  return v_result;
end;
$$;

revoke execute on function public.my_wrapped_years() from public, anon;
grant execute on function public.my_wrapped_years() to authenticated;

-- ---------------------------------------------------------------- wrapped

create function public.my_wrapped(p_year int) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := public.wrapped_today();
  v_this_year int := extract(year from public.wrapped_today())::int;
  v_logged int;
  v_minutes int;
  v_active int;
  v_ahead int;
  v_percentile int;
  v_genre jsonb;
  v_episode jsonb;
  v_rated jsonb;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;
  if p_year is null or p_year > v_this_year
     or (p_year = v_this_year and v_today < make_date(p_year, 12, 1) and not public.is_staff()) then
    raise exception 'wrapped_not_ready';
  end if;

  select count(*)::int into v_logged
  from public.logs l
  where l.user_id = v_user and extract(year from l.watched_on) = p_year;
  if v_logged = 0 then
    raise exception 'no_logs';
  end if;

  -- Hours: the same sums as profile_stats (movies by runtime for each log, TV by the shared helper).
  select coalesce(sum(coalesce(t.runtime_minutes, 0)), 0)::int into v_minutes
  from public.logs l
  join public.titles t on t.id = l.title_id
  where l.user_id = v_user and l.kind = 'movie' and extract(year from l.watched_on) = p_year;

  select v_minutes + coalesce(sum(s.minutes), 0)::int into v_minutes
  from (
    select l.title_id
    from public.logs l
    where l.user_id = v_user and l.kind in ('show', 'season') and extract(year from l.watched_on) = p_year
    union
    select e.title_id
    from public.episode_watches ew
    join public.episodes e on e.id = ew.episode_id
    where ew.user_id = v_user and extract(year from ew.watched_on) = p_year
  ) shows
  cross join lateral public.stats_episode_set(v_user, shows.title_id, p_year) s;

  -- Percentile: how many people logged more than this person, among everyone with a log that year.
  -- Only shown with at least 200 people and inside the top 25%; rounded up, never below 1.
  with per_user as (
    select l.user_id, count(*)::int as n
    from public.logs l
    where extract(year from l.watched_on) = p_year
    group by l.user_id
  )
  select count(*)::int, count(*) filter (where n > v_logged)::int
  into v_active, v_ahead
  from per_user;

  if v_active >= 200 then
    v_percentile := greatest(1, ceil(100.0 * (v_ahead + 1) / v_active)::int);
    if v_percentile > 25 then
      v_percentile := null;
    end if;
  end if;

  select jsonb_build_object('name', g.name, 'count', g.n) into v_genre
  from (
    select x.name, count(distinct x.title_id)::int as n
    from (
      select distinct l.title_id, unnest(t.genres) as name
      from public.logs l
      join public.titles t on t.id = l.title_id
      where l.user_id = v_user and extract(year from l.watched_on) = p_year
    ) x
    group by x.name
    order by 2 desc, 1
    limit 1
  ) g;

  -- Rank-1 pick of the most recently logged show review (that year) which has a Top 5.
  select jsonb_build_object('season', e.season_number, 'episode', e.episode_number, 'name', e.name, 'show', t.name)
  into v_episode
  from public.logs l
  join public.top5_picks tp on tp.log_id = l.id and tp.rank = 1
  join public.episodes e on e.id = tp.episode_id
  join public.titles t on t.id = l.title_id
  where l.user_id = v_user and l.kind = 'show' and extract(year from l.watched_on) = p_year
  order by l.watched_on desc, l.created_at desc, l.id desc
  limit 1;

  select jsonb_build_object('name', t.name, 'rating', l.rating)
  into v_rated
  from public.logs l
  join public.titles t on t.id = l.title_id
  where l.user_id = v_user and l.rating is not null and extract(year from l.watched_on) = p_year
  order by l.rating desc, l.watched_on desc, l.created_at desc, l.id desc
  limit 1;

  return jsonb_build_object(
    'year', p_year,
    'logged', v_logged,
    'minutes', v_minutes,
    'percentile', v_percentile,
    'top_genre', v_genre,
    'top_episode', v_episode,
    'top_rated', v_rated
  );
end;
$$;

revoke execute on function public.my_wrapped(int) from public, anon;
grant execute on function public.my_wrapped(int) to authenticated;
