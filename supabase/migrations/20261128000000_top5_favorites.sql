-- Top 5 episodes per show, Best Episodes, Five Favorites, streaming services, episode check-off,
-- and the "finished setup" flag on profiles.

-- ---------------------------------------------------------------- tables

alter table public.profiles add column onboarded_at timestamptz null;

-- A person's Top 5 episodes for a show. Hangs off their 'show' log, so deleting the review clears it.
create table public.top5_picks (
  log_id bigint not null references public.logs (id) on delete cascade,
  rank smallint not null check (rank between 1 and 5),
  episode_id bigint not null references public.episodes (id) on delete restrict,
  note text null check (char_length(note) <= 140),
  primary key (log_id, rank),
  unique (log_id, episode_id)
);

create table public.favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  position smallint not null check (position between 1 and 5),
  title_id bigint not null references public.titles (id) on delete cascade,
  primary key (user_id, media_type, position),
  unique (user_id, title_id)
);

create table public.user_streaming_services (
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider_id int not null references public.streaming_providers (id) on delete cascade,
  primary key (user_id, provider_id)
);

-- Private progress tracking. Never touches the diary or ratings.
create table public.episode_watches (
  user_id uuid not null references public.profiles (id) on delete cascade,
  episode_id bigint not null references public.episodes (id) on delete restrict,
  watched_on date not null default current_date,
  primary key (user_id, episode_id)
);

-- ---------------------------------------------------------------- indexes

create index top5_picks_episode_idx on public.top5_picks (episode_id);
create index favorites_title_idx on public.favorites (title_id);
create index episode_watches_episode_idx on public.episode_watches (episode_id);

-- ---------------------------------------------------------------- RLS + privileges

alter table public.top5_picks enable row level security;
alter table public.favorites enable row level security;
alter table public.user_streaming_services enable row level security;
alter table public.episode_watches enable row level security;

-- Follows the parent log's visibility (the subquery runs under the logs select policy).
create policy top5_picks_select_visible on public.top5_picks
  for select to anon, authenticated
  using (exists (select 1 from public.logs l where l.id = top5_picks.log_id));

-- Own favorites; other people's unless their profile is private (same rule as logs).
create policy favorites_select_visible on public.favorites
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = favorites.user_id and not p.is_private)
  );

create policy user_streaming_services_select_own on public.user_streaming_services
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy episode_watches_select_own on public.episode_watches
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy episode_watches_insert_own on public.episode_watches
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy episode_watches_delete_own on public.episode_watches
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.top5_picks, public.favorites, public.user_streaming_services, public.episode_watches
  from anon, authenticated;

-- Top 5, favorites and services change only through the functions below.
grant select on public.top5_picks to anon, authenticated;
grant select on public.favorites to anon, authenticated;
grant select on public.user_streaming_services to authenticated;
grant select on public.episode_watches to authenticated;
grant insert (user_id, episode_id, watched_on) on public.episode_watches to authenticated;
grant delete on public.episode_watches to authenticated;

-- profiles.onboarded_at is deliberately NOT added to the existing column-level update grant;
-- only complete_onboarding() sets it.

-- ---------------------------------------------------------------- RPCs

-- Replaces the caller's Top 5 for a show. p_picks: [{ "episode_id": 1, "note": "..." }, ...] in rank order.
create function public.save_top5(p_title_id bigint, p_picks jsonb) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_log_id bigint;
  v_elem jsonb;
  v_ids bigint[] := '{}';
  v_notes text[] := '{}';
  v_note text;
  v_id bigint;
  v_n int;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_picks is null or jsonb_typeof(p_picks) is distinct from 'array' then
    raise exception 'top5_invalid';
  end if;

  -- Lock the caller's show log so two saves can't interleave.
  select l.id into v_log_id
  from public.logs l
  where l.user_id = uid and l.title_id = p_title_id and l.kind = 'show'
  for update;
  if v_log_id is null then
    raise exception 'top5_needs_review';
  end if;

  v_n := jsonb_array_length(p_picks);
  if v_n > 5 then
    raise exception 'top5_too_many';
  end if;

  for v_elem in select * from jsonb_array_elements(p_picks) loop
    if jsonb_typeof(v_elem) is distinct from 'object'
       or (v_elem ->> 'episode_id') is null
       or (v_elem ->> 'episode_id') !~ '^[0-9]{1,18}$'
       or jsonb_typeof(v_elem -> 'episode_id') is distinct from 'number'
       or jsonb_typeof(coalesce(v_elem -> 'note', 'null'::jsonb)) not in ('null', 'string') then
      raise exception 'top5_invalid';
    end if;
    v_id := (v_elem ->> 'episode_id')::bigint;
    v_note := nullif(btrim(v_elem ->> 'note', E' \t\r\n'), '');
    if char_length(v_note) > 140 then
      raise exception 'top5_note_too_long';
    end if;
    if v_id = any (v_ids) then
      raise exception 'top5_duplicate';
    end if;
    v_ids := v_ids || v_id;
    v_notes := v_notes || v_note;
  end loop;

  -- Every episode must belong to this show.
  if (
    select count(*) from public.episodes e where e.id = any (v_ids) and e.title_id = p_title_id
  ) <> v_n then
    raise exception 'top5_wrong_show';
  end if;

  delete from public.top5_picks where log_id = v_log_id;
  insert into public.top5_picks (log_id, rank, episode_id, note)
  select v_log_id, i::smallint, v_ids[i], v_notes[i]
  from generate_series(1, v_n) as i;
