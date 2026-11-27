begin;
select plan(102);

-- Users: A, B and D are public, C is private. B becomes A's friend (mutual follows) and collaborator.
-- A follows C (approved), E follows C (pending), D is a stranger until the leave_list section.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003, show "Harbor Lights" (tmdb 900000002).
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f4a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f4b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f4c@example.test', '{}', '{}', now(), now()),
  ('dddddddd-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f4d@example.test', '{}', '{}', now(), now()),
  ('eeeeeeee-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f4e@example.test', '{}', '{}', now(), now());
update public.profiles set username = 'f4_alice' where id = 'aaaaaaaa-0000-0000-0000-0000000000f4';
update public.profiles set username = 'f4_bob'   where id = 'bbbbbbbb-0000-0000-0000-0000000000f4';
update public.profiles set username = 'f4_carol' where id = 'cccccccc-0000-0000-0000-0000000000f4';
update public.profiles set username = 'f4_dave'  where id = 'dddddddd-0000-0000-0000-0000000000f4';
update public.profiles set username = 'f4_erin'  where id = 'eeeeeeee-0000-0000-0000-0000000000f4';
update public.profiles set is_private = true where id = 'cccccccc-0000-0000-0000-0000000000f4';

create temp table f4_ids as
  select
    (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie') as m1,
    (select id from public.titles where tmdb_id = 900000002 and media_type = 'tv') as show,
    (select id from public.titles where tmdb_id = 900000003 and media_type = 'movie') as m3;
grant select on f4_ids to authenticated, anon;

-- List ids, filled in as the lists are created.
create temp table f4_lists (k text primary key, id bigint);
grant select, insert on f4_lists to authenticated, anon;

-- 500 stub titles for the cap test.
insert into public.titles (media_type, tmdb_id, name, slug)
select 'movie', 800000000 + n, 'F4 Stub ' || n, 'f4-stub-' || n
from generate_series(1, 500) as n;
create temp table f4_stubs as
  select id from public.titles where tmdb_id between 800000001 and 800000500;
grant select on f4_stubs to authenticated;

-- ---------------------------------------------------------------- create_and_fill_list

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
insert into f4_lists values ('l1', public.create_list('Best of the Year', 'My favourites', true, false));
select ok((select id from f4_lists where k = 'l1') is not null, 'create_and_fill_list: create_list returns an id');
select is(
  (select row(owner_id, is_ranked, is_collaborative)::text from public.lists where id = (select id from f4_lists where k = 'l1')),
  row(auth.uid(), true, false)::text,
  'create_and_fill_list: owner and flags');
select lives_ok($$select public.add_to_list((select id from f4_lists where k = 'l1'), (select m1 from f4_ids), 'Opener')$$,
  'create_and_fill_list: add #1');
select lives_ok($$select public.add_to_list((select id from f4_lists where k = 'l1'), (select show from f4_ids), null)$$,
  'create_and_fill_list: add #2');
select lives_ok($$select public.add_to_list((select id from f4_lists where k = 'l1'), (select m3 from f4_ids), null)$$,
  'create_and_fill_list: add #3');
select is(
  (select array_agg(position order by position) from public.list_entries where list_id = (select id from f4_lists where k = 'l1')),
  array[1, 2, 3], 'create_and_fill_list: positions 1, 2, 3');
select is(
  (select array_agg(title_id order by position) from public.list_entries where list_id = (select id from f4_lists where k = 'l1')),
  (select array[m1, show, m3] from f4_ids), 'create_and_fill_list: appended in order');
select is(
  (select count(*) from public.list_entries where list_id = (select id from f4_lists where k = 'l1') and added_by = auth.uid()),
  3::bigint, 'create_and_fill_list: added_by is the owner');
select is(
  (select note from public.list_entries where list_id = (select id from f4_lists where k = 'l1') and position = 1),
  'Opener', 'create_and_fill_list: note stored');

-- ---------------------------------------------------------------- list_name_rules

select throws_ok($$select public.create_list('   ', null, false, false)$$, '23514', null, 'list_name_rules: blank name');
select throws_ok($$select public.create_list(repeat('x', 101), null, false, false)$$, '23514', null, 'list_name_rules: 101 characters');
select lives_ok($$select public.create_list(repeat('x', 100), null, false, false)$$, 'list_name_rules: 100 characters is fine');
select throws_ok($$select public.create_list('Long', repeat('d', 1001), false, false)$$, '23514', null, 'list_name_rules: description over 1,000');
select throws_ok(
  $$select public.add_to_list((select id from f4_lists where k = 'l1'), (select id from f4_stubs limit 1), repeat('n', 281))$$,
  '23514', null, 'list_note_rules: note over 280');
select throws_ok($$insert into public.lists (owner_id, name) values (auth.uid(), 'Direct')$$, '42501', null,
  'lists_no_direct_writes: insert');
select throws_ok(
  $$insert into public.list_entries (list_id, title_id, position) select (select id from f4_lists where k = 'l1'), id, 99 from f4_stubs limit 1$$,
  '42501', null, 'lists_no_direct_writes: entry insert');

-- ---------------------------------------------------------------- list_duplicate and list_full

select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'l1'), (select m1 from f4_ids), null)$$,
  'P0001', 'list_duplicate', 'list_duplicate');
