begin;
select plan(45);

-- Users: M (not new) hits the 100-a-day comment cap; M2 has 100 old comments (past 24 hours); N is
-- new (fresh, no logs); N2 is new with 9 comments; T owns the review and list others comment on;
-- Q is 3 logs but fresh; R is old but 2 logs; F follows people; M3/M4 are for the list cap.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003.
create function public.fc_user(p_id uuid, p_name text, p_mature boolean) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = p_id;
  if p_mature then
    update public.profiles set created_at = now() - interval '10 days' where id = p_id;
    insert into public.logs (user_id, title_id, kind, rating)
    select p_id, t.id, 'movie', 3 from public.titles t, generate_series(1, 3)
    where t.tmdb_id = 900000003 and t.media_type = 'movie';
  end if;
end;
$$;

select public.fc_user('aaaaaaaa-0000-0000-0000-0000000000fc', 'fc_mia', true);
select public.fc_user('11111111-0000-0000-0000-0000000000fc', 'fc_max', true);
select public.fc_user('bbbbbbbb-0000-0000-0000-0000000000fc', 'fc_nora', false);
select public.fc_user('22222222-0000-0000-0000-0000000000fc', 'fc_ned', false);
select public.fc_user('cccccccc-0000-0000-0000-0000000000fc', 'fc_tina', true);
select public.fc_user('dddddddd-0000-0000-0000-0000000000fc', 'fc_quinn', false);
select public.fc_user('eeeeeeee-0000-0000-0000-0000000000fc', 'fc_rory', true);
select public.fc_user('33333333-0000-0000-0000-0000000000fc', 'fc_finn', true);
select public.fc_user('44444444-0000-0000-0000-0000000000fc', 'fc_mona', true);
select public.fc_user('55555555-0000-0000-0000-0000000000fc', 'fc_milo', true);

-- Q is fresh with 3 logs; R is old with only 2.
insert into public.logs (user_id, title_id, kind, rating)
select 'dddddddd-0000-0000-0000-0000000000fc', t.id, 'movie', 3 from public.titles t, generate_series(1, 3)
where t.tmdb_id = 900000003 and t.media_type = 'movie';
delete from public.logs where id in (
  select id from public.logs where user_id = 'eeeeeeee-0000-0000-0000-0000000000fc' order by id limit 1);

-- T's review and list.
insert into public.logs (user_id, title_id, kind, review)
select 'cccccccc-0000-0000-0000-0000000000fc', id, 'movie', 'FC Tina review'
from public.titles where tmdb_id = 900000001 and media_type = 'movie';
insert into public.lists (owner_id, name) values ('cccccccc-0000-0000-0000-0000000000fc', 'FC Tina list');

create temp table fc as select
  (select id from public.logs where review = 'FC Tina review') as log_id,
  (select id from public.lists where name = 'FC Tina list') as list_id;
grant select on fc to authenticated;

-- ---------------------------------------------------------------- contains_link_cases

select is(public.contains_link('Se7en'), false, 'contains_link_cases: "Se7en" is not a link');
select is(public.contains_link('Mr. Robot'), false, 'contains_link_cases: "Mr. Robot" is not a link');
select is(public.contains_link('9.5/10'), false, 'contains_link_cases: "9.5/10" is not a link');
select is(public.contains_link('Ocean''s Eleven'), false, 'contains_link_cases: "Ocean''s Eleven" is not a link');
select is(public.contains_link('site.com'), true, 'contains_link_cases: "site.com" is a link');
select is(public.contains_link('WWW.x.org'), true, 'contains_link_cases: "WWW.x.org" is a link');
select is(public.contains_link('bit.ly/abc'), true, 'contains_link_cases: "bit.ly/abc" is a link');
select is(public.contains_link('see HTTPS://x'), true, 'contains_link_cases: https:// is a link');
select is(public.contains_link('go to Foo.COM today'), true, 'contains_link_cases: a link in a sentence, any case');
select is(public.contains_link(null), false, 'contains_link_cases: null is not a link');

-- ---------------------------------------------------------------- is_new_account

select is(public.is_new_account('aaaaaaaa-0000-0000-0000-0000000000fc'), false, 'new_account: 10 days old with 3 logs is not new');
select is(public.is_new_account('bbbbbbbb-0000-0000-0000-0000000000fc'), true, 'new_account: fresh with no logs is new');
select is(public.is_new_account('dddddddd-0000-0000-0000-0000000000fc'), true, 'new_account: fresh with 3 logs is still new');
select is(public.is_new_account('eeeeeeee-0000-0000-0000-0000000000fc'), true, 'new_account: old with 2 logs is still new');

-- ---------------------------------------------------------------- comment_daily_limit

