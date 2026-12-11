begin;
select plan(118);

-- Users (all public): A, B and C for blocks (A blocks B, C is a bystander); M and N for mutes;
-- O (owner), P, Q for who-can-comment and hidden comments; V and W for muted words.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003, show "Harbor Lights" (tmdb 900000002).
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_c@example.test', '{}', '{}', now(), now()),
  ('11111111-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_m@example.test', '{}', '{}', now(), now()),
  ('22222222-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_n@example.test', '{}', '{}', now(), now()),
  ('33333333-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_o@example.test', '{}', '{}', now(), now()),
  ('44444444-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_p@example.test', '{}', '{}', now(), now()),
  ('55555555-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_q@example.test', '{}', '{}', now(), now()),
  ('66666666-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_v@example.test', '{}', '{}', now(), now()),
  ('77777777-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa_w@example.test', '{}', '{}', now(), now());
update public.profiles set username = 'fa_alice' where id = 'aaaaaaaa-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_bob'   where id = 'bbbbbbbb-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_carol' where id = 'cccccccc-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_mia'   where id = '11111111-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_nina'  where id = '22222222-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_olga'  where id = '33333333-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_paul'  where id = '44444444-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_quinn' where id = '55555555-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_vera'  where id = '66666666-0000-0000-0000-0000000000fa';
update public.profiles set username = 'fa_walt'  where id = '77777777-0000-0000-0000-0000000000fa';

-- Reviews on the movie 900000001 (A, B, C, N, O), and on 900000003 (M).
insert into public.logs (user_id, title_id, kind, review)
select u.id, t.id, 'movie', u.txt
from public.titles t,
  (values
    ('aaaaaaaa-0000-0000-0000-0000000000fa'::uuid, 'FA Alice review'),
    ('bbbbbbbb-0000-0000-0000-0000000000fa', 'FA Bob review'),
    ('cccccccc-0000-0000-0000-0000000000fa', 'FA Carol review'),
    ('22222222-0000-0000-0000-0000000000fa', 'FA Nina review'),
    ('33333333-0000-0000-0000-0000000000fa', 'FA Olga review')) as u (id, txt)
where t.tmdb_id = 900000001 and t.media_type = 'movie';
insert into public.logs (user_id, title_id, kind, review)
select '11111111-0000-0000-0000-0000000000fa', id, 'movie', 'FA Mia review'
from public.titles where tmdb_id = 900000003 and media_type = 'movie';

-- A's other things: a show log with a Top 5 pick, a favorite, a watchlist entry, a list with an entry.
insert into public.logs (user_id, title_id, kind)
select 'aaaaaaaa-0000-0000-0000-0000000000fa', id, 'show'
from public.titles where tmdb_id = 900000002 and media_type = 'tv';
insert into public.top5_picks (log_id, rank, episode_id)
select l.id, 1, e.id
from public.logs l
join public.episodes e on e.title_id = l.title_id and e.season_number = 1 and e.episode_number = 1
where l.user_id = 'aaaaaaaa-0000-0000-0000-0000000000fa' and l.kind = 'show';
insert into public.favorites (user_id, media_type, position, title_id)
select 'aaaaaaaa-0000-0000-0000-0000000000fa', 'movie', 1, id
from public.titles where tmdb_id = 900000003 and media_type = 'movie';
insert into public.watchlist (user_id, title_id)
select 'aaaaaaaa-0000-0000-0000-0000000000fa', id from public.titles where tmdb_id = 900000003 and media_type = 'movie';

insert into public.lists (owner_id, name, is_collaborative) values
  ('aaaaaaaa-0000-0000-0000-0000000000fa', 'FA Alice list', false),
  ('bbbbbbbb-0000-0000-0000-0000000000fa', 'FA Bob list', true),
  ('cccccccc-0000-0000-0000-0000000000fa', 'FA Carol list', false),
  ('33333333-0000-0000-0000-0000000000fa', 'FA Olga list', false);
