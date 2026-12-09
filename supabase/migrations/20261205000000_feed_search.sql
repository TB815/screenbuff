-- The friends feed (logs, Top 5s and new lists from people you follow, newest first) and search
-- for people and lists. Both run as the caller, so the usual privacy rules (RLS) still apply.

-- ---------------------------------------------------------------- columns

-- When a Top 5 was saved. save_top5 re-inserts every pick, so this is the latest save time.
alter table public.top5_picks add column created_at timestamptz not null default now();
-- Picks saved before this migration (piece 2 is live) take their show log's last update time, so
-- old Top 5s don't all show up in feeds as brand new.
update public.top5_picks tp set created_at = l.updated_at from public.logs l where l.id = tp.log_id;

-- Lowercased, accent-free list name for typo-tolerant search (same recipe as titles.search_text).
alter table public.lists add column search_text text generated always as (
  public.immutable_unaccent(lower(name))
) stored;

-- ---------------------------------------------------------------- indexes

-- Feed: each followee's newest logs and lists. (follows' primary key already starts with
-- follower_id, which is all the feed needs to find who you follow.)
create index logs_user_created_idx on public.logs (user_id, created_at desc);
create index lists_owner_created_idx on public.lists (owner_id, created_at desc);

-- Search. Profiles get an expression index (the query below repeats the expression exactly).
create index profiles_search_trgm on public.profiles using gin (
  public.immutable_unaccent(lower(coalesce(username::text, '') || ' ' || coalesce(display_name, '')))
  extensions.gin_trgm_ops
);
create index lists_search_text_trgm on public.lists using gin (search_text extensions.gin_trgm_ops);

-- ---------------------------------------------------------------- feed