insert into f4_lists values ('full', public.create_list('Five hundred', null, false, false));
do $$
begin
  perform public.add_to_list((select id from f4_lists where k = 'full'), s.id, null) from f4_stubs s;
end;
$$;
select is(
  (select row(count(*), min(position), max(position))::text from public.list_entries where list_id = (select id from f4_lists where k = 'full')),
  row(500::bigint, 1, 500)::text, 'list_full: 500 titles fit');
select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'full'), (select m1 from f4_ids), null)$$,
  'P0001', 'list_full', 'list_full: the 501st is rejected');

-- ---------------------------------------------------------------- remove_renumbers

select lives_ok($$select public.remove_from_list((select id from f4_lists where k = 'l1'), (select show from f4_ids))$$,
  'remove_renumbers: remove #2');
select is(
  (select array_agg(position order by position) from public.list_entries where list_id = (select id from f4_lists where k = 'l1')),
  array[1, 2], 'remove_renumbers: positions 1, 2');
select is(
  (select array_agg(title_id order by position) from public.list_entries where list_id = (select id from f4_lists where k = 'l1')),
  (select array[m1, m3] from f4_ids), 'remove_renumbers: order kept');
select throws_ok($$select public.remove_from_list((select id from f4_lists where k = 'l1'), (select show from f4_ids))$$,
  'P0001', 'not_in_list', 'remove_from_list: not there');

-- ---------------------------------------------------------------- reorder_list_exact

select lives_ok($$select public.reorder_list((select id from f4_lists where k = 'l1'), (select array[m3, m1] from f4_ids))$$,
  'reorder_list_exact: valid reorder');
select is(
  (select array_agg(title_id order by position) from public.list_entries where list_id = (select id from f4_lists where k = 'l1')),
  (select array[m3, m1] from f4_ids), 'reorder_list_exact: new order sticks');
select is(
  (select array_agg(position order by position) from public.list_entries where list_id = (select id from f4_lists where k = 'l1')),
  array[1, 2], 'reorder_list_exact: positions still 1, 2');
select throws_ok($$select public.reorder_list((select id from f4_lists where k = 'l1'), (select array[m3] from f4_ids))$$,
  'P0001', 'list_reorder_mismatch', 'reorder_list_exact: missing id');
select throws_ok($$select public.reorder_list((select id from f4_lists where k = 'l1'), (select array[m3, m1, show] from f4_ids))$$,
  'P0001', 'list_reorder_mismatch', 'reorder_list_exact: extra id');
