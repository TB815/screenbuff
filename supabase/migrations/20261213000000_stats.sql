-- Stats: one function that gives a profile's numbers (counts, hours, ratings, top genres, actors and
-- directors, logs per month). Visibility goes only through can_see_user(), the one privacy rule.

-- ---------------------------------------------------------------- hours for one show

-- The episodes that count as watched for one person and one show, each with its minutes.
-- Internal (not granted). In this order, from what the person told us:
--   1. episodes they checked off (each once, in the year it was checked);
--   2. otherwise, a show log: "watched through season N" = aired episodes of seasons 1 to N, and a
--      show log without that = every aired episode;
--   3. otherwise, season logs: the aired episodes of those seasons.
-- "Aired" = has an air date that isn't in the future. Specials (season 0) and episodes TMDB dropped
-- only count when checked off. An episode with no runtime uses the show's, and 0 if that's unknown.
-- p_year limits the check-offs and logs used to that year (null = all time).
create function public.stats_episode_set(p_user uuid, p_title bigint, p_year int)
returns table (episode_id bigint, minutes int)
language sql
stable
security definer
set search_path = ''
as $$
  with has_checkoffs as (
    select exists (
      select 1
      from public.episode_watches ew
      join public.episodes e on e.id = ew.episode_id
      where ew.user_id = p_user and e.title_id = p_title
    ) as v
  ),
  checked as (
    select ew.episode_id
    from public.episode_watches ew
    join public.episodes e on e.id = ew.episode_id
    where ew.user_id = p_user and e.title_id = p_title
      and (p_year is null or extract(year from ew.watched_on) = p_year)
  ),
  show_logs as (
    select l.watched_through_season
    from public.logs l
    where l.user_id = p_user and l.title_id = p_title and l.kind = 'show'
      and (p_year is null or extract(year from l.watched_on) = p_year)
  ),
  season_logs as (
    select l.season_id
    from public.logs l
    where l.user_id = p_user and l.title_id = p_title and l.kind = 'season'
      and (p_year is null or extract(year from l.watched_on) = p_year)
  ),
  aired as (
    select e.id, e.season_id, e.season_number
    from public.episodes e
    where e.title_id = p_title
      and e.removed_at is null
      and e.season_number >= 1
      and e.air_date is not null
      and e.air_date <= current_date
  ),
  -- A show log with no season given means "all of it"; otherwise the furthest season named.
  through as (
    select case when bool_or(s.watched_through_season is null) then 2147483647
                else max(s.watched_through_season) end as n
    from show_logs s
  ),
  picked as (
    select c.episode_id from checked c where (select v from has_checkoffs)
    union
    select a.id from aired a
    where not (select v from has_checkoffs)
      and exists (select 1 from show_logs)
      and a.season_number <= (select n from through)
    union
    select a.id from aired a
    where not (select v from has_checkoffs)
      and not exists (select 1 from show_logs)
      and a.season_id in (select sl.season_id from season_logs sl)
  )
  select e.id, coalesce(e.runtime_minutes, t.runtime_minutes, 0)::int
  from picked p
  join public.episodes e on e.id = p.episode_id
  join public.titles t on t.id = e.title_id
$$;

create function public.stats_minutes_for_show(p_user uuid, p_title bigint, p_year int) returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(s.minutes), 0)::int from public.stats_episode_set(p_user, p_title, p_year) s
$$;

-- The one place that adds up a person's minutes (movies by runtime for each log, TV from the episode
-- set), for a year or all time (p_year null). Used by profile_stats and my_wrapped so they can't drift.
-- Internal (not granted).
create function public.stats_minutes(p_user uuid, p_year int)
returns table (movie_minutes int, tv_minutes int, episodes int)
language sql
stable
security definer
set search_path = ''
as $$
  with tvset as (
    select s.episode_id, s.minutes
    from (
    -- Shows to add up: logged ones, and ones with check-offs in range.
    select l.title_id
    from public.logs l
    where l.user_id = p_user and l.kind in ('show', 'season')
      and (p_year is null or extract(year from l.watched_on) = p_year)
    union
    select e.title_id
    from public.episode_watches ew
    join public.episodes e on e.id = ew.episode_id
    where ew.user_id = p_user and (p_year is null or extract(year from ew.watched_on) = p_year)
  ) shows
  cross join lateral public.stats_episode_set(p_user, shows.title_id, p_year) s
  )
  select
    (select coalesce(sum(coalesce(t.runtime_minutes, 0)), 0)::int
     from public.logs l
     join public.titles t on t.id = l.title_id
     where l.user_id = p_user and l.kind = 'movie'
       and (p_year is null or extract(year from l.watched_on) = p_year)) as movie_minutes,
    (select coalesce(sum(s.minutes), 0)::int from tvset s) as tv_minutes,
    (select count(s.episode_id)::int from tvset s) as episodes
