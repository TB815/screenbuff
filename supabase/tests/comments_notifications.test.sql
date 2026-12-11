begin;
select plan(115);

-- Users: A, B and C are public; D and E are private.
-- In follow_notifications: A follows B (public), A and B follow E (approved), A follows D (approved).
-- C follows nobody, so C can't see D's or E's things.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f5a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f5b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f5c@example.test', '{}', '{}', now(), now()),
  ('dddddddd-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f5d@example.test', '{}', '{}', now(), now()),
  ('eeeeeeee-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f5e@example.test', '{}', '{}', now(), now());
update public.profiles set username = 'f5_alice' where id = 'aaaaaaaa-0000-0000-0000-0000000000f5';
update public.profiles set username = 'f5_bob'   where id = 'bbbbbbbb-0000-0000-0000-0000000000f5';
update public.profiles set username = 'f5_carol' where id = 'cccccccc-0000-0000-0000-0000000000f5';
update public.profiles set username = 'f5_dave'  where id = 'dddddddd-0000-0000-0000-0000000000f5';
update public.profiles set username = 'f5_erin'  where id = 'eeeeeeee-0000-0000-0000-0000000000f5';
update public.profiles set is_private = true
  where id in ('dddddddd-0000-0000-0000-0000000000f5', 'eeeeeeee-0000-0000-0000-0000000000f5');

-- Extra public users for the mention cap (f5_m01..f5_m12) and a 20-character name for the end-boundary test.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select ('f5000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-000000000000',
       'authenticated', 'authenticated', 'f5m' || n || '@example.test', '{}', '{}', now(), now()
from generate_series(1, 13) as n;
update public.profiles set username = 'f5_m' || right(id::text, 2)
  where id::text like 'f5000000-%' and right(id::text, 2)::int <= 12;
update public.profiles set username = 'abcdefghijklmnopqrst' where id = 'f5000000-0000-0000-0000-000000000013';
-- These accounts are not new (new accounts get 10 comments a day and no links; see rate_limits.test.sql).
update public.profiles set created_at = now() - interval '10 days' where id::text like '%-0000-0000-0000-0000000000f5';
-- Ids of things, filled in as they're made.
create temp table f5 (k text primary key, id bigint);
grant select, insert on f5 to authenticated, anon;

-- B: a review and a log with no review, and a list. D: a review, a log with no review, a list. E: a review.
with t as (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie'),
     t3 as (select id from public.titles where tmdb_id = 900000003 and media_type = 'movie')
insert into public.logs (user_id, title_id, kind, review)
select 'bbbbbbbb-0000-0000-0000-0000000000f5'::uuid, t.id, 'movie', 'F5 Bob review' from t
union all select 'bbbbbbbb-0000-0000-0000-0000000000f5', t3.id, 'movie', null from t3
union all select 'dddddddd-0000-0000-0000-0000000000f5', t.id, 'movie', 'F5 Dave review' from t
union all select 'dddddddd-0000-0000-0000-0000000000f5', t3.id, 'movie', null from t3
union all select 'eeeeeeee-0000-0000-0000-0000000000f5', t.id, 'movie', 'F5 Erin review' from t;
insert into f5
select 'b_rev', id from public.logs where review = 'F5 Bob review'
union all select 'b_plain', id from public.logs where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f5' and review is null
union all select 'd_rev', id from public.logs where review = 'F5 Dave review'
union all select 'd_plain', id from public.logs where user_id = 'dddddddd-0000-0000-0000-0000000000f5' and review is null
union all select 'e_rev', id from public.logs where review = 'F5 Erin review';
insert into public.lists (owner_id, name) values
  ('bbbbbbbb-0000-0000-0000-0000000000f5', 'F5 Bob list'),
  ('dddddddd-0000-0000-0000-0000000000f5', 'F5 Dave list');
insert into f5
select 'b_list', id from public.lists where name = 'F5 Bob list'
union all select 'd_list', id from public.lists where name = 'F5 Dave list';

-- ... and have 3 logs each (rating-only, on a title nobody reviews), so the new-account rule doesn't apply.
insert into public.logs (user_id, title_id, kind, rating)
select u.id, t.id, 'movie', 3
from public.titles t,
  (values ('aaaaaaaa-0000-0000-0000-0000000000f5'::uuid), ('bbbbbbbb-0000-0000-0000-0000000000f5'),
          ('cccccccc-0000-0000-0000-0000000000f5')) as u (id),
  generate_series(1, 3)
where t.tmdb_id = 900000003 and t.media_type = 'movie';
-- Notification counter for the checks below (runs as the test owner, so it sees every row).
create function public.f5_n(p_recipient uuid, p_kind text, p_comment_id bigint default null) returns bigint
language sql stable
as $$
  select count(*) from public.notifications n
  where n.recipient_id = p_recipient and n.kind = p_kind
    and (p_comment_id is null or n.comment_id = p_comment_id)
$$;
grant execute on function public.f5_n(uuid, text, bigint) to authenticated;

-- ---------------------------------------------------------------- follow_notifications

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is(public.follow_user('f5_bob'), 'accepted', 'follow_notifications: A follows public B');
select is(public.follow_user('f5_dave'), 'pending', 'follow_notifications: A asks to follow private D');
select public.follow_user('f5_erin');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
select public.follow_user('f5_erin');
reset role;
select is(
  (select row(count(*), min(actor_id::text))::text from public.notifications
   where recipient_id = 'bbbbbbbb-0000-0000-0000-0000000000f5' and kind = 'follow'),
  row(1::bigint, 'aaaaaaaa-0000-0000-0000-0000000000f5')::text,
  'follow_notifications: public follow -> follow from A');
select is(
  (select row(count(*), min(actor_id::text))::text from public.notifications
   where recipient_id = 'dddddddd-0000-0000-0000-0000000000f5' and kind = 'follow_request'),
  row(1::bigint, 'aaaaaaaa-0000-0000-0000-0000000000f5')::text,
  'follow_notifications: private follow -> follow_request');
select is(public.f5_n('dddddddd-0000-0000-0000-0000000000f5', 'follow'), 0::bigint,
  'follow_notifications: a request is not a follow');

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f5","role":"authenticated"}';
select public.answer_follow_request('f5_alice', true);
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f5","role":"authenticated"}';
select public.answer_follow_request('f5_alice', true);
select public.answer_follow_request('f5_bob', true);
reset role;
select is(
  (select row(count(*), min(actor_id::text))::text from public.notifications
   where recipient_id = 'aaaaaaaa-0000-0000-0000-0000000000f5' and kind = 'follow_accepted'
     and actor_id = 'dddddddd-0000-0000-0000-0000000000f5'),
  row(1::bigint, 'dddddddd-0000-0000-0000-0000000000f5')::text,
  'follow_notifications: approve -> follow_accepted to the follower');
select is(public.f5_n('dddddddd-0000-0000-0000-0000000000f5', 'follow_accepted'), 0::bigint,
  'follow_notifications: the approver gets no follow_accepted');
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'follow_accepted'), 1::bigint,
  'follow_notifications: B hears E approved');

