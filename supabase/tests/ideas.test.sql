begin;
select plan(115);

-- The feature board (docs/superpowers/specs/2026-12-17-supporters-and-ideas-design.md).
-- People: ann (an established account: old profile, 3 logs), bob (new account), cat (a supporter),
-- dan (limited), sam (staff), eve (author for the blocking tests).
create function public.id_user(p_id uuid, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = p_id;
end;
$$;

create function public.id_as(p_user uuid) returns void
language sql
as $$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
grant execute on function public.id_as(uuid) to authenticated, anon;

select public.id_user('b9000000-0000-0000-0000-000000000001', 'id_ann');
select public.id_user('b9000000-0000-0000-0000-000000000002', 'id_bob');
select public.id_user('b9000000-0000-0000-0000-000000000003', 'id_cat');
select public.id_user('b9000000-0000-0000-0000-000000000004', 'id_dan');
select public.id_user('b9000000-0000-0000-0000-000000000005', 'id_sam');
select public.id_user('b9000000-0000-0000-0000-000000000006', 'id_eve');

update public.profiles set created_at = now() - interval '10 days'
 where id in ('b9000000-0000-0000-0000-000000000001', 'b9000000-0000-0000-0000-000000000003');
update public.profiles set supporter = true where id = 'b9000000-0000-0000-0000-000000000003';
insert into public.logs (user_id, title_id, kind, watched_on)
select 'b9000000-0000-0000-0000-000000000001', t.id, 'movie', d
from (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie') t,
     (values ('2026-11-01'::date), ('2026-11-02'), ('2026-11-03')) v (d);
insert into public.staff (user_id) values ('b9000000-0000-0000-0000-000000000005');
insert into public.account_standings (user_id, limited_until)
values ('b9000000-0000-0000-0000-000000000004', now() + interval '3 days');

create temp table ids (k text primary key, id bigint);
grant all on ids to authenticated, anon;

-- ---------------------------------------------------------------- seed_idea_present
select is((select count(*)::int from public.ideas where title = 'Showtimes near me'), 1, 'seed_idea_present: one');
select is((select body from public.ideas where title = 'Showtimes near me'),
  'See what''s playing at theaters near you, with times and ticket links.', 'seed_idea_present: the body');
select is((select status from public.ideas where title = 'Showtimes near me'), 'under_review', 'seed_idea_present: under review');
select ok((select author_id is null from public.ideas where title = 'Showtimes near me'), 'seed_idea_present: from the team');

-- ---------------------------------------------------------------- suggest_rules
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000004');
select throws_ok($$select public.suggest_idea('Dark mode', null)$$, 'P0001', 'account_limited',
  'suggest_rules: a limited account is refused');

select public.id_as('b9000000-0000-0000-0000-000000000001');
select throws_ok($$select public.suggest_idea('   ', null)$$, 'P0001', 'idea_title_length', 'suggest_rules: empty title');
select throws_ok($$select public.suggest_idea(null, null)$$, 'P0001', 'idea_title_length', 'suggest_rules: no title');
select throws_ok($$select public.suggest_idea(repeat('x', 81), null)$$, 'P0001', 'idea_title_length', 'suggest_rules: 81-character title');
select throws_ok($$select public.suggest_idea('Fine title', repeat('y', 1001))$$, 'P0001', 'idea_body_length', 'suggest_rules: 1001-character details');

select public.id_as('b9000000-0000-0000-0000-000000000002');
select throws_ok($$select public.suggest_idea('Add a thing', 'see https://example.com/x')$$, 'P0001', 'links_not_allowed_yet',
  'suggest_rules: a new account can''t put a link in details');
select throws_ok($$select public.suggest_idea('visit www.example.com', null)$$, 'P0001', 'links_not_allowed_yet',
  'suggest_rules: a new account can''t put a link in the title');

select public.id_as('b9000000-0000-0000-0000-000000000001');
select lives_ok($$insert into ids select 'a1', public.suggest_idea('  Ann one  ', E'  details with a link https://example.com  ')$$,
  'suggest_rules: an established account may include a link');
select lives_ok($$insert into ids select 'a2', public.suggest_idea(repeat('z', 80), repeat('y', 1000))$$,
  'suggest_rules: 80-character title and 1000-character details are fine');
select lives_ok($$insert into ids select 'a3', public.suggest_idea('Ann three', '   ')$$, 'suggest_rules: third idea in a day');
select throws_ok($$select public.suggest_idea('Ann four', null)$$, 'P0001', 'daily_limit_reached',
  'suggest_rules: the 4th idea in a day is refused');
reset role;

select is((select title from public.ideas where id = (select id from ids where k = 'a1')), 'Ann one', 'suggest_rules: the title is trimmed');
select is((select body from public.ideas where id = (select id from ids where k = 'a1')),
  'details with a link https://example.com', 'suggest_rules: the details are trimmed');
select ok((select body is null from public.ideas where id = (select id from ids where k = 'a3')), 'suggest_rules: blank details become none');
select is((select author_id from public.ideas where id = (select id from ids where k = 'a1')),
  'b9000000-0000-0000-0000-000000000001'::uuid, 'suggest_rules: the author is the caller');
select is((select count(*)::int from public.idea_votes where idea_id = (select id from ids where k = 'a1')), 1,
  'suggest_rules: the author''s own vote is added');
select is((select user_id from public.idea_votes where idea_id = (select id from ids where k = 'a1')),
  'b9000000-0000-0000-0000-000000000001'::uuid, 'suggest_rules: and it is theirs');

-- Ideas older than 24 hours don't count against the daily limit.
insert into public.ideas (author_id, title, created_at)
select 'b9000000-0000-0000-0000-000000000003', 'Cat old ' || g, now() - interval '2 days' from generate_series(1, 3) g;
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000003');
select lives_ok($$insert into ids select 'c1', public.suggest_idea('Cat fresh', null)$$, 'suggest_rules: older ideas do not count toward the limit');

-- Staff are exempt from the daily limit.
select public.id_as('b9000000-0000-0000-0000-000000000005');
select is((select count(public.suggest_idea('Staff idea ' || g, null))::int from generate_series(1, 5) g), 5,
  'suggest_rules: staff can suggest more than 3 a day');
reset role;

-- ---------------------------------------------------------------- vote_once
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000002');
select is(public.vote_idea((select id from ids where k = 'a1'), true), 2, 'vote_once: bob''s vote makes 2');
select is(public.vote_idea((select id from ids where k = 'a1'), true), 2, 'vote_once: voting again counts once');
select is(public.vote_idea((select id from ids where k = 'a1'), false), 1, 'vote_once: unvote');
select is(public.vote_idea((select id from ids where k = 'a1'), false), 1, 'vote_once: unvote again changes nothing');
select throws_ok($$select public.vote_idea(-1, true)$$, 'P0001', 'idea_not_found', 'vote_once: an idea that is not there');
select is(public.vote_idea((select id from ids where k = 'a1'), true), 2, 'vote_once: vote back on');
reset role;
select is((select count(*)::int from public.idea_votes where idea_id = (select id from ids where k = 'a1')), 2, 'vote_once: two vote rows');
select throws_ok($$insert into public.idea_votes (user_id, idea_id)
  select 'b9000000-0000-0000-0000-000000000002', id from ids where k = 'a1'$$, '23505', null, 'vote_once: the table itself allows one vote each');

-- ---------------------------------------------------------------- lists_and_tabs
-- Only the TB ideas below are checked (the others, like the seed, are filtered out by title).
-- created: c 0.5 d, a 1 d, b 2 d, p 3 d, i 4 d ago. votes: i 5, c 3, a 3, p 2, b 1.
insert into public.ideas (author_id, title, status, created_at, updated_at, removed_at, merged_into) values
  ('b9000000-0000-0000-0000-000000000003', 'TB a', 'under_review', now() - interval '1 day', now(), null, null),
  (null, 'TB b', 'under_review', now() - interval '2 days', now(), null, null),
  (null, 'TB c', 'under_review', now() - interval '12 hours', now(), null, null),
  (null, 'TB p', 'planned', now() - interval '3 days', now(), null, null),
  (null, 'TB i', 'in_progress', now() - interval '4 days', now(), null, null),
  (null, 'TB s', 'shipped', now() - interval '9 days', now() - interval '1 hour', null, null),
  (null, 'TB s2', 'shipped', now() - interval '8 days', now() - interval '2 days', null, null),
  (null, 'TB d', 'declined', now() - interval '7 days', now(), null, null),
  (null, 'TB r', 'under_review', now() - interval '1 hour', now(), now(), null);
insert into public.ideas (author_id, title, merged_into)
select null, 'TB m', id from public.ideas where title = 'TB a';
insert into ids select title, id from public.ideas where title like 'TB %';
insert into public.idea_votes (user_id, idea_id)
select p.id, i.id
from (values ('TB i', 5), ('TB c', 3), ('TB a', 3), ('TB p', 2), ('TB b', 1), ('TB d', 6), ('TB r', 2), ('TB s', 1)) v (t, n)
join public.ideas i on i.title = v.t
join (select id, row_number() over (order by username) as rn from public.profiles
      where username in ('id_ann', 'id_bob', 'id_cat', 'id_dan', 'id_sam', 'id_eve')) p on p.rn <= v.n;

set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select is((select array_agg(title) from public.list_ideas('top', 50, 0) where title like 'TB %'),
  array['TB i', 'TB c', 'TB a', 'TB p', 'TB b'], 'lists_and_tabs: Top is votes then newest, without shipped, declined, removed or merged');
select is((select array_agg(title) from public.list_ideas('new', 50, 0) where title like 'TB %'),
  array['TB c', 'TB a', 'TB b', 'TB p', 'TB i'], 'lists_and_tabs: New is newest first, without shipped, declined, removed or merged');
select is((select array_agg(title) from public.list_ideas('planned', 50, 0) where title like 'TB %'),
  array['TB i', 'TB p'], 'lists_and_tabs: Planned has planned and in progress, by votes');
select is((select array_agg(title) from public.list_ideas('shipped', 50, 0) where title like 'TB %'),
  array['TB s', 'TB s2'], 'lists_and_tabs: Shipped is most recently updated first');
select throws_ok($$select * from public.list_ideas('nonsense')$$, 'P0001', 'invalid_tab', 'lists_and_tabs: an unknown tab');
select is((select count(*)::int from public.list_ideas('planned', 0, 0)), 1, 'lists_and_tabs: a limit of 0 is raised to 1');
select is((select count(*)::int from public.list_ideas('planned', -5, 0)), 1, 'lists_and_tabs: a negative limit is raised to 1');
select is((select title from public.list_ideas('planned', 1, 1)), 'TB p', 'lists_and_tabs: offset skips');
select is((select votes from public.list_ideas('top', 50, 0) where title = 'TB i'), 5, 'lists_and_tabs: the vote count');
select is((select voted from public.list_ideas('top', 50, 0) where title = 'TB i'), true, 'lists_and_tabs: voted is true when I voted (ann is first alphabetically)');
select is((select voted from public.list_ideas('top', 50, 0) where title = 'TB b'), true, 'lists_and_tabs: and for the one-vote idea');
select is((select voted from public.list_ideas('top', 50, 0) where title = 'TB p'), true, 'lists_and_tabs: and for another');
select is((select voted from public.list_ideas('shipped', 50, 0) where title = 'TB s2'), false, 'lists_and_tabs: voted is false when I did not');
select is((select author_username from public.list_ideas('top', 50, 0) where title = 'TB a'), 'id_cat', 'lists_and_tabs: the author''s username');
select is((select author_supporter from public.list_ideas('top', 50, 0) where title = 'TB a'), true, 'lists_and_tabs: supporter authors are marked');
select ok((select author_username is null and not author_supporter from public.list_ideas('top', 50, 0) where title = 'TB c'),
  'lists_and_tabs: team ideas have no username');
select is((select count(*)::int from public.list_ideas('new', 50, 0) where title = 'Showtimes near me'), 1, 'lists_and_tabs: the seed idea is listed');
reset role;

-- The limit is clamped to 50.
insert into public.ideas (author_id, title) select null, 'TBF ' || g from generate_series(1, 55) g;
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.list_ideas('new', 1000, 0)), 50, 'lists_and_tabs: the limit is capped at 50');
select is((select count(*)::int from public.list_ideas('new')), 30, 'lists_and_tabs: the default limit is 30');
reset role;
delete from public.ideas where title like 'TBF %';

