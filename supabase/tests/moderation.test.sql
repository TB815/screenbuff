begin;
select plan(178);

-- Users (all public unless noted): S is staff; A is the author whose things get removed and F
-- follows A; X is another author; P is private; K for the strike ladder; L gets limited; U gets
-- suspended; B gets banned; W loses their profile name; r01-r30 are reporters.
-- Fixtures from supabase/seed.sql: movies 900000001 ("The Long Intermission") and 900000003.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select u.id::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'authenticated', 'authenticated', u.email, '{}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('aaaaaaaa-0000-0000-0000-0000000000fb', 'fb_s@example.test'),
  ('bbbbbbbb-0000-0000-0000-0000000000fb', 'fb_a@example.test'),
  ('cccccccc-0000-0000-0000-0000000000fb', 'fb_f@example.test'),
  ('dddddddd-0000-0000-0000-0000000000fb', 'fb_x@example.test'),
  ('eeeeeeee-0000-0000-0000-0000000000fb', 'fb_p@example.test'),
  ('11111111-0000-0000-0000-0000000000fb', 'fb_k@example.test'),
  ('22222222-0000-0000-0000-0000000000fb', 'fb_l@example.test'),
  ('33333333-0000-0000-0000-0000000000fb', 'fb_u@example.test'),
  ('44444444-0000-0000-0000-0000000000fb', 'fb_b@example.test'),
  ('55555555-0000-0000-0000-0000000000fb', 'fb_w@example.test')) as u (id, email)
union all
select format('f00000%s-0000-0000-0000-0000000000fb', lpad(i::text, 2, '0'))::uuid,
       '00000000-0000-0000-0000-000000000000'::uuid, 'authenticated', 'authenticated',
       format('fb_r%s@example.test', lpad(i::text, 2, '0')), '{}'::jsonb, '{}'::jsonb, now(), now()
from generate_series(1, 30) as i;

update public.profiles set username = 'fb_sam'  where id = 'aaaaaaaa-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_amy'  where id = 'bbbbbbbb-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_fred' where id = 'cccccccc-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_xena' where id = 'dddddddd-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_pat', is_private = true where id = 'eeeeeeee-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_kim'  where id = '11111111-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_lou'  where id = '22222222-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_uma'  where id = '33333333-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_bea'  where id = '44444444-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_wes', display_name = 'Wes West', bio = 'FB Wes bio'
  where id = '55555555-0000-0000-0000-0000000000fb';
update public.profiles set username = 'fb_r' || substr(id::text, 7, 2)
  where id::text like 'f00000%-0000-0000-0000-0000000000fb';

insert into public.staff (user_id) values ('aaaaaaaa-0000-0000-0000-0000000000fb');

-- F follows A.
insert into public.follows (follower_id, followee_id, status, accepted_at) values
  ('cccccccc-0000-0000-0000-0000000000fb', 'bbbbbbbb-0000-0000-0000-0000000000fb', 'accepted', now());

-- Reviews on 900000001; L has a rating-only log on 900000003.
insert into public.logs (user_id, title_id, kind, review)
select u.id, t.id, 'movie', u.txt
from public.titles t,
  (values
    ('bbbbbbbb-0000-0000-0000-0000000000fb'::uuid, 'FB Amy review'),
    ('dddddddd-0000-0000-0000-0000000000fb', 'FB Xena review'),
    ('eeeeeeee-0000-0000-0000-0000000000fb', 'FB Pat review'),
    ('33333333-0000-0000-0000-0000000000fb', 'FB Uma review')) as u (id, txt)
where t.tmdb_id = 900000001 and t.media_type = 'movie';
insert into public.logs (user_id, title_id, kind, rating)
select '22222222-0000-0000-0000-0000000000fb', id, 'movie', 3
from public.titles where tmdb_id = 900000003 and media_type = 'movie';

insert into public.lists (owner_id, name) values
  ('bbbbbbbb-0000-0000-0000-0000000000fb', 'FB Amy list'),
  ('dddddddd-0000-0000-0000-0000000000fb', 'FB Xena list'),
  ('22222222-0000-0000-0000-0000000000fb', 'FB Lou list'),
  ('33333333-0000-0000-0000-0000000000fb', 'FB Uma list');
insert into public.list_entries (list_id, title_id, position, added_by)
select li.id, t.id, 1, li.owner_id
from public.lists li, public.titles t
where li.name = 'FB Amy list' and t.tmdb_id = 900000001 and t.media_type = 'movie';

create temp table fb (k text primary key, id bigint);
grant select on fb to authenticated, anon;
insert into fb
select 'a_rev', id from public.logs where review = 'FB Amy review'
union all select 'x_rev', id from public.logs where review = 'FB Xena review'
union all select 'p_rev', id from public.logs where review = 'FB Pat review'
union all select 'l_log', id from public.logs where user_id = '22222222-0000-0000-0000-0000000000fb'
union all select 'a_list', id from public.lists where name = 'FB Amy list'
union all select 'x_list', id from public.lists where name = 'FB Xena list'
union all select 'l_list', id from public.lists where name = 'FB Lou list'
union all select 'title1', id from public.titles where tmdb_id = 900000001 and media_type = 'movie';

