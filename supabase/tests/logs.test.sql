begin;
select plan(42);

-- Seed fixtures (supabase/seed.sql) are loaded by db reset.
-- Users: A and B are public, C is private.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'la@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lb@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lc@example.test', '{}', '{}', now(), now());
update public.profiles set is_private = true where id = 'cccccccc-0000-0000-0000-00000000000c';
update public.profiles set username = 'user_a' where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
update public.profiles set username = 'user_b' where id = 'bbbbbbbb-0000-0000-0000-00000000000b';
update public.profiles set username = 'user_c' where id = 'cccccccc-0000-0000-0000-00000000000c';

-- ---------------------------------------------------------------- as user A
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';

-- rating_rejects_bad_values
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind, rating)
    select auth.uid(), id, 'movie', 0 from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  '23514', null, 'rating_rejects_bad_values: 0');
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind, rating)
    select auth.uid(), id, 'movie', 0.3 from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  '23514', null, 'rating_rejects_bad_values: 0.3');
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind, rating)
    select auth.uid(), id, 'movie', 3.25 from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  '23514', null, 'rating_rejects_bad_values: 3.25');
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind, rating)
    select auth.uid(), id, 'movie', 5.5 from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  '23514', null, 'rating_rejects_bad_values: 5.5');
select lives_ok(
  $$insert into public.logs (user_id, title_id, kind, rating)
    select auth.uid(), id, 'movie', 0.5 from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  'rating_accepts_half_star');
select lives_ok(
  $$insert into public.logs (user_id, title_id, kind, rating)
    select auth.uid(), id, 'movie', 5 from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  'rating_accepts_five_stars');

-- log_kind_must_match_title
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind)
    select auth.uid(), id, 'movie' from public.titles where tmdb_id = 900000002 and media_type = 'tv'$$,
  'P0001', 'log_kind_mismatch', 'log_kind_must_match_title');
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind)
    select auth.uid(), id, 'season' from public.titles where tmdb_id = 900000002 and media_type = 'tv'$$,
  'P0001', 'log_kind_mismatch', 'log_kind_season_requires_season_id');

-- one_show_review_per_person
select lives_ok(
  $$insert into public.logs (user_id, title_id, kind)
    select auth.uid(), id, 'show' from public.titles where tmdb_id = 900000002 and media_type = 'tv'$$,
  'one_show_review_per_person: first show log');
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind)
    select auth.uid(), id, 'show' from public.titles where tmdb_id = 900000002 and media_type = 'tv'$$,
  '23505', null, 'one_show_review_per_person: second show log rejected');

-- movies_can_be_logged_again (A already has two movie logs from the rating tests)
select is(
  (select count(*) from public.logs where user_id = auth.uid() and kind = 'movie'),
  2::bigint, 'movies_can_be_logged_again');

-- future_watch_date_rejected
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind, watched_on)
    select auth.uid(), id, 'movie', current_date + 2 from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  '23514', null, 'future_watch_date_rejected');

-- blank review is stored as null
select lives_ok(
  $$insert into public.logs (user_id, title_id, kind, review)
    select auth.uid(), id, 'movie', E'  \n ' from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  'blank_review_insert');
select ok(
  (select count(*) = 0 from public.logs where user_id = auth.uid() and review is not null),
  'blank_review_stored_as_null');

-- review length cap
select throws_ok(
  $$insert into public.logs (user_id, title_id, kind, review)
    select auth.uid(), id, 'movie', repeat('x', 20001) from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  '23514', null, 'review_rejects_over_20000_chars');

-- user_id can't be changed through update
select throws_ok(
  $$update public.logs set user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' where user_id = auth.uid()$$,
  '42501', null, 'logs_user_id_cannot_change');

reset role;

-- ---------------------------------------------------------------- empty summary
delete from public.logs;

set local role anon;
select is(
  (select row(average, total, histogram)::text from public.title_rating_summary(
    (select id from public.titles where tmdb_id = 900000002 and media_type = 'tv'))),
  '(,0,"{0,0,0,0,0,0,0,0,0,0}")',
  'rating_summary_empty_title');
reset role;

-- ---------------------------------------------------------------- rating summary
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
insert into public.logs (user_id, title_id, kind, rating, watched_on)
select auth.uid(), id, 'movie', 2, current_date - 10 from public.titles where tmdb_id = 900000001 and media_type = 'movie';
insert into public.logs (user_id, title_id, kind, rating, review, watched_on)
select auth.uid(), id, 'movie', 4, 'Mine', current_date - 5 from public.titles where tmdb_id = 900000001 and media_type = 'movie';

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';
insert into public.logs (user_id, title_id, kind, rating, review, watched_on)
select auth.uid(), id, 'movie', 5, 'Great', current_date - 3 from public.titles where tmdb_id = 900000001 and media_type = 'movie';
-- an unrated, review-less older log by B (can be liked only as "not a review")
insert into public.logs (user_id, title_id, kind, watched_on)
select auth.uid(), id, 'movie', current_date - 30 from public.titles where tmdb_id = 900000001 and media_type = 'movie';

select is(
  (select total from public.title_rating_summary((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))),
  2, 'rating_summary_counts_each_person_once: total');
select is(
  (select average from public.title_rating_summary((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))),
  4.50, 'rating_summary_counts_each_person_once: average');
select is(
  (select histogram from public.title_rating_summary((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))),
  '{0,0,0,0,0,0,0,1,0,1}'::int[], 'rating_summary_counts_each_person_once: histogram');

-- private user C rates and reviews
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-00000000000c","role":"authenticated"}';
insert into public.logs (user_id, title_id, kind, rating, review)
select auth.uid(), id, 'movie', 3, 'Secret thoughts' from public.titles where tmdb_id = 900000001 and media_type = 'movie';