-- ---------------------------------------------------------------- comment_on_review_and_list

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('a_on_rev', public.post_comment((select id from f5 where k = 'b_rev'), null, '  Great review  '));
insert into f5 values ('a_on_list', public.post_comment(null, (select id from f5 where k = 'b_list'), 'Nice list'));
select is(
  (select count(*) from public.comments where author_id = auth.uid()),
  2::bigint, 'comment_on_review_and_list: 2 rows');
select is(
  (select body from public.comments where id = (select id from f5 where k = 'a_on_rev')),
  'Great review', 'comment_on_review_and_list: body trimmed');
select is(
  (select row(log_id, list_id)::text from public.comments where id = (select id from f5 where k = 'a_on_list')),
  row(null::bigint, (select id from f5 where k = 'b_list'))::text, 'comment_on_review_and_list: list comment target');
reset role;
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'comment'), 2::bigint,
  'comment_on_review_and_list: B gets 2 comment notifications');
select is(
  (select row(actor_id, log_id, list_id)::text from public.notifications
   where kind = 'comment' and comment_id = (select id from f5 where k = 'a_on_rev')),
  row('aaaaaaaa-0000-0000-0000-0000000000f5'::uuid, (select id from f5 where k = 'b_rev'), null::bigint)::text,
  'comment_on_review_and_list: review notification points at the log and comment');