-- Comments: A on X's review; X on X's own review (the one 30 people report); X on A's review and list.
insert into public.comments (author_id, log_id, list_id, body) values
  ('bbbbbbbb-0000-0000-0000-0000000000fb', (select id from fb where k = 'x_rev'), null, 'FB Amy comment'),
  ('dddddddd-0000-0000-0000-0000000000fb', (select id from fb where k = 'x_rev'), null, 'FB Xena comment'),
  ('dddddddd-0000-0000-0000-0000000000fb', (select id from fb where k = 'a_rev'), null, 'FB Xena on review'),
  ('dddddddd-0000-0000-0000-0000000000fb', null, (select id from fb where k = 'a_list'), 'FB Xena on list');
insert into fb
select 'a_com', id from public.comments where body = 'FB Amy comment'
union all select 'x_com', id from public.comments where body = 'FB Xena comment'
union all select 'x_on_list', id from public.comments where body = 'FB Xena on list';

-- Signs in as someone (the role must already be authenticated).
create function public.fb_as(p_user uuid) returns void
language sql
as $$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
grant execute on function public.fb_as(uuid) to authenticated;

create function public.fb_r(p_n int) returns uuid
language sql immutable
as $$ select format('f00000%s-0000-0000-0000-0000000000fb', lpad(p_n::text, 2, '0'))::uuid $$;
grant execute on function public.fb_r(int) to authenticated;

-- ---------------------------------------------------------------- report_rules

set local role authenticated;
select public.fb_as('bbbbbbbb-0000-0000-0000-0000000000fb');
select throws_ok($$select public.report_content('review', (select id from fb where k = 'a_rev')::text, 'spam', null)$$,
  'P0001', 'cannot_report_own', 'report_rules: you can''t report your own review');
select throws_ok($$select public.report_content('profile', 'fb_amy', 'spam', null)$$,
  'P0001', 'cannot_report_own', 'report_rules: you can''t report your own profile');

select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select throws_ok($$select public.report_content('review', (select id from fb where k = 'p_rev')::text, 'spam', null)$$,
  '42501', null, 'report_rules: a private review you can''t see is 42501');
select throws_ok($$select public.report_content('review', '999999999', 'spam', null)$$,
  '42501', null, 'report_rules: a missing review is 42501');
select throws_ok($$select public.report_content('comment', 'abc', 'spam', null)$$,
  '42501', null, 'report_rules: a bad id is 42501');
select throws_ok($$select public.report_content('profile', 'fb_nobody', 'spam', null)$$,
  '42501', null, 'report_rules: a missing profile is 42501');
select throws_ok($$select public.report_content('review', (select id from fb where k = 'x_rev')::text, 'rude', null)$$,
  'P0001', 'invalid_reason', 'report_rules: an unknown reason is refused');
select throws_ok($$select public.report_content('review', (select id from fb where k = 'x_rev')::text, 'spam', repeat('n', 501))$$,
  'P0001', 'note_too_long', 'report_rules: a note over 500 characters is refused');
select lives_ok($$select public.report_content('review', (select id from fb where k = 'x_rev')::text, 'spoiler', 'FB note')$$,
  'report_rules: F reports X''s review');
reset role;

-- X edits the review after the report.
update public.logs set review = 'FB Xena edited' where id = (select id from fb where k = 'x_rev');

set local role authenticated;
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is(public.mod_case('review:' || (select id from fb where k = 'x_rev')) -> 'snapshot' ->> 'review', 'FB Xena review',
  'report_rules: the snapshot holds the text as it was');
select is(public.mod_case('review:' || (select id from fb where k = 'x_rev')) -> 'current_content' ->> 'review', 'FB Xena edited',
  'report_rules: the case also shows the text as it is now');
select is(public.mod_case('review:' || (select id from fb where k = 'x_rev')) -> 'reports' -> 0 ->> 'reporter_username', 'fb_fred',
  'report_rules: staff see who reported it');
select is(public.mod_case('review:' || (select id from fb where k = 'x_rev')) -> 'reports' -> 0 ->> 'note', 'FB note',
  'report_rules: staff see the note');
select lives_ok($$select public.mod_dismiss('review:' || (select id from fb where k = 'x_rev'))$$, 'mod_dismiss: S dismisses the case');
reset role;
select is((select status from public.reports where log_id = (select id from fb where k = 'x_rev')), 'dismissed',
  'mod_dismiss: the report is dismissed');
select is((select count(*) from public.moderation_actions
           where action = 'dismiss' and target_user_id = 'dddddddd-0000-0000-0000-0000000000fb'), 1::bigint,
  'mod_dismiss: a dismiss action is written');

-- ---------------------------------------------------------------- report_dedupe_and_cap

set local role authenticated;
do $$
begin
  perform public.fb_as(public.fb_r(1));
  for i in 1..50 loop
    perform public.report_content('review', (select id from fb where k = 'a_rev')::text, 'harassment', null);
  end loop;
  for i in 1..30 loop
    perform public.fb_as(public.fb_r(i));
    perform public.report_content('comment', (select id from fb where k = 'x_com')::text, 'harassment', null);
  end loop;
end;
$$;
reset role;
select is((select count(*) from public.reports where reporter_id = public.fb_r(1) and log_id = (select id from fb where k = 'a_rev')),
  1::bigint, 'report_dedupe_and_cap: the same report 50 times makes one row');

