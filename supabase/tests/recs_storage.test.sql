-- Recommendations storage: tables stay server-side, marks are private, the nightly work queues.
begin;
select plan(33);

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rs-a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rs-b@example.test', '{}', '{}', now(), now());

insert into public.titles (media_type, tmdb_id, name, slug, release_date) values
  ('movie', 900000060, 'Recs Pool Title', 'recs-pool-title', '2025-01-01'),
  ('movie', 900000061, 'Recs Loved Title', 'recs-loved-title', '2025-01-02');

insert into public.logs (user_id, title_id, kind, liked)
select 'aaaaaaaa-0000-0000-0000-0000000000f1', t.id, 'movie', true
from public.titles t where t.tmdb_id = 900000061 and t.media_type = 'movie';

-- ---------------------------------------------------------------- recs_tables_owner_only
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f1","role":"authenticated"}';
select public.mark_pick((select id from public.titles where tmdb_id = 900000060 and media_type = 'movie'), 'not_interested');
select is((select count(*)::int from public.recs_marks), 1, 'recs_tables_owner_only: A sees own mark');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f2","role":"authenticated"}';
select is((select count(*)::int from public.recs_marks), 0, 'recs_tables_owner_only: B sees none of it');
select throws_ok(
  $$insert into public.recs_marks (user_id, title_id, mark)
    select 'aaaaaaaa-0000-0000-0000-0000000000f1', id, 'already_seen' from public.titles where tmdb_id = 900000061$$,
  '42501', null, 'recs_tables_owner_only: B cannot write a mark for A');
select throws_ok($$insert into public.recs_users (user_id) values ('bbbbbbbb-0000-0000-0000-0000000000f2')$$,
  '42501', null, 'recs_tables_owner_only: recs_users not writable');
select throws_ok($$insert into public.recs_pool (title_id) select id from public.titles limit 1$$,
  '42501', null, 'recs_tables_owner_only: recs_pool not writable');
select throws_ok($$insert into public.title_extras (title_id, fingerprint_text) select id, 'x' from public.titles limit 1$$,
  '42501', null, 'recs_tables_owner_only: title_extras not writable');
select throws_ok($$insert into public.title_availability (title_id, country_code, provider_id, provider_name, kind, display_priority)
  select id, 'US', 1, 'x', 'stream', 1 from public.titles limit 1$$,
  '42501', null, 'recs_tables_owner_only: title_availability not writable');
select throws_ok($$delete from public.title_fingerprints$$, '42501', null,
  'recs_tables_owner_only: title_fingerprints not writable');
select throws_ok($$select count(*) from public.title_fingerprints$$, '42501', null,
  'recs_tables_owner_only: title_fingerprints not readable by authenticated');
set local role anon;
select throws_ok($$select count(*) from public.title_fingerprints$$, '42501', null,
  'recs_tables_owner_only: title_fingerprints not readable by anon');
reset role;

-- ---------------------------------------------------------------- recs_service_functions_locked
select ok(not has_function_privilege('authenticated', 'public.recs_extras_upsert(jsonb)', 'execute'), 'locked: recs_extras_upsert');
select ok(not has_function_privilege('authenticated', 'public.recs_pool_add(bigint[])', 'execute'), 'locked: recs_pool_add');
select ok(not has_function_privilege('authenticated', 'public.recs_extras_todo(int, uuid)', 'execute'), 'locked: recs_extras_todo');
select ok(not has_function_privilege('authenticated', 'public.recs_fingerprint_todo(int, uuid)', 'execute'), 'locked: recs_fingerprint_todo');
select ok(not has_function_privilege('authenticated', 'public.recs_fingerprints_store(jsonb, text)', 'execute'), 'locked: recs_fingerprints_store');

-- ---------------------------------------------------------------- recs_mark_and_undo
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f1","role":"authenticated"}';
select public.mark_pick((select id from public.titles where tmdb_id = 900000060 and media_type = 'movie'), 'already_seen');
select is((select mark from public.recs_marks), 'already_seen', 'mark_and_undo: the second mark replaces the first (one row)');
select is((select count(*)::int from public.recs_marks), 1, 'mark_and_undo: still one row');
select is((select title_id || ':' || mark from public.my_hidden_picks()),
  (select id || ':already_seen' from public.titles where tmdb_id = 900000060 and media_type = 'movie'),
  'mark_and_undo: my_hidden_picks lists it');
select public.unmark_pick((select id from public.titles where tmdb_id = 900000060 and media_type = 'movie'));
select is((select count(*)::int from public.my_hidden_picks()), 0, 'mark_and_undo: unmark empties it');
select throws_ok($$select public.mark_pick((select id from public.titles limit 1), 'nope')$$, 'P0001', 'mark_invalid',
  'mark_and_undo: an unknown mark is refused');
reset role;

-- ---------------------------------------------------------------- recs_extras_and_fingerprint_todo
create temp table ids as
  select (select id from public.titles where tmdb_id = 900000060 and media_type = 'movie') as pool_id,
         (select id from public.titles where tmdb_id = 900000061 and media_type = 'movie') as loved_id;

