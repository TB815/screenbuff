begin;
select plan(36);

-- A is public and owns a collaborative list. P is private and B is public; both are A's friends and
-- collaborators, and each adds a title. F follows P (approved), R follows P (still pending), S is a
-- stranger. I is private and only invited.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', mail, '{}', '{}', now(), now()
from (values
  ('aaaaaaaa-0000-0000-0000-0000000000f9', 'f9a@example.test'),
  ('bbbbbbbb-0000-0000-0000-0000000000f9', 'f9b@example.test'),
  ('cccccccc-0000-0000-0000-0000000000f9', 'f9p@example.test'),
  ('dddddddd-0000-0000-0000-0000000000f9', 'f9f@example.test'),
  ('eeeeeeee-0000-0000-0000-0000000000f9', 'f9r@example.test'),
  ('ffffffff-0000-0000-0000-0000000000f9', 'f9s@example.test'),
  ('99999999-0000-0000-0000-0000000000f9', 'f9i@example.test')
) as u (id, mail);
update public.profiles set username = 'f9_owner'    where id = 'aaaaaaaa-0000-0000-0000-0000000000f9';
update public.profiles set username = 'f9_bob'      where id = 'bbbbbbbb-0000-0000-0000-0000000000f9';
update public.profiles set username = 'f9_private', is_private = true where id = 'cccccccc-0000-0000-0000-0000000000f9';
update public.profiles set username = 'f9_follower' where id = 'dddddddd-0000-0000-0000-0000000000f9';
update public.profiles set username = 'f9_waiting'  where id = 'eeeeeeee-0000-0000-0000-0000000000f9';
update public.profiles set username = 'f9_stranger' where id = 'ffffffff-0000-0000-0000-0000000000f9';
update public.profiles set username = 'f9_invited', is_private = true where id = '99999999-0000-0000-0000-0000000000f9';

insert into public.follows (follower_id, followee_id, status, accepted_at)
select a::uuid, b::uuid, s, case when s = 'accepted' then now() end
from (values
  ('aaaaaaaa-0000-0000-0000-0000000000f9', 'bbbbbbbb-0000-0000-0000-0000000000f9', 'accepted'),
  ('bbbbbbbb-0000-0000-0000-0000000000f9', 'aaaaaaaa-0000-0000-0000-0000000000f9', 'accepted'),
  ('aaaaaaaa-0000-0000-0000-0000000000f9', 'cccccccc-0000-0000-0000-0000000000f9', 'accepted'),
  ('cccccccc-0000-0000-0000-0000000000f9', 'aaaaaaaa-0000-0000-0000-0000000000f9', 'accepted'),
  ('aaaaaaaa-0000-0000-0000-0000000000f9', '99999999-0000-0000-0000-0000000000f9', 'accepted'),
  ('99999999-0000-0000-0000-0000000000f9', 'aaaaaaaa-0000-0000-0000-0000000000f9', 'accepted'),
  ('dddddddd-0000-0000-0000-0000000000f9', 'cccccccc-0000-0000-0000-0000000000f9', 'accepted'),
  ('eeeeeeee-0000-0000-0000-0000000000f9', 'cccccccc-0000-0000-0000-0000000000f9', 'pending')
) as f (a, b, s);

