-- Where to watch (piece 8): the title-page lookup, the watchlist filter, storing availability
-- with a title's details, and watchlist titles joining the nightly refresh.
begin;
select plan(19);

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000008a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ww-a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000008b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ww-b@example.test', '{}', '{}', now(), now());

insert into public.streaming_providers (id, name, display_priority, country_code) values
  (980001, 'WW Stream One', 1, 'US'),
  (980002, 'WW Stream Two', 2, 'US');

-- A has WW Stream One; B has both.
insert into public.user_streaming_services (user_id, provider_id) values
  ('aaaaaaaa-0000-0000-0000-0000000008a1', 980001),
  ('bbbbbbbb-0000-0000-0000-0000000008b2', 980001),
  ('bbbbbbbb-0000-0000-0000-0000000008b2', 980002);

insert into public.titles (media_type, tmdb_id, name, slug, release_date) values
  ('movie', 900008001, 'WW Streams', 'ww-streams', '2024-01-01'),
  ('movie', 900008002, 'WW Rent Only', 'ww-rent-only', '2024-01-02'),
  ('movie', 900008003, 'WW Nowhere', 'ww-nowhere', '2024-01-03'),
  ('movie', 900008004, 'WW Other Service', 'ww-other-service', '2024-01-04'),
  ('movie', 900008005, 'WW Watchlist Stub', 'ww-watchlist-stub', null);

create temp table ww (k text primary key, id bigint);
insert into ww select 'streams', id from public.titles where tmdb_id = 900008001;
insert into ww select 'rent', id from public.titles where tmdb_id = 900008002;
insert into ww select 'nowhere', id from public.titles where tmdb_id = 900008003;
insert into ww select 'other', id from public.titles where tmdb_id = 900008004;
insert into ww select 'stub', id from public.titles where tmdb_id = 900008005;
grant select on ww to anon, authenticated;

-- ---------------------------------------------------------------- catalog_set_availability_replaces
select is(
  public.catalog_set_availability((select id from ww where k = 'streams'), '[
    {"provider_id": 980001, "provider_name": "WW Stream One", "kind": "stream", "display_priority": 1},
    {"provider_id": 980001, "provider_name": "WW Stream One", "kind": "rent", "display_priority": 1},
    {"provider_id": 7, "provider_name": "Old Service", "kind": "buy", "display_priority": 9}]'::jsonb),
  3, 'catalog_set_availability_replaces: stores rows');
insert into public.title_availability (title_id, country_code, provider_id, provider_name, kind, display_priority)
select id, 'GB', 5, 'UK Only', 'stream', 1 from ww where k = 'streams';
select public.catalog_set_availability((select id from ww where k = 'streams'), '[
  {"provider_id": 980001, "provider_name": "WW Stream One", "kind": "stream", "display_priority": 1},
  {"provider_id": 980001, "provider_name": "WW Stream One", "kind": "rent", "display_priority": 1}]'::jsonb);
select is((select count(*)::int from public.title_availability a join ww on ww.id = a.title_id
           where ww.k = 'streams' and a.country_code = 'US'), 2,
  'catalog_set_availability_replaces: a second call replaces the US rows');
select is((select count(*)::int from public.title_availability a join ww on ww.id = a.title_id
           where ww.k = 'streams' and a.country_code = 'GB'), 1,
  'catalog_set_availability_replaces: other countries untouched');
select public.catalog_set_availability((select id from ww where k = 'nowhere'), '[
  {"provider_id": 3, "provider_name": "Gone", "kind": "stream", "display_priority": 1}]'::jsonb);
select public.catalog_set_availability((select id from ww where k = 'nowhere'), '[]'::jsonb);
select is((select count(*)::int from public.title_availability a join ww on ww.id = a.title_id where ww.k = 'nowhere'), 0,
  'catalog_set_availability_replaces: an empty list clears them');
select public.catalog_set_availability((select id from ww where k = 'rent'), '[
  {"provider_id": 980001, "provider_name": "WW Stream One", "kind": "rent", "display_priority": 1}]'::jsonb);
