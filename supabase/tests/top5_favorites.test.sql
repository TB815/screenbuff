begin;
select plan(75);

-- Users: A and B are public, C is private. Fixtures come from supabase/seed.sql:
-- show "Harbor Lights" (tmdb 900000002, S1 and S2 with 6 episodes each), movie 900000001, movie 900000003.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't5a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't5b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't5c@example.test', '{}', '{}', now(), now());
update public.profiles set is_private = true where id = 'cccccccc-0000-0000-0000-00000000000c';

-- A second show, so we can test "episode belongs to a different show".
insert into public.titles (media_type, tmdb_id, name, slug, details_synced_at)
values ('tv', 900000050, 'Other Show', 'other-show', now());
insert into public.seasons (title_id, season_number)
select id, 1 from public.titles where tmdb_id = 900000050 and media_type = 'tv';
insert into public.episodes (tmdb_id, title_id, season_id, season_number, episode_number, name)
select 900005001, t.id, s.id, 1, 1, 'Other Episode'
from public.titles t join public.seasons s on s.title_id = t.id
where t.tmdb_id = 900000050 and t.media_type = 'tv';

-- Test helpers (rolled back with the rest of the transaction).
create function public.t5_show() returns bigint language sql stable
as $$ select id from public.titles where tmdb_id = 900000002 and media_type = 'tv' $$;
create function public.t5_ep(n int) returns bigint language sql stable
as $$ select id from public.episodes where title_id = public.t5_show() and season_number = 1 and episode_number = n $$;
create function public.t5_other_ep() returns bigint language sql stable
as $$ select id from public.episodes where tmdb_id = 900005001 $$;
create function public.t5_movie(n int) returns bigint language sql stable
as $$ select id from public.titles where tmdb_id = 900000000 + n and media_type = 'movie' $$;

-- B and C have reviewed the show already; A will do it later in the test.
insert into public.logs (user_id, title_id, kind)
select u, public.t5_show(), 'show'
from unnest(array['bbbbbbbb-0000-0000-0000-00000000000b', 'cccccccc-0000-0000-0000-00000000000c']::uuid[]) as u;

-- ---------------------------------------------------------------- as user A
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';

-- top5_needs_review
select throws_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(jsonb_build_object('episode_id', public.t5_ep(1))))$$,
  'P0001', 'top5_needs_review', 'top5_needs_review');

insert into public.logs (user_id, title_id, kind) values (auth.uid(), public.t5_show(), 'show');

-- validation
select throws_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(jsonb_build_object('episode_id', public.t5_other_ep())))$$,
  'P0001', 'top5_wrong_show', 'top5_rejects_other_show_episode');
select throws_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(jsonb_build_object('episode_id', 999999999)))$$,
  'P0001', 'top5_wrong_show', 'top5_rejects_unknown_episode');
select throws_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(1)), jsonb_build_object('episode_id', public.t5_ep(1))))$$,
  'P0001', 'top5_duplicate', 'top5_rejects_duplicates');
select throws_ok(
  $$select public.save_top5(public.t5_show(), (
      select jsonb_agg(jsonb_build_object('episode_id', public.t5_ep(n))) from generate_series(1, 6) as n))$$,
  'P0001', 'top5_too_many', 'top5_rejects_six');
select throws_ok(
  $$select public.save_top5(public.t5_show(), '{"episode_id": 1}'::jsonb)$$,
  'P0001', 'top5_invalid', 'top5_rejects_non_array');
select throws_ok(
  $$select public.save_top5(public.t5_show(), '[{"note": "no episode"}]'::jsonb)$$,
  'P0001', 'top5_invalid', 'top5_rejects_missing_episode_id');
select throws_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(1), 'note', repeat('x', 141))))$$,
  'P0001', 'top5_note_too_long', 'top5_rejects_long_note');
select lives_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(1), 'note', repeat('x', 140))))$$,
  'top5_accepts_140_char_note');
select lives_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(1), 'note', E'  \n ')))$$,
  'top5_blank_note_saves');
