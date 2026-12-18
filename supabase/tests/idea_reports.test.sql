begin;
select plan(40);

-- Ideas in the moderation queue (piece 9, task 3).
-- People: ann writes the idea, rob and rex report it, sam is staff.
create function public.ir_user(p_id uuid, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = p_id;
end;
$$;

create function public.ir_as(p_user uuid) returns void
language sql
as $$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
grant execute on function public.ir_as(uuid) to authenticated, anon;

select public.ir_user('b9300000-0000-0000-0000-000000000001', 'ir_ann');
select public.ir_user('b9300000-0000-0000-0000-000000000002', 'ir_rob');
select public.ir_user('b9300000-0000-0000-0000-000000000003', 'ir_rex');
select public.ir_user('b9300000-0000-0000-0000-000000000004', 'ir_sam');
insert into public.staff (user_id) values ('b9300000-0000-0000-0000-000000000004');

create temp table ir (k text primary key, id bigint);
grant all on ir to authenticated, anon;

insert into public.ideas (author_id, title, body) values
  ('b9300000-0000-0000-0000-000000000001', 'IR buy cheap pills', 'IR spam body'),
  ('b9300000-0000-0000-0000-000000000001', 'IR merged idea', null),
  ('b9300000-0000-0000-0000-000000000001', 'IR target idea', null);
insert into ir
select 'spam', id from public.ideas where title = 'IR buy cheap pills'
union all select 'merged', id from public.ideas where title = 'IR merged idea'
union all select 'target', id from public.ideas where title = 'IR target idea'
union all select 'team', id from public.ideas where title = 'Showtimes near me' and is_team;
update public.ideas set merged_into = (select id from ir where k = 'target')
 where id = (select id from ir where k = 'merged');

-- ---------------------------------------------------------------- report_idea
set local role authenticated;
select public.ir_as('b9300000-0000-0000-0000-000000000002');
select lives_ok(format($$select public.report_content('idea', '%s', 'spam', 'selling pills')$$, (select id from ir where k = 'spam')),
  'report_idea: someone else''s idea can be reported');
select lives_ok(format($$select public.report_content('idea', '%s', 'harassment', null)$$, (select id from ir where k = 'spam')),
  'report_idea: reporting it again does nothing (like a comment)');
select throws_ok(format($$select public.report_content('idea', '%s', 'spam', null)$$, (select id from ir where k = 'team')),
  'P0001', 'cannot_report', 'report_idea: a team idea can''t be reported');
select throws_ok(format($$select public.report_content('idea', '%s', 'spam', null)$$, (select id from ir where k = 'merged')),
  '42501', null, 'report_idea: an idea merged away can''t be reported');
select throws_ok($$select public.report_content('idea', 'abc', 'spam', null)$$, '42501', null, 'report_idea: a bad id');
select throws_ok($$select public.report_content('idea', '999999999999', 'spam', null)$$, '42501', null, 'report_idea: a missing idea');

select public.ir_as('b9300000-0000-0000-0000-000000000001');
select throws_ok(format($$select public.report_content('idea', '%s', 'spam', null)$$, (select id from ir where k = 'spam')),
  'P0001', 'cannot_report_own', 'report_idea: your own idea can''t be reported');

select public.ir_as('b9300000-0000-0000-0000-000000000003');
select lives_ok(format($$select public.report_content('idea', '%s', 'spam', null)$$, (select id from ir where k = 'spam')),
  'report_idea: a second person reports it');
reset role;

select is((select count(*)::int from public.reports where target_kind = 'idea' and idea_id = (select id from ir where k = 'spam')), 2,
  'report_rows: one report per person');
select is((select reason from public.reports where reporter_id = 'b9300000-0000-0000-0000-000000000002' and target_kind = 'idea'), 'spam',
  'report_rows: the first report is kept');
select is((select target_user_id from public.reports where reporter_id = 'b9300000-0000-0000-0000-000000000002' and target_kind = 'idea'),
  'b9300000-0000-0000-0000-000000000001'::uuid, 'report_rows: against the author');
select is((select snapshot from public.reports where reporter_id = 'b9300000-0000-0000-0000-000000000002' and target_kind = 'idea'),
  jsonb_build_object('id', (select id from ir where k = 'spam')::text, 'title', 'IR buy cheap pills', 'body', 'IR spam body'),
  'report_rows: the snapshot has the title and details');

-- ---------------------------------------------------------------- queue_and_case
set local role authenticated;
select public.ir_as('b9300000-0000-0000-0000-000000000004');
select is((select target_kind from public.mod_queue() where case_key = 'idea:' || (select id from ir where k = 'spam')), 'idea',
  'queue: the idea is a case');
select is((select username from public.mod_queue() where case_key = 'idea:' || (select id from ir where k = 'spam')), 'ir_ann',
  'queue: by the author');
select is((select report_count from public.mod_queue() where case_key = 'idea:' || (select id from ir where k = 'spam')), 2,
  'queue: two reports');
select is((select preview from public.mod_queue() where case_key = 'idea:' || (select id from ir where k = 'spam')),
  'IR buy cheap pills · IR spam body', 'queue: the preview shows the title and details');
select ok(public.mod_open_count() >= 1, 'queue: counted');

select is(public.mod_case('idea:' || (select id from ir where k = 'spam')) -> 'current_content',
  jsonb_build_object('title', 'IR buy cheap pills', 'body', 'IR spam body', 'status', 'under_review', 'removed', false),
  'case: the idea as it is now');
select is(public.mod_case('idea:' || (select id from ir where k = 'spam')) -> 'snapshot' ->> 'title', 'IR buy cheap pills',
  'case: the snapshot');
select is(public.mod_case('idea:' || (select id from ir where k = 'spam')) -> 'author' ->> 'username', 'ir_ann',
  'case: the author');
select is(public.mod_case('idea:' || (select id from ir where k = 'spam')) ->> 'suggested_action', 'warn',
  'case: first strike suggested is a warning');

-- ---------------------------------------------------------------- act_remove
insert into ir select 'act', public.mod_act('idea:' || (select id from ir where k = 'spam'), true, 'warn', 'spam');
reset role;

select ok((select removed_at is not null from public.ideas where id = (select id from ir where k = 'spam')),
  'act_remove: the idea is removed');
select is((select count(*)::int from public.moderation_actions
  where action = 'remove' and target_kind = 'idea' and idea_id = (select id from ir where k = 'spam')), 1,
  'act_remove: one remove action, pointing at the idea');
select is((select snapshot from public.moderation_actions
  where action = 'remove' and idea_id = (select id from ir where k = 'spam')),
  jsonb_build_object('title', 'IR buy cheap pills', 'body', 'IR spam body'), 'act_remove: the action keeps the text');
select is((select count(*)::int from public.moderation_actions
  where action = 'warn' and target_user_id = 'b9300000-0000-0000-0000-000000000001' and target_kind = 'idea'), 1,
  'act_remove: a strike for the author');
select is((select count(*)::int from public.reports
  where target_kind = 'idea' and idea_id = (select id from ir where k = 'spam') and status = 'actioned'), 2,
  'act_remove: both reports resolved');
select ok((select message like 'Your idea "IR buy cheap pills" was removed%' from public.account_notices
  where user_id = 'b9300000-0000-0000-0000-000000000001' order by id desc limit 1),
  'act_remove: the author is told');

set local role authenticated;
select public.ir_as('b9300000-0000-0000-0000-000000000002');
select ok(not exists (select 1 from public.list_ideas('new', 50, 0) where id = (select id from ir where k = 'spam')),
  'act_remove: gone from the board');
select is(public.get_idea((select id from ir where k = 'spam')), null, 'act_remove: its page is gone');
select throws_ok(format($$select public.report_content('idea', '%s', 'spam', null)$$, (select id from ir where k = 'spam')),
  '42501', null, 'act_remove: a removed idea can''t be reported');

select public.ir_as('b9300000-0000-0000-0000-000000000004');
select is((select target_kind from public.mod_recent(50) where id = (select id from ir where k = 'act')), 'idea',
  'recent: the action is about an idea');
select ok(not exists (select 1 from public.mod_queue() where case_key = 'idea:' || (select id from ir where k = 'spam')),
  'recent: the case left the queue');

-- ---------------------------------------------------------------- undo
select lives_ok(format($$select public.mod_undo(%s)$$, (select id from ir where k = 'act')), 'undo: the removal is undone');
reset role;
select ok((select removed_at is null from public.ideas where id = (select id from ir where k = 'spam')),
  'undo: the idea is back');
select is((select count(*)::int from public.moderation_actions
  where action = 'undo' and target_kind = 'idea' and idea_id = (select id from ir where k = 'spam')), 1,
  'undo: the undo row points at the idea');
set local role authenticated;
select public.ir_as('b9300000-0000-0000-0000-000000000002');
select ok(exists (select 1 from public.list_ideas('new', 50, 0) where id = (select id from ir where k = 'spam')),
  'undo: back on the board');
reset role;

-- ---------------------------------------------------------------- strike_without_remove
set local role authenticated;
select public.ir_as('b9300000-0000-0000-0000-000000000003');
select lives_ok(format($$select public.report_content('idea', '%s', 'other', null)$$, (select id from ir where k = 'target')),
  'strike_only: report another idea');
select public.ir_as('b9300000-0000-0000-0000-000000000004');
select is(public.mod_case('idea:' || (select id from ir where k = 'target')) ->> 'suggested_action', 'limit',
  'strike_only: the earlier warning counts');
select lives_ok(format($$select public.mod_dismiss('idea:%s')$$, (select id from ir where k = 'target')), 'strike_only: dismissed');
reset role;
select ok((select removed_at is null from public.ideas where id = (select id from ir where k = 'target')),
  'strike_only: a dismissed idea stays');

select * from finish();
rollback;