insert into public.list_entries (list_id, title_id, position, added_by)
select li.id, t.id, 1, li.owner_id
from public.lists li, public.titles t
where li.name = 'FA Alice list' and t.tmdb_id = 900000001 and t.media_type = 'movie';

-- Ids of things, filled in as they're made.
create temp table fa (k text primary key, id bigint);
grant select, insert on fa to authenticated, anon;
insert into fa
select 'a_rev', id from public.logs where review = 'FA Alice review'
union all select 'b_rev', id from public.logs where review = 'FA Bob review'
union all select 'c_rev', id from public.logs where review = 'FA Carol review'
union all select 'n_rev', id from public.logs where review = 'FA Nina review'
union all select 'm_rev', id from public.logs where review = 'FA Mia review'
union all select 'o_rev', id from public.logs where review = 'FA Olga review'
union all select 'a_list', id from public.lists where name = 'FA Alice list'
union all select 'b_list', id from public.lists where name = 'FA Bob list'
union all select 'o_list', id from public.lists where name = 'FA Olga list'
union all select 'title1', id from public.titles where tmdb_id = 900000001 and media_type = 'movie';

-- A and B follow each other and B liked A's review, so there is something to clean up on a block.
insert into public.follows (follower_id, followee_id, status, accepted_at) values
  ('aaaaaaaa-0000-0000-0000-0000000000fa', 'bbbbbbbb-0000-0000-0000-0000000000fa', 'accepted', now()),
  ('bbbbbbbb-0000-0000-0000-0000000000fa', 'aaaaaaaa-0000-0000-0000-0000000000fa', 'accepted', now());
insert into public.review_likes (user_id, log_id)
select 'bbbbbbbb-0000-0000-0000-0000000000fa', id from fa where k = 'a_rev';
-- B's old comment on A's review.
insert into public.comments (author_id, log_id, body)
select 'bbbbbbbb-0000-0000-0000-0000000000fa', id, 'FA old Bob comment' from fa where k = 'a_rev';
insert into public.list_collaborators (list_id, user_id, status) select id, 'bbbbbbbb-0000-0000-0000-0000000000fa', 'accepted' from fa where k = 'a_list';
insert into fa select 'old_bob', id from public.comments where body = 'FA old Bob comment';

-- Notification counter (runs as the caller, so call it as the test owner).
create function public.fa_n(p_recipient uuid, p_kind text) returns bigint
language sql stable
as $$ select count(*) from public.notifications n where n.recipient_id = p_recipient and n.kind = p_kind $$;

-- ---------------------------------------------------------------- before the block

select is(public.fa_n('aaaaaaaa-0000-0000-0000-0000000000fa', 'review_like'), 1::bigint, 'setup: B''s like notified A');

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.comments where body = 'FA old Bob comment'), 1::bigint,
  'blocked_comments_hidden_and_restored: a third person sees it before the block');
reset role;

-- Control: before the block an @mention of A reaches A.
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$select public.post_comment((select id from fa where k = 'c_rev'), null, '@fa_alice hello')$$,
  'setup: B mentions A on C''s review');
reset role;
select is(public.fa_n('aaaaaaaa-0000-0000-0000-0000000000fa', 'mention'), 1::bigint, 'setup: the mention reached A');

-- ---------------------------------------------------------------- block_closes_every_path

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.block_user('fa_bob')$$, '42501', null, 'block_user needs sign-in');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000fa","role":"authenticated"}';
select throws_ok($$select public.block_user('fa_alice')$$, 'P0001', 'cannot_block_self', 'cannot_block_self');
select throws_ok($$select public.block_user('fa_nobody')$$, 'P0001', 'user_not_found', 'block_user: user_not_found');
select throws_ok($$select public.mute_user('fa_alice')$$, 'P0001', 'cannot_mute_self', 'cannot_mute_self');
select throws_ok($$select public.mute_user('fa_nobody')$$, 'P0001', 'user_not_found', 'mute_user: user_not_found');
select throws_ok($$select public.is_blocked_between(auth.uid(), 'bbbbbbbb-0000-0000-0000-0000000000fa')$$, '42501', null,
  'is_blocked_between: internal only');
