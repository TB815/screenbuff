-- Catalog: titles, seasons, episodes, people, credits, home-page lists, streaming providers,
-- typo-tolerant search, and the service-role-only functions that write TMDB data.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------- helpers

-- unaccent() is only "stable", which Postgres refuses in generated columns and indexes.
-- Pinning the dictionary makes this wrapper safe to treat as immutable.
create function public.immutable_unaccent(text) returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, $1)
$$;

-- Simple URL slug used when the caller doesn't supply one.
create function public.catalog_slug(input text) returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(
    nullif(
      left(
        trim(both '-' from regexp_replace(lower(public.immutable_unaccent(coalesce(input, ''))), '[^a-z0-9]+', '-', 'g')),
        80
      ),
      ''
    ),
    'untitled'
  )
$$;

-- ---------------------------------------------------------------- tables

create table public.titles (
  id bigint generated always as identity primary key,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id int not null,
  name text not null,
  original_name text,
  slug text not null,
  overview text,
  tagline text,
  release_date date,            -- first air date for TV
  last_air_date date,
  status text,
  runtime_minutes int,
  genres text[] not null default '{}',
  poster_path text,
  backdrop_path text,
  trailer_youtube_key text,
  original_language text,
  certification text,
  popularity real not null default 0,
  number_of_seasons int,
  budget bigint,
  revenue bigint,
  details_synced_at timestamptz,  -- null = stub with only name/poster/year
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_text text generated always as (
    public.immutable_unaccent(lower(name || ' ' || coalesce(original_name, '')))
  ) stored,
  unique (media_type, tmdb_id)
);

create table public.seasons (
  id bigint generated always as identity primary key,
  title_id bigint not null references public.titles (id) on delete cascade,
  season_number int not null,
  name text,
  overview text,
  air_date date,
  poster_path text,
  episode_count int,
  unique (title_id, season_number)
);

create table public.episodes (
  id bigint generated always as identity primary key,
  tmdb_id int not null unique,
  title_id bigint not null references public.titles (id) on delete cascade,
  season_id bigint not null references public.seasons (id) on delete cascade,
  season_number int not null,
  episode_number int not null,
  name text,
  overview text,
  air_date date,
  runtime_minutes int,
  still_path text,
  removed_at timestamptz  -- set when TMDB drops an episode; never deleted (logs may point at it)
);

create table public.people (
  id bigint generated always as identity primary key,
  tmdb_id int not null unique,
  name text not null,
  slug text not null,
  profile_path text,
  known_for_department text,
  biography text,
  birthday date,
  deathday date,
  popularity real not null default 0,
  details_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_text text generated always as (
    public.immutable_unaccent(lower(name))
  ) stored
);

create table public.credits (
  title_id bigint not null references public.titles (id) on delete cascade,
  person_id bigint not null references public.people (id) on delete cascade,
  kind text not null check (kind in ('cast', 'crew')),
  role text not null default '',  -- character name or job
  department text,
  sort_order int,
  primary key (title_id, person_id, kind, role)
);

create table public.catalog_lists (
  list_key text not null
    check (list_key in ('trending_week', 'now_playing', 'upcoming', 'on_the_air', 'popular_movies', 'popular_tv')),
  position int not null,
  title_id bigint not null references public.titles (id) on delete cascade,
  primary key (list_key, position)
);

create table public.streaming_providers (
  id int primary key,  -- TMDB provider id
  name text not null,
  logo_path text,
  display_priority int,
  country_code char(2) not null default 'US'
);

-- ---------------------------------------------------------------- indexes

create index titles_search_text_trgm on public.titles using gin (search_text extensions.gin_trgm_ops);
create index people_search_text_trgm on public.people using gin (search_text extensions.gin_trgm_ops);
create index titles_popularity_idx on public.titles (popularity desc);
create index episodes_title_idx on public.episodes (title_id, season_number, episode_number);
create index episodes_season_idx on public.episodes (season_id);
create index credits_person_idx on public.credits (person_id);
create index catalog_lists_title_idx on public.catalog_lists (title_id);

