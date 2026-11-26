-- Title pages and person pages each fetch credits from TMDB, and used to overwrite each other.
-- A title stores its top 30 cast plus a fixed set of crew jobs (packages/catalog/src/map.ts);
-- a person stores every credit they have. Before this migration, refreshing a title deleted
-- all of its credits (wiping the person-page extras), and refreshing a person added extras to
-- the title's cast list.
--
-- Now every credit says where it came from (`source`): 'title' rows are written only by
-- catalog_upsert and are what title pages show; 'person' rows are written only by
-- catalog_upsert_person. Person pages read both and show each credit once.
-- Earlier migrations are left as they are (they may already be deployed).

alter table public.credits
  add column source text not null default 'title' check (source in ('title', 'person'));

alter table public.credits drop constraint credits_pkey;
alter table public.credits add primary key (title_id, person_id, kind, role, source);

-- ---------------------------------------------------------------- catalog_upsert

-- Writes one title's full TMDB bundle atomically. Runs as the owner so it doesn't depend on
-- table grants; the execute grant (service_role only) is the access control.
create or replace function public.catalog_upsert(bundle jsonb) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  t jsonb := bundle -> 'title';
  v_title_id bigint;
  s jsonb;
  e jsonb;
  p jsonb;
  v_season_id bigint;
  v_episode_tmdb_ids int[] := '{}';
  v_season_numbers int[] := '{}';