select lives_ok($$select public.block_user('fa_bob')$$, 'A blocks B');
select lives_ok($$select public.block_user('FA_BOB')$$, 'blocking again changes nothing');
select results_eq($$select username from public.my_blocks()$$, $$values ('fa_bob'::text)$$, 'my_blocks lists B');
select is(public.profile_relationship('fa_alice'), 'self', 'profile_relationship_states: self');
select is(public.profile_relationship('fa_bob'), 'blocked_by_me', 'profile_relationship_states: blocked_by_me');
select is(public.profile_relationship('fa_carol'), 'ok', 'profile_relationship_states: ok');
-- A toward B: nothing of B's is reachable either.
select is((select count(*) from public.logs where user_id = 'bbbbbbbb-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: A can''t see B''s logs');
select is((select count(*) from public.lists where owner_id = 'bbbbbbbb-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: A can''t see B''s lists');
select throws_ok($$select public.follow_user('fa_bob')$$, 'P0001', 'user_not_found', 'block_closes_every_path: A can''t follow B');
select throws_ok($$select public.post_comment((select id from fa where k = 'b_rev'), null, 'hi')$$, '42501', null,
  'block_closes_every_path: A can''t comment on B''s review');
select throws_ok($$select public.post_comment(null, (select id from fa where k = 'b_list'), 'hi')$$, '42501', null,
  'block_closes_every_path: A can''t comment on B''s list');
select throws_ok($$insert into public.review_likes (user_id, log_id) select auth.uid(), id from fa where k = 'b_rev'$$,
  '42501', 'insufficient_privilege', 'block_closes_every_path: A can''t like B''s review');
select is((select count(*) from public.title_reviews((select id from fa where k = 'title1')) where user_id = 'bbbbbbbb-0000-0000-0000-0000000000fa'),
  0::bigint, 'block_closes_every_path: title_reviews leaves B out for A');
select is((select count(*) from public.search_people_lists('fa_bob') where username = 'fa_bob'), 0::bigint,
  'block_closes_every_path: search leaves B out for A');
select is((select count(*) from public.search_people_lists('FA Bob list') where list_name = 'FA Bob list'), 0::bigint,
  'block_closes_every_path: search leaves B''s lists out for A');
select is((select count(*) from public.feed() where actor_id = 'bbbbbbbb-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: feed leaves B out for A');
reset role;

-- The block removed the follows both ways and the notifications between them.
select is((select count(*) from public.follows
           where follower_id in ('aaaaaaaa-0000-0000-0000-0000000000fa', 'bbbbbbbb-0000-0000-0000-0000000000fa')
             and followee_id in ('aaaaaaaa-0000-0000-0000-0000000000fa', 'bbbbbbbb-0000-0000-0000-0000000000fa')),
  0::bigint, 'block_closes_every_path: follows between them are gone');
select is((select count(*) from public.list_collaborators where list_id = (select id from fa where k = 'a_list')), 0::bigint, 'block_closes_every_path: a shared list collaboration ends');
select is((select count(*) from public.notifications
           where recipient_id in ('aaaaaaaa-0000-0000-0000-0000000000fa', 'bbbbbbbb-0000-0000-0000-0000000000fa')
             and actor_id in ('aaaaaaaa-0000-0000-0000-0000000000fa', 'bbbbbbbb-0000-0000-0000-0000000000fa')),
  0::bigint, 'block_closes_every_path: notifications between them are gone');

-- As B.
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is(public.profile_relationship('fa_alice'), 'unavailable', 'profile_relationship_states: they blocked me');
select is(public.profile_relationship('fa_nobody_here'), 'unavailable', 'profile_relationship_states: no such user');
select is(public.profile_relationship(null), 'unavailable', 'profile_relationship_states: null name');
select is((select count(*) from public.blocks), 0::bigint, 'blocks: the blocked person can''t see the block');
select is((select count(*) from public.logs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: B can''t see A''s logs (review, show log, Top 5 owner)');
select is((select count(*) from public.lists where owner_id = 'aaaaaaaa-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: B can''t see A''s lists');
select is((select count(*) from public.list_entries where list_id = (select id from fa where k = 'a_list')), 0::bigint,
  'block_closes_every_path: B can''t see A''s list entries');
select is((select count(*) from public.top5_picks), 0::bigint, 'block_closes_every_path: B can''t see A''s Top 5 picks');
select is((select count(*) from public.favorites where user_id = 'aaaaaaaa-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: B can''t see A''s favorites');
select is((select count(*) from public.watchlist where user_id = 'aaaaaaaa-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: B can''t see A''s watchlist');
select is((select count(*) from public.comments where log_id = (select id from fa where k = 'a_rev')
                                                 and author_id <> auth.uid()), 0::bigint,
  'block_closes_every_path: B can''t see others'' comments on A''s review');
select throws_ok($$select public.follow_user('fa_alice')$$, 'P0001', 'user_not_found', 'block_closes_every_path: B can''t follow A');
select throws_ok($$select public.post_comment((select id from fa where k = 'a_rev'), null, 'hi')$$, '42501', null,
  'block_closes_every_path: B can''t comment on A''s review');
select throws_ok($$select public.post_comment(null, (select id from fa where k = 'a_list'), 'hi')$$, '42501', null,
  'block_closes_every_path: B can''t comment on A''s list');
select throws_ok($$insert into public.review_likes (user_id, log_id) select auth.uid(), id from fa where k = 'a_rev'$$,
  '42501', 'insufficient_privilege', 'block_closes_every_path: B can''t like A''s review');
select throws_ok($$select public.invite_collaborator((select id from fa where k = 'b_list'), 'fa_alice')$$, 'P0001', 'not_a_friend',
  'block_closes_every_path: B can''t invite A to a list');
select is((select count(*) from public.title_reviews((select id from fa where k = 'title1')) where user_id = 'aaaaaaaa-0000-0000-0000-0000000000fa'),
  0::bigint, 'block_closes_every_path: title_reviews leaves A out for B');
select is((select count(*) from public.search_people_lists('fa_alice') where username = 'fa_alice'), 0::bigint,
  'block_closes_every_path: search leaves A out for B');
select is((select count(*) from public.feed() where actor_id = 'aaaaaaaa-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: feed leaves A out for B');
-- An @mention of A in a comment on a third person's review still posts, but never reaches A.
select lives_ok($$select public.post_comment((select id from fa where k = 'c_rev'), null, '@fa_alice again')$$,
  'block_closes_every_path: B can still comment elsewhere');
reset role;
select is(public.fa_n('aaaaaaaa-0000-0000-0000-0000000000fa', 'mention'), 0::bigint,
  'block_closes_every_path: an @mention of A doesn''t reach A');
select is((select count(*) from public.notifications where recipient_id = 'aaaaaaaa-0000-0000-0000-0000000000fa'), 0::bigint,
  'block_closes_every_path: nothing from B reaches A');

-- ---------------------------------------------------------------- blocked_comments_hidden_and_restored

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.comments where body = 'FA old Bob comment'), 0::bigint,
  'blocked_comments_hidden_and_restored: a third person no longer sees B''s old comment');
select is(public.comment_visible_to_me((select id from fa where k = 'old_bob')), false,
  'comment_visible_to_me: a bystander learns nothing beyond what select shows (false while blocked)');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is(public.comment_visible_to_me((select id from fa where k = 'old_bob')), true,
  'comment_visible_to_me: the author still sees their own comment');
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.comment_visible_to_me((select id from fa where k = 'old_bob')), false,
  'comment_visible_to_me: anon gets false while blocked, same as select');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.search_people_lists('fa_bob') where username = 'fa_bob'), 1::bigint,
  'a bystander still finds B in search');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.comments where body = 'FA old Bob comment'), 0::bigint,
  'blocked_comments_hidden_and_restored: A doesn''t see it either');
reset role;

-- Unblocking brings back visibility only.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$select public.unblock_user('fa_bob')$$, 'A unblocks B');
select lives_ok($$select public.unblock_user('fa_bob')$$, 'unblocking twice is fine');
select throws_ok($$select public.unblock_user('fa_nobody')$$, 'P0001', 'user_not_found', 'unblock_user: user_not_found');
select is((select count(*) from public.my_blocks()), 0::bigint, 'my_blocks is empty again');
select is((select count(*) from public.logs where user_id = 'bbbbbbbb-0000-0000-0000-0000000000fa'), 1::bigint,
  'unblock: A sees B''s logs again');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.comments where body = 'FA old Bob comment'), 1::bigint,
  'blocked_comments_hidden_and_restored: visible again after unblock');