select is(
  (select row(actor_id, log_id, list_id)::text from public.notifications
   where kind = 'comment' and comment_id = (select id from f5 where k = 'a_on_list')),
  row('aaaaaaaa-0000-0000-0000-0000000000f5'::uuid, null::bigint, (select id from f5 where k = 'b_list'))::text,
  'comment_on_review_and_list: list notification points at the list and comment');

-- ---------------------------------------------------------------- comment_rules

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
select throws_ok($$select public.post_comment((select id from f5 where k = 'b_rev'), null, repeat('x', 1001))$$,
  '23514', null, 'comment_rules: 1,001 characters');
select throws_ok($$select public.post_comment((select id from f5 where k = 'b_rev'), null, '   ')$$,
  '23514', null, 'comment_rules: blank body');
select throws_ok($$select public.post_comment((select id from f5 where k = 'b_rev'), null, null)$$,
  '23502', null, 'comment_rules: null body');
select lives_ok($$select public.post_comment((select id from f5 where k = 'b_rev'), null, repeat('x', 1000))$$,
  'comment_rules: 1,000 characters is fine');
select throws_ok($$select public.post_comment((select id from f5 where k = 'b_plain'), null, 'Hi')$$,
  'P0001', 'not_a_review', 'comment_rules: log without a review');
select throws_ok($$select public.post_comment(null, null, 'Hi')$$,
  'P0001', 'comment_one_target', 'comment_rules: no target');
select throws_ok($$select public.post_comment((select id from f5 where k = 'b_rev'), (select id from f5 where k = 'b_list'), 'Hi')$$,
  'P0001', 'comment_one_target', 'comment_rules: two targets');
select throws_ok(
  $$insert into public.comments (author_id, log_id, body) values (auth.uid(), (select id from f5 where k = 'b_rev'), 'Direct')$$,
  '42501', null, 'comment_rules: no direct insert');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select throws_ok($$select public.post_comment((select id from f5 where k = 'd_rev'), null, 'Hi')$$,
  '42501', null, 'comment_rules: private user''s hidden review');
select throws_ok($$select public.post_comment((select id from f5 where k = 'd_plain'), null, 'Hi')$$,
  '42501', null, 'comment_rules: hidden beats not_a_review');
select throws_ok($$select public.post_comment(-1, null, 'Hi')$$,
  '42501', null, 'comment_rules: missing log looks the same as hidden');
select throws_ok($$select public.post_comment(null, (select id from f5 where k = 'd_list'), 'Hi')$$,
  '42501', null, 'comment_rules: hidden list');
select throws_ok($$select public.post_comment(null, -1, 'Hi')$$,
  '42501', null, 'comment_rules: missing list');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.post_comment((select id from f5 where k = 'b_rev'), null, 'Hi')$$,
  '42501', null, 'comment_rules: signed-out visitors can''t comment');
reset role;

-- ---------------------------------------------------------------- delete_comment_rules

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('del1', public.post_comment((select id from f5 where k = 'b_rev'), null, 'Delete me'));
insert into f5 values ('del2', public.post_comment((select id from f5 where k = 'b_rev'), null, 'Owner deletes me'));
insert into f5 values ('del3', public.post_comment(null, (select id from f5 where k = 'b_list'), 'Owner deletes me directly'));
select lives_ok($$select public.delete_comment((select id from f5 where k = 'del1'))$$, 'delete_comment_rules: author deletes');
select is((select count(*) from public.comments where id = (select id from f5 where k = 'del1')), 0::bigint,
  'delete_comment_rules: author''s delete took effect');

set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
delete from public.comments where id = (select id from f5 where k = 'del2');
select is((select count(*) from public.comments where id = (select id from f5 where k = 'del2')), 1::bigint,
  'delete_comment_rules: a third person''s delete affects 0 rows');
select throws_ok($$select public.delete_comment((select id from f5 where k = 'del2'))$$,
  '42501', null, 'delete_comment_rules: third person via delete_comment');
select throws_ok($$select public.delete_comment(-1)$$,
  '42501', null, 'delete_comment_rules: missing comment looks the same');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
select lives_ok($$select public.delete_comment((select id from f5 where k = 'del2'))$$, 'delete_comment_rules: review owner deletes');
select is((select count(*) from public.comments where id = (select id from f5 where k = 'del2')), 0::bigint,
  'delete_comment_rules: review owner''s delete took effect');
delete from public.comments where id = (select id from f5 where k = 'del3');
select is((select count(*) from public.comments where id = (select id from f5 where k = 'del3')), 0::bigint,
  'delete_comment_rules: list owner deletes directly');