begin
  if t is null or jsonb_typeof(t) <> 'object' then
    raise exception 'bundle_missing_title';
  end if;
  -- Adult titles are never stored.
  if coalesce((t ->> 'adult')::boolean, false) then
    return null;
  end if;

  insert into public.titles (
    media_type, tmdb_id, name, original_name, slug, overview, tagline, release_date, last_air_date,
    status, runtime_minutes, genres, poster_path, backdrop_path, trailer_youtube_key,
    original_language, certification, popularity, number_of_seasons, budget, revenue, details_synced_at
  ) values (
    t ->> 'media_type',
    (t ->> 'tmdb_id')::int,
    t ->> 'name',
    t ->> 'original_name',
    coalesce(nullif(t ->> 'slug', ''), public.catalog_slug(t ->> 'name')),
    t ->> 'overview',
    t ->> 'tagline',
    nullif(t ->> 'release_date', '')::date,
    nullif(t ->> 'last_air_date', '')::date,
    t ->> 'status',
    (t ->> 'runtime_minutes')::int,
    coalesce(array(select jsonb_array_elements_text(t -> 'genres')), '{}'),
    t ->> 'poster_path',
    t ->> 'backdrop_path',
    t ->> 'trailer_youtube_key',
    t ->> 'original_language',
    t ->> 'certification',
    coalesce((t ->> 'popularity')::real, 0),
    (t ->> 'number_of_seasons')::int,
    (t ->> 'budget')::bigint,
    (t ->> 'revenue')::bigint,
    now()
  )
  on conflict (media_type, tmdb_id) do update set
    name = excluded.name,
    original_name = excluded.original_name,
    slug = excluded.slug,
    overview = excluded.overview,
    tagline = excluded.tagline,
    release_date = excluded.release_date,
    last_air_date = excluded.last_air_date,
    status = excluded.status,
    runtime_minutes = excluded.runtime_minutes,
    genres = excluded.genres,
    poster_path = excluded.poster_path,
    backdrop_path = excluded.backdrop_path,
    trailer_youtube_key = excluded.trailer_youtube_key,
    original_language = excluded.original_language,
    certification = excluded.certification,
    popularity = excluded.popularity,
    number_of_seasons = excluded.number_of_seasons,
    budget = excluded.budget,
    revenue = excluded.revenue,
    details_synced_at = now()
  returning id into v_title_id;

  -- Seasons
  for s in select * from jsonb_array_elements(coalesce(bundle -> 'seasons', '[]'::jsonb)) loop
    v_season_numbers := v_season_numbers || (s ->> 'season_number')::int;
    insert into public.seasons (title_id, season_number, name, overview, air_date, poster_path, episode_count)
    values (
      v_title_id,
      (s ->> 'season_number')::int,
      s ->> 'name',
      s ->> 'overview',
      nullif(s ->> 'air_date', '')::date,
      s ->> 'poster_path',
      (s ->> 'episode_count')::int
    )
    on conflict (title_id, season_number) do update set
      name = excluded.name,
      overview = excluded.overview,
      air_date = excluded.air_date,
      poster_path = excluded.poster_path,
      episode_count = excluded.episode_count;
  end loop;

  -- Episodes (linked to their season by season_number within this title)
  for e in select * from jsonb_array_elements(coalesce(bundle -> 'episodes', '[]'::jsonb)) loop
    insert into public.seasons (title_id, season_number)
    values (v_title_id, (e ->> 'season_number')::int)
    on conflict (title_id, season_number) do nothing;

    select id into v_season_id
    from public.seasons
    where title_id = v_title_id and season_number = (e ->> 'season_number')::int;

    insert into public.episodes (
      tmdb_id, title_id, season_id, season_number, episode_number, name, overview, air_date,
      runtime_minutes, still_path, removed_at
    ) values (
      (e ->> 'tmdb_id')::int,
      v_title_id,
      v_season_id,
      (e ->> 'season_number')::int,
      (e ->> 'episode_number')::int,
      e ->> 'name',
      e ->> 'overview',
      nullif(e ->> 'air_date', '')::date,
      (e ->> 'runtime_minutes')::int,
      e ->> 'still_path',
      null
    )
    on conflict (tmdb_id) do update set
      title_id = excluded.title_id,
      season_id = excluded.season_id,
      season_number = excluded.season_number,
      episode_number = excluded.episode_number,
      name = excluded.name,
      overview = excluded.overview,
      air_date = excluded.air_date,
      runtime_minutes = excluded.runtime_minutes,
      still_path = excluded.still_path,
      removed_at = null;

    v_episode_tmdb_ids := v_episode_tmdb_ids || (e ->> 'tmdb_id')::int;
  end loop;

  -- Episodes TMDB no longer lists are kept (viewers may have logged them) but marked removed.
  update public.episodes
    set removed_at = now()
    where title_id = v_title_id
      and removed_at is null
      and season_number = any (v_season_numbers)  -- a partial bundle can't remove other seasons
      and not (tmdb_id = any (v_episode_tmdb_ids));

  -- People (upserted by tmdb_id; never marks a person as fully synced)
  for p in select * from jsonb_array_elements(coalesce(bundle -> 'people', '[]'::jsonb)) loop
    if coalesce((p ->> 'adult')::boolean, false) then
      continue;
    end if;
    insert into public.people (tmdb_id, name, slug, profile_path, known_for_department, popularity)
    values (
      (p ->> 'tmdb_id')::int,
      p ->> 'name',
      coalesce(nullif(p ->> 'slug', ''), public.catalog_slug(p ->> 'name')),
      p ->> 'profile_path',
      p ->> 'known_for_department',
      coalesce((p ->> 'popularity')::real, 0)
    )
    on conflict (tmdb_id) do update set
      name = excluded.name,
      slug = excluded.slug,
      profile_path = coalesce(excluded.profile_path, public.people.profile_path),
      known_for_department = coalesce(excluded.known_for_department, public.people.known_for_department),
      popularity = excluded.popularity;
  end loop;

  -- This title's own credits are replaced wholesale so removed cast/crew disappear.
  -- Credits a person page added (source 'person') are left alone.
  delete from public.credits where title_id = v_title_id and source = 'title';
  insert into public.credits (title_id, person_id, kind, role, department, sort_order, source)
  select v_title_id, pe.id, c.kind, coalesce(c.role, ''), c.department, c.sort_order, 'title'
  from jsonb_to_recordset(coalesce(bundle -> 'credits', '[]'::jsonb))
    as c (person_tmdb_id int, kind text, role text, department text, sort_order int)
  join public.people pe on pe.tmdb_id = c.person_tmdb_id
  on conflict do nothing;

  return v_title_id;
end;
$$;

revoke execute on function public.catalog_upsert(jsonb) from public, anon, authenticated;
grant execute on function public.catalog_upsert(jsonb) to service_role;

-- ---------------------------------------------------------------- catalog_upsert_person