-- M has 99 comments from the last day, so the 100th works and the 101st doesn't.
insert into public.comments (author_id, log_id, body)
select 'aaaaaaaa-0000-0000-0000-0000000000fc', fc.log_id, 'c' || n from fc, generate_series(1, 99) as n;
-- M2 has 100 comments, all more than a day old.
insert into public.comments (author_id, log_id, body, created_at)
select '11111111-0000-0000-0000-0000000000fc', fc.log_id, 'c' || n, now() - interval '25 hours' from fc, generate_series(1, 100) as n;
-- N (new) has 10 comments; N2 (new) has 9.
insert into public.comments (author_id, log_id, body)
select 'bbbbbbbb-0000-0000-0000-0000000000fc', fc.log_id, 'c' || n from fc, generate_series(1, 10) as n;
insert into public.comments (author_id, log_id, body)
select '22222222-0000-0000-0000-0000000000fc', fc.log_id, 'c' || n from fc, generate_series(1, 9) as n;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000fc","role":"authenticated"}';
select lives_ok($$select public.post_comment((select log_id from fc), null, 'number 100')$$,
  'comment_daily_limit: the 100th comment in a day works');
select throws_ok($$select public.post_comment((select log_id from fc), null, 'number 101')$$,
  'P0001', 'daily_limit_reached', 'comment_daily_limit: the 101st fails');
select throws_ok($$select public.post_comment(null, (select list_id from fc), 'on a list')$$,
  'P0001', 'daily_limit_reached', 'comment_daily_limit: the cap counts list comments too');

set local request.jwt.claims = '{"sub":"11111111-0000-0000-0000-0000000000fc","role":"authenticated"}';
select lives_ok($$select public.post_comment((select log_id from fc), null, 'fresh day')$$,
  'comment_daily_limit: comments older than 24 hours do not count');

set local request.jwt.claims = '{"sub":"22222222-0000-0000-0000-0000000000fc","role":"authenticated"}';
select lives_ok($$select public.post_comment((select log_id from fc), null, 'number 10')$$,
  'comment_daily_limit: a new account''s 10th comment works');
select throws_ok($$select public.post_comment((select log_id from fc), null, 'number 11')$$,
  'P0001', 'daily_limit_reached', 'comment_daily_limit: a new account''s 11th fails');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000fc","role":"authenticated"}';
select throws_ok($$select public.post_comment((select log_id from fc), null, 'number 11')$$,
  'P0001', 'daily_limit_reached', 'comment_daily_limit: a new account at 10 is stopped');
reset role;

-- ---------------------------------------------------------------- follow_and_list_limits

