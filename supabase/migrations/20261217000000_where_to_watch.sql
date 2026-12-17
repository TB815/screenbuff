-- Where to watch (piece 8). Availability rows live in title_availability (piece 6); this adds:
--   * catalog_set_availability: the catalog function stores a title's US where-to-watch rows
--     together with its other details, so a title page has them on the first visit;
--   * where_to_watch: the title page's lookup, marking the signed-in person's own services;
--   * get_watchlist_on_my_services: the "On my services" watchlist filter (own watchlist only);
--   * recs_extras_todo: titles on anyone's watchlist join the nightly refresh too.
-- US only. Additive: the old website keeps working against this database.

-- ---------------------------------------------------------------- catalog_set_availability

create function public.catalog_set_availability(p_title bigint, p_rows jsonb) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored int;
begin
  delete from public.title_availability a where a.title_id = p_title and a.country_code = 'US';
  insert into public.title_availability (title_id, country_code, provider_id, provider_name, kind, display_priority)
  select p_title, 'US', (r ->> 'provider_id')::int, r ->> 'provider_name', r ->> 'kind',
         (r ->> 'display_priority')::int
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
  on conflict do nothing;
  get diagnostics stored = row_count;
  return stored;
end;
$$;

revoke execute on function public.catalog_set_availability(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.catalog_set_availability(bigint, jsonb) to service_role;

-- ---------------------------------------------------------------- where_to_watch

-- One title's US where-to-watch rows. `mine` marks streaming on one of the signed-in person's
-- services; it is always false for visitors who aren't signed in.
create function public.where_to_watch(p_title bigint)
returns table (provider_id int, provider_name text, kind text, display_priority int, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select a.provider_id, a.provider_name, a.kind, a.display_priority,
         (a.kind = 'stream' and exists (
            select 1 from public.user_streaming_services s
            where s.user_id = auth.uid() and s.provider_id = a.provider_id)) as mine
  from public.title_availability a
  where a.title_id = p_title and a.country_code = 'US'
  order by a.display_priority nulls last, a.provider_name;
$$;

revoke execute on function public.where_to_watch(bigint) from public;
grant execute on function public.where_to_watch(bigint) to anon, authenticated;

-- ---------------------------------------------------------------- get_watchlist_on_my_services

-- The caller's own watchlist, narrowed to titles streaming on one of their services, newest
-- first. Same cursor as the plain watchlist: rows after (p_before_added_at, p_before_title).
create function public.get_watchlist_on_my_services(
  p_limit int default 50,
  p_before_added_at timestamptz default null,
  p_before_title bigint default null
)
returns table (added_at timestamptz, title_id bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select w.added_at, w.title_id
  from public.watchlist w
  where w.user_id = auth.uid()
    and exists (
      select 1
      from public.title_availability a
      join public.user_streaming_services s on s.provider_id = a.provider_id and s.user_id = w.user_id
      where a.title_id = w.title_id and a.country_code = 'US' and a.kind = 'stream')
    and (p_before_added_at is null
         or w.added_at < p_before_added_at
         or (w.added_at = p_before_added_at and w.title_id < p_before_title))
  order by w.added_at desc, w.title_id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

revoke execute on function public.get_watchlist_on_my_services(int, timestamptz, bigint) from public, anon;
grant execute on function public.get_watchlist_on_my_services(int, timestamptz, bigint) to authenticated;

-- ---------------------------------------------------------------- recs_extras_todo

-- As in 20261215000000_recommendations.sql, plus titles on anyone's watchlist (so an imported
-- watchlist gets where-to-watch data even if nobody opened those pages).
create or replace function public.recs_extras_todo(p_max int, p_user uuid default null)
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
        or t.details_synced_at is not null
        or t.id in (select w.title_id from public.watchlist w)))
    )
  order by
    (t.id in (select a.title_id from public.recs_anchor_ids(p_user) a)) desc,
    (t.id in (select p.title_id from public.recs_pool p)) desc,
    t.popularity desc,
    t.id
  limit p_max;
$$;

revoke execute on function public.recs_extras_todo(int, uuid) from public, anon, authenticated;
grant execute on function public.recs_extras_todo(int, uuid) to service_role;