-- r02 has one report today; 18 more today and one from yesterday make 19 in the last 24 hours.
insert into public.reports (reporter_id, target_kind, target_user_id, reason, snapshot, created_at)
select public.fb_r(2), 'profile', public.fb_r(i), 'other', jsonb_build_object('id', public.fb_r(i)::text), now()
from generate_series(3, 20) as i;
insert into public.reports (reporter_id, target_kind, target_user_id, reason, snapshot, status, created_at)
values (public.fb_r(2), 'profile', public.fb_r(29), 'other', jsonb_build_object('id', public.fb_r(29)::text), 'dismissed',
        now() - interval '25 hours');

set local role authenticated;
select public.fb_as(public.fb_r(2));
select lives_ok($$select public.report_content('profile', 'fb_r21', 'other', null)$$,
  'report_dedupe_and_cap: the 20th report in 24 hours is fine');
select throws_ok($$select public.report_content('profile', 'fb_r22', 'other', null)$$,
  'P0001', 'report_limit_reached', 'report_dedupe_and_cap: the 21st is refused');
select lives_ok($$select public.report_content('profile', 'fb_r21', 'spam', null)$$,
  'report_dedupe_and_cap: repeating an open report at the cap still does nothing quietly');

select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is((select count(*) from public.mod_queue() where case_key = 'comment:' || (select id from fb where k = 'x_com')),
  1::bigint, 'report_dedupe_and_cap: 30 reporters on one comment are one case');
select is((select report_count from public.mod_queue() where case_key = 'comment:' || (select id from fb where k = 'x_com')),
  30, 'report_dedupe_and_cap: the case counts 30 reports');
select is((select score from public.mod_queue() where case_key = 'comment:' || (select id from fb where k = 'x_com')),
  60 + 5 * 29, 'report_dedupe_and_cap: harassment 60 plus 5 for each extra reporter');
reset role;

-- ---------------------------------------------------------------- queue_ranking

set local role authenticated;
do $$
begin
  for i in 11..15 loop
    perform public.fb_as(public.fb_r(i));
    perform public.report_content('list', (select id from fb where k = 'x_list')::text, 'spam', null);
  end loop;
  perform public.fb_as(public.fb_r(16));
  perform public.report_content('profile', 'fb_xena', 'illegal', null);
  perform public.fb_as(public.fb_r(17));
  perform public.report_content('profile', 'fb_r24', 'spoiler', null);
  perform public.fb_as(public.fb_r(18));
  perform public.report_content('profile', 'fb_r26', 'spoiler', null);
end;
$$;
reset role;
-- fb_r24's case is older than fb_r26's.
update public.reports set created_at = now() - interval '2 hours' where target_user_id = public.fb_r(24);

set local role authenticated;
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is((select score from public.mod_queue() where case_key = 'list:' || (select id from fb where k = 'x_list')), 50,
  'queue_ranking: spam with 5 reporters scores 30 + 4 * 5');
select is((select score from public.mod_queue() where case_key = 'profile:dddddddd-0000-0000-0000-0000000000fb'), 100,
  'queue_ranking: one illegal report scores 100');
select ok(
  (select q.ordinality from public.mod_queue() with ordinality q where q.case_key = 'profile:dddddddd-0000-0000-0000-0000000000fb')
  < (select q.ordinality from public.mod_queue() with ordinality q where q.case_key = 'list:' || (select id from fb where k = 'x_list')),
  'queue_ranking: an illegal case outranks a spam case with 5 reporters');
select ok(
  (select q.ordinality from public.mod_queue() with ordinality q where q.case_key = 'profile:' || public.fb_r(24))
  < (select q.ordinality from public.mod_queue() with ordinality q where q.case_key = 'profile:' || public.fb_r(26)),
  'queue_ranking: on a tie the older case comes first');
select is((select top_reason from public.mod_queue() where case_key = 'list:' || (select id from fb where k = 'x_list')), 'spam',
  'queue_ranking: the top reason');
select is((select preview from public.mod_queue() where case_key = 'list:' || (select id from fb where k = 'x_list')), 'FB Xena list',
  'queue_ranking: the preview');
select is((select username from public.mod_queue() where case_key = 'list:' || (select id from fb where k = 'x_list')), 'fb_xena',
  'queue_ranking: the author');
select ok(public.mod_open_count() >= 5, 'mod_open_count counts open cases');
reset role;

-- ---------------------------------------------------------------- removal_hides_everywhere_and_undo_restores

set local role authenticated;
select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is((select count(*) from public.feed() where log_id = (select id from fb where k = 'a_rev')), 1::bigint,
  'removal: before, F sees A''s review in the feed');
select is((select count(*) from public.feed() where list_id = (select id from fb where k = 'a_list')), 1::bigint,
  'removal: before, F sees A''s list in the feed');
select is((select count(*) from public.title_reviews((select id from fb where k = 'title1')) where log_id = (select id from fb where k = 'a_rev')),
  1::bigint, 'removal: before, F sees A''s review on the title');
select is((select count(*) from public.comments where id = (select id from fb where k = 'a_com')), 1::bigint,
  'removal: before, F sees A''s comment');
select is((select count(*) from public.lists where id = (select id from fb where k = 'a_list')), 1::bigint,
  'removal: before, F sees A''s list');
select is((select count(*) from public.search_people_lists('FB Amy list') where list_id = (select id from fb where k = 'a_list')),
  1::bigint, 'removal: before, search finds A''s list');
select lives_ok($$select public.report_content('review', (select id from fb where k = 'a_rev')::text, 'harassment', null)$$,
  'removal: F reports A''s review');
select lives_ok($$select public.report_content('comment', (select id from fb where k = 'a_com')::text, 'harassment', null)$$,
  'removal: F reports A''s comment');