reset role;
select is((select count(*) from public.notifications where comment_id = (select id from f5 where k = 'del2')), 0::bigint,
  'delete_comment_rules: the comment''s notification goes with it');

-- ---------------------------------------------------------------- mention_rules

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('m1', public.post_comment((select id from f5 where k = 'b_rev'), null,
  '@f5_carol @F5_Carol @nobody @f5_alice what do you think?'));
reset role;
select is(public.f5_n('cccccccc-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'm1')), 1::bigint,
  'mention_rules: C gets exactly 1 mention');
select is((select count(*) from public.notifications where kind = 'mention' and comment_id = (select id from f5 where k = 'm1')), 1::bigint,
  'mention_rules: nobody else gets a mention');
select is(
  (select actor_id from public.notifications where kind = 'mention' and comment_id = (select id from f5 where k = 'm1')),
  'aaaaaaaa-0000-0000-0000-0000000000f5'::uuid, 'mention_rules: from A');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('m2', public.post_comment((select id from f5 where k = 'b_rev'), null, 'thanks @f5_bob!'));
reset role;
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'comment', (select id from f5 where k = 'm2')), 1::bigint,
  'mention_rules: @owner gets the comment');
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'm2')), 0::bigint,
  'mention_rules: @owner gets only the comment');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('m3', public.post_comment((select id from f5 where k = 'b_rev'), null, 'mail@f5_carol and f5_carol and @fc'));
reset role;
select is((select count(*) from public.notifications where kind = 'mention' and comment_id = (select id from f5 where k = 'm3')), 0::bigint,
  'mention_rules: no @ right after a letter, no bare names, nothing under 3 characters');

-- A comments on private E's review. B follows E (sees it); C and D don't.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('m4', public.post_comment((select id from f5 where k = 'e_rev'), null, '@f5_carol @f5_dave @f5_bob'));
reset role;
select is(public.f5_n('cccccccc-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'm4')), 0::bigint,
  'mention_rules: C can''t see the review -> no mention');
select is(public.f5_n('dddddddd-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'm4')), 0::bigint,
  'mention_rules: private D can''t see the review -> no mention');
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'm4')), 1::bigint,
  'mention_rules: E''s follower B gets the mention');
select is(public.f5_n('eeeeeeee-0000-0000-0000-0000000000f5', 'comment', (select id from f5 where k = 'm4')), 1::bigint,
  'mention_rules: E gets the comment');

-- Private D comments on public B's review. A follows D (can read the comment); C doesn't.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('d_comment', public.post_comment((select id from f5 where k = 'b_rev'), null, 'Hidden take @f5_carol @f5_alice'));
reset role;
select is(public.f5_n('cccccccc-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'd_comment')), 0::bigint,
  'mention_rules: C can''t see private D''s comment -> no mention');
select is(public.f5_n('aaaaaaaa-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'd_comment')), 1::bigint,
  'mention_rules: D''s follower A gets the mention');

-- A name must end where the @mention ends: @ plus 26 name characters isn't the 20-character user.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('m_long', public.post_comment((select id from f5 where k = 'b_rev'), null, 'hi @abcdefghijklmnopqrstuvwxyz'));
insert into f5 values ('m_exact', public.post_comment((select id from f5 where k = 'b_rev'), null, 'hi @abcdefghijklmnopqrst!'));
-- 12 distinct mentions: only the first 10 count.
insert into f5 values ('m_cap', public.post_comment((select id from f5 where k = 'b_rev'), null,
  '@f5_m01 @f5_m02 @f5_m03 @f5_m04 @f5_m05 @f5_m06 @f5_m07 @f5_m08 @f5_m09 @f5_m10 @f5_m11 @f5_m12 @f5_m01'));
reset role;
select is((select count(*) from public.notifications where kind = 'mention' and comment_id = (select id from f5 where k = 'm_long')), 0::bigint,
  'mention_rules: @ plus 26 characters mentions nobody (not the 20-character prefix user)');
select is(public.f5_n('f5000000-0000-0000-0000-000000000013', 'mention', (select id from f5 where k = 'm_exact')), 1::bigint,
  'mention_rules: the 20-character user is mentioned by their exact name');
select is((select count(*) from public.notifications where kind = 'mention' and comment_id = (select id from f5 where k = 'm_cap')), 10::bigint,
  'mention_rules: 12 distinct mentions -> 10 notifications');
select is(
  (select array_agg(p.username::text order by p.username) from public.notifications n join public.profiles p on p.id = n.recipient_id
   where n.kind = 'mention' and n.comment_id = (select id from f5 where k = 'm_cap')),
  array['f5_m01', 'f5_m02', 'f5_m03', 'f5_m04', 'f5_m05', 'f5_m06', 'f5_m07', 'f5_m08', 'f5_m09', 'f5_m10'],
  'mention_rules: the first 10 names in the comment');

-- ---------------------------------------------------------------- comments_follow_privacy

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is((select count(*) from public.comments where id = (select id from f5 where k = 'd_comment')), 0::bigint,
  'comments_follow_privacy: hidden from a stranger');
select is((select count(*) from public.comments where id = (select id from f5 where k = 'a_on_rev')), 1::bigint,
  'comments_follow_privacy: a public comment is visible to the stranger');
select is((select count(*) from public.comments where id = (select id from f5 where k = 'm4')), 0::bigint,
  'comments_follow_privacy: a comment on a hidden review is hidden');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is((select count(*) from public.comments where id = (select id from f5 where k = 'd_comment')), 1::bigint,
  'comments_follow_privacy: visible to D''s approved follower');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is((select count(*) from public.comments where id = (select id from f5 where k = 'd_comment')), 1::bigint,
  'comments_follow_privacy: the review owner sees a private commenter they don''t follow');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*) from public.comments where id = (select id from f5 where k = 'd_comment')), 0::bigint,
  'comments_follow_privacy: hidden from signed-out visitors');