-- ---------------------------------------------------------------- triggers

create trigger titles_set_updated_at
  before update on public.titles
  for each row execute function public.set_updated_at();

create trigger people_set_updated_at
  before update on public.people
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- RLS + privileges

alter table public.titles enable row level security;
alter table public.seasons enable row level security;
alter table public.episodes enable row level security;
alter table public.people enable row level security;
alter table public.credits enable row level security;
alter table public.catalog_lists enable row level security;
alter table public.streaming_providers enable row level security;

create policy titles_select_all on public.titles for select to anon, authenticated using (true);
create policy seasons_select_all on public.seasons for select to anon, authenticated using (true);
create policy episodes_select_all on public.episodes for select to anon, authenticated using (true);
create policy people_select_all on public.people for select to anon, authenticated using (true);
create policy credits_select_all on public.credits for select to anon, authenticated using (true);
create policy catalog_lists_select_all on public.catalog_lists for select to anon, authenticated using (true);
create policy streaming_providers_select_all on public.streaming_providers for select to anon, authenticated using (true);

-- Read-only for the public; only the service-role functions below write.
revoke all on public.titles, public.seasons, public.episodes, public.people, public.credits,
  public.catalog_lists, public.streaming_providers from anon, authenticated;
grant select on public.titles, public.seasons, public.episodes, public.people, public.credits,
  public.catalog_lists, public.streaming_providers to anon, authenticated;

-- ---------------------------------------------------------------- search