select lives_ok($$select public.report_content('list', (select id from fb where k = 'a_list')::text, 'spam', null)$$,
  'removal: F reports A''s list');

select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select ok(public.mod_act('review:' || (select id from fb where k = 'a_rev'), true, null, 'harassment') is not null,
  'removal: S removes the review');
select ok(public.mod_act('comment:' || (select id from fb where k = 'a_com'), true, null, 'harassment') is not null,
  'removal: S removes the comment');
select ok(public.mod_act('list:' || (select id from fb where k = 'a_list'), true, null, 'spam') is not null,
  'removal: S removes the list');
reset role;

select is((select review from public.logs where id = (select id from fb where k = 'a_rev')), null,
  'removal: the review text is gone from the log');
select is((select count(*) from public.log_review_removals where log_id = (select id from fb where k = 'a_rev')), 1::bigint,
  'removal: the log is marked');
select is((select snapshot ->> 'review' from public.moderation_actions
           where action = 'remove' and log_id = (select id from fb where k = 'a_rev')), 'FB Amy review',
  'removal: the text is kept in the action''s snapshot');
select is((select count(*) from public.reports where log_id = (select id from fb where k = 'a_rev') and status = 'open'), 0::bigint,
  'removal: every open report in the case is resolved');
select is((select count(*) from public.reports where log_id = (select id from fb where k = 'a_rev') and status = 'actioned'), 2::bigint,
  'removal: both reports are actioned');

set local role authenticated;
select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is((select count(*) from public.feed() where log_id = (select id from fb where k = 'a_rev') and (review is not null or kind = 'reviewed')), 0::bigint,
  'removal_hides_everywhere: not in the feed');
select is((select count(*) from public.feed() where list_id = (select id from fb where k = 'a_list')), 0::bigint,
  'removal_hides_everywhere: the list is not in the feed');
select is((select count(*) from public.title_reviews((select id from fb where k = 'title1')) where log_id = (select id from fb where k = 'a_rev')),
  0::bigint, 'removal_hides_everywhere: not on the title');
select is((select count(*) from public.logs where review = 'FB Amy review'), 0::bigint,
  'removal_hides_everywhere: no log has the text');
select is((select count(*) from public.comments where id = (select id from fb where k = 'a_com')), 0::bigint,
  'removal_hides_everywhere: the comment is hidden');
select is((select count(*) from public.lists where id = (select id from fb where k = 'a_list')), 0::bigint,
  'removal_hides_everywhere: the list is hidden');
select is((select count(*) from public.list_entries where list_id = (select id from fb where k = 'a_list')), 0::bigint,
  'removal_hides_everywhere: the list''s entries are hidden');
select is((select count(*) from public.comments where id = (select id from fb where k = 'x_on_list')), 0::bigint,
  'removal_hides_everywhere: comments on the removed list are hidden');
select is((select count(*) from public.search_people_lists('FB Amy list') where list_id = (select id from fb where k = 'a_list')),
  0::bigint, 'removal_hides_everywhere: search leaves the list out');
select throws_ok($$select public.post_comment(null, (select id from fb where k = 'a_list'), 'hi')$$, '42501', null,
  'removal_hides_everywhere: nobody can comment on the removed list');
select throws_ok($$select count(*) from public.log_revisions$$, '42501', null,
  'removal_hides_everywhere: old revisions stay unreadable');

select public.fb_as('dddddddd-0000-0000-0000-0000000000fb');
select is((select count(*) from public.comments where id = (select id from fb where k = 'x_on_list')), 0::bigint,
  'removal_hides_everywhere: even the commenter can''t see a comment on a removed list');
select is((select c -> 'list' from jsonb_array_elements(public.export_my_data() -> 'comments') c
           where c ->> 'body' = 'FB Xena on list'), 'null'::jsonb,
  'removal_hides_everywhere: the commenter''s export doesn''t name the removed list');
select is((select c ->> 'owner' from jsonb_array_elements(public.export_my_data() -> 'comments') c
           where c ->> 'body' = 'FB Xena on list'), null,
  'removal_hides_everywhere: or its owner');

select public.fb_as('bbbbbbbb-0000-0000-0000-0000000000fb');
select is((select count(*) from public.comments where id = (select id from fb where k = 'a_com')), 1::bigint,
  'removal: the author still sees their comment');
select is((select count(*) from public.lists where id = (select id from fb where k = 'a_list')), 1::bigint,
  'removal: the author still sees their list');
select is((select count(*) from jsonb_array_elements(public.export_my_data() -> 'lists') l where l ->> 'name' = 'FB Amy list'),
  1::bigint, 'removal: the author''s export still has their list');
select is((select count(*) from public.my_notices() where message =
  'Your review of The Long Intermission was removed because it broke the community guidelines (harassment). If you think we got this wrong, email support@screenbuff.app.'),
  1::bigint, 'removal: the review notice');
select is((select count(*) from public.my_notices() where message =
  'Your comment was removed because it broke the community guidelines (harassment). If you think we got this wrong, email support@screenbuff.app.'),
  1::bigint, 'removal: the comment notice');
select is((select count(*) from public.my_notices() where message =
  'Your list "FB Amy list" was removed because it broke the community guidelines (spam). If you think we got this wrong, email support@screenbuff.app.'),
  1::bigint, 'removal: the list notice');