-- ---------------------------------------------------------------- get_idea
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select is((select public.get_idea((select id from ids where k = 'TB a')) ->> 'title'), 'TB a', 'get_idea: the title');
select is((select public.get_idea((select id from ids where k = 'TB a')) -> 'votes'), '3'::jsonb, 'get_idea: the vote count');
select is((select public.get_idea((select id from ids where k = 'TB a')) ->> 'author_username'), 'id_cat', 'get_idea: the author');
select ok(public.get_idea(-1) is null, 'get_idea: nothing for an idea that is not there');
select ok(public.get_idea((select id from ids where k = 'TB r')) is null, 'get_idea: nothing for a removed idea');
reset role;

-- ---------------------------------------------------------------- blocked_hidden
insert into public.ideas (author_id, title) values ('b9000000-0000-0000-0000-000000000006', 'TB eve');
insert into ids select title, id from public.ideas where title = 'TB eve';
insert into public.blocks (blocker_id, blocked_id) values
  ('b9000000-0000-0000-0000-000000000001', 'b9000000-0000-0000-0000-000000000006'),  -- ann blocked eve
  ('b9000000-0000-0000-0000-000000000006', 'b9000000-0000-0000-0000-000000000002');  -- eve blocked bob
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.list_ideas('new', 50, 0) where title = 'TB eve'), 0, 'blocked_hidden: I blocked the author, so it is not in my list');
select ok(public.get_idea((select id from ids where k = 'TB eve')) is null, 'blocked_hidden: nor can I open it');
select throws_ok($$select public.vote_idea((select id from ids where k = 'TB eve'), true)$$, 'P0001', 'idea_not_found',
  'blocked_hidden: nor vote on it');