select public.catalog_set_availability((select id from ww where k = 'other'), '[
  {"provider_id": 980002, "provider_name": "WW Stream Two", "kind": "stream", "display_priority": 2}]'::jsonb);
select ok(not has_function_privilege('authenticated', 'public.catalog_set_availability(bigint, jsonb)', 'execute'),
  'catalog_set_availability_replaces: authenticated cannot call it');
select ok(not has_function_privilege('anon', 'public.catalog_set_availability(bigint, jsonb)', 'execute'),
  'catalog_set_availability_replaces: anon cannot call it');

-- Watchlists: A has streams, rent, other; B has streams.
insert into public.watchlist (user_id, title_id, added_at)
select 'aaaaaaaa-0000-0000-0000-0000000008a1', id, now() - make_interval(mins => n)
from (values ('streams', 3), ('rent', 2), ('other', 1)) v(k, n) join ww using (k);
insert into public.watchlist (user_id, title_id) select 'bbbbbbbb-0000-0000-0000-0000000008b2', id from ww where k in ('streams', 'other', 'stub');

-- ---------------------------------------------------------------- where_to_watch_mine
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000008a1","role":"authenticated"}';
select is((select mine from public.where_to_watch((select id from ww where k = 'streams')) where kind = 'stream'), true,
  'where_to_watch_mine: own service streaming is mine');
select is((select mine from public.where_to_watch((select id from ww where k = 'streams')) where kind = 'rent'), false,
  'where_to_watch_mine: renting on your service is not mine');
select is((select mine from public.where_to_watch((select id from ww where k = 'other'))), false,
  'where_to_watch_mine: a service you do not have is not mine');

-- ---------------------------------------------------------------- where_to_watch_empty
select is((select count(*)::int from public.where_to_watch((select id from ww where k = 'nowhere'))), 0,
  'where_to_watch_empty: no rows for a title streaming nowhere');

-- ---------------------------------------------------------------- watchlist_filter_own_only
select is(array(select title_id from public.get_watchlist_on_my_services()),
  array[(select id from ww where k = 'streams')],
  'watchlist_filter_own_only: A gets only their streamable title (not rent-only, not another service)');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000008b2","role":"authenticated"}';
select is(array(select title_id from public.get_watchlist_on_my_services() order by title_id),
  array(select id from ww where k in ('streams', 'other') order by id),
  'watchlist_filter_own_only: B gets their own rows, never A''s');
select is((select count(*)::int from public.get_watchlist_on_my_services(1)), 1,
  'watchlist_filter_own_only: limit applies');
select is((select count(*)::int from public.get_watchlist_on_my_services(1000)), 2,
  'watchlist_filter_own_only: a huge limit is clamped, not an error');
select is(
  (select count(*)::int from public.get_watchlist_on_my_services(50,
     (select added_at from public.watchlist w join ww on ww.id = w.title_id
      where w.user_id = 'bbbbbbbb-0000-0000-0000-0000000008b2' and ww.k = 'other'),
     (select id from ww where k = 'other'))),
  1, 'watchlist_filter_own_only: the cursor skips rows already shown (same instant, higher id first)');

-- ---------------------------------------------------------------- where_to_watch_signed_out
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.where_to_watch((select id from ww where k = 'streams'))), 2,
  'where_to_watch_signed_out: anon sees the rows');
select is((select bool_or(mine) from public.where_to_watch((select id from ww where k = 'streams'))), false,
  'where_to_watch_signed_out: nothing is mine when signed out');
select throws_ok($$select * from public.get_watchlist_on_my_services()$$, '42501', null,
  'watchlist_filter_own_only: anon cannot use the filter');

-- ---------------------------------------------------------------- extras_todo_includes_watchlist
reset role;
select ok((select id from ww where k = 'stub') in (select title_id from public.recs_extras_todo(1000)),
  'extras_todo_includes_watchlist: a stub title only on a watchlist joins the nightly refresh');

select * from finish();
rollback;