select is((select count(*) from public.my_notices() where seen_at is null), 3::bigint, 'my_notices: three unseen');
select lives_ok($$select public.mark_notices_seen()$$, 'mark_notices_seen');
select is((select count(*) from public.my_notices() where seen_at is null), 0::bigint, 'my_notices: none unseen after');

select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is((select count(*) from public.account_notices), 0::bigint, 'account_notices: F can''t read A''s notices');

-- Undo all three.
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select lives_ok($$
  select public.mod_undo(r.id) from public.mod_recent(50) r
  where r.action = 'remove' and r.username = 'fb_amy'
$$, 'undo: S undoes the three removals');
select is((select count(*) from public.mod_recent(50) where action = 'remove' and username = 'fb_amy' and undone_at is not null),
  3::bigint, 'undo: the actions are marked undone');
select is((select count(*) from public.mod_recent(50) where action = 'undo' and username = 'fb_amy'), 3::bigint,
  'undo: an undo row for each');

select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is((select review from public.title_reviews((select id from fb where k = 'title1')) where log_id = (select id from fb where k = 'a_rev')),
  'FB Amy review', 'undo_restores: the review text is back on the title');
select is((select count(*) from public.feed() where log_id = (select id from fb where k = 'a_rev')), 1::bigint,
  'undo_restores: the review is back in the feed');
select is((select count(*) from public.comments where id = (select id from fb where k = 'a_com')), 1::bigint,
  'undo_restores: the comment is back');
select is((select count(*) from public.lists where id = (select id from fb where k = 'a_list')), 1::bigint,
  'undo_restores: the list is back');
select is((select count(*) from public.comments where id = (select id from fb where k = 'x_on_list')), 1::bigint,
  'undo_restores: comments on the list are back');

select public.fb_as('bbbbbbbb-0000-0000-0000-0000000000fb');
select is((select count(*) from public.my_notices() where message = 'We looked again and put things back. Sorry about that.'),
  3::bigint, 'undo: the author is told');
reset role;

-- ---------------------------------------------------------------- strike_ladder

set local role authenticated;
select public.fb_as(public.fb_r(23));
select public.report_content('profile', 'fb_kim', 'harassment', null);
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is(public.mod_case('profile:11111111-0000-0000-0000-0000000000fb') ->> 'suggested_action', 'warn',
  'strike_ladder: no strikes suggests warn');
reset role;
insert into public.moderation_actions (target_user_id, action) values ('11111111-0000-0000-0000-0000000000fb', 'warn');
set local role authenticated;
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is(public.mod_case('profile:11111111-0000-0000-0000-0000000000fb') ->> 'suggested_action', 'limit',
  'strike_ladder: one strike suggests limit');
reset role;
insert into public.moderation_actions (target_user_id, action) values ('11111111-0000-0000-0000-0000000000fb', 'limit');
set local role authenticated;
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is(public.mod_case('profile:11111111-0000-0000-0000-0000000000fb') ->> 'suggested_action', 'suspend',
  'strike_ladder: two strikes suggests suspend');
reset role;
insert into public.moderation_actions (target_user_id, action) values ('11111111-0000-0000-0000-0000000000fb', 'suspend');
set local role authenticated;
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is(public.mod_case('profile:11111111-0000-0000-0000-0000000000fb') ->> 'suggested_action', 'ban',
  'strike_ladder: three strikes suggests ban');
select is((public.mod_case('profile:11111111-0000-0000-0000-0000000000fb') -> 'author' ->> 'strikes_12mo')::int, 3,
  'strike_ladder: the author card counts the strikes');
reset role;
update public.moderation_actions set created_at = now() - interval '13 months'
  where target_user_id = '11111111-0000-0000-0000-0000000000fb';
insert into public.moderation_actions (target_user_id, action, undone_at)
  values ('11111111-0000-0000-0000-0000000000fb', 'warn', now());
set local role authenticated;
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is(public.mod_case('profile:11111111-0000-0000-0000-0000000000fb') ->> 'suggested_action', 'warn',
  'strike_ladder: strikes older than 12 months and undone strikes don''t count');
reset role;

-- ---------------------------------------------------------------- limited_account_rules

set local role authenticated;
select public.fb_as(public.fb_r(19));
select public.report_content('profile', 'fb_lou', 'spam', null);
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select ok(public.mod_act('profile:22222222-0000-0000-0000-0000000000fb', false, 'limit', 'spam') is not null,
  'limited: S limits L');
reset role;
select ok((select limited_until between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days' + interval '1 minute'
           from public.account_standings where user_id = '22222222-0000-0000-0000-0000000000fb'),
  'limited: for 7 days');
select is((select status from public.reports where target_user_id = '22222222-0000-0000-0000-0000000000fb'), 'actioned',
  'limited: the report is actioned');

set local role authenticated;
select public.fb_as('22222222-0000-0000-0000-0000000000fb');
select is((select message from public.my_notices()),
  format('Your account is limited until %s: you can still log and rate, but not write reviews, comments or lists.',
         to_char((select limited_until from public.my_standing()) at time zone 'America/New_York', 'FMMonth FMDD, YYYY')),
  'limited: the notice');
select lives_ok($$insert into public.logs (user_id, title_id, kind, rating) values (auth.uid(), (select id from fb where k = 'title1'), 'movie', 4)$$,
  'limited_account_rules: can still log and rate');
select lives_ok($$update public.logs set rating = 4.5 where id = (select id from fb where k = 'l_log')$$,
  'limited_account_rules: can change a rating');