select public.id_as('b9000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.list_ideas('new', 50, 0) where title = 'TB eve'), 0, 'blocked_hidden: the author blocked me, so it is not in my list');
select ok(public.get_idea((select id from ids where k = 'TB eve')) is null, 'blocked_hidden: nor can I open it (other direction)');
select public.id_as('b9000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.list_ideas('new', 50, 0) where title = 'TB eve'), 1, 'blocked_hidden: anyone else still sees it');
select ok(public.get_idea((select id from ids where k = 'TB eve')) is not null, 'blocked_hidden: and can open it');
reset role;
delete from public.blocks;

-- ---------------------------------------------------------------- suspended_hidden
insert into public.ideas (author_id, title) values ('b9000000-0000-0000-0000-000000000006', 'TB susp');
insert into ids select title, id from public.ideas where title = 'TB susp';
insert into public.account_standings (user_id, suspended_until)
values ('b9000000-0000-0000-0000-000000000006', now() + interval '3 days');
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.list_ideas('new', 50, 0) where title = 'TB susp'), 0, 'suspended_hidden: a suspended author''s idea is not listed');
select ok(public.get_idea((select id from ids where k = 'TB susp')) is null, 'suspended_hidden: nor can it be opened');
select throws_ok($$select public.vote_idea((select id from ids where k = 'TB susp'), true)$$, 'P0001', 'idea_not_found', 'suspended_hidden: nor voted on');
select public.id_as('b9000000-0000-0000-0000-000000000006');
select ok(public.get_idea((select id from ids where k = 'TB susp')) is not null, 'suspended_hidden: the author still sees their own');
reset role;
update public.account_standings set suspended_until = now() - interval '1 minute' where user_id = 'b9000000-0000-0000-0000-000000000006';
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.list_ideas('new', 50, 0) where title = 'TB susp'), 1, 'suspended_hidden: it is back when the suspension ends');
reset role;