select is(
  (select note from public.top5_picks where rank = 1 and log_id = (select id from public.logs where user_id = auth.uid() and kind = 'show')),
  null, 'top5_blank_note_stored_as_null');

-- top5_replaces_atomically
select lives_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(1)),
      jsonb_build_object('episode_id', public.t5_ep(2)),
      jsonb_build_object('episode_id', public.t5_ep(3))))$$,
  'top5_replaces_atomically: first save');
select lives_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(3)),
      jsonb_build_object('episode_id', public.t5_ep(1))))$$,
  'top5_replaces_atomically: second save');
select is((select count(*) from public.top5_picks), 2::bigint, 'top5_replaces_atomically: two rows');
select results_eq(
  $$select episode_id, rank::int from public.top5_picks order by rank$$,
  $$select * from (values (public.t5_ep(3), 1), (public.t5_ep(1), 2)) as v(e, r)$$,
  'top5_replaces_atomically: E3 is 1, E1 is 2');

-- a failed save leaves the old picks alone
select throws_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(4)), jsonb_build_object('episode_id', public.t5_other_ep())))$$,
  'P0001', 'top5_wrong_show', 'top5_failed_save_keeps_old_picks: error');
select is((select count(*) from public.top5_picks), 2::bigint, 'top5_failed_save_keeps_old_picks: still two rows');

-- no direct writes
select throws_ok(
  $$insert into public.top5_picks (log_id, rank, episode_id)
    select id, 5, public.t5_ep(6) from public.logs where user_id = auth.uid() and kind = 'show'$$,
  '42501', null, 'top5_no_direct_insert');
select throws_ok(
  $$delete from public.top5_picks$$,
  '42501', null, 'top5_no_direct_delete');

-- A: [E1, E2]
select lives_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(1)), jsonb_build_object('episode_id', public.t5_ep(2))))$$,
  'A saves [E1, E2]');

-- ---------------------------------------------------------------- as user B
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';

select lives_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(jsonb_build_object('episode_id', public.t5_ep(2))))$$,
  'B saves [E2]');

-- best_episodes_scores_and_shares
select results_eq(
  $$select episode_id, points, share, lists_total from public.best_episodes(public.t5_show())$$,
  $$select * from (values (public.t5_ep(2), 9, 100::numeric, 2), (public.t5_ep(1), 5, 50::numeric, 2)) as v(e, p, s, t)$$,
  'best_episodes_scores_and_shares');
select results_eq(
  $$select episode_id, fans from public.best_episodes(public.t5_show())$$,
  $$select * from (values (public.t5_ep(2), 2), (public.t5_ep(1), 1)) as v(e, f)$$,
  'best_episodes_fans');
select is((select count(*) from public.best_episodes(public.t5_show(), 1)), 1::bigint, 'best_episodes_limit');