select throws_ok($$insert into public.logs (user_id, title_id, kind, review) values (auth.uid(), (select id from fb where k = 'title1'), 'movie', 'hi')$$,
  'P0001', 'account_limited', 'limited_account_rules: no new review text');
select throws_ok($$update public.logs set review = 'hi' where id = (select id from fb where k = 'l_log')$$,
  'P0001', 'account_limited', 'limited_account_rules: no review text on an old log');
select throws_ok($$select public.post_comment((select id from fb where k = 'x_rev'), null, 'hi')$$,
  'P0001', 'account_limited', 'limited_account_rules: no comments');
select throws_ok($$select public.create_list('FB new', null, false, false)$$,
  'P0001', 'account_limited', 'limited_account_rules: no new lists');
select throws_ok($$select public.update_list((select id from fb where k = 'l_list'), 'FB renamed', null, false, false)$$,
  'P0001', 'account_limited', 'limited_account_rules: no renames');
select throws_ok($$update public.profiles set display_name = 'Lou' where id = auth.uid()$$,
  'P0001', 'account_limited', 'limited_account_rules: no name changes');
select throws_ok($$update public.profiles set bio = 'hello' where id = auth.uid()$$,
  'P0001', 'account_limited', 'limited_account_rules: no bio edits');
select lives_ok($$update public.profiles set is_private = false where id = auth.uid()$$,
  'limited_account_rules: other settings still change');
reset role;

update public.account_standings set limited_until = now() - interval '1 second' where user_id = '22222222-0000-0000-0000-0000000000fb';
set local role authenticated;
select public.fb_as('22222222-0000-0000-0000-0000000000fb');
select lives_ok($$select public.create_list('FB new', null, false, false)$$, 'limited_account_rules: lists again once the limit ends');
select lives_ok($$update public.profiles set bio = 'hello' where id = auth.uid()$$, 'limited_account_rules: bio again once the limit ends');
select lives_ok($$update public.logs set review = 'hi' where id = (select id from fb where k = 'l_log')$$,
  'limited_account_rules: reviews again once the limit ends');
reset role;

-- ---------------------------------------------------------------- standing_ends_on_time

set local role authenticated;
select public.fb_as(public.fb_r(20));
select public.report_content('profile', 'fb_uma', 'harassment', null);
select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is((select count(*) from public.logs where user_id = '33333333-0000-0000-0000-0000000000fb'), 1::bigint,
  'standing: before, F sees U''s review');
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select ok(public.mod_act('profile:33333333-0000-0000-0000-0000000000fb', false, 'suspend', 'harassment') is not null,
  'standing: S suspends U');
reset role;
select ok((select suspended_until between now() + interval '14 days' - interval '1 minute' and now() + interval '14 days' + interval '1 minute'
           from public.account_standings where user_id = '33333333-0000-0000-0000-0000000000fb'),
  'standing_ends_on_time: suspended for 14 days');
select is((select banned_until from auth.users where id = '33333333-0000-0000-0000-0000000000fb'),
  (select suspended_until from public.account_standings where user_id = '33333333-0000-0000-0000-0000000000fb'),
  'standing_ends_on_time: sign-in is banned until the same time');

set local role authenticated;
select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is((select count(*) from public.logs where user_id = '33333333-0000-0000-0000-0000000000fb'), 0::bigint,
  'standing_ends_on_time: a suspended user''s logs are hidden');
select is((select count(*) from public.lists where owner_id = '33333333-0000-0000-0000-0000000000fb'), 0::bigint,
  'standing_ends_on_time: their lists are hidden');
select is((select count(*) from public.title_reviews((select id from fb where k = 'title1')) where user_id = '33333333-0000-0000-0000-0000000000fb'),
  0::bigint, 'standing_ends_on_time: their reviews are off the title');
select is(public.profile_relationship('fb_uma'), 'unavailable', 'standing_ends_on_time: the profile looks unavailable, like a block');
select is((select count(*) from public.search_people_lists('fb_uma') where username = 'fb_uma'), 0::bigint,
  'standing_ends_on_time: search leaves them out');

-- blocked_looks_like_suspended: r28 (who has a review and a list, like U) blocks F. To F, every
-- readable surface shows the two the same way.
reset role;
insert into public.logs (user_id, title_id, kind, review)
select public.fb_r(28), id, 'movie', 'FB r28 review' from public.titles where tmdb_id = 900000001 and media_type = 'movie';
insert into public.lists (owner_id, name) values (public.fb_r(28), 'FB r28 list');
insert into public.blocks (blocker_id, blocked_id) values (public.fb_r(28), 'cccccccc-0000-0000-0000-0000000000fb');
set local role authenticated;
select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is(public.profile_relationship('fb_r28'), public.profile_relationship('fb_uma'),
  'blocked_looks_like_suspended: profile_relationship');
select is(
  (select array_agg(k order by k) from public.profiles p, jsonb_object_keys(to_jsonb(p) - 'id' - 'username' - 'created_at' - 'updated_at') k
   where p.username = 'fb_r28'),
  (select array_agg(k order by k) from public.profiles p, jsonb_object_keys(to_jsonb(p) - 'id' - 'username' - 'created_at' - 'updated_at') k
   where p.username = 'fb_uma'),
  'blocked_looks_like_suspended: the profile rows have the same fields');