-- F has followed 199 people today; 201 public users exist to follow.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select ('f0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000000000',
       'authenticated', 'authenticated', 'fct' || n || '@example.test', '{}', '{}', now(), now()
from generate_series(1, 201) as n;
update public.profiles set username = 'fc_t' || right(id::text, 3)
  where id::text like 'f0000000-0000-0000-0000-%';
insert into public.follows (follower_id, followee_id, status, accepted_at)
select '33333333-0000-0000-0000-0000000000fc', id, 'accepted', now()
from public.profiles where username ~ '^fc_t[0-9]{3}$' and right(username, 3)::int <= 199;
-- M3 made 19 lists today; M4 made 20 lists, all more than a day ago.
insert into public.lists (owner_id, name)
select '44444444-0000-0000-0000-0000000000fc', 'L' || n from generate_series(1, 19) as n;
insert into public.lists (owner_id, name, created_at)
select '55555555-0000-0000-0000-0000000000fc', 'L' || n, now() - interval '25 hours' from generate_series(1, 20) as n;

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-0000-0000-0000-0000000000fc","role":"authenticated"}';
select is(public.follow_user('fc_t200'), 'accepted', 'follow_and_list_limits: the 200th follow in a day works');
select throws_ok($$select public.follow_user('fc_t201')$$,
  'P0001', 'daily_limit_reached', 'follow_and_list_limits: the 201st follow fails');

set local request.jwt.claims = '{"sub":"44444444-0000-0000-0000-0000000000fc","role":"authenticated"}';
select lives_ok($$select public.create_list('The twentieth')$$, 'follow_and_list_limits: the 20th list in a day works');
select throws_ok($$select public.create_list('The twenty-first')$$,
  'P0001', 'daily_limit_reached', 'follow_and_list_limits: the 21st list fails');

set local request.jwt.claims = '{"sub":"55555555-0000-0000-0000-0000000000fc","role":"authenticated"}';
select lives_ok($$select public.create_list('Fresh day')$$, 'follow_and_list_limits: lists older than 24 hours do not count');
reset role;

-- ---------------------------------------------------------------- new_account_links

-- N: fresh and no logs. Every place a link could go says no; plain text is fine.
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-0000-0000-0000-0000000000fc","role":"authenticated"}';
-- (N2 has used its 10 comments, so comment checks use another new account below.)
select throws_ok($$insert into public.logs (user_id, title_id, kind, review)
  select auth.uid(), id, 'movie', 'great, see https://spam.example' from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  'P0001', 'links_not_allowed_yet', 'new_account_links: a link in review text is refused');
select lives_ok($$insert into public.logs (user_id, title_id, kind, review)
  select auth.uid(), id, 'movie', 'great, no links here' from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  'new_account_links: plain review text is fine');
select throws_ok($$update public.profiles set bio = 'my site: www.spam.example' where id = auth.uid()$$,
  'P0001', 'links_not_allowed_yet', 'new_account_links: a link in the bio is refused');
select lives_ok($$update public.profiles set bio = 'Se7en forever' where id = auth.uid()$$,
  'new_account_links: a plain bio is fine');
select throws_ok($$select public.create_list('Mine', 'visit bit.ly/abc')$$,
  'P0001', 'links_not_allowed_yet', 'new_account_links: a link in a new list description is refused');
select lives_ok($$select public.create_list('Mine', 'only films')$$, 'new_account_links: a plain list description is fine');
select throws_ok($$select public.update_list((select id from public.lists where owner_id = auth.uid()), 'Mine', 'http://x.io', false, false)$$,
  'P0001', 'links_not_allowed_yet', 'new_account_links: a link added to a list description is refused');
reset role;

-- A third new account to test comments with a clean count.
select public.fc_user('66666666-0000-0000-0000-0000000000fc', 'fc_nell', false);
set local role authenticated;
set local request.jwt.claims = '{"sub":"66666666-0000-0000-0000-0000000000fc","role":"authenticated"}';
select throws_ok($$select public.post_comment((select log_id from fc), null, 'Watch it at www.spam.example')$$,
  'P0001', 'links_not_allowed_yet', 'new_account_links: a link in a comment is refused');
select lives_ok($$select public.post_comment((select log_id from fc), null, 'Mr. Robot is better')$$,
  'new_account_links: a plain comment is fine');
reset role;

-- Q: three logs but a fresh profile, still new.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000fc","role":"authenticated"}';
select throws_ok($$select public.post_comment((select log_id from fc), null, 'x.com')$$,
  'P0001', 'links_not_allowed_yet', 'new_account_links: 3 logs is not enough while the account is under 3 days old');
reset role;

-- R: old profile but only 2 logs, still new; a third log lifts it.
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000fc","role":"authenticated"}';
select throws_ok($$select public.post_comment((select log_id from fc), null, 'x.com')$$,
  'P0001', 'links_not_allowed_yet', 'new_account_links: an old account with 2 logs is still new');
reset role;
insert into public.logs (user_id, title_id, kind, rating)
select 'eeeeeeee-0000-0000-0000-0000000000fc', id, 'movie', 3 from public.titles where tmdb_id = 900000003 and media_type = 'movie';
set local role authenticated;
select lives_ok($$select public.post_comment((select log_id from fc), null, 'x.com')$$,
  'new_account_links: a link in a comment works once the account has 3 logs');
reset role;

-- Q turns 3 days old: every place allows links.
update public.profiles set created_at = now() - interval '3 days 1 minute' where id = 'dddddddd-0000-0000-0000-0000000000fc';
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000fc","role":"authenticated"}';
select lives_ok($$select public.post_comment((select log_id from fc), null, 'x.com')$$,
  'new_account_links: a comment link works at 3 days and 3 logs');
select lives_ok($$insert into public.logs (user_id, title_id, kind, review)
  select auth.uid(), id, 'movie', 'see https://example.org' from public.titles where tmdb_id = 900000001 and media_type = 'movie'$$,
  'new_account_links: a review link works at 3 days and 3 logs');
select lives_ok($$update public.profiles set bio = 'www.example.org' where id = auth.uid()$$,
  'new_account_links: a bio link works at 3 days and 3 logs');
select lives_ok($$select public.create_list('Links', 'see bit.ly/abc')$$,
  'new_account_links: a list description link works at 3 days and 3 logs');
select lives_ok($$select public.update_list((select id from public.lists where owner_id = auth.uid()), 'Links', 'http://x.io', false, false)$$,
  'new_account_links: a list description link can be added at 3 days and 3 logs');

-- ---------------------------------------------------------------- internal only

select throws_ok($$select public.is_new_account(auth.uid())$$, '42501', null, 'internal: is_new_account is not callable');
select throws_ok($$select public.contains_link('x.com')$$, '42501', null, 'internal: contains_link is not callable');
reset role;

select * from finish();
rollback;