-- top5 visibility: B sees A's picks (public)
select is(
  (select count(*) from public.top5_picks p join public.logs l on l.id = p.log_id where l.user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'),
  2::bigint, 'top5_public_picks_visible');

-- ---------------------------------------------------------------- as user C (private)
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-00000000000c","role":"authenticated"}';

select lives_ok(
  $$select public.save_top5(public.t5_show(), jsonb_build_array(
      jsonb_build_object('episode_id', public.t5_ep(1)), jsonb_build_object('episode_id', public.t5_ep(2))))$$,
  'C saves [E1, E2]');

-- best_episodes_counts_private_users: E2 = 4 + 5 + 4, E1 = 5 + 5
select results_eq(
  $$select episode_id, points, share, lists_total from public.best_episodes(public.t5_show())$$,
  $$select * from (values (public.t5_ep(2), 13, 100::numeric, 3), (public.t5_ep(1), 10, 67::numeric, 3)) as v(e, p, s, t)$$,
  'best_episodes_counts_private_users');
select results_eq(
  $$select episode_id, fans from public.best_episodes(public.t5_show())$$,
  $$select * from (values (public.t5_ep(2), 3), (public.t5_ep(1), 2)) as v(e, f)$$,
  'best_episodes_fans_count_private_users');

-- ---------------------------------------------------------------- as user B again
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';

select is(
  (select count(*) from public.top5_picks p join public.logs l on l.id = p.log_id where l.user_id = 'cccccccc-0000-0000-0000-00000000000c'),
  0::bigint, 'top5_private_picks_hidden');

-- ---------------------------------------------------------------- as anon
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select is((select count(*) from public.best_episodes(public.t5_show())), 2::bigint, 'best_episodes_works_for_anon');
select is((select count(*) from public.top5_picks), 3::bigint, 'top5_anon_sees_only_public_picks');
select throws_ok(
  $$select public.save_top5(public.t5_show(), '[]'::jsonb)$$,
  '42501', null, 'save_top5_denied_to_anon');
select throws_ok($$select public.save_favorites('movie', '{}')$$, '42501', null, 'save_favorites_denied_to_anon');
select throws_ok($$select public.set_streaming_services('{}')$$, '42501', null, 'set_streaming_services_denied_to_anon');
select throws_ok($$select public.complete_onboarding()$$, '42501', null, 'complete_onboarding_denied_to_anon');

-- signed-in role with no user id
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select public.save_top5(public.t5_show(), '[]'::jsonb)$$,
  'P0001', 'not_authenticated', 'save_top5_needs_sign_in');

-- removed episodes still count (checked as superuser, then back to user A)
reset role;
update public.episodes set removed_at = now() where id = public.t5_ep(2);
select is(
  (select points from public.best_episodes(public.t5_show()) where episode_id = public.t5_ep(2)),
  13, 'best_episodes_counts_removed_episodes');

-- ---------------------------------------------------------------- as user A: deleting the review
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';

delete from public.logs where user_id = auth.uid() and kind = 'show';
select results_eq(
  $$select episode_id, points, share, lists_total from public.best_episodes(public.t5_show())$$,
  $$select * from (values (public.t5_ep(2), 9, 100::numeric, 2), (public.t5_ep(1), 5, 50::numeric, 2)) as v(e, p, s, t)$$,
  'deleting_review_clears_top5');
select is(
  (select count(*) from public.top5_picks p join public.logs l on l.id = p.log_id where l.user_id = auth.uid()),
  0::bigint, 'deleting_review_clears_top5: no rows left for A');

-- clearing: B empties their list with []
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';
select lives_ok($$select public.save_top5(public.t5_show(), '[]'::jsonb)$$, 'top5_empty_array_clears');
select is(
  (select count(*) from public.top5_picks p join public.logs l on l.id = p.log_id where l.user_id = auth.uid()),
  0::bigint, 'top5_empty_array_clears: no rows left for B');

-- ---------------------------------------------------------------- favorites (as A)
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';

select throws_ok(
  $$select public.save_favorites('movie', array[public.t5_show()])$$,
  'P0001', 'favorites_wrong_type', 'favorites_type_and_limit: TV in movie favorites');
select throws_ok(
  $$select public.save_favorites('movie', array[public.t5_movie(1), 999999999])$$,
  'P0001', 'favorites_wrong_type', 'favorites_unknown_title');
select throws_ok(
  $$select public.save_favorites('movie', array[1, 2, 3, 4, 5, 6]::bigint[])$$,
  'P0001', 'favorites_too_many', 'favorites_type_and_limit: six ids');
select throws_ok(
  $$select public.save_favorites('movie', array[public.t5_movie(1), public.t5_movie(1)])$$,
  'P0001', 'favorites_duplicate', 'favorites_rejects_duplicates');
select throws_ok(
  $$select public.save_favorites('book', '{}')$$,
  'P0001', 'favorites_invalid_type', 'favorites_rejects_unknown_media_type');
select lives_ok(
  $$select public.save_favorites('movie', array[public.t5_movie(3), public.t5_movie(1)])$$,
  'favorites_saves');
select results_eq(
  $$select title_id, position::int from public.favorites where user_id = auth.uid() order by position$$,
  $$select * from (values (public.t5_movie(3), 1), (public.t5_movie(1), 2)) as v(t, p)$$,
  'favorites_keep_order');