select is(
  (select to_jsonb(p) - 'id' - 'username' - 'created_at' - 'updated_at' from public.profiles p where p.username = 'fb_r28'),
  (select to_jsonb(p) - 'id' - 'username' - 'created_at' - 'updated_at' from public.profiles p where p.username = 'fb_uma'),
  'blocked_looks_like_suspended: and the same values (nothing says "suspended")');
select is((select count(*) from public.logs where user_id = public.fb_r(28)), 0::bigint,
  'blocked_looks_like_suspended: logs hidden, as for U');
select is((select count(*) from public.lists where owner_id = public.fb_r(28)), 0::bigint,
  'blocked_looks_like_suspended: lists hidden, as for U');
select is((select count(*) from public.search_people_lists('fb_r28') where username = 'fb_r28'), 0::bigint,
  'blocked_looks_like_suspended: search leaves them out, as for U');
select is((select count(*) from public.title_reviews((select id from fb where k = 'title1')) where user_id = public.fb_r(28)),
  0::bigint, 'blocked_looks_like_suspended: title reviews leave them out, as for U');
select is((select count(*) from public.my_standing()), 1::bigint, 'my_standing: one row, the caller''s own');
select is((select standing from public.my_standing()), 'ok', 'my_standing: F is in good standing');

select public.fb_as('33333333-0000-0000-0000-0000000000fb');
select is(public.profile_relationship('fb_uma'), 'self', 'standing_ends_on_time: they still see themself');
select is((select standing from public.my_standing()), 'suspended', 'my_standing: U sees their own suspension');
select is((select count(*) from public.my_notices()), 0::bigint, 'standing_ends_on_time: a suspension leaves no notice');
reset role;

update public.account_standings set suspended_until = now() - interval '1 second' where user_id = '33333333-0000-0000-0000-0000000000fb';
set local role authenticated;
select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is((select count(*) from public.logs where user_id = '33333333-0000-0000-0000-0000000000fb'), 1::bigint,
  'standing_ends_on_time: visible again once the time passes');
select is((select count(*) from public.lists where owner_id = '33333333-0000-0000-0000-0000000000fb'), 1::bigint,
  'standing_ends_on_time: lists visible again');
select is(public.profile_relationship('fb_uma'), 'ok', 'standing_ends_on_time: the profile opens again');

-- A ban.
select public.fb_as(public.fb_r(24));
select public.report_content('profile', 'fb_bea', 'illegal', null);
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select ok(public.mod_act('profile:44444444-0000-0000-0000-0000000000fb', false, 'ban', 'illegal') is not null, 'standing: S bans B');
reset role;
select is((select suspended_until from public.account_standings where user_id = '44444444-0000-0000-0000-0000000000fb'), 'infinity'::timestamptz,
  'standing_ends_on_time: a ban never ends');
select ok((select banned_until > now() + interval '1000 years' from auth.users where id = '44444444-0000-0000-0000-0000000000fb'),
  'standing_ends_on_time: a ban blocks sign-in for good');

-- Undoing the ban lifts it.
set local role authenticated;
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select lives_ok($$select public.mod_undo(r.id) from public.mod_recent(50) r where r.action = 'ban' and r.username = 'fb_bea'$$,
  'undo: S lifts the ban');
reset role;
select is((select suspended_until from public.account_standings where user_id = '44444444-0000-0000-0000-0000000000fb'), null,
  'undo: the ban is lifted');
select is((select banned_until from auth.users where id = '44444444-0000-0000-0000-0000000000fb'), null,
  'undo: sign-in works again');

-- Account deletion still works when limited or banned.
update public.account_standings set limited_until = now() + interval '1 day' where user_id = '22222222-0000-0000-0000-0000000000fb';
update public.account_standings set suspended_until = 'infinity' where user_id = '44444444-0000-0000-0000-0000000000fb';
set local role authenticated;
select public.fb_as('22222222-0000-0000-0000-0000000000fb');
select lives_ok($$select public.delete_my_account()$$, 'standing_ends_on_time: a limited user can delete their account');
select public.fb_as('44444444-0000-0000-0000-0000000000fb');
select lives_ok($$select public.delete_my_account()$$, 'standing_ends_on_time: a banned user''s account can be deleted');
reset role;
select is((select count(*) from public.profiles where id in ('22222222-0000-0000-0000-0000000000fb', '44444444-0000-0000-0000-0000000000fb')),
  0::bigint, 'standing_ends_on_time: both are gone');

-- ---------------------------------------------------------------- profile_removal

set local role authenticated;
select public.fb_as(public.fb_r(22));
select public.report_content('profile', 'fb_wes', 'harassment', null);
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is(public.mod_case('profile:55555555-0000-0000-0000-0000000000fb') -> 'snapshot' ->> 'bio', 'FB Wes bio',
  'profile_removal: the snapshot has the bio');
select ok(public.mod_act('profile:55555555-0000-0000-0000-0000000000fb', true, 'warn', 'harassment') is not null,
  'profile_removal: S removes the profile and warns');
reset role;
select is((select row(username::text, display_name, bio) from public.profiles where id = '55555555-0000-0000-0000-0000000000fb'),
  row(null::text, null::text, null::text), 'profile_removal: name, bio and username are cleared');
select is((select count(*) from public.reserved_usernames where name = 'fb_wes'), 1::bigint, 'profile_removal: the old username is reserved');

set local role authenticated;
select public.fb_as(public.fb_r(25));
select throws_ok($$select public.claim_username('fb_wes')$$, 'P0001', 'username_reserved',
  'profile_removal: nobody can claim the old username');
