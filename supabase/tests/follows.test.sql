begin;
select plan(73);

-- Users: A, B and D are public, C is private. A is the follower, D is a stranger to C.
-- E has never claimed a username. Fixtures from supabase/seed.sql:
-- movies 900000001 and 900000003, show "Harbor Lights" (tmdb 900000002).
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f2a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f2b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f2c@example.test', '{}', '{}', now(), now()),
  ('dddddddd-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f2d@example.test', '{}', '{}', now(), now()),
  ('eeeeeeee-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f2e@example.test', '{}', '{}', now(), now());
update public.profiles set username = 'f2_alice' where id = 'aaaaaaaa-0000-0000-0000-0000000000f2';
update public.profiles set username = 'f2_bob'   where id = 'bbbbbbbb-0000-0000-0000-0000000000f2';
update public.profiles set username = 'f2_carol' where id = 'cccccccc-0000-0000-0000-0000000000f2';
update public.profiles set username = 'f2_dave'  where id = 'dddddddd-0000-0000-0000-0000000000f2';

-- C's things: a movie review, a show log with one Top 5 pick, one favorite.
insert into public.logs (user_id, title_id, kind, review)
select 'cccccccc-0000-0000-0000-0000000000f2', id, 'movie', 'Carol review'
from public.titles where tmdb_id = 900000001 and media_type = 'movie';
insert into public.logs (user_id, title_id, kind)
select 'cccccccc-0000-0000-0000-0000000000f2', id, 'show'
from public.titles where tmdb_id = 900000002 and media_type = 'tv';
insert into public.top5_picks (log_id, rank, episode_id)
select l.id, 1, e.id
from public.logs l
join public.episodes e on e.title_id = l.title_id and e.season_number = 1 and e.episode_number = 1
where l.user_id = 'cccccccc-0000-0000-0000-0000000000f2' and l.kind = 'show';
insert into public.favorites (user_id, media_type, position, title_id)
select 'cccccccc-0000-0000-0000-0000000000f2', 'movie', 1, id
from public.titles where tmdb_id = 900000003 and media_type = 'movie';

-- B's public review.
insert into public.logs (user_id, title_id, kind, review)
select 'bbbbbbbb-0000-0000-0000-0000000000f2', id, 'movie', 'Bob review'
from public.titles where tmdb_id = 900000003 and media_type = 'movie';

-- Likes (made while everyone is public): B likes C's review, C likes B's review.
insert into public.review_likes (user_id, log_id)
select 'bbbbbbbb-0000-0000-0000-0000000000f2', id from public.logs where review = 'Carol review';
insert into public.review_likes (user_id, log_id)
select 'cccccccc-0000-0000-0000-0000000000f2', id from public.logs where review = 'Bob review';

-- Now C goes private.
update public.profiles set is_private = true where id = 'cccccccc-0000-0000-0000-0000000000f2';

create temp table f2_ids as
  select id as carol_log_id from public.logs where review = 'Carol review';
grant select on f2_ids to authenticated, anon;

-- One row per kind of thing of C's that a viewer might see (rolled back with the test).
create function public.f2_matrix() returns table (thing text, n bigint)
language sql stable
as $$
  select 'logs', count(*) from public.logs where user_id = 'cccccccc-0000-0000-0000-0000000000f2'
  union all
  select 'top5_picks', count(*) from public.top5_picks tp
    where tp.log_id in (select l.id from public.logs l where l.user_id = 'cccccccc-0000-0000-0000-0000000000f2')
  union all
  select 'favorites', count(*) from public.favorites where user_id = 'cccccccc-0000-0000-0000-0000000000f2'
  union all
  select 'review_likes', count(*) from public.review_likes
    where user_id = 'cccccccc-0000-0000-0000-0000000000f2' or log_id = (select carol_log_id from f2_ids)
  union all
  select 'review_like_count', public.review_like_count((select carol_log_id from f2_ids))::bigint
$$;
-- top5_picks counted on its own too, without going through the logs policy.
create function public.f2_top5_total() returns bigint language sql stable
as $$ select count(*) from public.top5_picks $$;
grant execute on function public.f2_matrix() to anon, authenticated;
grant execute on function public.f2_top5_total() to anon, authenticated;