-- What the people you follow (accepted follows only) have been up to, newest first. Never your own
-- activity, never imported history, nothing for signed-out callers.
--   logged / reviewed: a movie or show log made in the app (reviewed when it has review text)
--   ranked:            one row per log with a Top 5, timed at the latest pick's save time
--   listed:            a new list, timed at its creation
-- Paging: pass the last row's (at, key) to get the next page. key = kind || ':' || id, compared
-- byte-wise (collate "C") in both the filter and the sort, so rows with identical timestamps keep
-- one fixed order and are never repeated or skipped between pages.
create function public.feed(
  p_before_at timestamptz default null,
  p_before_key text default null,
  p_limit int default 20
)
returns table (
  kind text,
  at timestamptz,
  key text,
  actor_id uuid,
  username text,
  display_name text,
  avatar_url text,
  title_id bigint,
  media_type text,
  tmdb_id int,
  title_name text,
  poster_path text,
  rating numeric,
  review text,
  contains_spoilers boolean,
  log_id bigint,
  list_id bigint,
  list_name text,
  list_count int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with followees as (
    select f.followee_id as id
    from public.follows f
    where f.follower_id = (select auth.uid())
      and f.status = 'accepted'
      and f.followee_id <> (select auth.uid())
  ),
  items as (
    -- Each branch takes only its newest page-worth past the cursor; the outer query merges them.
    (
      select x.* from (
        select
          case when l.review is null then 'logged' else 'reviewed' end as kind,
          l.created_at as at,
          case when l.review is null then 'logged:' else 'reviewed:' end || l.id as key,
          l.user_id as actor_id, l.title_id, l.rating, l.review, l.contains_spoilers,
          l.id as log_id, null::bigint as list_id, null::text as list_name, null::int as list_count
        from public.logs l
        join followees fo on fo.id = l.user_id
        where l.source = 'app' and l.kind in ('movie', 'show')
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
    union all
    (
      select x.* from (
        select
          'ranked'::text as kind,
          max(tp.created_at) as at,
          'ranked:' || l.id as key,
          l.user_id as actor_id, l.title_id, l.rating, null::text as review, null::boolean as contains_spoilers,
          l.id as log_id, null::bigint as list_id, null::text as list_name, null::int as list_count
        from public.logs l
        join followees fo on fo.id = l.user_id
        join public.top5_picks tp on tp.log_id = l.id
        group by l.id
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
    union all
    (
      select x.* from (
        select
          'listed'::text as kind,
          li.created_at as at,
          'listed:' || li.id as key,
          li.owner_id as actor_id, null::bigint as title_id, null::numeric as rating, null::text as review,
          null::boolean as contains_spoilers, null::bigint as log_id, li.id as list_id, li.name as list_name,
          (select count(*)::int from public.list_entries e where e.list_id = li.id) as list_count
        from public.lists li
        join followees fo on fo.id = li.owner_id
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
  )
  select
    i.kind, i.at, i.key, i.actor_id,
    pr.username::text, pr.display_name, pr.avatar_url,
    i.title_id, t.media_type, t.tmdb_id, t.name, t.poster_path,
    i.rating, i.review, i.contains_spoilers,
    i.log_id, i.list_id, i.list_name, i.list_count
  from items i
  join public.profiles pr on pr.id = i.actor_id
  left join public.titles t on t.id = i.title_id
  order by i.at desc, i.key collate "C" desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

revoke execute on function public.feed(timestamptz, text, int) from public;
grant execute on function public.feed(timestamptz, text, int) to anon, authenticated;

-- ---------------------------------------------------------------- search people and lists

-- Typo-tolerant search over usernames, display names and list names, with the same thresholds
-- as search_catalog.
--   kind 'person': user_id, username, display_name, avatar_url. People without a username never
--                  appear. Private people do (name and avatar only, like their profile header).
--   kind 'list':   list_id, list_name, list_count, and the owner in user_id / owner_username.
--                  Lists follow the owner's privacy (lists RLS), and need an owner with a username.
create function public.search_people_lists(q text, max_results int default 10)
returns table (
  kind text,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  list_id bigint,
  list_name text,
  owner_username text,
  list_count int,
  score real
)
language sql
stable
security invoker
set search_path = ''
set pg_trgm.similarity_threshold = 0.3
set pg_trgm.word_similarity_threshold = 0.5
as $$
  with params as (
    select
      public.immutable_unaccent(lower(trim(coalesce(q, '')))) as needle
  ),
  people as (
    select
      pr.id, pr.username::text as username, pr.display_name, pr.avatar_url,
      public.immutable_unaccent(lower(coalesce(pr.username::text, '') || ' ' || coalesce(pr.display_name, ''))) as search_text
    from public.profiles pr
    where pr.username is not null
  ),
  hits as (
    select
      'person'::text as kind, pe.id as user_id, pe.username, pe.display_name, pe.avatar_url,
      null::bigint as list_id, null::text as list_name, null::text as owner_username, null::int as list_count,
      greatest(
        extensions.similarity(pe.search_text, p.needle),
        extensions.word_similarity(p.needle, pe.search_text)
      )::real as score
    from people pe, params p
    where char_length(p.needle) >= 2
      and (
        pe.search_text operator(extensions.%) p.needle
        or p.needle operator(extensions.<%) pe.search_text
        or pe.search_text ilike '%' || replace(replace(replace(p.needle, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      )
    union all
    select
      'list'::text, li.owner_id, null::text, null::text, null::text,
      li.id, li.name, o.username::text,
      (select count(*)::int from public.list_entries e where e.list_id = li.id),
      greatest(
        extensions.similarity(li.search_text, p.needle),
        extensions.word_similarity(p.needle, li.search_text)
      )::real
    from public.lists li
    join public.profiles o on o.id = li.owner_id
    cross join params p
    where char_length(p.needle) >= 2
      and o.username is not null
      and (
        li.search_text operator(extensions.%) p.needle
        or p.needle operator(extensions.<%) li.search_text
        or li.search_text ilike '%' || replace(replace(replace(p.needle, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      )
  )
  select h.kind, h.user_id, h.username, h.display_name, h.avatar_url,
         h.list_id, h.list_name, h.owner_username, h.list_count, h.score
  from hits h
  order by h.score desc, coalesce(h.username, h.list_name), h.list_id
  limit least(greatest(coalesce(max_results, 10), 0), 50)
$$;

revoke execute on function public.search_people_lists(text, int) from public;
grant execute on function public.search_people_lists(text, int) to anon, authenticated, service_role;
