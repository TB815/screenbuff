begin;
select plan(24);

-- Users: A, B and D are public, C is private. A follows C (approved), E follows C (pending), D is a stranger.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003, show "Harbor Lights" (tmdb 900000002).
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f3a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f3b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f3c@example.test', '{}', '{}', now(), now()),
  ('dddddddd-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f3d@example.test', '{}', '{}', now(), now()),
  ('eeeeeeee-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f3e@example.test', '{}', '{}', now(), now());
update public.profiles set username = 'f3_alice' where id = 'aaaaaaaa-0000-0000-0000-0000000000f3';
update public.profiles set username = 'f3_bob'   where id = 'bbbbbbbb-0000-0000-0000-0000000000f3';
update public.profiles set username = 'f3_carol' where id = 'cccccccc-0000-0000-0000-0000000000f3';
update public.profiles set username = 'f3_dave'  where id = 'dddddddd-0000-0000-0000-0000000000f3';
update public.profiles set username = 'f3_erin'  where id = 'eeeeeeee-0000-0000-0000-0000000000f3';
update public.profiles set is_private = true where id = 'cccccccc-0000-0000-0000-0000000000f3';

create temp table f3_ids as
  select
    (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie') as movie_id,
    (select id from public.titles where tmdb_id = 900000002 and media_type = 'tv') as show_id,
    (select s.id from public.seasons s join public.titles t on t.id = s.title_id
       where t.tmdb_id = 900000002 and t.media_type = 'tv' order by s.season_number limit 1) as season_id;
grant select on f3_ids to authenticated, anon;

-- C's watchlist (set up before any follows exist).
insert into public.watchlist (user_id, title_id)
select 'cccccccc-0000-0000-0000-0000000000f3', movie_id from f3_ids;

-- ---------------------------------------------------------------- watchlist_add_remove_own

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f3","role":"authenticated"}';
select lives_ok(
  $$insert into public.watchlist (user_id, title_id) select auth.uid(), movie_id from f3_ids$$,
  'watchlist_add_remove_own: add');
select is((select count(*) from public.watchlist where user_id = auth.uid()), 1::bigint, 'watchlist_add_remove_own: listed');
select ok(
  (select added_at is not null from public.watchlist where user_id = auth.uid()),
  'watchlist_add_remove_own: added_at set');
select throws_ok(
  $$insert into public.watchlist (user_id, title_id) select auth.uid(), movie_id from f3_ids$$,
  '23505', null, 'watchlist_add_twice_is_a_duplicate');
select lives_ok(
  $$delete from public.watchlist where user_id = auth.uid() and title_id = (select movie_id from f3_ids)$$,
  'watchlist_add_remove_own: remove');
select is((select count(*) from public.watchlist where user_id = auth.uid()), 0::bigint, 'watchlist_add_remove_own: gone');
select throws_ok(
  $$update public.watchlist set added_at = now() where user_id = auth.uid()$$,
  '42501', null, 'watchlist_no_update');

-- ---------------------------------------------------------------- cannot_edit_others_watchlist

select throws_ok(
  $$insert into public.watchlist (user_id, title_id) select 'bbbbbbbb-0000-0000-0000-0000000000f3', movie_id from f3_ids$$,
  '42501', null, 'cannot_edit_others_watchlist: insert for B');
reset role;
insert into public.watchlist (user_id, title_id)
select 'bbbbbbbb-0000-0000-0000-0000000000f3', movie_id from f3_ids;
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f3","role":"authenticated"}';
with d as (delete from public.watchlist where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f3' returning 1)
select is((select count(*) from d), 0::bigint, 'cannot_edit_others_watchlist: delete of B affects 0 rows');
reset role;
select is((select count(*) from public.watchlist where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f3'), 1::bigint,
  'cannot_edit_others_watchlist: B row still there');

-- ---------------------------------------------------------------- logging_removes_from_watchlist

insert into public.watchlist (user_id, title_id)
select 'aaaaaaaa-0000-0000-0000-0000000000f3'::uuid, t.title_id
from f3_ids, lateral (values (movie_id), (show_id)) as t (title_id);

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f3","role":"authenticated"}';
select lives_ok(
  $$insert into public.logs (user_id, title_id, kind) select auth.uid(), movie_id, 'movie' from f3_ids$$,
  'logging_removes_from_watchlist: log the film');
select is(
  (select count(*) from public.watchlist where user_id = auth.uid() and title_id = (select movie_id from f3_ids)),
  0::bigint, 'logging_removes_from_watchlist: film row gone');
select lives_ok(
  $$insert into public.logs (user_id, title_id, season_id, kind) select auth.uid(), show_id, season_id, 'season' from f3_ids$$,
  'season_log_keeps_watchlist: log a season');
select is(
  (select count(*) from public.watchlist where user_id = auth.uid() and title_id = (select show_id from f3_ids)),
  1::bigint, 'season_log_keeps_watchlist: show still listed');
select lives_ok(
  $$insert into public.logs (user_id, title_id, kind) select auth.uid(), show_id, 'show' from f3_ids$$,
  'logging_removes_from_watchlist: log the show');
select is(
  (select count(*) from public.watchlist where user_id = auth.uid() and title_id = (select show_id from f3_ids)),
  0::bigint, 'logging_removes_from_watchlist: show row gone');
reset role;
select is((select count(*) from public.watchlist where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f3'), 1::bigint,
  'logging_only_clears_own_watchlist: B untouched');
select is((select count(*) from public.watchlist where user_id = 'cccccccc-0000-0000-0000-0000000000f3'), 1::bigint,
  'logging_only_clears_own_watchlist: C untouched');

-- ---------------------------------------------------------------- private_watchlist_hidden

-- A follows C (approved); E has a pending request.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f3","role":"authenticated"}';
select public.follow_user('f3_carol');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f3","role":"authenticated"}';
select public.follow_user('f3_carol');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f3","role":"authenticated"}';
select public.answer_follow_request('f3_alice', true);
select is((select count(*) from public.watchlist where user_id = auth.uid()), 1::bigint, 'private_watchlist_hidden: owner sees it');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f3","role":"authenticated"}';
select is((select count(*) from public.watchlist where user_id = 'cccccccc-0000-0000-0000-0000000000f3'), 1::bigint,
  'private_watchlist_hidden: approved follower sees it');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f3","role":"authenticated"}';
select is((select count(*) from public.watchlist where user_id = 'cccccccc-0000-0000-0000-0000000000f3'), 0::bigint,
  'private_watchlist_hidden: pending follower sees nothing');
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f3","role":"authenticated"}';
select is((select count(*) from public.watchlist where user_id = 'cccccccc-0000-0000-0000-0000000000f3'), 0::bigint,
  'private_watchlist_hidden: stranger sees nothing');
select is((select count(*) from public.watchlist where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f3'), 1::bigint,
  'public_watchlist_visible_to_stranger');
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*) from public.watchlist where user_id = 'cccccccc-0000-0000-0000-0000000000f3'), 0::bigint,
  'private_watchlist_hidden: anon sees nothing');
reset role;

select * from finish();
rollback;