-- ---------------------------------------------------------------- team_and_former_members
select ok((select is_team from public.ideas where title = 'Showtimes near me'), 'team: the seed idea is a team idea');
select public.id_user('b9000000-0000-0000-0000-000000000007', 'id_zed');
insert into public.ideas (author_id, title) values ('b9000000-0000-0000-0000-000000000007', 'TB zed');
delete from auth.users where id = 'b9000000-0000-0000-0000-000000000007';
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select ok((select author_username is null and not is_team from public.list_ideas('new', 50, 0) where title = 'TB zed'),
  'team: a deleted member''s idea has no username and is not a team idea');
select ok((select is_team from public.list_ideas('new', 50, 0) where title = 'Showtimes near me'), 'team: list_ideas marks the team idea');
reset role;

-- ---------------------------------------------------------------- staff_only
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select throws_ok($$select public.staff_set_idea_status((select id from ids where k = 'TB b'), 'planned')$$, 'P0001', 'not_staff', 'staff_only: set status');
select throws_ok($$select public.staff_merge_idea((select id from ids where k = 'TB b'), (select id from ids where k = 'TB c'))$$,
  'P0001', 'not_staff', 'staff_only: merge');
select throws_ok($$select public.staff_remove_idea((select id from ids where k = 'TB b'))$$, 'P0001', 'not_staff', 'staff_only: remove');
select throws_ok($$select public.staff_restore_idea((select id from ids where k = 'TB r'))$$, 'P0001', 'not_staff', 'staff_only: restore');
reset role;
select is((select status from public.ideas where title = 'TB b'), 'under_review', 'staff_only: nothing changed');