select is(public.comment_visible_to_me((select id from fa where k = 'old_bob')), true, 'comment_visible_to_me: true again after unblock');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is(public.profile_relationship('fa_alice'), 'ok', 'unblock: B can reach A again');
reset role;
select is((select count(*) from public.follows
           where follower_id in ('aaaaaaaa-0000-0000-0000-0000000000fa', 'bbbbbbbb-0000-0000-0000-0000000000fa')
             and followee_id in ('aaaaaaaa-0000-0000-0000-0000000000fa', 'bbbbbbbb-0000-0000-0000-0000000000fa')),
  0::bigint, 'unblock: follows don''t come back');

-- ---------------------------------------------------------------- mute_filters_but_not_visibility

-- M follows N. N has a review of 900000001 and comments on M's review.
insert into public.follows (follower_id, followee_id, status, accepted_at)
values ('11111111-0000-0000-0000-0000000000fa', '22222222-0000-0000-0000-0000000000fa', 'accepted', now());
insert into public.comments (author_id, log_id, body)
select '22222222-0000-0000-0000-0000000000fa', id, 'FA Nina comment' from fa where k = 'm_rev';

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.feed() where actor_id = '22222222-0000-0000-0000-0000000000fa'), 1::bigint,
  'mute: before muting, N is in M''s feed');