-- ---------------------------------------------------------------- errors and sign-in

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.follow_user('f2_bob')$$, '42501', null, 'follow_rpcs_need_sign_in: follow_user');
select throws_ok($$select public.unfollow_user('f2_bob')$$, '42501', null, 'follow_rpcs_need_sign_in: unfollow_user');
select throws_ok($$select public.answer_follow_request('f2_bob', true)$$, '42501', null, 'follow_rpcs_need_sign_in: answer_follow_request');
select throws_ok($$select public.remove_follower('f2_bob')$$, '42501', null, 'follow_rpcs_need_sign_in: remove_follower');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f2","role":"authenticated"}';
select throws_ok($$select public.follow_user('f2_alice')$$, 'P0001', 'cannot_follow_self', 'cannot_follow_self');
select throws_ok($$select public.follow_user('F2_Alice')$$, 'P0001', 'cannot_follow_self', 'cannot_follow_self: any case');
select throws_ok($$select public.follow_user('f2_carrol')$$, 'P0001', 'user_not_found', 'user_not_found: misspelled');
select throws_ok($$select public.follow_user('nobody_here')$$, 'P0001', 'user_not_found', 'user_not_found: unknown');
select throws_ok($$select public.follow_user(null)$$, 'P0001', 'user_not_found', 'user_not_found: null (no-username user)');
select throws_ok($$select public.unfollow_user('f2_carrol')$$, 'P0001', 'user_not_found', 'user_not_found: unfollow');
select throws_ok($$select public.remove_follower('f2_carrol')$$, 'P0001', 'user_not_found', 'user_not_found: remove_follower');
select throws_ok($$select public.answer_follow_request('f2_carrol', true)$$, 'P0001', 'user_not_found', 'user_not_found: answer');
select throws_ok($$select public.answer_follow_request('f2_dave', true)$$, 'P0001', 'request_not_found', 'request_not_found');
select throws_ok(
  $$insert into public.follows (follower_id, followee_id, status) values (auth.uid(), 'cccccccc-0000-0000-0000-0000000000f2', 'accepted')$$,
  '42501', null, 'follows_no_direct_insert');
select is(public.can_see_user('99999999-0000-0000-0000-000000000000'), false, 'can_see_user_false_for_missing_profile');
select is(public.can_see_user(auth.uid()), true, 'can_see_user_true_for_self');
select is(public.can_see_user('cccccccc-0000-0000-0000-0000000000f2'), false, 'can_see_user_false_for_private_stranger');
select is(public.can_see_user('bbbbbbbb-0000-0000-0000-0000000000f2'), true, 'can_see_user_true_for_public');

-- ---------------------------------------------------------------- follow_public_is_instant

select is(public.follow_user('f2_bob'), 'accepted', 'follow_public_is_instant');
select is(public.follow_user('F2_BOB'), 'accepted', 'follow_public_is_instant: idempotent, any case');
select results_eq(
  $$select followers, following from public.follow_counts('bbbbbbbb-0000-0000-0000-0000000000f2')$$,
  $$values (1, 0)$$, 'follow_public_is_instant: counts (1, 0)');
select ok(
  (select accepted_at is not null from public.follows where followee_id = 'bbbbbbbb-0000-0000-0000-0000000000f2'),
  'follow_public_is_instant: accepted_at set');

-- ---------------------------------------------------------------- follow_private_is_pending

select is(public.follow_user('f2_carol'), 'pending', 'follow_private_is_pending');
select is(public.follow_user('f2_carol'), 'pending', 'follow_private_is_pending: idempotent');
select results_eq(
  $$select thing, n from public.f2_matrix()$$,
  $$values ('logs', 0::bigint), ('top5_picks', 0), ('favorites', 0), ('review_likes', 0), ('review_like_count', 0)$$,
  'private_visibility_matrix: pending follower sees nothing');
select is(public.f2_top5_total(), 0::bigint, 'private_visibility_matrix: pending follower, no Top 5 at all');
select is((select count(*) from public.follows where status = 'pending'), 1::bigint, 'pending_request_visible_to_follower');
select throws_ok(
  $$insert into public.review_likes (user_id, log_id) select auth.uid(), carol_log_id from f2_ids$$,
  '42501', 'insufficient_privilege', 'pending_follower_cannot_like');

