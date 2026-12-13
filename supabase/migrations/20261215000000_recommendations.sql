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