select public.fb_as('55555555-0000-0000-0000-0000000000fb');
select is((select message from public.my_notices()),
  'Your profile name and bio was removed because it broke the community guidelines (harassment). If you think we got this wrong, email support@screenbuff.app. Please keep it friendly. Another break may limit your account.',
  'profile_removal: the notice, with the warning');
select throws_ok($$select public.mod_undo(1)$$, '42501', null, 'profile_removal: W can''t undo it');

select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select lives_ok($$select public.mod_undo(m.id) from public.mod_recent(50) m where m.action = 'remove' and m.target_kind = 'profile'$$,
  'profile_removal: S undoes the removal');
select throws_ok($$select public.mod_undo(m.id) from public.mod_recent(50) m where m.action = 'remove' and m.target_kind = 'profile'$$,
  'P0001', 'already_undone', 'profile_removal: undoing twice is refused');
reset role;
select is((select row(username::text, display_name, bio) from public.profiles where id = '55555555-0000-0000-0000-0000000000fb'),
  row('fb_wes'::text, 'Wes West'::text, 'FB Wes bio'::text), 'profile_removal: undo puts them back');
select is((select count(*) from public.reserved_usernames where name = 'fb_wes'), 0::bigint, 'profile_removal: the username is free again');

-- ---------------------------------------------------------------- moderation_staff_only

set local role authenticated;
select public.fb_as('cccccccc-0000-0000-0000-0000000000fb');
select is(public.is_staff(), false, 'moderation_staff_only: F isn''t staff');
select throws_ok($$select * from public.mod_queue()$$, '42501', null, 'moderation_staff_only: mod_queue');
select throws_ok($$select public.mod_case('comment:1')$$, '42501', null, 'moderation_staff_only: mod_case');
select throws_ok($$select public.mod_act('profile:dddddddd-0000-0000-0000-0000000000fb', true, 'ban', 'x')$$, '42501', null,
  'moderation_staff_only: mod_act');
select throws_ok($$select public.mod_dismiss('profile:dddddddd-0000-0000-0000-0000000000fb')$$, '42501', null,
  'moderation_staff_only: mod_dismiss');
select throws_ok($$select * from public.mod_recent()$$, '42501', null, 'moderation_staff_only: mod_recent');
select throws_ok($$select public.mod_undo(1)$$, '42501', null, 'moderation_staff_only: mod_undo');
select throws_ok($$select public.mod_open_count()$$, '42501', null, 'moderation_staff_only: mod_open_count');
select throws_ok($$select public.account_standing(auth.uid())$$, '42501', null, 'moderation_staff_only: account_standing is internal');
select is((select count(*) from public.staff), 0::bigint, 'moderation_staff_only: staff reads as empty');
select is((select count(*) from public.reports), 0::bigint, 'moderation_staff_only: not even your own report');
select is((select count(*) from public.moderation_actions), 0::bigint, 'moderation_staff_only: no actions');
select throws_ok($$insert into public.staff (user_id) values (auth.uid())$$, '42501', null,
  'moderation_staff_only: nobody can make themself staff');
select throws_ok($$update public.reports set status = 'dismissed'$$, '42501', null,
  'moderation_staff_only: reports can''t be changed');
select throws_ok($$select * from public.account_standings$$, '42501', null,
  'standing_unreadable: authenticated can''t read account_standings');
select throws_ok($$delete from public.account_standings where user_id = auth.uid()$$, '42501', null,
  'standing_unreadable: nobody can change their own standing');
select throws_ok($$select * from public.log_review_removals$$, '42501', null,
  'standing_unreadable: authenticated can''t read which reviews were removed');
select public.fb_as('aaaaaaaa-0000-0000-0000-0000000000fb');
select is(public.is_staff(), true, 'moderation_staff_only: S is staff');
reset role;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select * from public.mod_queue()$$, '42501', null, 'moderation_staff_only: anon can''t call mod_queue');
select throws_ok($$select public.report_content('profile', 'fb_amy', 'spam', null)$$, '42501', null,
  'report_content needs sign-in');
select throws_ok($$select * from public.account_standings$$, '42501', null, 'standing_unreadable: anon can''t read account_standings');
select throws_ok($$select * from public.log_review_removals$$, '42501', null, 'standing_unreadable: anon can''t read review removals');
select throws_ok($$select * from public.my_standing()$$, '42501', null, 'standing_unreadable: anon has no my_standing');
reset role;

-- No moderation state on any readable table.
select hasnt_column('public', 'profiles', 'limited_until', 'standing_unreadable: profiles has no limited_until');
select hasnt_column('public', 'profiles', 'suspended_until', 'standing_unreadable: profiles has no suspended_until');
select hasnt_column('public', 'logs', 'review_removed_at', 'standing_unreadable: logs has no removal marker');
select is(has_table_privilege('anon', 'public.account_standings', 'select'), false, 'standing_unreadable: no anon grant');
select is(has_table_privilege('authenticated', 'public.account_standings', 'select'), false, 'standing_unreadable: no authenticated grant');
select is(has_table_privilege('anon', 'public.log_review_removals', 'select'), false, 'standing_unreadable: no anon grant on removals');
select is(has_table_privilege('authenticated', 'public.log_review_removals', 'select'), false,
  'standing_unreadable: no authenticated grant on removals');

select * from finish();
rollback;