-- as stranger D: pending request invisible, public A->B follow visible
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f2","role":"authenticated"}';
select is((select count(*) from public.follows where status = 'pending'), 0::bigint, 'pending_request_hidden_from_stranger');
select is((select count(*) from public.follows), 1::bigint, 'public_follow_visible_to_stranger');

-- as C (owner)
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f2","role":"authenticated"}';
select is((select count(*) from public.follows where status = 'pending'), 1::bigint, 'pending_request_visible_to_followee');
select results_eq(
  $$select thing, n from public.f2_matrix()$$,
  $$values ('logs', 2::bigint), ('top5_picks', 1), ('favorites', 1), ('review_likes', 2), ('review_like_count', 1)$$,
  'private_visibility_matrix: owner sees everything');
select throws_ok($$select public.answer_follow_request('f2_dave', true)$$, 'P0001', 'request_not_found', 'request_not_found: no request from D');

-- ---------------------------------------------------------------- approve_request_grants_access

select lives_ok($$select public.answer_follow_request('F2_ALICE', true)$$, 'approve_request_grants_access: approve');
select throws_ok($$select public.answer_follow_request('f2_alice', true)$$, 'P0001', 'request_not_found', 'request_not_found: already answered');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f2","role":"authenticated"}';
select results_eq(
  $$select thing, n from public.f2_matrix()$$,
  $$values ('logs', 2::bigint), ('top5_picks', 1), ('favorites', 1), ('review_likes', 2), ('review_like_count', 1)$$,
  'private_visibility_matrix: approved follower sees everything');
select is(public.f2_top5_total(), 1::bigint, 'approve_request_grants_access: Top 5 visible');
select ok(
  (select accepted_at is not null from public.follows where followee_id = 'cccccccc-0000-0000-0000-0000000000f2'),
  'approve_request_grants_access: accepted_at set');
select is(public.follow_user('f2_carol'), 'accepted', 'follow_user_returns_current_status_after_approval');
select is(
  (select count(*) from public.title_reviews((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))
    where user_id = 'cccccccc-0000-0000-0000-0000000000f2'),
  1::bigint, 'approve_request_grants_access: title_reviews shows C');
select lives_ok(
  $$insert into public.review_likes (user_id, log_id) select auth.uid(), carol_log_id from f2_ids$$,
  'approved_follower_can_like');
delete from public.review_likes where user_id = auth.uid();
select results_eq(
  $$select followers, following from public.follow_counts('cccccccc-0000-0000-0000-0000000000f2')$$,
  $$values (1, 0)$$, 'follow_counts_visible_to_approved_follower');
select is((select count(*) from public.follows), 2::bigint, 'follower_sees_own_follows');

-- stranger D, after approval
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f2","role":"authenticated"}';
select results_eq(
  $$select thing, n from public.f2_matrix()$$,
  $$values ('logs', 0::bigint), ('top5_picks', 0), ('favorites', 0), ('review_likes', 0), ('review_like_count', 0)$$,
  'private_visibility_matrix: stranger sees nothing');
select is(public.f2_top5_total(), 0::bigint, 'private_visibility_matrix: stranger, no Top 5 at all');
select results_eq(
  $$select followers, following from public.follow_counts('cccccccc-0000-0000-0000-0000000000f2')$$,
  $$values (0, 0)$$, 'private_counts_hidden');
select is((select count(*) from public.follows where followee_id = 'cccccccc-0000-0000-0000-0000000000f2'), 0::bigint,
  'private_follower_list_hidden_from_stranger');
select throws_ok(
  $$insert into public.review_likes (user_id, log_id) select auth.uid(), carol_log_id from f2_ids$$,
  '42501', 'insufficient_privilege', 'stranger_cannot_like');
select is(
  (select count(*) from public.title_reviews((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))
    where user_id = 'cccccccc-0000-0000-0000-0000000000f2'),
  0::bigint, 'stranger_title_reviews_hides_C');
reset role;

-- anon, after approval
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select results_eq(
  $$select thing, n from public.f2_matrix()$$,
  $$values ('logs', 0::bigint), ('top5_picks', 0), ('favorites', 0), ('review_likes', 0), ('review_like_count', 0)$$,
  'private_visibility_matrix: anon sees nothing');