select is((select count(*) from public.title_reviews((select id from fa where k = 'title1'))
           where user_id = '22222222-0000-0000-0000-0000000000fa'), 1::bigint, 'mute: before muting, N is on the title page');
select is((select count(*) from public.comments where body = 'FA Nina comment'), 1::bigint, 'mute: before muting, N''s comment shows');
select lives_ok($$select public.mute_user('fa_nina')$$, 'M mutes N');
select lives_ok($$select public.mute_user('fa_nina')$$, 'muting twice is fine');
select results_eq($$select username from public.my_mutes()$$, $$values ('fa_nina'::text)$$, 'my_mutes lists N');
select is((select count(*) from public.feed() where actor_id = '22222222-0000-0000-0000-0000000000fa'), 0::bigint,
  'mute_filters_but_not_visibility: N leaves M''s feed');
select is((select count(*) from public.title_reviews((select id from fa where k = 'title1'))
           where user_id = '22222222-0000-0000-0000-0000000000fa'), 0::bigint,
  'mute_filters_but_not_visibility: N leaves M''s title_reviews');
select is((select count(*) from public.comments where body = 'FA Nina comment'), 0::bigint,
  'mute_filters_but_not_visibility: N''s comment leaves M''s view');
select is((select count(*) from public.logs where user_id = '22222222-0000-0000-0000-0000000000fa'), 1::bigint,
  'mute_filters_but_not_visibility: M can still select N''s logs');