select is((select count(*) from public.comments where id = (select id from f5 where k = 'a_on_rev')), 1::bigint,
  'comments_follow_privacy: public comment visible signed out');
reset role;

-- ---------------------------------------------------------------- notification_settings_respected

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
select lives_ok($$select public.set_notification_setting('comment', false)$$, 'notification_settings_respected: B turns comments off');
select is((select enabled from public.notification_settings where kind = 'comment'), false,
  'notification_settings_respected: B sees the setting');
select throws_ok($$select public.set_notification_setting('nonsense', false)$$, '23514', null,
  'notification_settings_respected: unknown kind');
select throws_ok($$insert into public.notification_settings (user_id, kind, enabled) values (auth.uid(), 'follow', false)$$,
  '42501', null, 'notification_settings_respected: no direct writes');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is((select count(*) from public.notification_settings where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f5'), 0::bigint,
  'notification_settings_respected: settings are private');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('off', public.post_comment((select id from f5 where k = 'b_rev'), null, 'While muted @f5_bob'));
reset role;
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'comment', (select id from f5 where k = 'off')), 0::bigint,
  'notification_settings_respected: comment off -> no comment row');
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'off')), 1::bigint,
  'notification_settings_respected: with comment off, an @mention of the owner still arrives as a mention');

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
select public.set_notification_setting('comment', true);
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('on', public.post_comment((select id from f5 where k = 'b_rev'), null, 'Unmuted'));
reset role;
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'comment', (select id from f5 where k = 'on')), 1::bigint,
  'notification_settings_respected: re-enabled -> rows again');

-- Turning off one kind leaves the others alone.
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select public.set_notification_setting('mention', false);
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('c_muted', public.post_comment((select id from f5 where k = 'b_rev'), null, 'hey @f5_carol'));
reset role;
select is(public.f5_n('cccccccc-0000-0000-0000-0000000000f5', 'mention', (select id from f5 where k = 'c_muted')), 0::bigint,
  'notification_settings_respected: mention off -> no mention');
select is(public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'comment', (select id from f5 where k = 'c_muted')), 1::bigint,
  'notification_settings_respected: someone else''s setting doesn''t matter');

-- ---------------------------------------------------------------- likes_notify

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
select lives_ok($$insert into public.review_likes (user_id, log_id) values (auth.uid(), (select id from f5 where k = 'b_rev'))$$,
  'likes_notify: A likes B''s review');
select lives_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), (select id from f5 where k = 'b_list'))$$,
  'likes_notify: A likes B''s list');
select throws_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), (select id from f5 where k = 'b_list'))$$,
  '23505', null, 'likes_notify: once per list');