select throws_ok($$select public.reorder_list((select id from f4_lists where k = 'l1'), (select array[m3, m3] from f4_ids))$$,
  'P0001', 'list_reorder_mismatch', 'reorder_list_exact: repeated id');
select throws_ok($$select public.reorder_list((select id from f4_lists where k = 'l1'), (select array[m3, null] from f4_ids))$$,
  'P0001', 'list_reorder_mismatch', 'reorder_list_exact: null id');
select throws_ok($$select public.reorder_list((select id from f4_lists where k = 'l1'), (select array[array[m3], array[m1]] from f4_ids))$$,
  'P0001', 'list_reorder_mismatch', 'reorder_list_exact: 2-D array');

-- ---------------------------------------------------------------- set_list_note, update_list, updated_at

reset role;
update public.lists set updated_at = now() - interval '1 day' where id = (select id from f4_lists where k = 'l1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select lives_ok($$select public.set_list_note((select id from f4_lists where k = 'l1'), (select m3 from f4_ids), 'Now first')$$,
  'set_list_note: owner');
select is(
  (select note from public.list_entries where list_id = (select id from f4_lists where k = 'l1') and title_id = (select m3 from f4_ids)),
  'Now first', 'set_list_note: stored');
select is((select updated_at from public.lists where id = (select id from f4_lists where k = 'l1')), now(),
  'list_writes_bump_updated_at: set_list_note');
select throws_ok($$select public.set_list_note((select id from f4_lists where k = 'l1'), (select show from f4_ids), 'x')$$,
  'P0001', 'not_in_list', 'set_list_note: not there');
select lives_ok(
  $$select public.update_list((select id from f4_lists where k = 'l1'), '  Best of 2026  ', null, false, false)$$,
  'update_list: owner');
select is(
  (select row(name, description, is_ranked)::text from public.lists where id = (select id from f4_lists where k = 'l1')),
  row('Best of 2026', null::text, false)::text, 'update_list: name trimmed, description cleared, unranked');
select throws_ok($$select public.update_list((select id from f4_lists where k = 'l1'), '', null, false, false)$$,
  '23514', null, 'update_list: blank name');

-- ---------------------------------------------------------------- only_friends_can_collaborate

insert into f4_lists values ('l2', public.create_list('Watch party', null, false, true));
select public.follow_user('f4_bob');
select throws_ok($$select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'f4_bob')$$,
  'P0001', 'not_a_friend', 'only_friends_can_collaborate: B does not follow back');
select throws_ok($$select public.invite_collaborator((select id from f4_lists where k = 'l1'), 'f4_bob')$$,
  'P0001', 'list_not_collaborative', 'only_friends_can_collaborate: list not collaborative');
select throws_ok($$select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'nobody_here')$$,
  'P0001', 'user_not_found', 'invite_collaborator: unknown user');
select throws_ok($$select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'F4_Alice')$$,
  'P0001', 'cannot_invite_self', 'invite_collaborator: self');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.follow_user('f4_alice');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select lives_ok($$select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'F4_BOB')$$,
  'only_friends_can_collaborate: invite a friend (any case)');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select is(
  (select status from public.list_collaborators where list_id = (select id from f4_lists where k = 'l2') and user_id = auth.uid()),
  'invited', 'only_friends_can_collaborate: B sees the invite');
select ok(not public.can_edit_list((select id from f4_lists where k = 'l2')), 'only_friends_can_collaborate: invited is not yet an editor');
select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'l2'), (select m1 from f4_ids), null)$$,
  '42501', null, 'only_friends_can_collaborate: invited cannot add');
select lives_ok($$select public.answer_list_invite((select id from f4_lists where k = 'l2'), true)$$,
  'only_friends_can_collaborate: accept');
select throws_ok($$select public.answer_list_invite((select id from f4_lists where k = 'l2'), true)$$,
  'P0001', 'invite_not_found', 'answer_list_invite: already answered');