select is(public.profile_relationship('fa_nina'), 'ok', 'mute_filters_but_not_visibility: N''s profile still opens');
set local request.jwt.claims = '{"sub":"22222222-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.logs where user_id = '11111111-0000-0000-0000-0000000000fa'), 1::bigint,
  'mute_filters_but_not_visibility: N still sees M''s logs');
select is((select count(*) from public.mutes), 0::bigint, 'mute: the muted person can''t see the mute');
-- N likes M's review: no notification for M. A different person's like still notifies (control).
select lives_ok($$insert into public.review_likes (user_id, log_id) select auth.uid(), id from fa where k = 'm_rev'$$,
  'mute: N can still like M''s review');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$insert into public.review_likes (user_id, log_id) select auth.uid(), id from fa where k = 'm_rev'$$,
  'mute: C likes M''s review');
set local request.jwt.claims = '{"sub":"11111111-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$select public.unmute_user('fa_nina')$$, 'M unmutes N');
select is((select count(*) from public.feed() where actor_id = '22222222-0000-0000-0000-0000000000fa'), 1::bigint,
  'unmute: N is back in M''s feed');
reset role;
select is((select count(*) from public.notifications where recipient_id = '11111111-0000-0000-0000-0000000000fa'
                                                       and kind = 'review_like'
                                                       and actor_id = '22222222-0000-0000-0000-0000000000fa'),
  0::bigint, 'mute_filters_but_not_visibility: N''s like didn''t notify M');
select is((select count(*) from public.notifications where recipient_id = '11111111-0000-0000-0000-0000000000fa'
                                                       and kind = 'review_like'
                                                       and actor_id = 'cccccccc-0000-0000-0000-0000000000fa'),
  1::bigint, 'mute: other people''s likes still notify M');

-- ---------------------------------------------------------------- muted_words_limits

set local role authenticated;
set local request.jwt.claims = '{"sub":"66666666-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$select public.add_muted_word('Spoiler')$$, 'add_muted_word');
select lives_ok($$select public.add_muted_word('SPOILER')$$, 'muted_words_limits: same word, other case');
select lives_ok($$select public.add_muted_word('  spoiler  ')$$, 'muted_words_limits: same word, padded');
select is((select count(*) from public.muted_words), 1::bigint, 'muted_words_limits: stored once');
select throws_ok($$select public.add_muted_word('')$$, '23514', null, 'muted_words_limits: empty is refused');
select throws_ok($$select public.add_muted_word(repeat('x', 51))$$, '23514', null, 'muted_words_limits: 51 characters is refused');
select lives_ok($$select public.add_muted_word(repeat('x', 50))$$, 'muted_words_limits: 50 characters is fine');
select lives_ok($$select public.remove_muted_word('SPOILER')$$, 'remove_muted_word (any case)');
select is((select count(*) from public.muted_words), 1::bigint, 'muted_words_limits: removed');
set local request.jwt.claims = '{"sub":"77777777-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.muted_words), 0::bigint, 'muted_words_limits: another user can''t read your words');
select lives_ok($$select public.add_muted_word('word' || n) from generate_series(1, 100) n$$, 'muted_words_limits: 100 words');
select throws_ok($$select public.add_muted_word('one too many')$$, 'P0001', 'too_many_muted_words',
  'muted_words_limits: the 101st word is refused');
select lives_ok($$select public.add_muted_word('WORD7')$$, 'muted_words_limits: an existing word at the limit is fine');
reset role;

-- ---------------------------------------------------------------- comments_limited_to_following

-- O only lets people they follow comment; O follows Q.
insert into public.follows (follower_id, followee_id, status, accepted_at)
values ('33333333-0000-0000-0000-0000000000fa', '55555555-0000-0000-0000-0000000000fa', 'accepted', now());

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$update public.profiles set comment_permission = 'following' where id = auth.uid()$$,
  'comments_limited_to_following: O can set it');