select throws_ok($$insert into public.list_likes (user_id, list_id) values ('cccccccc-0000-0000-0000-0000000000f5', (select id from f5 where k = 'b_list'))$$,
  '42501', null, 'likes_notify: can''t like for someone else');
reset role;
select is(
  (select row(count(*), min(actor_id::text), min(log_id))::text from public.notifications
   where recipient_id = 'bbbbbbbb-0000-0000-0000-0000000000f5' and kind = 'review_like'),
  row(1::bigint, 'aaaaaaaa-0000-0000-0000-0000000000f5', (select id from f5 where k = 'b_rev'))::text,
  'likes_notify: review_like');
select is(
  (select row(count(*), min(actor_id::text), min(list_id))::text from public.notifications
   where recipient_id = 'bbbbbbbb-0000-0000-0000-0000000000f5' and kind = 'list_like'),
  row(1::bigint, 'aaaaaaaa-0000-0000-0000-0000000000f5', (select id from f5 where k = 'b_list'))::text,
  'likes_notify: list_like');

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
select throws_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), (select id from f5 where k = 'b_list'))$$,
  'P0001', 'cannot_like_own_list', 'likes_notify: liking your own list');
select is(public.list_like_count((select id from f5 where k = 'b_list')), 1, 'likes_notify: list_like_count');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select throws_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), (select id from f5 where k = 'd_list'))$$,
  '42501', null, 'likes_notify: hidden list');
select throws_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), -1)$$,
  '42501', null, 'likes_notify: missing list looks the same');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
select lives_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), (select id from f5 where k = 'd_list'))$$,
  'likes_notify: D''s follower can like D''s list');
select is(public.list_like_count((select id from f5 where k = 'd_list')), 1, 'likes_notify: count for a follower');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is(public.list_like_count((select id from f5 where k = 'd_list')), 0, 'likes_notify: count is 0 for a hidden list');
select is((select count(*) from public.list_likes where list_id = (select id from f5 where k = 'd_list')), 0::bigint,
  'likes_notify: likes on a hidden list are hidden');
select is((select count(*) from public.list_likes where list_id = (select id from f5 where k = 'b_list')), 1::bigint,
  'likes_notify: likes on a public list are visible');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f5","role":"authenticated"}';
select lives_ok($$delete from public.list_likes where list_id = (select id from f5 where k = 'd_list')$$,
  'likes_notify: unlike');
reset role;
select is((select count(*) from public.list_likes where user_id = 'aaaaaaaa-0000-0000-0000-0000000000f5'
           and list_id = (select id from f5 where k = 'd_list')), 0::bigint, 'likes_notify: unlike took effect');

-- Owners see who liked their things, private likers included; strangers don't.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f5","role":"authenticated"}';
select lives_ok($$insert into public.review_likes (user_id, log_id) values (auth.uid(), (select id from f5 where k = 'b_rev'))$$,
  'owner_sees_likes: private D likes B''s review');
select lives_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), (select id from f5 where k = 'b_list'))$$,
  'owner_sees_likes: private D likes B''s list');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is((select count(*) from public.review_likes where user_id = 'dddddddd-0000-0000-0000-0000000000f5'
           and log_id = (select id from f5 where k = 'b_rev')), 1::bigint, 'owner_sees_likes: B sees D''s review like');
select is((select count(*) from public.list_likes where user_id = 'dddddddd-0000-0000-0000-0000000000f5'
           and list_id = (select id from f5 where k = 'b_list')), 1::bigint, 'owner_sees_likes: B sees D''s list like');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is((select count(*) from public.review_likes where user_id = 'dddddddd-0000-0000-0000-0000000000f5'
           and log_id = (select id from f5 where k = 'b_rev')), 0::bigint, 'owner_sees_likes: stranger C doesn''t see D''s review like');
select is((select count(*) from public.list_likes where user_id = 'dddddddd-0000-0000-0000-0000000000f5'
           and list_id = (select id from f5 where k = 'b_list')), 0::bigint, 'owner_sees_likes: stranger C doesn''t see D''s list like');
reset role;

-- ---------------------------------------------------------------- list_invite