select lives_ok(
  $$select public.save_favorites('movie', array[public.t5_movie(1)])$$, 'favorites_replace');
select is((select count(*) from public.favorites where user_id = auth.uid()), 1::bigint, 'favorites_replace: one row');
select throws_ok(
  $$insert into public.favorites (user_id, media_type, position, title_id) values (auth.uid(), 'movie', 5, public.t5_movie(3))$$,
  '42501', null, 'favorites_no_direct_insert');

-- favorites visibility: B sees A's, not C's
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-00000000000c","role":"authenticated"}';
select lives_ok($$select public.save_favorites('tv', array[public.t5_show()])$$, 'C saves TV favorites');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';
select is(
  (select count(*) from public.favorites where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'),
  1::bigint, 'favorites_public_visible');
select is(
  (select count(*) from public.favorites where user_id = 'cccccccc-0000-0000-0000-00000000000c'),
  0::bigint, 'favorites_private_hidden');

-- ---------------------------------------------------------------- streaming services
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok($$select public.set_streaming_services(array[900001, 900002, 900002])$$, 'services_save (duplicates tolerated)');
select is((select count(*) from public.user_streaming_services), 2::bigint, 'services_own_visible');
select lives_ok($$select public.set_streaming_services(array[900003])$$, 'services_replace');
select is((select count(*) from public.user_streaming_services where provider_id = 900003), 1::bigint, 'services_replace: new set saved');
select is((select count(*) from public.user_streaming_services), 1::bigint, 'services_replace: old set gone');
select throws_ok($$select public.set_streaming_services(array[1234567])$$, '23503', null, 'services_unknown_provider');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.user_streaming_services), 0::bigint, 'services_private');
select throws_ok(
  $$insert into public.user_streaming_services (user_id, provider_id) values (auth.uid(), 900001)$$,
  '42501', null, 'services_no_direct_insert');

-- ---------------------------------------------------------------- episode check-off
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok(
  $$insert into public.episode_watches (user_id, episode_id) values (auth.uid(), public.t5_ep(1)), (auth.uid(), public.t5_ep(2))$$,
  'episode_watches_owner_can_check_off');
select is((select count(*) from public.episode_watches), 2::bigint, 'episode_watches_owner_reads');
select is((select count(*) from public.logs where user_id = auth.uid()), 0::bigint, 'episode_watches_do_not_touch_diary');
select lives_ok($$delete from public.episode_watches where episode_id = public.t5_ep(2)$$, 'episode_watches_owner_can_uncheck');
select is((select count(*) from public.episode_watches), 1::bigint, 'episode_watches_uncheck_works');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.episode_watches), 0::bigint, 'episode_watches_private');
select throws_ok(
  $$insert into public.episode_watches (user_id, episode_id) values ('aaaaaaaa-0000-0000-0000-00000000000a', public.t5_ep(3))$$,
  '42501', null, 'episode_watches_cannot_write_for_others');

-- ---------------------------------------------------------------- onboarding flag
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok(
  $$update public.profiles set onboarded_at = now() where id = auth.uid()$$,
  '42501', null, 'onboarded_at_not_directly_updatable');
select is((select onboarded_at from public.profiles where id = auth.uid()), null, 'onboarded_at_starts_null');
select lives_ok($$select public.complete_onboarding()$$, 'complete_onboarding: first call');
select isnt((select onboarded_at from public.profiles where id = auth.uid()), null, 'complete_onboarding: timestamp set');

-- complete_onboarding_sets_once: pretend the first call happened long ago, then call again
reset role;
update public.profiles set onboarded_at = '2020-01-01 00:00:00+00' where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok($$select public.complete_onboarding()$$, 'complete_onboarding: second call');
select is(
  (select onboarded_at from public.profiles where id = auth.uid()),
  '2020-01-01 00:00:00+00'::timestamptz, 'complete_onboarding_sets_once');

select * from finish();
rollback;