-- Writes one person's TMDB details and filmography (the output of mapPersonCredits in
-- packages/catalog): the person, bare-bones rows for the titles they worked on, and their credits.
-- Service role only, like the other catalog writers. Returns null (writing nothing) for an adult person.
create or replace function public.catalog_upsert_person(payload jsonb) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  p jsonb := payload -> 'person';
  v_person_id bigint;
  v_title_ids bigint[];
begin
  if p is null or jsonb_typeof(p) <> 'object' or p ->> 'tmdb_id' is null or coalesce(p ->> 'name', '') = '' then
    raise exception 'payload_missing_person';
  end if;
  -- Adult people are never stored (like adult titles in catalog_upsert): write nothing.
  if coalesce((p ->> 'adult')::boolean, false) then
    return null;
  end if;

  insert into public.people (
    tmdb_id, name, slug, profile_path, known_for_department, popularity,
    biography, birthday, deathday, details_synced_at
  ) values (
    (p ->> 'tmdb_id')::int,
    p ->> 'name',
    coalesce(nullif(p ->> 'slug', ''), public.catalog_slug(p ->> 'name')),
    p ->> 'profile_path',
    p ->> 'known_for_department',
    coalesce((p ->> 'popularity')::real, 0),
    p ->> 'biography',
    nullif(p ->> 'birthday', '')::date,
    nullif(p ->> 'deathday', '')::date,
    now()
  )
  on conflict (tmdb_id) do update set
    name = excluded.name,
    slug = excluded.slug,
    profile_path = excluded.profile_path,
    known_for_department = coalesce(excluded.known_for_department, public.people.known_for_department),
    popularity = excluded.popularity,
    biography = excluded.biography,
    birthday = excluded.birthday,
    deathday = excluded.deathday,
    details_synced_at = now()
  returning id into v_person_id;

  -- Title stubs never overwrite fully-synced titles (catalog_upsert_stubs skips them).
  perform public.catalog_upsert_stubs(
    coalesce(
      (select jsonb_agg(s) from jsonb_array_elements(coalesce(payload -> 'stubs', '[]'::jsonb)) s
       where coalesce(s ->> 'kind', 'title') = 'title'),
      '[]'::jsonb
    )
  );

  -- The titles this payload is about: replace only this person's person-page credits on them.
  -- The titles' own credits (source 'title') are left alone.
  select coalesce(array_agg(distinct t.id), '{}') into v_title_ids
  from (
    select s ->> 'media_type' as media_type, (s ->> 'tmdb_id')::int as tmdb_id
    from jsonb_array_elements(coalesce(payload -> 'stubs', '[]'::jsonb)) s
    where coalesce(s ->> 'kind', 'title') = 'title'
    union
    select c ->> 'media_type', (c ->> 'title_tmdb_id')::int
    from jsonb_array_elements(coalesce(payload -> 'credits', '[]'::jsonb)) c
  ) wanted
  join public.titles t on t.media_type = wanted.media_type and t.tmdb_id = wanted.tmdb_id;

  delete from public.credits
  where person_id = v_person_id and title_id = any (v_title_ids) and source = 'person';

  insert into public.credits (title_id, person_id, kind, role, department, sort_order, source)
  select t.id, v_person_id, c.kind, coalesce(c.role, ''), c.department, c.sort_order, 'person'
  from jsonb_to_recordset(coalesce(payload -> 'credits', '[]'::jsonb))
    as c (media_type text, title_tmdb_id int, kind text, role text, department text, sort_order int)
  join public.titles t on t.media_type = c.media_type and t.tmdb_id = c.title_tmdb_id
  on conflict do nothing;

  return v_person_id;
end;
$$;

revoke execute on function public.catalog_upsert_person(jsonb) from public, anon, authenticated;
grant execute on function public.catalog_upsert_person(jsonb) to service_role;

-- ---------------------------------------------------------------- title_reviews

-- Same as before, plus an id tiebreak so reviews with the same likes and time keep a stable
-- order between pages.
-- Runs as the caller, so the logs RLS policy decides whose reviews appear.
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
      l.contains_spoilers, l.is_rewatch, l.watched_on, l.source, l.created_at,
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
  ) q
  order by q.like_count desc, q.created_at desc, q.id desc
  limit least(greatest(coalesce(p_limit, 20), 0), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke execute on function public.title_reviews(bigint, int, int) from public;
grant execute on function public.title_reviews(bigint, int, int) to anon, authenticated;