-- B and E are friends (mutual accepted follows) once E follows B back.
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f5","role":"authenticated"}';
select public.follow_user('f5_bob');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('collab', public.create_list('F5 Shared', null, false, true));
select public.invite_collaborator((select id from f5 where k = 'collab'), 'f5_erin');
reset role;
select is(
  (select row(count(*), min(actor_id::text), min(list_id))::text from public.notifications
   where recipient_id = 'eeeeeeee-0000-0000-0000-0000000000f5' and kind = 'list_invite'),
  row(1::bigint, 'bbbbbbbb-0000-0000-0000-0000000000f5', (select id from f5 where k = 'collab'))::text,
  'list_invite: invitee notified by the owner');
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f5","role":"authenticated"}';
select public.answer_list_invite((select id from f5 where k = 'collab'), true);
reset role;
select is(public.f5_n('eeeeeeee-0000-0000-0000-0000000000f5', 'list_invite'), 1::bigint,
  'list_invite: accepting doesn''t send another');

-- ---------------------------------------------------------------- no_self_notifications

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into f5 values ('self', public.post_comment((select id from f5 where k = 'b_rev'), null, 'Me again @f5_bob'));
reset role;
select is((select count(*) from public.notifications where comment_id = (select id from f5 where k = 'self')), 0::bigint,
  'no_self_notifications: commenting on (and mentioning) yourself');
select is((select count(*) from public.notifications where recipient_id = actor_id), 0::bigint,
  'no_self_notifications: no notification anywhere is to its own actor');

-- ---------------------------------------------------------------- notifications_private

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is((select count(*) from public.notifications where recipient_id = 'bbbbbbbb-0000-0000-0000-0000000000f5'), 0::bigint,
  'notifications_private: C can''t select B''s notifications');
select ok((select count(*) from public.notifications) > 0, 'notifications_private: C sees their own');
select ok(not exists (select 1 from public.notifications where recipient_id <> auth.uid()),
  'notifications_private: C sees only their own');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is(public.unread_notification_count(),
  (select count(*)::int from public.notifications where recipient_id = 'bbbbbbbb-0000-0000-0000-0000000000f5' and read_at is null),
  'notifications_private: unread count as B');
select is(public.unread_notification_count(), public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'comment')::int
  + public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'follow')::int
  + public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'follow_accepted')::int
  + public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'mention')::int
  + public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'review_like')::int
  + public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'list_like')::int
  + public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'follow_request')::int
  + public.f5_n('bbbbbbbb-0000-0000-0000-0000000000f5', 'list_invite')::int,
  'notifications_private: unread count = all of B''s notifications (none read yet)');
select throws_ok($$update public.notifications set read_at = now()$$, '42501', null,
  'notifications_private: no direct update');
select throws_ok(
  $$insert into public.notifications (recipient_id, actor_id, kind) values (auth.uid(), 'aaaaaaaa-0000-0000-0000-0000000000f5', 'follow')$$,
  '42501', null, 'notifications_private: no direct insert');
select throws_ok($$delete from public.notifications$$, '42501', null, 'notifications_private: no direct delete');
select lives_ok($$select public.mark_notifications_read()$$, 'notifications_private: mark_notifications_read');
select is(public.unread_notification_count(), 0, 'notifications_private: unread is 0 after marking read');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select ok(public.unread_notification_count() > 0, 'notifications_private: marking B''s read leaves C''s alone');
select lives_ok($$select public.mark_notifications_read(now() - interval '1 day')$$,
  'notifications_private: mark read before a time');
select ok(public.unread_notification_count() > 0, 'notifications_private: newer ones stay unread');
select lives_ok($$select public.mark_notifications_read(null)$$, 'notifications_private: mark read with null');
select is(public.unread_notification_count(), 0, 'notifications_private: null means now');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.unread_notification_count()$$, '42501', null,
  'notifications_private: signed-out visitors have no count');
reset role;

-- ---------------------------------------------------------------- can_see_user unchanged

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f5","role":"authenticated"}';
select is(
  array[public.can_see_user('aaaaaaaa-0000-0000-0000-0000000000f5'), public.can_see_user('dddddddd-0000-0000-0000-0000000000f5'),
        public.can_see_user('cccccccc-0000-0000-0000-0000000000f5')],
  array[true, false, true], 'can_see_user: same rule for the caller');
select throws_ok($$select public.can_user_see_user(auth.uid(), 'dddddddd-0000-0000-0000-0000000000f5')$$, '42501', null,
  'can_user_see_user: internal only');
reset role;

select * from finish();
rollback;