$$;

revoke execute on function public.stats_episode_set(uuid, bigint, int) from public, anon, authenticated;
revoke execute on function public.stats_minutes_for_show(uuid, bigint, int) from public, anon, authenticated;
revoke execute on function public.stats_minutes(uuid, int) from public, anon, authenticated;

-- ---------------------------------------------------------------- the stats

-- p_year null = all time. Raises 42501 for a missing user or one the caller can't see (the two look
-- the same, so this can't be used to find out who exists).
create function public.profile_stats(p_username text, p_year int default null) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_result jsonb;
begin
  select p.id into v_user from public.profiles p where p.username = p_username::extensions.citext;
  if v_user is null or not public.can_see_user(v_user) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;

  with lg as (
    -- The logs in range, with what we need from their titles.
    select l.title_id, l.kind, l.rating, l.watched_on, t.media_type, t.runtime_minutes, t.genres
    from public.logs l
    join public.titles t on t.id = l.title_id
    where l.user_id = v_user
      and (p_year is null or extract(year from l.watched_on) = p_year)
  ),
  counts as (
    select count(distinct title_id) filter (where kind = 'movie')::int as films,
           count(distinct title_id) filter (where kind in ('show', 'season'))::int as shows
    from lg
  ),
  tv as (
    select m.movie_minutes, m.tv_minutes as minutes, m.episodes from public.stats_minutes(v_user, p_year) m
  ),
  ratings as (
    select jsonb_agg(coalesce(c.n, 0) order by b.i) as v
    from generate_series(1, 10) b (i)
    left join (
      select (rating * 2)::int as i, count(*)::int as n
      from lg where rating is not null group by 1
    ) c on c.i = b.i
  ),
  genres as (
    select coalesce(jsonb_agg(jsonb_build_object('name', g.name, 'count', g.n) order by g.n desc, g.name), '[]'::jsonb) as v
    from (
      select x.name, count(distinct x.title_id)::int as n
      from (select distinct title_id, unnest(genres) as name from lg) x
      group by x.name
      order by 2 desc, 1
      limit 5
    ) g
  ),
  actors as (
    -- First 10 billed (TMDB's cast order starts at 0), in at least 2 of the logged titles.
    select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'count', a.n) order by a.n desc, a.name), '[]'::jsonb) as v
    from (
      select p.id, p.name, count(distinct c.title_id)::int as n
      from (select distinct title_id from lg) lt
      join public.credits c on c.title_id = lt.title_id and c.kind = 'cast' and c.sort_order < 10
      join public.people p on p.id = c.person_id
      group by p.id, p.name
      having count(distinct c.title_id) >= 2
      order by 3 desc, 2
      limit 5
    ) a
  ),
  directors as (
    -- "Director" for movies, "Creator" for shows.
    select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'count', d.n) order by d.n desc, d.name), '[]'::jsonb) as v
    from (
      select p.id, p.name, count(distinct c.title_id)::int as n
      from (select distinct title_id, media_type from lg) lt
      join public.credits c on c.title_id = lt.title_id and c.kind = 'crew'
        and c.role = case lt.media_type when 'movie' then 'Director' else 'Creator' end
      join public.people p on p.id = c.person_id
      group by p.id, p.name
      having count(distinct c.title_id) >= 2
      order by 3 desc, 2
      limit 5
    ) d
  ),
  months as (
    select jsonb_agg(coalesce(m.n, 0) order by b.i) as v
    from generate_series(1, 12) b (i)
    left join (
      select extract(month from watched_on)::int as i, count(*)::int as n from lg group by 1
    ) m on m.i = b.i
  ),
  years as (
    -- Years with logs, whatever year was asked for.
    select coalesce(jsonb_agg(y.yr order by y.yr desc), '[]'::jsonb) as v
    from (
      select distinct extract(year from l.watched_on)::int as yr
      from public.logs l where l.user_id = v_user
    ) y
  )
  select jsonb_build_object(
    'films', counts.films,
    'shows', counts.shows,
    'episodes', tv.episodes,
    'minutes', jsonb_build_object('movies', tv.movie_minutes, 'tv', tv.minutes),
    'ratings', ratings.v,
    'genres', genres.v,
    'actors', actors.v,
    'directors', directors.v,
    'months', case when p_year is null then null else months.v end,
    'years', years.v
  )
  into v_result
  from counts, tv, ratings, genres, actors, directors, months, years;

  return v_result;
end;
$$;

revoke execute on function public.profile_stats(text, int) from public;
grant execute on function public.profile_stats(text, int) to anon, authenticated;