select is(public.recs_pool_add(array[(select pool_id from ids)]), 1, 'todo: pool_add counts new rows');
select ok(exists (select 1 from public.recs_extras_todo(1000) where title_id = (select pool_id from ids)),
  'todo: pool title needs extras');
select ok((select min(rn) from (select title_id, row_number() over () rn from public.recs_extras_todo(1000)) x
           where title_id = (select loved_id from ids))
        < (select min(rn) from (select title_id, row_number() over () rn from public.recs_extras_todo(1000)) x
           where title_id = (select pool_id from ids)),
  'todo: a loved title comes before pool titles');
select results_eq($$select title_id from public.recs_extras_todo(1000, 'aaaaaaaa-0000-0000-0000-0000000000f1')$$,
  $$select loved_id from ids$$, 'todo: with a user, only that user''s anchors');

select public.recs_extras_upsert(jsonb_build_array(jsonb_build_object(
  'title_id', (select pool_id from ids), 'keywords', jsonb_build_array('heist'), 'origin_countries', jsonb_build_array('US'),
  'fingerprint_text', 'A tidy heist.',
  'availability', jsonb_build_array(
    jsonb_build_object('provider_id', 8, 'provider_name', 'Netflix', 'kind', 'stream', 'display_priority', 1),
    jsonb_build_object('provider_id', 9, 'provider_name', 'Prime Video', 'kind', 'rent', 'display_priority', 2)))));
select ok(not exists (select 1 from public.recs_extras_todo(1000) where title_id = (select pool_id from ids)),
  'todo: after extras it is not queued');
select ok(exists (select 1 from public.recs_fingerprint_todo(1000) where title_id = (select pool_id from ids)),
  'todo: it needs a fingerprint');
select public.recs_fingerprints_store(jsonb_build_array(jsonb_build_object(
  'title_id', (select pool_id from ids), 'text_md5', md5('A tidy heist.'),
  'embedding', to_jsonb(array_fill(0.1::float8, array[512])))), 'test-model');
select ok(not exists (select 1 from public.recs_fingerprint_todo(1000) where title_id = (select pool_id from ids)),
  'todo: stored fingerprint is up to date');
update public.title_extras set fingerprint_text = 'A messy heist.' where title_id = (select pool_id from ids);
select ok(exists (select 1 from public.recs_fingerprint_todo(1000) where title_id = (select pool_id from ids)),
  'todo: changed text needs a new fingerprint');

-- ---------------------------------------------------------------- recs_availability_replaced
select is((select count(*)::int from public.title_availability where title_id = (select pool_id from ids)), 2,
  'availability: first upsert wrote two rows');
select public.recs_extras_upsert(jsonb_build_array(jsonb_build_object(
  'title_id', (select pool_id from ids), 'keywords', '[]'::jsonb, 'origin_countries', '[]'::jsonb,
  'fingerprint_text', 'A messy heist.',
  'availability', jsonb_build_array(
    jsonb_build_object('provider_id', 8, 'provider_name', 'Netflix', 'kind', 'stream', 'display_priority', 1)))));
select is((select count(*)::int from public.title_availability where title_id = (select pool_id from ids)), 1,
  'availability: second upsert replaced the rows');

-- ---------------------------------------------------------------- recs_marks_cascade
insert into public.recs_marks (user_id, title_id, mark)
  values ('bbbbbbbb-0000-0000-0000-0000000000f2', (select pool_id from ids), 'not_interested');
insert into public.recs_users (user_id) values ('bbbbbbbb-0000-0000-0000-0000000000f2');
delete from public.profiles where id = 'bbbbbbbb-0000-0000-0000-0000000000f2';
select is((select count(*)::int from public.recs_marks where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f2'), 0,
  'cascade: marks go with the profile');
select is((select count(*)::int from public.recs_users where user_id = 'bbbbbbbb-0000-0000-0000-0000000000f2'), 0,
  'cascade: recs_users goes with the profile');

-- ---------------------------------------------------------------- seed shape (passes when no seed is loaded)
select ok(
  not exists (select 1 from public.titles where tmdb_id = 900000062 and media_type = 'movie')
  or (
    (select 1 - (f.embedding operator(extensions.<=>) l.embedding)
       from public.title_fingerprints f, public.title_fingerprints l
      where f.title_id = (select id from public.titles where tmdb_id = 900000062 and media_type = 'movie')
        and l.title_id = (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie')) >= 0.40
    and (select t.tmdb_id from public.recs_pool p
           join public.title_fingerprints f on f.title_id = p.title_id
           join public.titles t on t.id = p.title_id,
           public.title_fingerprints l
          where l.title_id = (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie')
            and t.tmdb_id between 900000062 and 900000065
          order by f.embedding operator(extensions.<=>) l.embedding limit 1) = 900000062
  ),
  'seed: The Quiet Ferry is the pool title nearest The Long Intermission, at 0.40 or more');

select * from finish();
rollback;