-- Typo- and accent-tolerant search over titles and people. Runs as the caller (the tables are
-- publicly readable), so no security definer is needed.
create function public.search_catalog(q text, max_results int default 20)
returns table (
  kind text,
  id bigint,
  media_type text,
  tmdb_id int,
  name text,
  year int,
  image_path text,
  score real
)
language sql
stable
set search_path = ''
-- Looser than pg_trgm's defaults (0.3 / 0.6) so one-word typos like 'amelei' still match.
set pg_trgm.similarity_threshold = 0.3
set pg_trgm.word_similarity_threshold = 0.5
as $$
  with params as (
    select
      public.immutable_unaccent(lower(trim(coalesce(q, '')))) as needle
  ),
  hits as (
    select
      'title'::text as kind, t.id, t.media_type, t.tmdb_id, t.name,
      extract(year from t.release_date)::int as year,
      t.poster_path as image_path,
      (greatest(
         extensions.similarity(t.search_text, p.needle),
         extensions.word_similarity(p.needle, t.search_text)
       ) * (1 + ln(1 + t.popularity) / 10))::real as score
    from public.titles t, params p
    where char_length(p.needle) >= 2
      and (
        t.search_text operator(extensions.%) p.needle
        or p.needle operator(extensions.<%) t.search_text
        or t.search_text ilike '%' || replace(replace(replace(p.needle, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      )
    union all
    select
      'person'::text, pe.id, null::text, pe.tmdb_id, pe.name,
      null::int,
      pe.profile_path,
      (greatest(
         extensions.similarity(pe.search_text, p.needle),
         extensions.word_similarity(p.needle, pe.search_text)
       ) * (1 + ln(1 + pe.popularity) / 10))::real
    from public.people pe, params p
    where char_length(p.needle) >= 2
      and (
        pe.search_text operator(extensions.%) p.needle
        or p.needle operator(extensions.<%) pe.search_text
        or pe.search_text ilike '%' || replace(replace(replace(p.needle, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      )
  )
  select h.kind, h.id, h.media_type, h.tmdb_id, h.name, h.year, h.image_path, h.score
  from hits h
  order by h.score desc, h.name
  limit least(greatest(coalesce(max_results, 20), 0), 50)
$$;

revoke execute on function public.search_catalog(text, int) from public;
grant execute on function public.search_catalog(text, int) to anon, authenticated, service_role;

-- ---------------------------------------------------------------- catalog writes (service role only)

-- Writes one title's full TMDB bundle atomically. Runs as the owner so it doesn't depend on
-- table grants; the execute grant (service_role only) is the access control.
create function public.catalog_upsert(bundle jsonb) returns bigint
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

  -- Credits are replaced wholesale so removed cast/crew disappear.
  delete from public.credits where title_id = v_title_id;
  insert into public.credits (title_id, person_id, kind, role, department, sort_order)
  select v_title_id, pe.id, c.kind, coalesce(c.role, ''), c.department, c.sort_order
  from jsonb_to_recordset(coalesce(bundle -> 'credits', '[]'::jsonb))
    as c (person_tmdb_id int, kind text, role text, department text, sort_order int)
  join public.people pe on pe.tmdb_id = c.person_tmdb_id
  on conflict do nothing;

  return v_title_id;
end;
$$;

-- Bare-bones rows (search results, list entries) that never overwrite fully-synced rows.
-- Returns the id of every stub's row, whether or not it was changed.
create function public.catalog_upsert_stubs(stubs jsonb) returns setof bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  s jsonb;
  v_id bigint;
begin
  for s in select * from jsonb_array_elements(coalesce(stubs, '[]'::jsonb)) loop
    if coalesce((s ->> 'adult')::boolean, false)
       or s ->> 'tmdb_id' is null
       or coalesce(s ->> 'name', '') = '' then
      continue;
    end if;

    v_id := null;
    if s ->> 'kind' = 'person' then
      insert into public.people (tmdb_id, name, slug, profile_path, popularity)
      values (
        (s ->> 'tmdb_id')::int,
        s ->> 'name',
        public.catalog_slug(s ->> 'name'),
        s ->> 'poster_path',
        coalesce((s ->> 'popularity')::real, 0)
      )
      on conflict (tmdb_id) do update set
        name = excluded.name,
        slug = excluded.slug,
        profile_path = excluded.profile_path,
        popularity = excluded.popularity
      where public.people.details_synced_at is null
      returning id into v_id;
      if v_id is null then
        select id into v_id from public.people where tmdb_id = (s ->> 'tmdb_id')::int;
      end if;
    else
      insert into public.titles (media_type, tmdb_id, name, slug, poster_path, release_date, popularity)
      values (
        s ->> 'media_type',
        (s ->> 'tmdb_id')::int,
        s ->> 'name',
        public.catalog_slug(s ->> 'name'),
        s ->> 'poster_path',
        nullif(s ->> 'release_date', '')::date,
        coalesce((s ->> 'popularity')::real, 0)
      )
      on conflict (media_type, tmdb_id) do update set
        name = excluded.name,
        slug = excluded.slug,
        poster_path = excluded.poster_path,
        release_date = excluded.release_date,
        popularity = excluded.popularity
      where public.titles.details_synced_at is null
      returning id into v_id;
      if v_id is null then
        select id into v_id from public.titles
          where media_type = s ->> 'media_type' and tmdb_id = (s ->> 'tmdb_id')::int;
      end if;
    end if;

    return next v_id;
  end loop;
end;
$$;

-- Replaces one home-page list (trending, now playing, ...) with the given titles, in order.
create function public.catalog_replace_list(list_key text, title_ids bigint[]) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.catalog_lists cl where cl.list_key = catalog_replace_list.list_key;
  insert into public.catalog_lists (list_key, position, title_id)
  select catalog_replace_list.list_key, u.ord::int, u.title_id
  from unnest(title_ids) with ordinality as u (title_id, ord);
end;
$$;

revoke execute on function public.catalog_upsert(jsonb) from public, anon, authenticated;
revoke execute on function public.catalog_upsert_stubs(jsonb) from public, anon, authenticated;
revoke execute on function public.catalog_replace_list(text, bigint[]) from public, anon, authenticated;
revoke execute on function public.catalog_slug(text) from public, anon, authenticated;
grant execute on function public.catalog_upsert(jsonb) to service_role;
grant execute on function public.catalog_upsert_stubs(jsonb) to service_role;
grant execute on function public.catalog_replace_list(text, bigint[]) to service_role;