select ok(public.can_edit_list((select id from f4_lists where k = 'l2')), 'only_friends_can_collaborate: can_edit_list');
select lives_ok($$select public.add_to_list((select id from f4_lists where k = 'l2'), (select m1 from f4_ids), 'Bob pick')$$,
  'only_friends_can_collaborate: collaborator adds');
select is(
  (select added_by from public.list_entries where list_id = (select id from f4_lists where k = 'l2') and title_id = (select m1 from f4_ids)),
  auth.uid(), 'only_friends_can_collaborate: added_by is the collaborator');
select lives_ok($$select public.set_list_note((select id from f4_lists where k = 'l2'), (select m1 from f4_ids), 'Edited')$$,
  'collaborator_can_edit_entries: note');
select throws_ok($$select public.update_list((select id from f4_lists where k = 'l2'), 'Mine now', null, false, true)$$,
  '42501', null, 'owner_only: collaborator cannot update_list');
select throws_ok($$select public.delete_list((select id from f4_lists where k = 'l2'))$$,
  '42501', null, 'owner_only: collaborator cannot delete_list');
select throws_ok($$select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'f4_alice')$$,
  '42501', null, 'owner_only: collaborator cannot invite');
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f4","role":"authenticated"}';
select is((select count(*) from public.list_collaborators where list_id = (select id from f4_lists where k = 'l2')), 1::bigint,
  'list_collaborators: accepted collaborator visible to anyone who sees the list');

-- ---------------------------------------------------------------- removed_collaborator_cannot_edit

-- 1. removed by the owner
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select lives_ok($$select public.remove_collaborator((select id from f4_lists where k = 'l2'), 'f4_bob')$$,
  'removed_collaborator_cannot_edit: remove_collaborator');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'l2'), (select m3 from f4_ids), null)$$,
  '42501', null, 'removed_collaborator_cannot_edit: after remove_collaborator');
-- back in
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'f4_bob');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.answer_list_invite((select id from f4_lists where k = 'l2'), true);
select ok(public.can_edit_list((select id from f4_lists where k = 'l2')), 'removed_collaborator_cannot_edit: re-invited editor');

-- 2. the owner unfollows them (no longer friends)
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.unfollow_user('f4_bob');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'l2'), (select m3 from f4_ids), null)$$,
  '42501', null, 'removed_collaborator_cannot_edit: after the owner unfollows');
select ok(not public.can_edit_list((select id from f4_lists where k = 'l2')), 'removed_collaborator_cannot_edit: can_edit_list false');
select is((select count(*) from public.list_collaborators where list_id = (select id from f4_lists where k = 'l2') and user_id = auth.uid()),
  0::bigint, 'unfriending_removes_collaborator: row gone after unfollow');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.follow_user('f4_bob');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select ok(not public.can_edit_list((select id from f4_lists where k = 'l2')), 'unfriending_removes_collaborator: re-follow does not restore rights');
select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'l2'), (select m3 from f4_ids), null)$$,
  '42501', null, 'unfriending_removes_collaborator: re-follow, add_to_list refused');
select is((select count(*) from public.list_collaborators where list_id = (select id from f4_lists where k = 'l2') and user_id = auth.uid()),
  0::bigint, 'unfriending_removes_collaborator: re-follow does not bring the invite back');

-- remove_follower ends the friendship too. An open invite is cleared the same way.
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'f4_bob');
select public.remove_follower('f4_bob');
select is((select count(*) from public.list_collaborators where list_id = (select id from f4_lists where k = 'l2')),
  0::bigint, 'unfriending_removes_collaborator: remove_follower clears the invite');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.follow_user('f4_alice');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'f4_bob');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.answer_list_invite((select id from f4_lists where k = 'l2'), true);
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.remove_follower('f4_bob');
select is((select count(*) from public.list_collaborators where list_id = (select id from f4_lists where k = 'l2')),
  0::bigint, 'unfriending_removes_collaborator: remove_follower clears an accepted collaborator');
