begin;
select plan(20);

-- Users: A writes the review; U is suspended (but still has a valid sign-in); L is limited; S is
-- staff. All are "mature" (10 days old, 3 logs) so the new-account rules stay out of the way.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003.
create function public.fd_user(p_id uuid, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name, created_at = now() - interval '10 days' where id = p_id;
  insert into public.logs (user_id, title_id, kind, rating)
  select p_id, t.id, 'movie', 3 from public.titles t, generate_series(1, 3)
  where t.tmdb_id = 900000003 and t.media_type = 'movie';
end;
$$;

create function public.fd_as(p_user uuid) returns void
language sql
as $$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
grant execute on function public.fd_as(uuid) to authenticated;

select public.fd_user('aaaaaaaa-0000-0000-0000-0000000000fd', 'fd_amy');
select public.fd_user('bbbbbbbb-0000-0000-0000-0000000000fd', 'fd_uma');
select public.fd_user('cccccccc-0000-0000-0000-0000000000fd', 'fd_lou');
select public.fd_user('dddddddd-0000-0000-0000-0000000000fd', 'fd_sam');
insert into public.staff (user_id) values ('dddddddd-0000-0000-0000-0000000000fd');

insert into public.logs (user_id, title_id, kind, review)
select u.id, t.id, 'movie', u.txt
from public.titles t,
  (values ('aaaaaaaa-0000-0000-0000-0000000000fd'::uuid, 'FD Amy review'),
          ('bbbbbbbb-0000-0000-0000-0000000000fd', 'FD Uma review')) as u (id, txt)
where t.tmdb_id = 900000001 and t.media_type = 'movie';

insert into public.account_standings (user_id, suspended_until)
values ('bbbbbbbb-0000-0000-0000-0000000000fd', now() + interval '14 days');
insert into public.account_standings (user_id, limited_until)
values ('cccccccc-0000-0000-0000-0000000000fd', now() + interval '7 days');

create temp table fd as select
  (select id from public.logs where review = 'FD Amy review') as amy_log,
  (select id from public.logs where review = 'FD Uma review') as uma_log;
grant select on fd to authenticated;

-- ---------------------------------------------------------------- link_check_sentences

select is(public.contains_link('Loved it.Me and my wife cried.'), false,
  'link_check_sentences: a missing space before "Me" is not a link');
select is(public.contains_link('Great film.Co-star was amazing'), false,
  'link_check_sentences: a missing space before "Co-star" is not a link');
select is(public.contains_link('Watch it.Tv was never this good'), false,
  'link_check_sentences: a capitalised "Tv" after a full stop is not a link');
select is(public.contains_link('go to site.com'), true, 'link_check_sentences: site.com is still a link');
select is(public.contains_link('go to SITE.COM'), true, 'link_check_sentences: SITE.COM is still a link');
select is(public.contains_link('my.app/invite'), true, 'link_check_sentences: my.app/invite is still a link');

-- ---------------------------------------------------------------- suspended_cannot_write

set local role authenticated;
select public.fd_as('bbbbbbbb-0000-0000-0000-0000000000fd');
select throws_ok($$select public.post_comment((select amy_log from fd), null, 'hi')$$,
  'P0001', 'account_suspended', 'suspended_cannot_write: no comments');
select throws_ok($$select public.create_list('Nope')$$,
  'P0001', 'account_suspended', 'suspended_cannot_write: no new lists');
select throws_ok($$select public.follow_user('fd_amy')$$,
  'P0001', 'account_suspended', 'suspended_cannot_write: no follows');
select throws_ok($$select public.report_content('profile', 'fd_amy', 'spam', null)$$,
  'P0001', 'account_suspended', 'suspended_cannot_write: no reports');
select throws_ok($$update public.logs set review = 'edited' where id = (select uma_log from fd)$$,
  'P0001', 'account_suspended', 'suspended_cannot_write: no review edits');
select throws_ok($$update public.profiles set display_name = 'New name' where id = auth.uid()$$,
  'P0001', 'account_suspended', 'suspended_cannot_write: no profile name changes');
reset role;

select is(public.create_notification('aaaaaaaa-0000-0000-0000-0000000000fd', 'bbbbbbbb-0000-0000-0000-0000000000fd', 'follow'),
  false, 'suspended_cannot_write: their actions notify nobody');

-- ---------------------------------------------------------------- limited_can_follow_and_report

set local role authenticated;
select public.fd_as('cccccccc-0000-0000-0000-0000000000fd');
select lives_ok($$select public.follow_user('fd_amy')$$, 'limited_can_follow_and_report: a limited account can follow');
select lives_ok($$select public.report_content('profile', 'fd_amy', 'spam', null)$$,
  'limited_can_follow_and_report: and can report');
select throws_ok($$select public.post_comment((select amy_log from fd), null, 'hi')$$,
  'P0001', 'account_limited', 'limited_can_follow_and_report: but still can''t comment');
reset role;

-- ---------------------------------------------------------------- removed_review_stays_removed

-- What mod_act does when it removes a review's text.
update public.logs set review = null where id = (select amy_log from fd);
insert into public.log_review_removals (log_id) select amy_log from fd;

set local role authenticated;
select public.fd_as('aaaaaaaa-0000-0000-0000-0000000000fd');
select throws_ok($$update public.logs set review = 'FD Amy review' where id = (select amy_log from fd)$$,
  'P0001', 'review_removed', 'removed_review_stays_removed: the author can''t paste it back');
select lives_ok($$update public.logs set rating = 4 where id = (select amy_log from fd)$$,
  'removed_review_stays_removed: they can still change the rating');
reset role;

-- An import quietly leaves the text out instead of failing.
select set_config('screenbuff.importing', 'on', true);
update public.logs set review = 'Imported text' where id = (select amy_log from fd);
select set_config('screenbuff.importing', 'off', true);
select is((select review from public.logs where id = (select amy_log from fd)), null,
  'removed_review_stays_removed: an import doesn''t bring it back');

-- Staff (undoing the removal) still can.
select public.fd_as('dddddddd-0000-0000-0000-0000000000fd');
update public.logs set review = 'FD Amy review' where id = (select amy_log from fd);
select is((select review from public.logs where id = (select amy_log from fd)), 'FD Amy review',
  'removed_review_stays_removed: staff can put it back');

select * from finish();
rollback;