select is(
  (select count(*) from public.title_reviews((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))
    where user_id = 'cccccccc-0000-0000-0000-00000000000c'),
  1::bigint, 'private_ratings_count_but_reviews_hidden: C sees own review');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select is(
  (select total from public.title_rating_summary((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))),
  3, 'private_ratings_count_but_reviews_hidden: summary counts C');
select is(
  (select count(*) from public.title_reviews((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))
    where user_id = 'cccccccc-0000-0000-0000-00000000000c'),
  0::bigint, 'private_ratings_count_but_reviews_hidden: A does not see C review');

-- cannot_edit_others_logs
select is_empty(
  $$update public.logs set review = 'hacked' where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' returning id$$,
  'cannot_edit_others_logs');

-- likes
select throws_ok(
  $$insert into public.review_likes (user_id, log_id)
    select auth.uid(), id from public.logs where user_id = auth.uid() and review = 'Mine'$$,
  'P0001', 'cannot_like_own_review', 'cannot_like_own_review');
select throws_ok(
  $$insert into public.review_likes (user_id, log_id)
    select auth.uid(), id from public.logs where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' and review is null$$,
  'P0001', 'not_a_review', 'not_a_review');
select throws_ok(
  $$insert into public.review_likes (user_id, log_id)
    select 'bbbbbbbb-0000-0000-0000-00000000000b', id from public.logs where user_id = auth.uid() and review = 'Mine'$$,
  '42501', null, 'cannot_like_as_someone_else');
select lives_ok(
  $$insert into public.review_likes (user_id, log_id)
    select auth.uid(), id from public.logs where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' and review = 'Great'$$,
  'like_other_review');
select is(
  (select like_count from public.title_reviews((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))
    where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
  1, 'like_count_is_one');
select ok(
  (select liked_by_me from public.title_reviews((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))
    where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
  'liked_by_me_true_for_liker');

-- A cannot like a private user's review (the log is hidden from A by RLS)
reset role;
create temp table test_ids as
  select id as private_log_id from public.logs where review = 'Secret thoughts';
grant select on test_ids to authenticated, anon;
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok(
  $$insert into public.review_likes (user_id, log_id) select auth.uid(), private_log_id from test_ids$$,
  '42501', null, 'cannot_like_hidden_review');

-- signed-out visitors see public reviews, like counts, and liked_by_me = false
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(
  (select array_agg(row(username, like_count, liked_by_me)::text order by username)
   from public.title_reviews((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))),
  array['(user_a,0,f)', '(user_b,1,f)'],
  'anon_sees_public_reviews_only');
reset role;

-- private liker: C likes B's review; others can't list that like, but the count includes it
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-00000000000c","role":"authenticated"}';
select lives_ok(
  $$insert into public.review_likes (user_id, log_id)
    select auth.uid(), id from public.logs where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' and review = 'Great'$$,
  'private_user_can_like');
select is((select count(*) from public.review_likes where user_id = auth.uid()), 1::bigint,
  'private_liker_sees_own_like');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select is((select count(*) from public.review_likes where user_id = 'cccccccc-0000-0000-0000-00000000000c'), 0::bigint,
  'private_like_hidden_from_other_users');
select is(
  (select like_count from public.title_reviews((select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'))
    where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
  2, 'like_count_includes_private_likers');
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*) from public.review_likes where user_id = 'cccccccc-0000-0000-0000-00000000000c'), 0::bigint,
  'private_like_hidden_from_anon');
reset role;

-- like probing: hidden log gives the same error whether or not it has a review
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok(
  $$insert into public.review_likes (user_id, log_id) select auth.uid(), private_log_id from test_ids$$,
  '42501', 'insufficient_privilege', 'hidden_log_like_error_is_privilege_error');
reset role;

-- rating summary: tie-break on identical watched_on, and season logs never count
-- (Without the seed's own rating of this film, so the average is only of these.)
delete from public.logs where title_id = (select id from public.titles where tmdb_id = 900000003 and media_type = 'movie');
insert into public.logs (user_id, title_id, kind, rating, watched_on)
select 'bbbbbbbb-0000-0000-0000-00000000000b', id, 'movie', 1, current_date - 40 from public.titles where tmdb_id = 900000003;
insert into public.logs (user_id, title_id, kind, rating, watched_on)
select 'bbbbbbbb-0000-0000-0000-00000000000b', id, 'movie', 3, current_date - 40 from public.titles where tmdb_id = 900000003;
select is(
  (select average from public.title_rating_summary((select id from public.titles where tmdb_id = 900000003))),
  3.00, 'rating_summary_tie_break_latest_insert_wins');

insert into public.logs (user_id, title_id, kind, rating)
select 'aaaaaaaa-0000-0000-0000-00000000000a', id, 'show', 3 from public.titles where tmdb_id = 900000002;
insert into public.logs (user_id, title_id, season_id, kind, rating)
select 'bbbbbbbb-0000-0000-0000-00000000000b', t.id, s.id, 'season', 5
from public.titles t join public.seasons s on s.title_id = t.id and s.season_number = 1 where t.tmdb_id = 900000002;
select is(
  (select total || '/' || average from public.title_rating_summary((select id from public.titles where tmdb_id = 900000002))),
  '1/3.00', 'season_logs_excluded_from_show_summary');

-- log_revisions_kept_on_edit
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';
update public.logs set review = 'Even better' where user_id = auth.uid() and review = 'Great';
select throws_ok(
  $$select count(*) from public.log_revisions$$,
  '42501', null, 'log_revisions_hidden_from_users');
reset role;
select is(
  (select count(*) from public.log_revisions where review = 'Great'),
  1::bigint, 'log_revisions_kept_on_edit');

select * from finish();
rollback;