select throws_ok($$update public.profiles set comment_permission = 'nobody' where id = auth.uid()$$, '23514', null,
  'comments_limited_to_following: only the two choices');
select lives_ok($$select public.post_comment((select id from fa where k = 'o_rev'), null, 'my own')$$,
  'comments_limited_to_following: O can comment on their own review');
set local request.jwt.claims = '{"sub":"44444444-0000-0000-0000-0000000000fa","role":"authenticated"}';
select throws_ok($$select public.post_comment((select id from fa where k = 'o_rev'), null, 'hi')$$, 'P0001', 'comments_limited',
  'comments_limited_to_following: P (not followed) can''t comment on the review');
select throws_ok($$select public.post_comment(null, (select id from fa where k = 'o_list'), 'hi')$$, 'P0001', 'comments_limited',
  'comments_limited_to_following: P can''t comment on the list');
set local request.jwt.claims = '{"sub":"55555555-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$insert into fa select 'q_comment', public.post_comment((select id from fa where k = 'o_rev'), null, 'Quinn here')$$,
  'comments_limited_to_following: Q (followed) can comment');
select lives_ok($$select public.post_comment(null, (select id from fa where k = 'o_list'), 'Quinn on list')$$,
  'comments_limited_to_following: Q can comment on the list');
reset role;

-- ---------------------------------------------------------------- hide_comment_owner_only

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$select public.hide_comment((select id from fa where k = 'q_comment'), true)$$, 'hide_comment_owner_only: owner hides');
select is((select count(*) from public.comments where body = 'Quinn here'), 1::bigint, 'hide_comment_owner_only: the owner still sees it');
set local request.jwt.claims = '{"sub":"44444444-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.comments where body = 'Quinn here'), 0::bigint, 'hide_comment_owner_only: a third person no longer sees it');
select throws_ok($$select public.hide_comment((select id from fa where k = 'q_comment'), false)$$, '42501', null,
  'hide_comment_owner_only: a third person can''t unhide');
set local request.jwt.claims = '{"sub":"55555555-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.comments where body = 'Quinn here'), 1::bigint, 'hide_comment_owner_only: the author still sees it');
select throws_ok($$select public.hide_comment((select id from fa where k = 'q_comment'), true)$$, '42501', null,
  'hide_comment_owner_only: the author isn''t the owner');
select throws_ok($$select public.hide_comment(-1, true)$$, '42501', null, 'hide_comment_owner_only: missing comment');
set local request.jwt.claims = '{"sub":"33333333-0000-0000-0000-0000000000fa","role":"authenticated"}';
select lives_ok($$select public.hide_comment((select id from fa where k = 'q_comment'), false)$$, 'hide_comment_owner_only: owner unhides');
set local request.jwt.claims = '{"sub":"44444444-0000-0000-0000-0000000000fa","role":"authenticated"}';
select is((select count(*) from public.comments where body = 'Quinn here'), 1::bigint, 'hide_comment_owner_only: visible again');
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.hide_comment(1, true)$$, '42501', null, 'hide_comment needs sign-in');
reset role;

-- ---------------------------------------------------------------- avatar_url_locked

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000fa","role":"authenticated"}';
select throws_ok($$update public.profiles set avatar_url = 'https://example.test/a.png' where id = auth.uid()$$, '42501', null,
  'avatar_url_locked: a signed-in person can''t set one');
select lives_ok($$update public.profiles set display_name = 'Alice' where id = auth.uid()$$, 'avatar_url_locked: other columns still update');
reset role;
select throws_ok($$update public.profiles set avatar_url = 'https://example.test/a.png' where username = 'fa_alice'$$, '23514', null,
  'avatar_url_locked: not even the database owner can store one');

select * from finish();
rollback;
