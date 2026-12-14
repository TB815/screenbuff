-- Recommendations storage (docs/superpowers/specs/2026-12-12-recommendations-design.md).
--
-- The nightly job keeps a pool of titles worth recommending, one text "fingerprint" per title
-- (its mood, keywords and so on) and a vector made from that text. Everything here is internal:
-- people never read these tables or the vectors; they only read their own "not interested /
-- already seen" marks. The server-side functions are for the service role only.
--
-- Backward-compatible: new tables and functions only.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------- tables
-- Titles that may be recommended (filled by the nightly job).
create table public.recs_pool (
  title_id bigint primary key references public.titles (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- Extra facts about a title that TMDB's basic details don't carry, plus the text that is turned
-- into the fingerprint vector.
create table public.title_extras (
  title_id bigint primary key references public.titles (id) on delete cascade,
  keywords text[] not null default '{}',
  origin_countries text[] not null default '{}',
  fingerprint_text text not null,
  extras_synced_at timestamptz not null default now()
);

-- Where a title can be watched, per country (only US for now).
create table public.title_availability (
  title_id bigint not null references public.titles (id) on delete cascade,
  country_code text not null check (char_length(country_code) = 2),
  provider_id int not null,
  provider_name text not null,
  kind text not null check (kind in ('stream', 'rent', 'buy')),
  display_priority int,
  primary key (title_id, country_code, provider_id, kind)
);

create table public.title_fingerprints (
  title_id bigint primary key references public.titles (id) on delete cascade,
  embedding extensions.halfvec(512) not null,
  text_md5 text not null,
  model text not null,
  created_at timestamptz not null default now()
);

create index title_fingerprints_embedding_idx
  on public.title_fingerprints using hnsw (embedding extensions.halfvec_cosine_ops);

-- TMDB keyword -> the feeling phrase used in a fingerprint.
create table public.feeling_keywords (
  keyword text primary key,
  feeling text not null
);

-- "Not interested" / "Already seen" on a recommendation. Private to the person.
create table public.recs_marks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  title_id bigint not null references public.titles (id) on delete cascade,
  mark text not null check (mark in ('not_interested', 'already_seen')),
  created_at timestamptz not null default now(),
  primary key (user_id, title_id)
);

-- Per-person timing for the nightly work.
create table public.recs_users (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_home_at timestamptz,
  wanted_at timestamptz,
  built_at timestamptz,
  kicked_at timestamptz
);

alter table public.recs_pool enable row level security;
alter table public.title_extras enable row level security;
alter table public.title_availability enable row level security;
alter table public.title_fingerprints enable row level security;
alter table public.feeling_keywords enable row level security;
alter table public.recs_marks enable row level security;
alter table public.recs_users enable row level security;

revoke all on public.recs_pool, public.title_extras, public.title_availability,
  public.title_fingerprints, public.feeling_keywords, public.recs_marks, public.recs_users
  from anon, authenticated;

-- People may read their own marks (writes go through mark_pick / unmark_pick).
grant select on public.recs_marks to authenticated;
create policy recs_marks_select_own on public.recs_marks
  for select to authenticated using (user_id = (select auth.uid()));

insert into public.feeling_keywords (keyword, feeling) values
  ('dystopia', 'bleak-future unease'),
  ('found family', 'found-family warmth'),
  ('revenge', 'slow-burn revenge'),
  ('coming of age', 'coming-of-age ache'),
  ('small town', 'small-town secrets'),
  ('serial killer', 'creeping dread'),
  ('heist', 'heist-movie thrills'),
  ('time travel', 'time-bending puzzles'),
  ('friendship', 'warm friendships'),
  ('dark comedy', 'pitch-black humor'),
  ('satire', 'sharp satire'),
  ('survival', 'survival grit'),
  ('conspiracy', 'creeping paranoia'),
  ('psychological thriller', 'psychological tension'),
  ('drug cartel', 'criminal-underworld tension'),
  ('organized crime', 'criminal-underworld tension'),
  ('family relationships', 'messy family ties'),
  ('grief', 'quiet grief'),
  ('loneliness', 'lonely-hearts melancholy'),
  ('romance', 'swoony romance'),
  ('road trip', 'road-trip freedom'),
  ('parody', 'playful parody'),
  ('supernatural', 'eerie supernatural chills'),
  ('haunted house', 'haunted-house dread'),
  ('artificial intelligence', 'uneasy tech dread'),
  ('space', 'cosmic wonder'),
  ('war', 'wartime intensity'),
  ('courtroom', 'courtroom tension'),
  ('investigation', 'twisty investigation'),
  ('moral ambiguity', 'moral murk'),
  ('antihero', 'antihero swagger'),
  ('high school', 'high-school chaos'),
  ('workplace comedy', 'workplace absurdity'),
  ('based on true story', 'true-story weight'),
  ('post-apocalyptic future', 'end-of-the-world grit');

-- ---------------------------------------------------------------- anchors
-- Titles that say something about someone's taste: a favorite, a show with Top 5 episode picks,
-- or anything rated 4+ or liked. Internal helper for the queue functions below.
create function public.recs_anchor_ids(p_user uuid) returns table (title_id bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select f.title_id from public.favorites f where p_user is null or f.user_id = p_user
  union
  select l.title_id from public.logs l
  where (p_user is null or l.user_id = p_user)
    and ((l.kind = 'show' and exists (select 1 from public.top5_picks t where t.log_id = l.id))
         or l.rating >= 4
         or l.liked);
$$;

revoke execute on function public.recs_anchor_ids(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- service-role functions
create function public.recs_pool_add(p_title_ids bigint[]) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  added int;
begin
  insert into public.recs_pool (title_id)
    select t.id from public.titles t where t.id = any (p_title_ids)
    on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;

-- Titles that need their extras fetched or refreshed (older than 7 days): anchors first, then
-- pool titles by popularity, then titles whose page someone opened (so "More like this" works
-- on them after the next nightly run). With p_user, only that person's anchors.
create function public.recs_extras_todo(p_max int, p_user uuid default null)
returns table (title_id bigint, media_type text, tmdb_id int)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.media_type, t.tmdb_id
  from public.titles t
  left join public.title_extras e on e.title_id = t.id
  where (e.title_id is null or e.extras_synced_at < now() - interval '7 days')
    and (
      t.id in (select a.title_id from public.recs_anchor_ids(p_user) a)
      or (p_user is null and (
        t.id in (select p.title_id from public.recs_pool p)
        or t.details_synced_at is not null))
    )
  order by
    (t.id in (select a.title_id from public.recs_anchor_ids(p_user) a)) desc,
    (t.id in (select p.title_id from public.recs_pool p)) desc,
    t.popularity desc,
    t.id
  limit p_max;
$$;

create function public.recs_extras_upsert(p_rows jsonb) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  n int := 0;
  tid bigint;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    tid := (r ->> 'title_id')::bigint;

    insert into public.title_extras (title_id, keywords, origin_countries, fingerprint_text, extras_synced_at)
    values (
      tid,
      coalesce(array(select jsonb_array_elements_text(r -> 'keywords')), '{}'),
      coalesce(array(select jsonb_array_elements_text(r -> 'origin_countries')), '{}'),
      r ->> 'fingerprint_text',
      now())
    on conflict (title_id) do update
      set keywords = excluded.keywords,
          origin_countries = excluded.origin_countries,
          fingerprint_text = excluded.fingerprint_text,
          extras_synced_at = excluded.extras_synced_at;

    delete from public.title_availability a where a.title_id = tid and a.country_code = 'US';
    insert into public.title_availability (title_id, country_code, provider_id, provider_name, kind, display_priority)
      select tid, 'US', (a ->> 'provider_id')::int, a ->> 'provider_name', a ->> 'kind',
             (a ->> 'display_priority')::int
      from jsonb_array_elements(coalesce(r -> 'availability', '[]'::jsonb)) a
      on conflict do nothing;

    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Titles whose fingerprint is missing or was made from older text. Anchors first.
create function public.recs_fingerprint_todo(p_max int, p_user uuid default null)
returns table (title_id bigint, fingerprint_text text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.title_id, e.fingerprint_text
  from public.title_extras e
  join public.titles t on t.id = e.title_id
  left join public.title_fingerprints f on f.title_id = e.title_id
  where (f.title_id is null or f.text_md5 <> md5(e.fingerprint_text))
    and (p_user is null or e.title_id in (select a.title_id from public.recs_anchor_ids(p_user) a))
  order by
    (e.title_id in (select a.title_id from public.recs_anchor_ids(p_user) a)) desc,
    t.popularity desc,
    e.title_id
  limit p_max;
$$;

create function public.recs_fingerprints_store(p_rows jsonb, p_model text) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  n int := 0;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.title_fingerprints (title_id, embedding, text_md5, model, created_at)
    values ((r ->> 'title_id')::bigint, (r ->> 'embedding')::extensions.halfvec(512),
            r ->> 'text_md5', p_model, now())
    on conflict (title_id) do update
      set embedding = excluded.embedding,
          text_md5 = excluded.text_md5,
          model = excluded.model,
          created_at = excluded.created_at;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function public.recs_pool_add(bigint[]) from public, anon, authenticated;
revoke execute on function public.recs_extras_todo(int, uuid) from public, anon, authenticated;
revoke execute on function public.recs_extras_upsert(jsonb) from public, anon, authenticated;
revoke execute on function public.recs_fingerprint_todo(int, uuid) from public, anon, authenticated;
revoke execute on function public.recs_fingerprints_store(jsonb, text) from public, anon, authenticated;
grant execute on function public.recs_pool_add(bigint[]) to service_role;
grant execute on function public.recs_extras_todo(int, uuid) to service_role;
grant execute on function public.recs_extras_upsert(jsonb) to service_role;
grant execute on function public.recs_fingerprint_todo(int, uuid) to service_role;
grant execute on function public.recs_fingerprints_store(jsonb, text) to service_role;

-- ---------------------------------------------------------------- marks (signed-in people)
create function public.mark_pick(p_title bigint, p_mark text) returns void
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
  if p_mark is null or p_mark not in ('not_interested', 'already_seen') then
    raise exception 'mark_invalid';
  end if;
  insert into public.recs_marks (user_id, title_id, mark)
    values (uid, p_title, p_mark)
    on conflict (user_id, title_id) do update set mark = excluded.mark, created_at = now();
end;
$$;

create function public.unmark_pick(p_title bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  delete from public.recs_marks m where m.user_id = auth.uid() and m.title_id = p_title;
end;
$$;

create function public.my_hidden_picks()
returns table (title_id bigint, media_type text, tmdb_id int, name text, slug text,
               poster_path text, release_date date, mark text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.media_type, t.tmdb_id, t.name, t.slug, t.poster_path, t.release_date, m.mark, m.created_at
  from public.recs_marks m
  join public.titles t on t.id = m.title_id
  where m.user_id = auth.uid()
  order by m.created_at desc, t.id;
$$;

revoke execute on function public.mark_pick(bigint, text) from public, anon;
revoke execute on function public.unmark_pick(bigint) from public, anon;
revoke execute on function public.my_hidden_picks() from public, anon;
grant execute on function public.mark_pick(bigint, text) to authenticated;
grant execute on function public.unmark_pick(bigint) to authenticated;
grant execute on function public.my_hidden_picks() to authenticated;

-- ================================================================ picks
-- Each person's saved picks: the "safe" row (close cousins of what they love) and the "bold" row
-- (strong matches that differ from the loved title in a clear way). recs_build fills it nightly;
-- people read it only through get_my_picks.
create table public.recs_picks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  row_kind text not null check (row_kind in ('safe', 'bold')),
  position smallint not null,
  title_id bigint not null references public.titles (id) on delete cascade,
  anchor_title_id bigint references public.titles (id) on delete cascade,
  reason_kind text not null check (reason_kind in ('because', 'feeling', 'difference')),
  feeling text,
  differences text[] not null default '{}',
  score real not null,
  method text not null default 'fingerprint_v1',
  built_at timestamptz not null default now(),
  tapped_at timestamptz,
  primary key (user_id, row_kind, title_id)
);

create index recs_picks_title_idx on public.recs_picks (title_id);
create index recs_picks_anchor_idx on public.recs_picks (anchor_title_id);

alter table public.recs_picks enable row level security;
revoke all on public.recs_picks from anon, authenticated;
grant select on public.recs_picks to authenticated;
create policy recs_picks_select_own on public.recs_picks
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- internal helpers
-- How much each title says about someone's taste. Positive pulls toward, negative pushes away.
-- Titles with a total of zero are left out.
create function public.recs_anchor_weights(p_user uuid) returns table (title_id bigint, weight real)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- Tunable.
  favorite_weight constant float8 := 3;
  top5_show_weight constant float8 := 3;
  high_rating_weight constant float8 := 2;     -- rated 4 or more
  five_star_bonus constant float8 := 0.5;
  liked_weight constant float8 := 1;
  low_rating_weight constant float8 := -1;     -- rated 2 or less
  half_life_days constant float8 := 365;       -- log weights halve each year...
  min_decay constant float8 := 0.35;           -- ...but never below this share
begin
  return query
  with sources as (
    select f.title_id, favorite_weight as w
    from public.favorites f
    where f.user_id = p_user
    union all
    select distinct l.title_id, top5_show_weight
    from public.logs l
    where l.user_id = p_user and l.kind = 'show'
      and exists (select 1 from public.top5_picks t where t.log_id = l.id)
    union all
    select l.title_id,
      (case when l.rating >= 4 then high_rating_weight + case when l.rating = 5 then five_star_bonus else 0 end
            when l.rating <= 2 then low_rating_weight
            else 0 end
       + case when l.liked then liked_weight else 0 end)
      * greatest(min_decay, power(0.5, greatest(current_date - l.watched_on, 0) / half_life_days))
    from public.logs l
    where l.user_id = p_user and (l.rating >= 4 or l.rating <= 2 or l.liked)
  )
  select s.title_id, sum(s.w)::real
  from sources s
  group by s.title_id
  having sum(s.w) <> 0;
end;
$$;

-- Titles never suggested to this person: logged (any kind), favorited, marked, or on their watchlist.
create function public.recs_hidden_ids(p_user uuid) returns table (title_id bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select l.title_id from public.logs l where l.user_id = p_user
  union
  select f.title_id from public.favorites f where f.user_id = p_user
  union
  select m.title_id from public.recs_marks m where m.user_id = p_user
  union
  select w.title_id from public.watchlist w where w.user_id = p_user;
$$;

-- Does the title stream (US) on one of this person's services?
create function public.recs_on_my_service(p_user uuid, p_title bigint) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.title_availability a
    join public.user_streaming_services s on s.provider_id = a.provider_id
    where a.title_id = p_title and a.country_code = 'US' and a.kind = 'stream' and s.user_id = p_user);
$$;

-- Where to watch: the person's own streaming service first, then any stream, then rent, then buy.
create function public.recs_watch(p_user uuid, p_title bigint) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('provider_name', w.provider_name, 'kind', w.kind, 'mine', w.mine)
  from (
    select a.provider_name, a.kind, a.display_priority,
           a.kind = 'stream' and exists (
             select 1 from public.user_streaming_services s
             where s.user_id = p_user and s.provider_id = a.provider_id) as mine
    from public.title_availability a
    where a.title_id = p_title and a.country_code = 'US'
  ) w
  order by w.mine desc,
           case w.kind when 'stream' then 0 when 'rent' then 1 else 2 end,
           w.display_priority nulls last,
           w.provider_name
  limit 1;
$$;

-- One card as get_my_picks returns it.
create function public.recs_pick_json(
  p_user uuid, p_title bigint, p_anchor bigint, p_reason_kind text, p_feeling text, p_differences text[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title_id', t.id, 'media_type', t.media_type, 'tmdb_id', t.tmdb_id, 'name', t.name, 'slug', t.slug,
    'poster_path', t.poster_path, 'release_date', t.release_date,
    'anchor', (select jsonb_build_object('title_id', a.id, 'name', a.name, 'media_type', a.media_type,
                                         'tmdb_id', a.tmdb_id)
               from public.titles a where a.id = p_anchor),
    'reason_kind', p_reason_kind,
    'feeling', p_feeling,
    'differences', to_jsonb(coalesce(p_differences, '{}')),
    'watch', public.recs_watch(p_user, t.id))
  from public.titles t
  where t.id = p_title;
$$;

revoke execute on function public.recs_anchor_weights(uuid) from public, anon, authenticated;
revoke execute on function public.recs_hidden_ids(uuid) from public, anon, authenticated;
revoke execute on function public.recs_on_my_service(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.recs_watch(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.recs_pick_json(uuid, bigint, bigint, text, text, text[])
  from public, anon, authenticated;

-- ---------------------------------------------------------------- choosing picks (service role)
-- Rebuilds one person's safe and bold rows. Returns how many picks they now have saved.
create function public.recs_build(p_user uuid) returns int
language plpgsql
security definer
set search_path = ''
set hnsw.iterative_scan = relaxed_order
as $$
declare
  -- Tunable (design: "Open to tuning").
  max_anchors constant int := 60;              -- strongest positive anchors kept
  min_anchors constant int := 3;               -- fewer positive anchors: no picks (Home shows popular)
  candidate_count constant int := 300;         -- pool titles nearest the taste
  safe_min_similarity constant float8 := 0.40; -- to the nearest anchor
  bold_min_similarity constant float8 := 0.33;
  safe_per_anchor constant int := 3;
  bold_per_anchor constant int := 2;
  row_size constant int := 20;
  stream_boost constant float8 := 0.04;        -- on one of the person's services
  difference_bonus constant float8 := 0.03;    -- per difference, bold row
  max_differences constant int := 2;
  keep_tapped_for constant interval := interval '3 days';

  taste extensions.vector;
  positive_anchors int;
  tv_slots int;
  pass int;
  c record;
begin
  -- Scratch tables for this transaction (a second build in the same transaction reuses them).
  if to_regclass('pg_temp.recs_build_anchors') is null then
    create temp table recs_build_anchors (
      title_id bigint primary key,
      weight real not null,
      embedding extensions.halfvec(512) not null
    ) on commit drop;
    create temp table recs_build_candidates (
      title_id bigint primary key,
      media_type text not null,
      taste_similarity float8 not null,
      anchor_title_id bigint not null,
      anchor_similarity float8 not null,
      on_my_service boolean not null
    ) on commit drop;
  end if;
  truncate pg_temp.recs_build_anchors, pg_temp.recs_build_candidates;

  insert into public.recs_users (user_id, built_at) values (p_user, now())
    on conflict (user_id) do update set built_at = excluded.built_at;

  -- Anchors: fingerprinted titles with a weight; the strongest positive ones and every negative one.
  insert into pg_temp.recs_build_anchors (title_id, weight, embedding)
  select x.title_id, x.weight, x.embedding
  from (
    select w.title_id, w.weight, f.embedding,
           row_number() over (partition by w.weight > 0 order by abs(w.weight) desc, w.title_id) as rank
    from public.recs_anchor_weights(p_user) w
    join public.title_fingerprints f on f.title_id = w.title_id
  ) x
  where x.weight < 0 or x.rank <= max_anchors;

  select count(*) into positive_anchors from pg_temp.recs_build_anchors a where a.weight > 0;
  if positive_anchors < min_anchors then
    delete from public.recs_picks p where p.user_id = p_user;
    return 0;
  end if;

  -- Taste: the weighted sum of anchor fingerprints (negative weights subtract).
  select extensions.sum(a.embedding::extensions.vector
             operator(extensions.*) array_fill(a.weight, array[512])::extensions.vector)
    into taste
  from pg_temp.recs_build_anchors a;
  if extensions.vector_norm(taste) = 0 then
    delete from public.recs_picks p where p.user_id = p_user;
    return 0;
  end if;

  -- Daily stability: a pick tapped in the last 3 days stays (unless now seen); the rest go.
  delete from public.recs_picks p
  where p.user_id = p_user
    and (p.tapped_at is null
         or p.tapped_at < now() - keep_tapped_for
         or p.title_id in (select h.title_id from public.recs_hidden_ids(p_user) h));

  -- Candidates: the pool titles nearest the taste that may be suggested, each with its nearest
  -- positive anchor.
  insert into pg_temp.recs_build_candidates
  select n.title_id, t.media_type, 1 - n.distance, near.title_id, near.similarity,
         public.recs_on_my_service(p_user, n.title_id)
  from (
    select f.title_id, f.embedding,
           f.embedding operator(extensions.<=>) taste::extensions.halfvec(512) as distance
    from public.title_fingerprints f
    join public.recs_pool p on p.title_id = f.title_id
    join public.titles t on t.id = f.title_id
    where t.release_date <= current_date
      and f.title_id not in (select h.title_id from public.recs_hidden_ids(p_user) h)
      and f.title_id not in (select a.title_id from pg_temp.recs_build_anchors a)
      and f.title_id not in (select k.title_id from public.recs_picks k where k.user_id = p_user)
    order by f.embedding operator(extensions.<=>) taste::extensions.halfvec(512)
    limit candidate_count
  ) n
  join public.titles t on t.id = n.title_id
  cross join lateral (
    select a.title_id, 1 - (a.embedding operator(extensions.<=>) n.embedding) as similarity
    from pg_temp.recs_build_anchors a
    where a.weight > 0
    order by a.embedding operator(extensions.<=>) n.embedding, a.title_id
    limit 1
  ) near;

  -- Safe row. Pass 1 gives TV its share of the slots (the person's share of show/season logs,
  -- half with no logs) and movies the rest; pass 2 refills from either kind.
  select round(row_size * coalesce(avg(case when l.kind in ('show', 'season') then 1.0 else 0.0 end), 0.5))
    into tv_slots
  from public.logs l
  where l.user_id = p_user;

  for pass in 1..2 loop
    for c in
      select x.*, x.taste_similarity + case when x.on_my_service then stream_boost else 0 end as score
      from pg_temp.recs_build_candidates x
      where x.anchor_similarity >= safe_min_similarity
        and not exists (select 1 from public.recs_picks k where k.user_id = p_user and k.title_id = x.title_id)
      order by score desc, x.title_id
    loop
      exit when (select count(*) from public.recs_picks k
                 where k.user_id = p_user and k.row_kind = 'safe') >= row_size;
      continue when (select count(*) from public.recs_picks k
                     where k.user_id = p_user and k.row_kind = 'safe'
                       and k.anchor_title_id = c.anchor_title_id) >= safe_per_anchor;
      continue when pass = 1
        and (select count(*) from public.recs_picks k join public.titles t on t.id = k.title_id
             where k.user_id = p_user and k.row_kind = 'safe' and t.media_type = c.media_type)
            >= case when c.media_type = 'tv' then tv_slots else row_size - tv_slots end;
      insert into public.recs_picks (user_id, row_kind, position, title_id, anchor_title_id, reason_kind, score)
        values (p_user, 'safe', 0, c.title_id, c.anchor_title_id, 'because', c.score);
    end loop;
  end loop;

  -- Bold row: the remaining candidates that differ from their anchor in at least one way.
  for c in
    select d.*,
           d.taste_similarity + difference_bonus * cardinality(d.differences)
             + case when d.on_my_service then stream_boost else 0 end as score
    from (
      select x.title_id, x.anchor_title_id, x.taste_similarity, x.on_my_service,
             (array_remove(array[
                case when t.media_type <> a.media_type then 'media:' || t.media_type end,
                case when cardinality(te.origin_countries) > 0 and cardinality(ae.origin_countries) > 0
                       and not (te.origin_countries && ae.origin_countries)
                     then 'country:' || te.origin_countries[1] end,
                case when extract(decade from t.release_date) <> extract(decade from a.release_date)
                     then 'decade:' || (extract(decade from t.release_date) * 10)::int end,
                case when t.original_language <> a.original_language
                     then 'language:' || t.original_language end,
                case when cardinality(t.genres) > 0 and cardinality(a.genres) > 0 and not (t.genres && a.genres)
                     then 'genre' end
              ], null))[1:max_differences] as differences,
             (select min(k.feeling) from public.feeling_keywords k
              where k.keyword = any (te.keywords) and k.keyword = any (ae.keywords)) as feeling
      from pg_temp.recs_build_candidates x
      join public.titles t on t.id = x.title_id
      join public.titles a on a.id = x.anchor_title_id
      left join public.title_extras te on te.title_id = x.title_id
      left join public.title_extras ae on ae.title_id = x.anchor_title_id
      where x.anchor_similarity >= bold_min_similarity
        and not exists (select 1 from public.recs_picks k where k.user_id = p_user and k.title_id = x.title_id)
    ) d
    where cardinality(d.differences) > 0
    order by score desc, d.title_id
  loop
    exit when (select count(*) from public.recs_picks k
               where k.user_id = p_user and k.row_kind = 'bold') >= row_size;
    continue when (select count(*) from public.recs_picks k
                   where k.user_id = p_user and k.row_kind = 'bold'
                     and k.anchor_title_id = c.anchor_title_id) >= bold_per_anchor;
    insert into public.recs_picks
      (user_id, row_kind, position, title_id, anchor_title_id, reason_kind, feeling, differences, score)
      values (p_user, 'bold', 0, c.title_id, c.anchor_title_id,
              case when c.feeling is null then 'difference' else 'feeling' end,
              c.feeling, c.differences, c.score);
  end loop;

  -- Positions: kept (tapped) picks first, in their old order, then new ones by score.
  update public.recs_picks p
  set position = o.position
  from (
    select k.row_kind, k.title_id,
           row_number() over (partition by k.row_kind
                              order by k.tapped_at is null, k.position, k.score desc, k.title_id) as position
    from public.recs_picks k
    where k.user_id = p_user
  ) o
  where p.user_id = p_user and p.row_kind = o.row_kind and p.title_id = o.title_id;

  return (select count(*) from public.recs_picks p where p.user_id = p_user);
end;
$$;

-- People to build tonight: active people (opened Home within 30 days) not built yet today (UTC),
-- and anyone who asked for picks after their last build. Those still waiting come first.
create function public.recs_users_to_build(p_max int) returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(x.user_id order by x.n), '{}')
  from (
    select u.user_id,
           row_number() over (
             order by coalesce(u.wanted_at > coalesce(u.built_at, '-infinity'), false) desc,
                      u.wanted_at, u.last_home_at desc nulls last, u.user_id) as n
    from public.recs_users u
    where (u.last_home_at >= now() - interval '30 days'
           and (u.built_at is null
                or u.built_at < ((now() at time zone 'utc')::date)::timestamp at time zone 'utc'))
       or u.wanted_at > coalesce(u.built_at, '-infinity')
    order by n
    limit p_max
  ) x;
$$;

-- Claims a "build my picks now" kick for this person, at most once every 10 minutes. A refused
-- kick (say, an import finishing right after a Home kick) is remembered in wanted_at, so the next
-- Home load after the 10 minutes asks again and the nightly run puts this person first.
create function public.recs_claim_kick(p_user uuid) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed boolean;
begin
  with c as (
    insert into public.recs_users as u (user_id, kicked_at) values (p_user, now())
    on conflict (user_id) do update set kicked_at = excluded.kicked_at
      where u.kicked_at is null or u.kicked_at < now() - interval '10 minutes'
    returning true
  )
  select exists (select 1 from c) into claimed;
  if not claimed then
    update public.recs_users u set wanted_at = now() where u.user_id = p_user;
  end if;
  return claimed;
end;
$$;

revoke execute on function public.recs_build(uuid) from public, anon, authenticated;
revoke execute on function public.recs_users_to_build(int) from public, anon, authenticated;
revoke execute on function public.recs_claim_kick(uuid) from public, anon, authenticated;
grant execute on function public.recs_build(uuid) to service_role;
grant execute on function public.recs_users_to_build(int) to service_role;
grant execute on function public.recs_claim_kick(uuid) to service_role;

-- ---------------------------------------------------------------- reading picks (signed-in people)
-- p_row 'home': the safe row, or popular titles when there are no personal picks.
-- p_row 'bold': the bold row (empty when there is none; never popular).
-- Seen titles are filtered out live, so a title logged since the last build disappears at once.
create function public.get_my_picks(p_row text, p_limit int default 10) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  min_anchors constant int := 3;  -- same as recs_build
  needs_build boolean;
  row_name text;
  picks jsonb;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_row is null or p_row not in ('home', 'bold') then
    raise exception 'row_invalid';
  end if;

  insert into public.recs_users (user_id, last_home_at) values (uid, now())
    on conflict (user_id) do update set last_home_at = excluded.last_home_at;

  -- Worth asking for a build: enough to go on, and picks missing, asked for, or older than yesterday.
  select (select count(*) from public.recs_anchor_weights(uid) w where w.weight > 0) >= min_anchors
         and (u.built_at is null
              or coalesce(u.wanted_at > u.built_at, false)
              or u.built_at < ((now() at time zone 'utc')::date - 1)::timestamp at time zone 'utc')
    into needs_build
  from public.recs_users u
  where u.user_id = uid;

  row_name := case p_row when 'home' then 'safe' else 'bold' end;
  select coalesce(jsonb_agg(
           public.recs_pick_json(uid, p.title_id, p.anchor_title_id, p.reason_kind, p.feeling, p.differences)
           order by p.position), '[]'::jsonb)
    into picks
  from (
    select k.* from public.recs_picks k
    where k.user_id = uid and k.row_kind = row_name
      and k.title_id not in (select h.title_id from public.recs_hidden_ids(uid) h)
    order by k.position
    limit p_limit
  ) p;

  -- Popular: pool titles (all titles while the pool is empty), those on my services first among
  -- equally popular ones.
  if p_row = 'home' and jsonb_array_length(picks) = 0 then
    row_name := 'popular';
    select coalesce(jsonb_agg(public.recs_pick_json(uid, t.id, null, 'popular', null, '{}') order by t.n), '[]'::jsonb)
      into picks
    from (
      select t.id,
             row_number() over (order by round(t.popularity) desc, (mine.title_id is not null) desc,
                                         t.popularity desc, t.id) as n
      from public.titles t
      left join (
        select distinct a.title_id
        from public.title_availability a
        join public.user_streaming_services s on s.provider_id = a.provider_id
        where s.user_id = uid and a.kind = 'stream' and a.country_code = 'US'
      ) mine on mine.title_id = t.id
      where (t.id in (select p.title_id from public.recs_pool p) or not exists (select 1 from public.recs_pool))
        and t.release_date <= current_date
        and t.id not in (select h.title_id from public.recs_hidden_ids(uid) h)
      order by n
      limit p_limit
    ) t;
  end if;

  return jsonb_build_object('row', row_name, 'needs_build', needs_build, 'picks', picks);
end;
$$;

-- Records that a pick was opened (keeps it for 3 more days).
create function public.tap_pick(p_title bigint, p_row text) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_row is null or p_row not in ('safe', 'bold', 'popular') then
    raise exception 'row_invalid';
  end if;
  update public.recs_picks p
  set tapped_at = now()
  where p.user_id = auth.uid() and p.row_kind = p_row and p.title_id = p_title;
end;
$$;

revoke execute on function public.get_my_picks(text, int) from public, anon;
revoke execute on function public.tap_pick(bigint, text) from public, anon;
grant execute on function public.get_my_picks(text, int) to authenticated;
grant execute on function public.tap_pick(bigint, text) to authenticated;

-- ---------------------------------------------------------------- More like this (everyone)
-- The released pool titles nearest a title's fingerprint. A signed-in viewer doesn't see titles
-- they logged, favorited or marked "Already seen". No fingerprint, no rows. 1 to 24 rows.
create function public.more_like_this(p_title bigint, p_limit int default 12)
returns table (title_id bigint, media_type text, tmdb_id int, name text, slug text,
               poster_path text, release_date date)
language sql
stable
security definer
set search_path = ''
set hnsw.iterative_scan = relaxed_order
as $$
  with source as (
    select f.embedding from public.title_fingerprints f where f.title_id = p_title
  ),
  nearest as materialized (
    select f.title_id,
           f.embedding operator(extensions.<=>) (select s.embedding from source s) as distance
    from public.title_fingerprints f
    join public.recs_pool p on p.title_id = f.title_id
    join public.titles t on t.id = f.title_id
    where exists (select 1 from source)
      and f.title_id <> p_title
      and t.release_date <= current_date
      and f.title_id not in (
        select l.title_id from public.logs l where l.user_id = auth.uid()
        union all
        select fv.title_id from public.favorites fv where fv.user_id = auth.uid()
        union all
        select m.title_id from public.recs_marks m where m.user_id = auth.uid() and m.mark = 'already_seen')
    order by f.embedding operator(extensions.<=>) (select s.embedding from source s)
    limit least(greatest(coalesce(p_limit, 12), 1), 24)
  )
  select t.id, t.media_type, t.tmdb_id, t.name, t.slug, t.poster_path, t.release_date
  from nearest n
  join public.titles t on t.id = n.title_id
  order by n.distance, t.id;
$$;

revoke execute on function public.more_like_this(bigint, int) from public;
grant execute on function public.more_like_this(bigint, int) to anon, authenticated;

-- ================================================================ measuring the win
-- What was shown, when, and what came of it. Written only by get_my_picks, tap_pick and mark_pick
-- (never read directly: recs_stats gives staff totals, export_my_data gives people their own rows).
create table public.recs_history (
  user_id uuid not null references public.profiles (id) on delete cascade,
  title_id bigint not null references public.titles (id) on delete cascade,
  row_kind text not null check (row_kind in ('safe', 'bold')),
  method text not null,
  first_shown_at timestamptz not null,
  tapped_at timestamptz,
  dismissed text check (dismissed in ('not_interested', 'already_seen')),
  primary key (user_id, title_id, row_kind)
);

create index recs_history_shown_idx on public.recs_history (first_shown_at);

alter table public.recs_history enable row level security;
revoke all on public.recs_history from anon, authenticated;

-- Same as above, plus: a dismissal is copied onto the history rows for that title.
create or replace function public.mark_pick(p_title bigint, p_mark text) returns void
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
  if p_mark is null or p_mark not in ('not_interested', 'already_seen') then
    raise exception 'mark_invalid';
  end if;
  insert into public.recs_marks (user_id, title_id, mark)
    values (uid, p_title, p_mark)
    on conflict (user_id, title_id) do update set mark = excluded.mark, created_at = now();
  update public.recs_history h set dismissed = p_mark where h.user_id = uid and h.title_id = p_title;
end;
$$;

-- Same as above, plus: the first tap is copied onto the history row.
create or replace function public.tap_pick(p_title bigint, p_row text) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_row is null or p_row not in ('safe', 'bold', 'popular') then
    raise exception 'row_invalid';
  end if;
  update public.recs_picks p
  set tapped_at = now()
  where p.user_id = auth.uid() and p.row_kind = p_row and p.title_id = p_title;
  -- History keeps the first tap only.
  update public.recs_history h
  set tapped_at = now()
  where h.user_id = auth.uid() and h.row_kind = p_row and h.title_id = p_title and h.tapped_at is null;
end;
$$;

-- Same as above, plus: the first time a safe or bold pick is returned, it goes into the history.
-- Also: 1 to 50 picks, and a build is asked for when a person with enough to go on has no saved
-- picks (their last build may have run before their third rating).
create or replace function public.get_my_picks(p_row text, p_limit int default 10) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  min_anchors constant int := 3;  -- same as recs_build
  needs_build boolean;
  row_name text;
  picks jsonb;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_row is null or p_row not in ('home', 'bold') then
    raise exception 'row_invalid';
  end if;
  p_limit := least(greatest(coalesce(p_limit, 10), 1), 50);

  insert into public.recs_users (user_id, last_home_at) values (uid, now())
    on conflict (user_id) do update set last_home_at = excluded.last_home_at;

  -- Worth asking for a build: enough to go on, and picks missing (never built, or the last build
  -- had too little to go on), asked for, or older than yesterday.
  select (select count(*) from public.recs_anchor_weights(uid) w where w.weight > 0) >= min_anchors
         and (u.built_at is null
              or not exists (select 1 from public.recs_picks k where k.user_id = uid)
              or coalesce(u.wanted_at > u.built_at, false)
              or u.built_at < ((now() at time zone 'utc')::date - 1)::timestamp at time zone 'utc')
    into needs_build
  from public.recs_users u
  where u.user_id = uid;

  row_name := case p_row when 'home' then 'safe' else 'bold' end;
  select coalesce(jsonb_agg(
           public.recs_pick_json(uid, p.title_id, p.anchor_title_id, p.reason_kind, p.feeling, p.differences)
           order by p.position), '[]'::jsonb)
    into picks
  from (
    select k.* from public.recs_picks k
    where k.user_id = uid and k.row_kind = row_name
      and k.title_id not in (select h.title_id from public.recs_hidden_ids(uid) h)
    order by k.position
    limit p_limit
  ) p;

  -- History: the first time a safe or bold pick is shown. Popular rows are never recorded.
  insert into public.recs_history (user_id, title_id, row_kind, method, first_shown_at)
  select uid, k.title_id, k.row_kind, k.method, now()
  from public.recs_picks k
  where k.user_id = uid and k.row_kind = row_name
    and k.title_id in (select (e ->> 'title_id')::bigint from jsonb_array_elements(picks) e)
  on conflict do nothing;

  -- Popular: pool titles (all titles while the pool is empty), those on my services first among
  -- equally popular ones.
  if p_row = 'home' and jsonb_array_length(picks) = 0 then
    row_name := 'popular';
    select coalesce(jsonb_agg(public.recs_pick_json(uid, t.id, null, 'popular', null, '{}') order by t.n), '[]'::jsonb)
      into picks
    from (
      select t.id,
             row_number() over (order by round(t.popularity) desc, (mine.title_id is not null) desc,
                                         t.popularity desc, t.id) as n
      from public.titles t
      left join (
        select distinct a.title_id
        from public.title_availability a
        join public.user_streaming_services s on s.provider_id = a.provider_id
        where s.user_id = uid and a.kind = 'stream' and a.country_code = 'US'
      ) mine on mine.title_id = t.id
      where (t.id in (select p.title_id from public.recs_pool p) or not exists (select 1 from public.recs_pool))
        and t.release_date <= current_date
        and t.id not in (select h.title_id from public.recs_hidden_ids(uid) h)
      order by n
      limit p_limit
    ) t;
  end if;

  return jsonb_build_object('row', row_name, 'needs_build', needs_build, 'picks', picks);
end;
$$;

-- Staff-only totals for the moderation panel: no ids, no usernames.
-- A win: logged from the app (not an import) within 60 days of first_shown_at, rated 3.5 or more.
-- No win yet and under 60 days old is still open; no win after 60 days is a miss.
-- Shown, tapped, dismissed and still open are counted for picks first shown in the window. Wins and
-- misses are counted when they are decided (the win is logged, or the 60 days run out), so a recent
-- window can show misses and the win rate is not flattered by picks that are still waiting.
create function public.recs_stats() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb := '{}'::jsonb;
  kind text;
  win int;
  s jsonb;
begin
  if not public.is_staff() then
    raise exception 'not_staff';
  end if;
  foreach kind in array array['safe', 'bold'] loop
    result := result || jsonb_build_object(kind, '{}'::jsonb);
    foreach win in array array[30, 90] loop
      select jsonb_build_object(
               'shown', count(*) filter (where d.first_shown_at >= now() - make_interval(days => win)),
               'tapped', count(*) filter (where d.first_shown_at >= now() - make_interval(days => win)
                                            and d.tapped_at is not null),
               'not_interested', count(*) filter (where d.first_shown_at >= now() - make_interval(days => win)
                                                    and d.dismissed = 'not_interested'),
               'already_seen', count(*) filter (where d.first_shown_at >= now() - make_interval(days => win)
                                                  and d.dismissed = 'already_seen'),
               'wins', count(*) filter (where d.won_at >= now() - make_interval(days => win)),
               'misses', count(*) filter (where d.won_at is null
                                            and d.first_shown_at + interval '60 days' <= now()
                                            and d.first_shown_at + interval '60 days' >= now() - make_interval(days => win)),
               'still_open', count(*) filter (where d.first_shown_at >= now() - make_interval(days => win)
                                                and d.won_at is null
                                                and d.first_shown_at > now() - interval '60 days'))
        into s
      from (
        select h.tapped_at, h.dismissed, h.first_shown_at,
               (select min(l.created_at) from public.logs l
                where l.user_id = h.user_id and l.title_id = h.title_id
                  and l.source = 'app' and l.rating >= 3.5
                  and l.created_at >= h.first_shown_at
                  and l.created_at <= h.first_shown_at + interval '60 days') as won_at
        from public.recs_history h
        where h.row_kind = kind
      ) d;
      result := jsonb_set(result, array[kind, win::text], s);
    end loop;
  end loop;
  return result;
end;
$$;

revoke execute on function public.recs_stats() from public, anon;
grant execute on function public.recs_stats() to authenticated;

-- Same as 20261211000001_moderation.sql, plus: pick_marks and picks_shown.
create or replace function public.export_my_data() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;

  return jsonb_build_object(
    'profile', (
      select jsonb_build_object(
        'username', p.username::text,
        'display_name', p.display_name,
        'bio', p.bio,
        'is_private', p.is_private,
        'joined', p.created_at
      )
      from public.profiles p where p.id = me
    ),

    -- Every log of mine: movies, whole shows and single seasons.
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', l.kind,
        'name', t.name,
        'year', extract(year from t.release_date)::int,
        'media', t.media_type,
        'tmdb_id', t.tmdb_id,
        'season_number', s.season_number,
        'watched_through_season', l.watched_through_season,
        'rating', l.rating,
        'review', l.review,
        'contains_spoilers', l.contains_spoilers,
        'is_rewatch', l.is_rewatch,
        'liked', l.liked,
        'watched_on', l.watched_on,
        'logged_at', l.created_at,
        'source', l.source
      ) order by l.watched_on, l.id)
      from public.logs l
      join public.titles t on t.id = l.title_id
      left join public.seasons s on s.id = l.season_id
      where l.user_id = me
    ), '[]'),

    -- Top 5 episodes: one entry per show I reviewed, with the ranked picks.
    'top5', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', t.name,
        'year', extract(year from t.release_date)::int,
        'tmdb_id', t.tmdb_id,
        'episodes', (
          select jsonb_agg(jsonb_build_object(
            'rank', k.rank,
            'season', e.season_number,
            'episode', e.episode_number,
            'episode_name', e.name,
            'note', k.note
          ) order by k.rank)
          from public.top5_picks k
          join public.episodes e on e.id = k.episode_id
          where k.log_id = l.id
        )
      ) order by t.name, l.id)
      from public.logs l
      join public.titles t on t.id = l.title_id
      where l.user_id = me
        and exists (select 1 from public.top5_picks k where k.log_id = l.id)
    ), '[]'),

    'favorites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'media', f.media_type,
        'position', f.position,
        'name', t.name,
        'year', extract(year from t.release_date)::int,
        'tmdb_id', t.tmdb_id
      ) order by f.media_type, f.position)
      from public.favorites f
      join public.titles t on t.id = f.title_id
      where f.user_id = me
    ), '[]'),

    'watchlist', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', t.name,
        'year', extract(year from t.release_date)::int,
        'media', t.media_type,
        'tmdb_id', t.tmdb_id,
        'added_on', w.added_at::date
      ) order by w.added_at, t.id)
      from public.watchlist w
      join public.titles t on t.id = w.title_id
      where w.user_id = me
    ), '[]'),

    -- Lists I own (every title on them, whoever added it; notes only where I wrote them) and the titles I added to other people's
    -- lists. A list of someone I can't see is left out, like it is in the app.
    'lists', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', l.name,
        'description', l.description,
        'is_ranked', l.is_ranked,
        'is_collaborative', l.is_collaborative,
        'owner', o.username::text,
        'is_mine', l.owner_id = me,
        'created_at', l.created_at,
        'entries', coalesce((
          select jsonb_agg(jsonb_build_object(
            'position', e.position,
            'name', t.name,
            'year', extract(year from t.release_date)::int,
            'media', t.media_type,
            'tmdb_id', t.tmdb_id,
            'note', case when e.added_by = me then e.note end,
            'added_at', e.added_at
          ) order by e.position)
          from public.list_entries e
          join public.titles t on t.id = e.title_id
          where e.list_id = l.id
            and (l.owner_id = me or e.added_by = me)
        ), '[]')
      ) order by (l.owner_id = me) desc, l.created_at, l.id)
      from public.lists l
      join public.profiles o on o.id = l.owner_id
      where (l.owner_id = me or (public.can_see_user(l.owner_id) and l.removed_at is null))
        and (
          l.owner_id = me
          or exists (select 1 from public.list_entries e where e.list_id = l.id and e.added_by = me)
        )
    ), '[]'),

    -- Comments I wrote. The target (title, list, owner) is named only when I can see its owner and
    -- it is not a removed list (unless the list is mine).
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'body', c.body,
        'created_at', c.created_at,
        'on', case when c.log_id is not null then 'review' else 'list' end,
        'title', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or l.removed_at is null or l.owner_id = me)) then t.name end,
        'list', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or l.removed_at is null or l.owner_id = me)) then l.name end,
        'owner', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or l.removed_at is null or l.owner_id = me))
                      then o.username::text end
      ) order by c.created_at, c.id)
      from public.comments c
      left join public.logs lg on lg.id = c.log_id
      left join public.titles t on t.id = lg.title_id
      left join public.lists l on l.id = c.list_id
      left join public.profiles o on o.id = coalesce(lg.user_id, l.owner_id)
      where c.author_id = me
    ), '[]'),

    -- Likes I gave, for things I can still see.
    'likes', jsonb_build_object(
      'reviews', coalesce((
        select jsonb_agg(jsonb_build_object(
          'title', t.name,
          'year', extract(year from t.release_date)::int,
          'owner', o.username::text,
          'liked_at', rl.created_at
        ) order by rl.created_at, rl.log_id)
        from public.review_likes rl
        join public.logs lg on lg.id = rl.log_id
        join public.titles t on t.id = lg.title_id
        join public.profiles o on o.id = lg.user_id
        where rl.user_id = me and public.can_see_user(lg.user_id)
      ), '[]'),
      'lists', coalesce((
        select jsonb_agg(jsonb_build_object(
          'list', l.name,
          'owner', o.username::text,
          'liked_at', ll.created_at
        ) order by ll.created_at, ll.list_id)
        from public.list_likes ll
        join public.lists l on l.id = ll.list_id
        join public.profiles o on o.id = l.owner_id
        where ll.user_id = me and public.can_see_user(l.owner_id) and (l.removed_at is null or l.owner_id = me)
      ), '[]')
    ),

    -- Follow edges I am part of (pending requests included), as usernames.
    'following', coalesce((
      select jsonb_agg(jsonb_build_object(
        'username', p.username::text,
        'status', f.status,
        'since', f.created_at
      ) order by p.username)
      from public.follows f
      join public.profiles p on p.id = f.followee_id
      where f.follower_id = me and p.username is not null
    ), '[]'),
    'followers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'username', p.username::text,
        'status', f.status,
        'since', f.created_at
      ) order by p.username)
      from public.follows f
      join public.profiles p on p.id = f.follower_id
      where f.followee_id = me and p.username is not null
    ), '[]'),

    'streaming_services', coalesce((
      select jsonb_agg(sp.name order by sp.name)
      from public.user_streaming_services us
      join public.streaming_providers sp on sp.id = us.provider_id
      where us.user_id = me
    ), '[]'),

    'notification_settings', coalesce((
      select jsonb_agg(jsonb_build_object('kind', ns.kind, 'enabled', ns.enabled) order by ns.kind)
      from public.notification_settings ns
      where ns.user_id = me
    ), '[]'),

    -- Titles I marked Not interested or Already seen in my picks.
    'pick_marks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', jsonb_build_object('media_type', t.media_type, 'tmdb_id', t.tmdb_id, 'name', t.name),
        'mark', m.mark,
        'created_at', m.created_at
      ) order by m.created_at, t.id)
      from public.recs_marks m
      join public.titles t on t.id = m.title_id
      where m.user_id = me
    ), '[]'),

    -- Picks that were shown to me.
    'picks_shown', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', jsonb_build_object('media_type', t.media_type, 'tmdb_id', t.tmdb_id, 'name', t.name),
        'row', h.row_kind,
        'first_shown_at', h.first_shown_at,
        'tapped_at', h.tapped_at,
        'dismissed', h.dismissed
      ) order by h.first_shown_at, t.id, h.row_kind)
      from public.recs_history h
      join public.titles t on t.id = h.title_id
      where h.user_id = me
    ), '[]')
  );
end;
$$;