-- ---------------------------------------------------------------- set_status
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000005');
select lives_ok($$select public.staff_set_idea_status((select id from ids where k = 'TB b'), 'planned')$$, 'set_status: staff can');
select is((select public.get_idea((select id from ids where k = 'TB b')) ->> 'status'), 'planned', 'set_status: it changed');
select is((select array_agg(title) from public.list_ideas('planned', 50, 0) where title like 'TB %'), array['TB i', 'TB p', 'TB b'],
  'set_status: and it shows on the Planned tab');
select throws_ok($$select public.staff_set_idea_status((select id from ids where k = 'TB b'), 'bogus')$$, 'P0001', 'invalid_status', 'set_status: an unknown status');
select throws_ok($$select public.staff_set_idea_status(-1, 'planned')$$, 'P0001', 'idea_not_found', 'set_status: an idea that is not there');

-- ---------------------------------------------------------------- merge_counts_once
reset role;
insert into public.ideas (author_id, title) values (null, 'TB from'), (null, 'TB into');
insert into ids select title, id from public.ideas where title in ('TB from', 'TB into');
insert into public.idea_votes (user_id, idea_id)
select u.id, i.id from (values
  ('id_ann', 'TB from'), ('id_bob', 'TB from'), ('id_ann', 'TB into'), ('id_cat', 'TB into')) v (name, t)
join public.profiles u on u.username = v.name join public.ideas i on i.title = v.t;
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000005');
select lives_ok($$select public.staff_merge_idea((select id from ids where k = 'TB from'), (select id from ids where k = 'TB into'))$$,
  'merge_counts_once: staff can merge');
select is((select public.get_idea((select id from ids where k = 'TB into')) -> 'votes'), '3'::jsonb,
  'merge_counts_once: a person who voted for both counts once');
select is((select public.get_idea((select id from ids where k = 'TB from')) ->> 'merged_into')::bigint,
  (select id from ids where k = 'TB into'), 'merge_counts_once: the merged idea points to the target');
select ok(not (public.get_idea((select id from ids where k = 'TB from')) ? 'title'), 'merge_counts_once: and says nothing more');
select is((select count(*)::int from public.list_ideas('new', 50, 0) where title = 'TB from'), 0, 'merge_counts_once: the merged idea is gone from lists');
select throws_ok($$select public.vote_idea((select id from ids where k = 'TB from'), true)$$, 'P0001', 'idea_not_found',
  'merge_counts_once: it can''t be voted on');
select throws_ok($$select public.staff_merge_idea((select id from ids where k = 'TB into'), (select id from ids where k = 'TB into'))$$,
  'P0001', 'invalid_merge', 'merge_counts_once: not into itself');
select throws_ok($$select public.staff_merge_idea((select id from ids where k = 'TB c'), (select id from ids where k = 'TB from'))$$,
  'P0001', 'invalid_merge', 'merge_counts_once: not into an idea that was itself merged');
reset role;
select is((select count(*)::int from public.idea_votes where idea_id = (select id from ids where k = 'TB from')), 0,
  'merge_counts_once: the old idea keeps no votes');