create temp table f9_ids as
  select
    (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie') as m1,
    (select id from public.titles where tmdb_id = 900000002 and media_type = 'tv') as show,
    (select id from public.titles where tmdb_id = 900000003 and media_type = 'movie') as m3;
grant select on f9_ids to authenticated, anon;
create temp table f9_list (id bigint);
grant select, insert on f9_list to authenticated, anon;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f9","role":"authenticated"}';
insert into f9_list values (public.create_list('Open house', null, false, true));
select public.add_to_list((select id from f9_list), (select m1 from f9_ids), null);
select public.invite_collaborator((select id from f9_list), 'f9_bob');
select public.invite_collaborator((select id from f9_list), 'f9_private');
select public.invite_collaborator((select id from f9_list), 'f9_invited');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f9","role":"authenticated"}';
select public.answer_list_invite((select id from f9_list), true);
select public.add_to_list((select id from f9_list), (select show from f9_ids), null);
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f9","role":"authenticated"}';
select public.answer_list_invite((select id from f9_list), true);
select public.add_to_list((select id from f9_list), (select m3 from f9_ids), null);

-- What the current caller sees. These run as the caller, so row security applies.
create function pg_temp.people() returns text language sql as $$
  select coalesce(string_agg(p.username || ':' || c.status, ' ' order by p.username::text), '')
  from public.list_collaborators c join public.profiles p on p.id = c.user_id
  where c.list_id = (select id from f9_list)
$$;
create function pg_temp.adders() returns text language sql as $$
  select coalesce(string_agg(a.username, ' ' order by a.username), '')
  from public.list_entry_adders((select id from f9_list)) a
$$;
reset role;
grant execute on function pg_temp.people(), pg_temp.adders() to anon, authenticated;

-- ---------------------------------------------------------------- anon

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(pg_temp.people(), 'f9_bob:accepted', 'anon: the private collaborator is hidden, the public one shows');
select is(pg_temp.adders(), 'f9_bob f9_owner', 'anon: the private adder is hidden');
select is((select count(*) from public.list_entries where list_id = (select id from f9_list)), 3::bigint,
  'anon: every title still shows, whoever added it');
select is((select public.entry_count(l) from public.lists l where id = (select id from f9_list)), 3,
  'anon: entry_count counts every title');
select is(
  (select count(*) from public.list_entry_adders((select id from f9_list)) where title_id = (select m3 from f9_ids)),
  0::bigint, 'anon: the private adder''s title has no adder');
select throws_ok($$select added_by from public.list_entries$$, '42501', null, 'anon: added_by is not readable');
select throws_ok($$select * from public.list_entries$$, '42501', null, 'anon: select * is refused');
select throws_ok(
  $$select 1 from public.list_entries where added_by = 'cccccccc-0000-0000-0000-0000000000f9'$$,
  '42501', null, 'anon: added_by cannot be filtered on');
select throws_ok(
  $$select 1 from public.list_entries e join public.profiles p on p.id = e.added_by$$,
  '42501', null, 'anon: added_by cannot be joined on');
reset role;

-- ---------------------------------------------------------------- stranger, pending follower

set local role authenticated;
set local request.jwt.claims = '{"sub":"ffffffff-0000-0000-0000-0000000000f9","role":"authenticated"}';
select is(pg_temp.people(), 'f9_bob:accepted', 'stranger: the private collaborator is hidden');
select is(pg_temp.adders(), 'f9_bob f9_owner', 'stranger: the private adder is hidden');
select is((select count(*) from public.list_entries where list_id = (select id from f9_list)), 3::bigint,
  'stranger: every title still shows');
select throws_ok($$select added_by from public.list_entries$$, '42501', null, 'stranger: added_by is not readable');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f9","role":"authenticated"}';
select is(pg_temp.people(), 'f9_bob:accepted', 'pending follower: the private collaborator is hidden');
select is(pg_temp.adders(), 'f9_bob f9_owner', 'pending follower: the private adder is hidden');

-- ---------------------------------------------------------------- approved follower, fellow collaborator

set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f9","role":"authenticated"}';
select is(pg_temp.people(), 'f9_bob:accepted f9_private:accepted', 'approved follower: sees the private collaborator, but no invitations');
select is(pg_temp.adders(), 'f9_bob f9_owner f9_private', 'approved follower: sees the private adder');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f9","role":"authenticated"}';
select is(pg_temp.people(), 'f9_bob:accepted', 'fellow collaborator who does not follow them: hidden');
select is(pg_temp.adders(), 'f9_bob f9_owner', 'fellow collaborator who does not follow them: adder hidden');

-- ---------------------------------------------------------------- the owner

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f9","role":"authenticated"}';
select is(pg_temp.people(), 'f9_bob:accepted f9_invited:invited f9_private:accepted', 'owner: sees everyone, invitations included');
select is(pg_temp.adders(), 'f9_bob f9_owner f9_private', 'owner: sees every adder');
select throws_ok($$select added_by from public.list_entries$$, '42501', null, 'owner: added_by is not readable directly either');

-- The owner's view doesn't depend on following the collaborator: edit rights end with the
-- friendship, but the title stays on the owner's list.
select public.unfollow_user('f9_private');
select is(pg_temp.adders(), 'f9_bob f9_owner f9_private', 'owner: still sees who added a title after unfollowing them');
reset role;
insert into public.follows (follower_id, followee_id, status, accepted_at)
values ('aaaaaaaa-0000-0000-0000-0000000000f9', 'cccccccc-0000-0000-0000-0000000000f9', 'accepted', now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f9","role":"authenticated"}';
select public.invite_collaborator((select id from f9_list), 'f9_private');

-- ---------------------------------------------------------------- the private collaborator

set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f9","role":"authenticated"}';
select is(pg_temp.people(), 'f9_bob:accepted f9_private:invited', 'collaborator: sees their own invitation');
select public.answer_list_invite((select id from f9_list), true);
select is(pg_temp.people(), 'f9_bob:accepted f9_private:accepted', 'collaborator: sees themself on the list');
select is(pg_temp.adders(), 'f9_bob f9_owner f9_private', 'collaborator: sees their own additions');
select ok(public.can_edit_list((select id from f9_list)), 'collaborator: can still edit');
select throws_ok($$select added_by from public.list_entries$$, '42501', null, 'collaborator: added_by is not readable directly');
select lives_ok($$select public.leave_list((select id from f9_list))$$, 'collaborator: can leave');
select is(pg_temp.people(), 'f9_bob:accepted', 'collaborator: gone after leaving');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f9","role":"authenticated"}';
select public.invite_collaborator((select id from f9_list), 'f9_private');
select lives_ok($$select public.remove_collaborator((select id from f9_list), 'f9_private')$$, 'owner: can remove a private collaborator');
select is(pg_temp.people(), 'f9_bob:accepted f9_invited:invited', 'owner: they are gone after removal');

-- ---------------------------------------------------------------- hidden lists

reset role;
update public.profiles set is_private = true where id = 'aaaaaaaa-0000-0000-0000-0000000000f9';
set local role authenticated;
set local request.jwt.claims = '{"sub":"ffffffff-0000-0000-0000-0000000000f9","role":"authenticated"}';
select is(pg_temp.people(), '', 'hidden list: no collaborators, public ones included');
select is(pg_temp.adders(), '', 'hidden list: no adders, public ones included');
select is((select count(public.entry_count(l)) from public.lists l where id = (select id from f9_list)), 0::bigint,
  'hidden list: no entry_count');
select is((select count(*) from public.list_entry_adders(-1)), 0::bigint, 'missing list: looks the same');
reset role;

select * from finish();
rollback;
