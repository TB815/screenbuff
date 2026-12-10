begin;
select plan(40);

-- Users: A owns the imports, B is a stranger.
-- Fixtures from supabase/seed.sql: movie tmdb 900000001.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p4a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p4b@example.test', '{}', '{}', now(), now());
update public.profiles set username = 'p4_alice' where id = 'aaaaaaaa-0000-0000-0000-0000000000a4';
update public.profiles set username = 'p4_bob'   where id = 'bbbbbbbb-0000-0000-0000-0000000000a4';

create temp table p4_ids as
  select (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie') as movie_id;
grant select on p4_ids to authenticated, anon;

create temp table p4_state (job bigint, item bigint);
grant all on p4_state to authenticated, anon;

-- ---------------------------------------------------------------- start_import_counts

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a4","role":"authenticated"}';

insert into p4_state (job)
select public.start_import(
  'letterboxd',
  '[{"ref":"log:1","kind":"log","title":{"media":"movie","name":"Heat","year":1995}},
    {"ref":"log:2","kind":"log","title":{"media":"movie","name":"Alien","year":1979}},
    {"ref":"watchlist:3","kind":"watchlist","title":{"media":"movie","name":"Brazil","year":1985}}]'::jsonb,
  '[{"key":"l1","name":"Faves","description":""}]'::jsonb);

select ok((select job is not null from p4_state), 'start_import_counts: returns a job id');
select is((select total from public.import_jobs where id = (select job from p4_state)), 3,
  'start_import_counts: total equals item count');
select is((select status from public.import_jobs where id = (select job from p4_state)), 'queued',
  'start_import_counts: starts queued');
select is((select count(*) from public.import_items where job_id = (select job from p4_state)), 3::bigint,
  'start_import_counts: item rows created');
select is(
  (select count(*) from public.import_items
    where job_id = (select job from p4_state) and user_id = 'aaaaaaaa-0000-0000-0000-0000000000a4'),
  3::bigint, 'start_import_counts: items carry the caller user_id');

select is((select public.latest_import()), (select job from p4_state), 'latest_import: returns the newest job');
select is((select status from public.import_status((select job from p4_state))), 'queued',
  'import_status: owner sees the job');

-- ---------------------------------------------------------------- one_running_import

select throws_ok(
  $$select public.start_import('imdb', '[{"ref":"x","kind":"log"}]'::jsonb, '[]'::jsonb)$$,
  'P0001', 'import_running', 'one_running_import: second start while queued is refused');
select lives_ok($$select public.cancel_import((select job from p4_state))$$, 'one_running_import: cancel');
select is((select status from public.import_jobs where id = (select job from p4_state)), 'cancelled',
  'one_running_import: job is cancelled');
select lives_ok(
  $$select public.start_import('imdb', '[{"ref":"x","kind":"log"}]'::jsonb, '[]'::jsonb)$$,
  'one_running_import: works again after cancel');

-- Validation. Cancel the new one first so the checks below hit validation, not import_running.
select public.cancel_import(public.latest_import());
select throws_ok(
  $$select public.start_import('imdb', '{"a":1}'::jsonb, '[]'::jsonb)$$,
  'P0001', 'bad_items', 'start_import: object instead of array is bad_items');
select throws_ok(
  $$select public.start_import('imdb', '[{"ref":"x"}]'::jsonb, '[]'::jsonb)$$,
  'P0001', 'bad_items', 'start_import: missing kind is bad_items');
select throws_ok(
  $$select public.start_import('imdb', '[{"ref":1,"kind":"log"}]'::jsonb, '[]'::jsonb)$$,
  'P0001', 'bad_items', 'start_import: non-string ref is bad_items');
select throws_ok(
  $$select public.start_import('imdb', '[]'::jsonb, '[]'::jsonb)$$,
  'P0001', 'bad_items', 'start_import: an empty list is bad_items (no "Done! 0 added" imports)');
select throws_ok(
  $$select public.start_import('imdb',
      (select jsonb_agg(jsonb_build_object('ref', 'r' || g, 'kind', 'log')) from generate_series(1, 25001) g),
      '[]'::jsonb)$$,
  'P0001', 'too_many_items', 'start_import: over 25000 items is too_many_items');

-- Give A a job with items to test against (service-side state changes done as postgres below).
insert into p4_state (job) select public.start_import(
  'trakt', '[{"ref":"log:9","kind":"log","title":{"media":"tv","name":"Harbor Lights","year":2020}}]'::jsonb, '[]'::jsonb);
update p4_state set item = (select id from public.import_items where job_id = (select max(job) from p4_state) limit 1)
  where job is not null and item is null and job = (select max(job) from p4_state);

-- ---------------------------------------------------------------- import_rows_owner_only

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select count(*) from public.import_jobs), 0::bigint, 'import_rows_owner_only: B sees no jobs');
select is((select count(*) from public.import_items), 0::bigint, 'import_rows_owner_only: B sees no items');
select is((select count(*) from public.import_status((select max(job) from p4_state))), 0::bigint,
  'import_rows_owner_only: import_status empty for B');
