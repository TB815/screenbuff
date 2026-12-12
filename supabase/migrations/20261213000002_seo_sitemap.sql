-- Search-engine support: the real fan count on best_episodes, and three sitemap helpers that
-- only list public accounts in good standing (a signed-out reader can see suspended and banned
-- profiles through RLS, so the sitemap must not read the table directly).

-- ---------------------------------------------------------------- best_episodes + fans
-- Same as before, plus `fans` (last column): how many different Top 5 lists pick the episode.
-- A list can't hold an episode twice (unique (log_id, episode_id)), so it is a plain count.
drop function public.best_episodes(bigint, int);

create function public.best_episodes(p_title_id bigint, p_limit int default 10)
returns table (
  episode_id bigint,
  season_number int,
  episode_number int,
  name text,
  still_path text,
  points int,
  share numeric,
  lists_total int,
  fans int
)
language sql
stable
security definer
set search_path = ''
as $$
  with picks as (
    select tp.log_id, tp.rank, tp.episode_id
    from public.top5_picks tp
    join public.logs l on l.id = tp.log_id
    where l.title_id = p_title_id and l.kind = 'show'
  ),
  total as (
    select count(distinct log_id)::int as n from picks
  )
  select
    e.id,
    e.season_number,
    e.episode_number,
    e.name,
    e.still_path,
    sum(6 - p.rank)::int,
    round(100.0 * count(*) / t.n),
    t.n,
    count(*)::int
  from picks p
  join public.episodes e on e.id = p.episode_id
  cross join total t
  group by e.id, e.season_number, e.episode_number, e.name, e.still_path, t.n
  order by sum(6 - p.rank) desc, count(*) desc, e.season_number, e.episode_number
  limit least(greatest(coalesce(p_limit, 10), 0), 100)
$$;

revoke execute on function public.best_episodes(bigint, int) from public;
grant execute on function public.best_episodes(bigint, int) to anon, authenticated;

-- ---------------------------------------------------------------- sitemap helpers
-- Public profiles with a username whose account is in good standing (not limited, suspended or
-- banned). Nothing else about them leaves the database.
create function public.sitemap_profiles_count() returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.profiles p
  where p.username is not null and not p.is_private and public.account_standing(p.id) = 'ok'
$$;

create function public.sitemap_profiles(p_offset int, p_limit int)
returns table (username text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.username::text, p.updated_at
  from public.profiles p
  where p.username is not null and not p.is_private and public.account_standing(p.id) = 'ok'
  order by p.id
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limit, 0), 0), 50000)
$$;

-- Shows whose episodes appear in at least 3 different people's Top 5s, counting only people with
-- a public account in good standing (so this is never more generous than the page, which counts
-- everyone).
create function public.sitemap_best_episode_shows()
returns table (media_type text, tmdb_id int, name text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.media_type, t.tmdb_id, t.name, t.updated_at
  from public.titles t
  where t.media_type = 'tv'
    and t.id in (
      select l.title_id
      from public.top5_picks tp
      join public.logs l on l.id = tp.log_id and l.kind = 'show'
      join public.profiles p on p.id = l.user_id
      where tp.rank = 1 and not p.is_private and public.account_standing(p.id) = 'ok'
      group by l.title_id
      having count(distinct l.user_id) >= 3
    )
  order by t.id
$$;

revoke execute on function public.sitemap_profiles_count() from public;
revoke execute on function public.sitemap_profiles(int, int) from public;
revoke execute on function public.sitemap_best_episode_shows() from public;
grant execute on function public.sitemap_profiles_count() to anon, authenticated;
grant execute on function public.sitemap_profiles(int, int) to anon, authenticated;
grant execute on function public.sitemap_best_episode_shows() to anon, authenticated;