end;
$$;

-- Community Best Episodes. Security definer so private members' lists still count, but it returns
-- aggregates only: no user ids. Points are 6 - rank, summed; share is the percent of this show's
-- Top 5 lists that include the episode. Removed episodes still count.
create function public.best_episodes(p_title_id bigint, p_limit int default 10)
returns table (
  episode_id bigint,
  season_number int,
  episode_number int,
  name text,
  still_path text,
  points int,
  share numeric,
  lists_total int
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
    t.n
  from picks p
  join public.episodes e on e.id = p.episode_id
  cross join total t
  group by e.id, e.season_number, e.episode_number, e.name, e.still_path, t.n
  order by sum(6 - p.rank) desc, count(*) desc, e.season_number, e.episode_number
  limit least(greatest(coalesce(p_limit, 10), 0), 100)
$$;

-- Replaces the caller's Five Favorites for one media type, in order.
create function public.save_favorites(p_media_type text, p_title_ids bigint[]) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_n int := coalesce(cardinality(p_title_ids), 0);
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_media_type is null or p_media_type not in ('movie', 'tv') then
    raise exception 'favorites_invalid_type';
  end if;
  if v_n > 5 then
    raise exception 'favorites_too_many';
  end if;
  if exists (select 1 from unnest(p_title_ids) as x where x is null) then
    raise exception 'favorites_wrong_type';
  end if;
  if (select count(distinct x) from unnest(p_title_ids) as x) <> v_n then
    raise exception 'favorites_duplicate';
  end if;
  if (
    select count(*) from public.titles t where t.id = any (p_title_ids) and t.media_type = p_media_type
  ) <> v_n then
    raise exception 'favorites_wrong_type';
  end if;

  delete from public.favorites f where f.user_id = uid and f.media_type = p_media_type;
  insert into public.favorites (user_id, media_type, position, title_id)
  select uid, p_media_type, i::smallint, p_title_ids[i]
  from generate_series(1, v_n) as i;
end;
$$;

-- Replaces the caller's streaming services.
create function public.set_streaming_services(p_provider_ids int[]) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  delete from public.user_streaming_services s where s.user_id = uid;
  insert into public.user_streaming_services (user_id, provider_id)
  select distinct uid, x
  from unnest(coalesce(p_provider_ids, '{}')) as x
  where x is not null;
end;
$$;

-- Marks setup finished. The first timestamp is kept.
create function public.complete_onboarding() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  update public.profiles set onboarded_at = now() where id = uid and onboarded_at is null;
end;
$$;

revoke execute on function public.save_top5(bigint, jsonb) from public, anon;
revoke execute on function public.save_favorites(text, bigint[]) from public, anon;
revoke execute on function public.set_streaming_services(int[]) from public, anon;
revoke execute on function public.complete_onboarding() from public, anon;
revoke execute on function public.best_episodes(bigint, int) from public;
grant execute on function public.save_top5(bigint, jsonb) to authenticated;
grant execute on function public.save_favorites(text, bigint[]) to authenticated;
grant execute on function public.set_streaming_services(int[]) to authenticated;
grant execute on function public.complete_onboarding() to authenticated;
grant execute on function public.best_episodes(bigint, int) to anon, authenticated;