-- Friends and collaborators again for the rest of the file.
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.follow_user('f4_alice');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'f4_bob');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.answer_list_invite((select id from f4_lists where k = 'l2'), true);
select ok(public.can_edit_list((select id from f4_lists where k = 'l2')), 'removed_collaborator_cannot_edit: re-invited after re-friending');

-- 3. the list stops being collaborative
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.update_list((select id from f4_lists where k = 'l2'), 'Watch party', null, false, false);
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'l2'), (select m3 from f4_ids), null)$$,
  '42501', null, 'removed_collaborator_cannot_edit: after is_collaborative is set false');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.update_list((select id from f4_lists where k = 'l2'), 'Watch party', null, false, true);

-- ---------------------------------------------------------------- leave_list and declining

-- D and A become friends; D declines one invite, accepts the next, then leaves.
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.follow_user('f4_alice');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.follow_user('f4_dave');
select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'f4_dave');
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f4","role":"authenticated"}';
select lives_ok($$select public.answer_list_invite((select id from f4_lists where k = 'l2'), false)$$, 'answer_list_invite: decline');
select is((select count(*) from public.list_collaborators where list_id = (select id from f4_lists where k = 'l2') and user_id = auth.uid()),
  0::bigint, 'answer_list_invite: declined invite is gone');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.invite_collaborator((select id from f4_lists where k = 'l2'), 'f4_dave');
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.answer_list_invite((select id from f4_lists where k = 'l2'), true);
select ok(public.can_edit_list((select id from f4_lists where k = 'l2')), 'leave_list: editor before leaving');
select lives_ok($$select public.leave_list((select id from f4_lists where k = 'l2'))$$, 'leave_list: leave');
select ok(not public.can_edit_list((select id from f4_lists where k = 'l2')), 'leave_list: no longer an editor');
-- Unfriend again so D is a stranger to A's lists below.
select public.unfollow_user('f4_alice');

-- ---------------------------------------------------------------- stranger_cannot_edit

select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'l1'), (select show from f4_ids), null)$$,
  '42501', null, 'stranger_cannot_edit: add_to_list');
select throws_ok($$select public.remove_from_list((select id from f4_lists where k = 'l1'), (select m1 from f4_ids))$$,
  '42501', null, 'stranger_cannot_edit: remove_from_list');
select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'l1'), (select m1 from f4_ids), null)$$,
  '42501', null, 'stranger_cannot_edit: add of a title already there is 42501, not list_duplicate');
select throws_ok($$select public.remove_from_list((select id from f4_lists where k = 'l1'), (select show from f4_ids))$$,
  '42501', null, 'stranger_cannot_edit: remove of a title not there is 42501, not not_in_list');
select throws_ok($$select public.set_list_note((select id from f4_lists where k = 'l1'), (select m1 from f4_ids), 'x')$$,
  '42501', null, 'stranger_cannot_edit: set_list_note');
select throws_ok($$select public.reorder_list((select id from f4_lists where k = 'l1'), (select array[m1, m3] from f4_ids))$$,
  '42501', null, 'stranger_cannot_edit: reorder_list');
select throws_ok($$select public.update_list((select id from f4_lists where k = 'l1'), 'Hacked', null, false, false)$$,
  '42501', null, 'stranger_cannot_edit: update_list');
select throws_ok($$select public.delete_list((select id from f4_lists where k = 'l1'))$$,
  '42501', null, 'stranger_cannot_edit: delete_list');
select throws_ok($$select public.remove_collaborator((select id from f4_lists where k = 'l2'), 'f4_bob')$$,
  '42501', null, 'stranger_cannot_edit: remove_collaborator');
select throws_ok($$select public.add_to_list(-1, (select m1 from f4_ids), null)$$,
  '42501', null, 'stranger_cannot_edit: missing list looks the same');
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.create_list('Anon', null, false, false)$$, '42501', null, 'list_rpcs_need_sign_in');
reset role;