-- ---------------------------------------------------------------- remove_restore
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000005');
select lives_ok($$select public.staff_remove_idea((select id from ids where k = 'TB c'))$$, 'remove_restore: staff can remove');
select is((select count(*)::int from public.list_ideas('top', 50, 0) where title = 'TB c'), 0, 'remove_restore: gone from the list');
select ok(public.get_idea((select id from ids where k = 'TB c')) is null, 'remove_restore: and can''t be opened');
select throws_ok($$select public.vote_idea((select id from ids where k = 'TB c'), true)$$, 'P0001', 'idea_not_found', 'remove_restore: or voted on');
select lives_ok($$select public.staff_restore_idea((select id from ids where k = 'TB c'))$$, 'remove_restore: staff can restore');
select is((select count(*)::int from public.list_ideas('top', 50, 0) where title = 'TB c'), 1, 'remove_restore: back in the list');
select is((select public.get_idea((select id from ids where k = 'TB c')) -> 'votes'), '3'::jsonb, 'remove_restore: with its votes');
reset role;

-- ---------------------------------------------------------------- counts
select set_config('id.review', (select count(*)::text from public.ideas where status = 'under_review' and removed_at is null and merged_into is null), true);
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000005');
select is((public.supporter_counts() ->> 'ideas_under_review')::int,
  current_setting('id.review')::int,
  'counts: ideas under review are counted (not removed, not merged)');
select is((public.supporter_counts() ->> 'supporters')::int, (select count(*)::int from public.profiles where supporter),
  'counts: supporters are still counted');
reset role;

-- ---------------------------------------------------------------- anon_can_read_not_write
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select ok((select count(*) from public.list_ideas('top', 50, 0)) > 0, 'anon_can_read_not_write: signed-out visitors can read the board');
select is((select voted from public.list_ideas('top', 50, 0) where title = 'TB i'), false, 'anon_can_read_not_write: and have voted for nothing');
select ok(public.get_idea((select id from ids where k = 'TB i')) is not null, 'anon_can_read_not_write: or open an idea');
select throws_ok($$select public.suggest_idea('Anon idea', null)$$, '42501', null, 'anon_can_read_not_write: can''t suggest');
select throws_ok($$select public.vote_idea(1, true)$$, '42501', null, 'anon_can_read_not_write: can''t vote');
select throws_ok($$select public.staff_remove_idea(1)$$, '42501', null, 'anon_can_read_not_write: can''t use staff tools');
select throws_ok($$select * from public.ideas$$, '42501', null, 'anon_can_read_not_write: no direct reads of ideas');
select throws_ok($$select * from public.idea_votes$$, '42501', null, 'anon_can_read_not_write: no direct reads of votes');
reset role;

set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select throws_ok($$select * from public.ideas$$, '42501', null, 'no_direct_access: signed-in people can''t read ideas directly');
select throws_ok($$select * from public.idea_votes$$, '42501', null, 'no_direct_access: nor votes');
select throws_ok($$insert into public.ideas (title) values ('sneaky')$$, '42501', null, 'no_direct_access: nor write ideas');
select throws_ok($$insert into public.idea_votes (user_id, idea_id) values ('b9000000-0000-0000-0000-000000000001', 1)$$, '42501', null,
  'no_direct_access: nor votes');
select throws_ok($$update public.ideas set status = 'shipped'$$, '42501', null, 'no_direct_access: nor change a status');
reset role;

-- ---------------------------------------------------------------- export_includes_ideas
set local role authenticated;
select public.id_as('b9000000-0000-0000-0000-000000000001');
select set_config('id.export', public.export_my_data()::text, true);
reset role;
select ok((current_setting('id.export')::jsonb -> 'ideas') @> '[{"title": "Ann one", "status": "under_review"}]'::jsonb,
  'export_includes_ideas: my ideas with their status');
select is((select array_agg(k order by k) from jsonb_object_keys((current_setting('id.export')::jsonb -> 'ideas') -> 0) k),
  array['body', 'created_at', 'status', 'title'], 'export_includes_ideas: title, details, status and date');
select ok((current_setting('id.export')::jsonb -> 'idea_votes') @> '["Ann one"]'::jsonb, 'export_includes_ideas: the ideas I voted for');
select is(jsonb_array_length(current_setting('id.export')::jsonb -> 'ideas'), 3, 'export_includes_ideas: all three of mine');

select * from finish();
rollback;