select is((select count(*) from public.unmatched_import_items((select max(job) from p4_state))), 0::bigint,
  'import_rows_owner_only: unmatched_import_items empty for B');
select throws_ok($$select public.match_import_item((select max(item) from p4_state), (select movie_id from p4_ids))$$,
  '42501', null, 'import_rows_owner_only: B cannot match A item');
select throws_ok($$select public.skip_import_item((select max(item) from p4_state))$$,
  '42501', null, 'import_rows_owner_only: B cannot skip A item');
select throws_ok($$select public.cancel_import((select max(job) from p4_state))$$,
  '42501', null, 'import_rows_owner_only: B cannot cancel A job');
select is((select public.latest_import()), null::bigint, 'import_rows_owner_only: latest_import null for B');

-- A sees theirs; unmatched, match, skip work for the owner.
reset role;
update public.import_items set status = 'unmatched' where id = (select max(item) from p4_state);
update public.import_jobs set status = 'done', finished_at = now() where id = (select max(job) from p4_state);
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is(
  (select name || '/' || year || '/' || media from public.unmatched_import_items((select max(job) from p4_state))),
  'Harbor Lights/2020/tv', 'unmatched_import_items: name, year, media from payload');
select lives_ok($$select public.match_import_item((select max(item) from p4_state), (select movie_id from p4_ids))$$,
  'match_import_item: owner can match');
select is(
  (select i.status || '/' || (i.title_id = (select movie_id from p4_ids))::text || '/' || j.status
     from public.import_items i join public.import_jobs j on j.id = i.job_id
     where i.id = (select max(item) from p4_state)),
  'pending/true/queued', 'match_import_item: item pending with title, done job requeued');
reset role;
update public.import_items set status = 'unmatched' where id = (select max(item) from p4_state);
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$select public.skip_import_item((select max(item) from p4_state))$$, 'skip_import_item: owner can skip');
select is((select status from public.import_items where id = (select max(item) from p4_state)), 'skipped',
  'skip_import_item: item skipped');

-- ---------------------------------------------------------------- claim_is_service_only

select ok(not has_function_privilege('authenticated', 'public.claim_import_job(bigint, int)', 'execute'),
  'claim_is_service_only: authenticated cannot execute');
select ok(has_function_privilege('service_role', 'public.claim_import_job(bigint, int)', 'execute'),
  'claim_is_service_only: service_role can execute');
select throws_ok($$insert into public.import_jobs (user_id, source) values (auth.uid(), 'imdb')$$,
  '42501', null, 'claim_is_service_only: no direct table writes');

-- ---------------------------------------------------------------- import_ref_unique

reset role;
insert into public.logs (user_id, title_id, kind)
select 'aaaaaaaa-0000-0000-0000-0000000000a4', movie_id, 'movie' from p4_ids;
insert into public.logs (user_id, title_id, kind)
select 'aaaaaaaa-0000-0000-0000-0000000000a4', movie_id, 'movie' from p4_ids;
insert into public.log_import_refs (log_id, user_id, ref)
select min(id), 'aaaaaaaa-0000-0000-0000-0000000000a4', 'log:1'
from public.logs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a4';
select throws_ok(
  $$insert into public.log_import_refs (log_id, user_id, ref)
    select max(id), 'aaaaaaaa-0000-0000-0000-0000000000a4', 'log:1'
    from public.logs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a4'$$,
  '23505', null, 'import_ref_unique: same (user_id, ref) fails');
select ok(not has_table_privilege('anon', 'public.log_import_refs', 'select'),
  'import_ref_private: anon cannot select');
select ok(not has_table_privilege('authenticated', 'public.log_import_refs', 'select'),
  'import_ref_private: authenticated cannot select');
delete from public.logs
where id = (select min(id) from public.logs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a4');
select is((select count(*) from public.log_import_refs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a4'),
  0::bigint, 'import_ref_cascade: deleting a log removes its ref');

-- ---------------------------------------------------------------- claim + account deletion

select is((select public.claim_import_job()), (select max(job) from p4_state),
  'claim: takes the oldest queued job');
select is(
  (select status || '/' || (locked_until > now())::text from public.import_jobs where id = (select max(job) from p4_state)),
  'running/true', 'claim: job running with a lease');
select is((select public.claim_import_job()), null::bigint, 'claim: nothing left to claim');

-- ---------------------------------------------------------------- account_deletion_removes_imports

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a4","role":"authenticated"}';
select public.delete_my_account();
reset role;
select is(
  (select count(*) from public.import_jobs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a4')
  + (select count(*) from public.import_items where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a4'),
  0::bigint, 'account_deletion_removes_imports: jobs and items gone');

select * from finish();
rollback;