-- ---------------------------------------------------------------- private_lists_hidden

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f4","role":"authenticated"}';
insert into f4_lists values ('lc', public.create_list('Carol secret', null, false, false));
select public.add_to_list((select id from f4_lists where k = 'lc'), (select m1 from f4_ids), null);
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.follow_user('f4_carol');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.follow_user('f4_carol');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f4","role":"authenticated"}';
select public.answer_follow_request('f4_alice', true);
select is((select count(*) from public.lists where id = (select id from f4_lists where k = 'lc')), 1::bigint,
  'private_lists_hidden: owner sees the list');
select is((select count(*) from public.list_entries where list_id = (select id from f4_lists where k = 'lc')), 1::bigint,
  'private_lists_hidden: owner sees the entries');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select is((select count(*) from public.lists where id = (select id from f4_lists where k = 'lc')), 1::bigint,
  'private_lists_hidden: approved follower sees the list');
select is((select count(*) from public.list_entries where list_id = (select id from f4_lists where k = 'lc')), 1::bigint,
  'private_lists_hidden: approved follower sees the entries');
select throws_ok($$select public.add_to_list((select id from f4_lists where k = 'lc'), (select m3 from f4_ids), null)$$,
  '42501', null, 'private_lists_hidden: a follower still cannot edit');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f4","role":"authenticated"}';
select is((select count(*) from public.lists where id = (select id from f4_lists where k = 'lc')), 0::bigint,
  'private_lists_hidden: pending follower sees no list');
select is((select count(*) from public.list_entries where list_id = (select id from f4_lists where k = 'lc')), 0::bigint,
  'private_lists_hidden: pending follower sees no entries');
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f4","role":"authenticated"}';
select is((select count(*) from public.lists where id = (select id from f4_lists where k = 'lc')), 0::bigint,
  'private_lists_hidden: stranger sees no list');
select is((select count(*) from public.list_entries where list_id = (select id from f4_lists where k = 'lc')), 0::bigint,
  'private_lists_hidden: stranger sees no entries');
select is((select count(*) from public.lists where id = (select id from f4_lists where k = 'l1')), 1::bigint,
  'public_lists_visible_to_stranger');
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*) from public.lists where id = (select id from f4_lists where k = 'lc')), 0::bigint,
  'private_lists_hidden: anon sees no list');
select is((select count(*) from public.list_entries where list_id = (select id from f4_lists where k = 'lc')), 0::bigint,
  'private_lists_hidden: anon sees no entries');
reset role;

-- ---------------------------------------------------------------- delete_list

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f4","role":"authenticated"}';
select lives_ok($$select public.delete_list((select id from f4_lists where k = 'full'))$$, 'delete_list: owner');
reset role;
select is((select count(*) from public.list_entries where list_id = (select id from f4_lists where k = 'full')), 0::bigint,
  'delete_list: entries gone too');

-- ---------------------------------------------------------------- account_deletion_keeps_others_lists

-- B (collaborator on A's l2, added m1 there) also has a list of their own.
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f4","role":"authenticated"}';
insert into f4_lists values ('lb', public.create_list('Bob own', null, false, false));
select public.add_to_list((select id from f4_lists where k = 'lb'), (select m3 from f4_ids), null);
reset role;
delete from auth.users where id = 'bbbbbbbb-0000-0000-0000-0000000000f4';
select is(
  (select row(count(*), bool_and(added_by is null))::text from public.list_entries
   where list_id = (select id from f4_lists where k = 'l2') and title_id = (select m1 from f4_ids)),
  row(1::bigint, true)::text, 'account_deletion_keeps_others_lists: entry stays, added_by null');
select is((select count(*) from public.lists where id = (select id from f4_lists where k = 'lb')), 0::bigint,
  'account_deletion_keeps_others_lists: their own list is gone');
select is((select count(*) from public.list_collaborators where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f4'), 0::bigint,
  'account_deletion_keeps_others_lists: collaborator row gone');

select * from finish();
rollback;