select is(public.f2_top5_total(), 0::bigint, 'private_visibility_matrix: anon, no Top 5 at all');
select is((select count(*) from public.follows where followee_id = 'cccccccc-0000-0000-0000-0000000000f2'), 0::bigint,
  'private_follower_list_hidden_from_anon');
select is((select count(*) from public.follows where followee_id = 'bbbbbbbb-0000-0000-0000-0000000000f2'), 1::bigint,
  'public_follower_list_visible_to_anon');
select results_eq(
  $$select followers, following from public.follow_counts('bbbbbbbb-0000-0000-0000-0000000000f2')$$,
  $$values (1, 0)$$, 'anon_sees_public_follow_counts');
select results_eq(
  $$select followers, following from public.follow_counts('cccccccc-0000-0000-0000-0000000000f2')$$,
  $$values (0, 0)$$, 'anon_private_counts_hidden');
reset role;

-- ---------------------------------------------------------------- unfollow_revokes_access

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f2","role":"authenticated"}';
select lives_ok($$select public.unfollow_user('f2_carol')$$, 'unfollow_revokes_access: unfollow');
select is((select count(*) from public.logs where user_id = 'cccccccc-0000-0000-0000-0000000000f2'), 0::bigint,
  'unfollow_revokes_access');
select lives_ok($$select public.unfollow_user('f2_carol')$$, 'unfollow_when_not_following_is_a_no_op');

-- unfollow cancels a pending request
select is(public.follow_user('f2_carol'), 'pending', 'unfollow_cancels_pending: request');
select lives_ok($$select public.unfollow_user('f2_carol')$$, 'unfollow_cancels_pending: cancel');
select is((select count(*) from public.follows where followee_id = 'cccccccc-0000-0000-0000-0000000000f2'), 0::bigint,
  'unfollow_cancels_pending');

-- ---------------------------------------------------------------- remove_follower_revokes_access

select is(public.follow_user('f2_carol'), 'pending', 'remove_follower_revokes_access: request');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f2","role":"authenticated"}';
select lives_ok($$select public.answer_follow_request('f2_alice', true)$$, 'remove_follower_revokes_access: approve');
select lives_ok($$select public.remove_follower('f2_alice')$$, 'remove_follower_revokes_access: remove');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f2","role":"authenticated"}';
select is((select count(*) from public.logs where user_id = 'cccccccc-0000-0000-0000-0000000000f2'), 0::bigint,
  'remove_follower_revokes_access');

-- declining deletes the request
select is(public.follow_user('f2_carol'), 'pending', 'decline_request: request');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f2","role":"authenticated"}';
select lives_ok($$select public.answer_follow_request('f2_alice', false)$$, 'decline_request: decline');
select is((select count(*) from public.follows where followee_id = auth.uid()), 0::bigint, 'decline_request_removes_it');

-- ---------------------------------------------------------------- going_public_accepts_pending

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f2","role":"authenticated"}';
select is(public.follow_user('f2_carol'), 'pending', 'going_public_accepts_pending: request');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f2","role":"authenticated"}';
-- regression: only a true -> false change of is_private accepts requests
update public.profiles set bio = 'Still private' where id = auth.uid();
select is((select status from public.follows where follower_id = 'aaaaaaaa-0000-0000-0000-0000000000f2' and followee_id = auth.uid()),
  'pending', 'bio_only_update_keeps_pending');
update public.profiles set is_private = true where id = auth.uid();
select is((select status from public.follows where follower_id = 'aaaaaaaa-0000-0000-0000-0000000000f2' and followee_id = auth.uid()),
  'pending', 'private_to_private_update_keeps_pending');
update public.profiles set is_private = false where id = auth.uid();
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f2","role":"authenticated"}';
select is(
  (select status from public.follows where followee_id = 'cccccccc-0000-0000-0000-0000000000f2'),
  'accepted', 'going_public_accepts_pending');
select ok(
  (select accepted_at is not null from public.follows where followee_id = 'cccccccc-0000-0000-0000-0000000000f2'),
  'going_public_accepts_pending: accepted_at set');
reset role;

select * from finish();
rollback;
