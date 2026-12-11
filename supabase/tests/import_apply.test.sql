begin;
select plan(98);

-- The import worker's SQL side (20261210000002_import_apply.sql): apply_import_item's rules,
-- finish_import_job, import_local_title, and the hardened claim/match functions.
-- User A imports. Fixtures from supabase/seed.sql: movies 900000001 (The Long Intermission, 2026)
-- and 900000003 (Amélie Rêve, 2025, original name "Le Fabuleux Rêve d'Amélie Poulain"), and the
-- show 900000002 (Harbor Lights, 2025) with seasons 1-2 of 6 episodes.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('aaaaaaaa-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000000', 'authenticated',
        'authenticated', 'p4apply@example.test', '{}', '{}', now(), now());

create temp table ids as select
  (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie') as movie,
  (select id from public.titles where tmdb_id = 900000003 and media_type = 'movie') as movie2,
  (select id from public.titles where tmdb_id = 900000002 and media_type = 'tv') as show;
create temp table jobs (n int primary key, id bigint);
grant select on ids, jobs to authenticated;

create function pg_temp.item(p_ref text) returns bigint language sql as $$
  select i.id from public.import_items i
  where i.user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and i.ref = p_ref
  order by i.id desc limit 1
$$;
create function pg_temp.apply(p_ref text, p_title bigint) returns text language sql as $$
  select public.apply_import_item(pg_temp.item(p_ref), p_title)
$$;
create function pg_temp.start(p_items jsonb, p_lists jsonb) returns bigint language plpgsql as $$
declare
  j bigint;
begin
  perform set_config('request.jwt.claims',
    '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a5","role":"authenticated"}', true);
  j := public.start_import('letterboxd', p_items, p_lists);
  perform set_config('request.jwt.claims', '', true);
  return j;
end;
$$;

-- ---------------------------------------------------------------- privileges

select ok(not has_function_privilege('authenticated', 'public.apply_import_item(bigint, bigint)', 'execute'),
  'apply_import_item: not for signed-in users');
select ok(not has_function_privilege('anon', 'public.apply_import_item(bigint, bigint)', 'execute'),
  'apply_import_item: not for anon');
select ok(has_function_privilege('service_role', 'public.apply_import_item(bigint, bigint)', 'execute'),
  'apply_import_item: service role only');
select ok(not has_function_privilege('authenticated', 'public.finish_import_job(bigint)', 'execute'),
  'finish_import_job: not for signed-in users');
select ok(has_function_privilege('service_role', 'public.finish_import_job(bigint)', 'execute'),
  'finish_import_job: service role');
select ok(not has_function_privilege('authenticated', 'public.import_local_title(text, text, int)', 'execute'),
  'import_local_title: not for signed-in users');
select ok(has_function_privilege('service_role', 'public.import_local_title(text, text, int)', 'execute'),
  'import_local_title: service role');

-- ---------------------------------------------------------------- import_local_title

select is((select id from public.import_local_title('movie', 'The Long Intermission', 2026)),
  (select movie from ids), 'local_title: exact name and year');
select is((select id from public.import_local_title('movie', 'the long  intermission!', 2025)),
  (select movie from ids), 'local_title: case, punctuation and a year off by one');
select is((select id from public.import_local_title('movie', 'AMELIE REVE', 2025)),
  (select movie2 from ids), 'local_title: accents ignored');
select is((select id from public.import_local_title('movie', 'Le Fabuleux Rêve d''Amélie Poulain', 2024)),
  (select movie2 from ids), 'local_title: original name matches');
select is((select count(*) from public.import_local_title('movie', 'The Long Intermission', 2023)),
  0::bigint, 'local_title: year two apart does not match');
select is((select count(*) from public.import_local_title('tv', 'The Long Intermission', 2026)),
  0::bigint, 'local_title: media must agree');
select is((select tmdb_id from public.import_local_title('tv', 'Harbor Lights', null)),
  900000002, 'local_title: no year, one title of that name');

-- ---------------------------------------------------------------- claim hardening

insert into jobs select 1, pg_temp.start(
  ('[
    {"ref":"log:dated","kind":"log","title":{"media":"movie","name":"The Long Intermission","year":2026},
     "watchedOn":"2999-01-01","dated":true,"rating":4.5,"review":"' || repeat('x', 20005) || '","rewatch":true,"liked":true},
    {"ref":"log:undated","kind":"log","title":{"media":"movie","name":"The Long Intermission","year":2026},
     "watchedOn":"2026-01-01","dated":false,"rating":3,"review":null,"rewatch":false,"liked":false},
    {"ref":"log:show1","kind":"log","title":{"media":"tv","name":"Harbor Lights","year":2025},
     "watchedOn":"2026-01-02","dated":true,"rating":null,"review":"Great","rewatch":false,"liked":false},
    {"ref":"log:show2","kind":"log","title":{"media":"tv","name":"Harbor Lights","year":2025},
     "watchedOn":"2026-01-03","dated":true,"rating":4,"review":"Other","rewatch":false,"liked":false},
    {"ref":"log:show3","kind":"log","title":{"media":"tv","name":"Harbor Lights","year":2025},
     "watchedOn":"2026-01-04","dated":true,"rating":2,"review":"Third","rewatch":false,"liked":false},
    {"ref":"log:appshow","kind":"log","title":{"media":"tv","name":"App Show","year":2024},
     "watchedOn":"2026-01-04","dated":true,"rating":3,"review":"Imported words","rewatch":false,"liked":false},
    {"ref":"wl:1","kind":"watchlist","title":{"media":"movie","name":"Amélie Rêve","year":2025},"addedOn":"2026-02-01"},
    {"ref":"wl:2","kind":"watchlist","title":{"media":"movie","name":"Amélie Rêve","year":2025},"addedOn":"2026-02-02"},
    {"ref":"wl:logged","kind":"watchlist","title":{"media":"movie","name":"The Long Intermission","year":2026},"addedOn":"2026-02-03"},
    {"ref":"fav:1","kind":"favorite","title":{"media":"movie","name":"The Long Intermission","year":2026},"position":1},
    {"ref":"fav:2","kind":"favorite","title":{"media":"movie","name":"Amélie Rêve","year":2025},"position":2},
    {"ref":"list:1","kind":"list_entry","title":{"media":"movie","name":"The Long Intermission","year":2026},
     "listKey":"k1","position":1,"note":"First"},
    {"ref":"list:2","kind":"list_entry","title":{"media":"movie","name":"The Long Intermission","year":2026},
     "listKey":"k1","position":2,"note":null},
    {"ref":"ep:1","kind":"episodes","title":{"media":"tv","name":"Harbor Lights","year":2025},
     "episodes":[{"season":1,"episode":1,"watchedOn":"2026-01-05"},{"season":1,"episode":2,"watchedOn":"2999-01-05"}]},
    {"ref":"ep:2","kind":"episodes","title":{"media":"tv","name":"Harbor Lights","year":2025},
     "episodes":[{"season":1,"episode":1,"watchedOn":"2026-01-06"}]},
    {"ref":"left:1","kind":"log","title":{"media":"movie","name":"Nowhere","year":2001},
     "watchedOn":"2026-01-01","dated":true,"rating":null,"review":null,"rewatch":false,"liked":false},
    {"ref":"left:2","kind":"log","title":{"media":"movie","name":"Nowhere Else","year":2001},
     "watchedOn":"2026-01-01","dated":true,"rating":null,"review":null,"rewatch":false,"liked":false}
  ]')::jsonb,
  ('[{"key":"k1","name":"' || repeat('n', 150) || '","description":"' || repeat('d', 1500) || '"}]')::jsonb);

select throws_ok($$select pg_temp.apply('log:dated', (select movie from ids))$$,
  'P0001', 'job_not_running', 'apply: refused until the worker has claimed the job');

select is(public.claim_import_job((select id from jobs where n = 1), null), (select id from jobs where n = 1),
  'claim: a null lease still claims');
select ok((select locked_until is not null from public.import_jobs where id = (select id from jobs where n = 1)),
  'claim: a null lease falls back to the default, so the job can be reclaimed later');

-- ---------------------------------------------------------------- logs

select is(pg_temp.apply('log:dated', (select movie from ids)), 'applied', 'log: a dated log is applied');
select is(
  (select l.source || '/' || l.kind || '/' || (l.watched_on = current_date)::text || '/' || l.rating || '/'
          || char_length(l.review) || '/' || l.is_rewatch || '/' || l.liked
     from public.logs l join public.log_import_refs r on r.log_id = l.id
     where r.user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and r.ref = 'log:dated'),
  'import/movie/true/4.5/20000/true/true',
  'log: marked imported, future date clamped to today, review cut to 20,000 characters');
select is(
  (select status || '/' || title_id::text from public.import_items where id = pg_temp.item('log:dated')),
  'applied/' || (select movie from ids), 'log: the item is marked applied with its title');
select is(
  (select payload from public.import_items where id = pg_temp.item('log:dated')),
  '{"kind":"log"}'::jsonb, 'log: once applied, only the kind of the entry is kept (the review copy is gone)');
select is(pg_temp.apply('log:dated', (select movie from ids)), 'gone', 'log: an item already done is not applied twice');
select is(pg_temp.apply('log:undated', (select movie from ids)), 'already_logged',
  'log: an undated log of a title already in the diary is skipped');
select is(
  (select status || '/' || skip_reason from public.import_items where id = pg_temp.item('log:undated')),
  'skipped/already_logged', 'log: the item is marked skipped with the reason');

select is(pg_temp.apply('log:show1', (select show from ids)), 'applied', 'show: creates the show log');
select is(pg_temp.apply('log:show2', (select show from ids)), 'applied', 'show: fills an empty rating');
select is(
  (select kind || '/' || rating || '/' || review from public.logs
     where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and title_id = (select show from ids)),
  'show/4.0/Great', 'show: one show log; only the empty rating was filled, the review kept');
select is(pg_temp.apply('log:show3', (select show from ids)), 'already_logged',
  'show: nothing empty left to fill is a skip');
select is(
  (select count(*) from public.logs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and kind = 'show'),
  1::bigint, 'show: still one show log for the imported show');

-- A show log made in the app is never filled in, even where it is empty (R9).
insert into public.titles (media_type, tmdb_id, name, slug) values ('tv', 990100000, 'App Show', 'app-show');
insert into public.logs (user_id, title_id, kind, source)
select 'aaaaaaaa-0000-0000-0000-0000000000a5', id, 'show', 'app' from public.titles where tmdb_id = 990100000 and media_type = 'tv';
select is(pg_temp.apply('log:appshow', (select id from public.titles where tmdb_id = 990100000 and media_type = 'tv')),
  'already_logged', 'show: an app-made show log is skipped');
select is(
  (select coalesce(rating::text, 'null') || '/' || coalesce(review, 'null') || '/' || source from public.logs l
     join public.titles t on t.id = l.title_id
     where l.user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and t.tmdb_id = 990100000),
  'null/null/app', 'show: the app-made log keeps its empty rating and review');
select is(
  (select count(*) from public.log_import_refs r join public.logs l on l.id = r.log_id
     join public.titles t on t.id = l.title_id where t.tmdb_id = 990100000),
  0::bigint, 'show: the app-made log is not marked as imported');

-- ---------------------------------------------------------------- watchlist, favorites, lists, episodes

select is(pg_temp.apply('wl:1', (select movie2 from ids)), 'applied', 'watchlist: added');
select is(pg_temp.apply('wl:2', (select movie2 from ids)), 'already_on_watchlist', 'watchlist: a repeat is skipped');
select is(
  (select added_at::date from public.watchlist
     where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and title_id = (select movie2 from ids)),
  date '2026-02-01', 'watchlist: keeps the date it was added');
select is(pg_temp.apply('wl:logged', (select movie from ids)), 'already_logged',
  'watchlist: a title the person already logged is skipped');
select ok(
  not exists (select 1 from public.watchlist
    where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and title_id = (select movie from ids)),
  'watchlist: the logged title is not put on the watchlist');

select is(pg_temp.apply('fav:1', (select movie from ids)), 'applied', 'favorite: added when there were none');
select is(pg_temp.apply('fav:2', (select movie2 from ids)), 'applied',
  'favorite: the rest of the same import still go in');
select is(
  (select string_agg(position || ':' || (title_id = (select movie from ids))::text, ',' order by position)
     from public.favorites where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and media_type = 'movie'),
  '1:true,2:false', 'favorite: in their positions');

select is(pg_temp.apply('list:1', (select movie from ids)), 'applied', 'list: first entry creates the list');
select is(
  (select char_length(name) || '/' || char_length(description) || '/' || source from public.lists
     where owner_id = 'aaaaaaaa-0000-0000-0000-0000000000a5'),
  '100/1000/import', 'list: name and description cut to 100 and 1,000 characters, marked imported');
select is(
  (select e.position || '/' || e.note || '/' || (e.added_by = 'aaaaaaaa-0000-0000-0000-0000000000a5')::text
     from public.list_entries e join public.lists l on l.id = e.list_id
     where l.owner_id = 'aaaaaaaa-0000-0000-0000-0000000000a5'),
  '1/First/true', 'list: entry with its note');
select is(pg_temp.apply('list:2', (select movie from ids)), 'already_in_list', 'list: a title twice is skipped');

select is(pg_temp.apply('ep:1', (select show from ids)), 'applied', 'episodes: checked off');
select is(
  (select string_agg(e.season_number || 'x' || e.episode_number || '@' || (w.watched_on <= current_date)::text, ','
                     order by e.episode_number)
     from public.episode_watches w join public.episodes e on e.id = w.episode_id
     where w.user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5'),
  '1x1@true,1x2@true', 'episodes: both rows, dates never in the future');
select is(pg_temp.apply('ep:2', (select show from ids)), 'already_watched', 'episodes: nothing new is a skip');

-- ---------------------------------------------------------------- errors

select throws_ok($$select pg_temp.apply('left:1', 999999999)$$,
  'P0001', 'title_not_found', 'apply: an unknown title is refused');
select is((select status from public.import_items where id = pg_temp.item('left:1')), 'pending',
  'apply: a refused item stays pending');

-- ---------------------------------------------------------------- finish_import_job

select is(public.finish_import_job((select id from jobs where n = 1)), 'more', 'finish: pending items mean more');
update public.import_items set status = 'unmatched' where id = pg_temp.item('left:1');
update public.import_items set status = 'failed', skip_reason = 'tmdb_unavailable' where id = pg_temp.item('left:2');
select is(public.finish_import_job((select id from jobs where n = 1)), 'done', 'finish: nothing pending means done');
select is(
  (select status || '/' || applied || '/' || skipped || '/' || unmatched || '/' || (finished_at is not null)::text
          || '/' || (locked_until is null)::text
     from public.import_jobs where id = (select id from jobs where n = 1)),
  'done/8/7/2/true/true', 'finish: exact counts (failed items count as unmatched), finished, lease cleared');
select is(
  (select count(*) from public.import_items where job_id = (select id from jobs where n = 1)),
  17::bigint, 'finish: counts add up to the items');

-- The person sees failed items in the "pick the right one" list too.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is(
  (select string_agg(name, ',' order by id) from public.unmatched_import_items((select id from jobs where n = 1))),
  'Nowhere,Nowhere Else', 'unmatched_import_items: unmatched and failed items');

-- ---------------------------------------------------------------- match hardening

select throws_ok($$select public.match_import_item(pg_temp.item('left:1'), null)$$,
  'P0001', 'title_not_found', 'match: a missing title is refused with a code');
select throws_ok($$select public.match_import_item(pg_temp.item('left:1'), 999999999)$$,
  'P0001', 'title_not_found', 'match: an unknown title is refused with a code');
select lives_ok($$select public.match_import_item(pg_temp.item('left:1'), (select movie2 from ids))$$,
  'match: a real title still works');
reset role;
select is((select status from public.import_jobs where id = (select id from jobs where n = 1)), 'queued',
  'match: the done job is queued again');
select is(public.claim_import_job((select id from jobs where n = 1), 60), (select id from jobs where n = 1),
  'match: the worker claims it again');

-- A match while the job is running: the item is pending again and the job must not finish.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$select public.match_import_item(pg_temp.item('left:2'), (select movie2 from ids))$$,
  'match: allowed while running');
reset role;
select is(public.finish_import_job((select id from jobs where n = 1)), 'more',
  'finish: an item matched while running keeps the job going');
select is(pg_temp.apply('left:1', (select movie2 from ids)), 'applied', 'match: the picked title is applied');
select is(pg_temp.apply('left:2', (select movie2 from ids)), 'applied', 'match: the second pick too');
select is(public.finish_import_job((select id from jobs where n = 1)), 'done', 'finish: then done');
select is(
  (select applied || '/' || skipped || '/' || unmatched from public.import_jobs where id = (select id from jobs where n = 1)),
  '10/7/0', 'finish: counts updated');

-- ---------------------------------------------------------------- re-import

insert into jobs select 2, pg_temp.start(
  '[{"ref":"log:dated","kind":"log","title":{"media":"movie","name":"The Long Intermission","year":2026},
     "watchedOn":"2026-03-01","dated":true,"rating":1,"review":null,"rewatch":false,"liked":false},
    {"ref":"fav:3","kind":"favorite","title":{"media":"movie","name":"Amélie Rêve","year":2025},"position":3},
    {"ref":"list:1","kind":"list_entry","title":{"media":"movie","name":"The Long Intermission","year":2026},
     "listKey":"k9","position":1,"note":"First"},
    {"ref":"list:full","kind":"list_entry","title":{"media":"movie","name":"Amélie Rêve","year":2025},
     "listKey":"k9","position":2,"note":null},
    {"ref":"cancel:1","kind":"watchlist","title":{"media":"movie","name":"The Long Intermission","year":2026},"addedOn":"2026-02-01"}]'::jsonb,
  ('[{"key":"k9","name":"' || repeat('n', 150) || '","description":null}]')::jsonb);
select public.claim_import_job((select id from jobs where n = 2), 60);

select is(pg_temp.apply('log:dated', (select movie from ids)), 'already_imported',
  'reimport: a log from an earlier import is skipped');
select is(
  (select count(*) from public.logs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and kind = 'movie'),
  3::bigint, 'reimport: no new log');
select is(pg_temp.apply('fav:3', (select movie2 from ids)), 'favorites_already_set',
  'favorite: skipped when the person already had favorites when this import started');
select is(pg_temp.apply('list:1', (select movie from ids)), 'already_in_list',
  'reimport: the same list is reused, not made twice');
select is((select count(*) from public.lists where owner_id = 'aaaaaaaa-0000-0000-0000-0000000000a5'),
  1::bigint, 'reimport: still one list');

-- Fill the list to 500 titles, then one more is refused.
insert into public.titles (media_type, tmdb_id, name, slug)
select 'movie', 990000000 + g, 'Filler ' || g, 'filler-' || g from generate_series(1, 499) g;
insert into public.list_entries (list_id, title_id, position, added_by)
select l.id, t.id, 1 + row_number() over (order by t.tmdb_id), l.owner_id
from public.lists l, public.titles t
where l.owner_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and t.tmdb_id between 990000001 and 990000499;
select is(pg_temp.apply('list:full', (select movie2 from ids)), 'list_full', 'list: stops at 500 entries');

-- A cancelled job writes nothing more.
update public.import_jobs set status = 'cancelled' where id = (select id from jobs where n = 2);
select throws_ok($$select pg_temp.apply('cancel:1', (select movie from ids))$$,
  'P0001', 'import_cancelled', 'apply: a cancelled job is refused');
select is(public.finish_import_job((select id from jobs where n = 2)), 'done', 'finish: a cancelled job is done');
select is((select status from public.import_jobs where id = (select id from jobs where n = 2)), 'cancelled',
  'finish: a cancelled job stays cancelled');


-- ---------------------------------------------------------------- list reuse: only lists an import made

-- A list made in the app with the same name as the file's lists, and a file with two lists of one name.
insert into public.lists (owner_id, name, source) values ('aaaaaaaa-0000-0000-0000-0000000000a5', 'Twin', 'app');
insert into jobs select 3, pg_temp.start(
  '[{"ref":"twin:a","kind":"list_entry","title":{"media":"movie","name":"The Long Intermission","year":2026},
     "listKey":"a","position":1,"note":null},
    {"ref":"twin:b","kind":"list_entry","title":{"media":"movie","name":"The Long Intermission","year":2026},
     "listKey":"b","position":1,"note":null},
    {"ref":"defer:1","kind":"watchlist","title":{"media":"movie","name":"Nowhere","year":2001},"addedOn":"2026-02-01"}]'::jsonb,
  '[{"key":"a","name":"Twin","description":null},{"key":"b","name":"Twin","description":null}]'::jsonb);
select is(public.claim_import_job((select id from jobs where n = 3), 60), (select id from jobs where n = 3),
  'twin: the worker claims the third import');
select is(pg_temp.apply('twin:a', (select movie from ids)), 'applied', 'twin: the first list gets its own new list');
select is(pg_temp.apply('twin:b', (select movie from ids)), 'applied', 'twin: so does the second, same-named one');
select is(
  (select count(*) from public.lists
     where owner_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and name = 'Twin' and source = 'import'),
  2::bigint, 'twin: two same-named lists in one file stay two lists');
select is(
  (select count(*) from public.list_entries e join public.lists l on l.id = e.list_id
     where l.owner_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and l.name = 'Twin' and l.source = 'app'),
  0::bigint, 'twin: a list made in the app with the same name is left untouched');

-- ---------------------------------------------------------------- passing errors: try again later

select ok(not has_function_privilege('authenticated', 'public.defer_import_item(bigint, text)', 'execute'),
  'defer_import_item: not for signed-in users');
select ok(has_function_privilege('service_role', 'public.defer_import_item(bigint, text)', 'execute'),
  'defer_import_item: service role');
select is(public.defer_import_item(pg_temp.item('defer:1'), 'tmdb_unavailable'), 'pending',
  'defer: the first try puts the item back in line');
select is(public.defer_import_item(pg_temp.item('defer:1'), 'tmdb_unavailable'), 'pending',
  'defer: so does the second');
select is(public.defer_import_item(pg_temp.item('defer:1'), 'tmdb_unavailable'), 'failed',
  'defer: the third try fails it');
select is(
  (select status || '/' || attempts || '/' || skip_reason from public.import_items where id = pg_temp.item('defer:1')),
  'failed/3/tmdb_unavailable', 'defer: three tries counted, with the reason');
select is(public.defer_import_item(pg_temp.item('defer:1'), 'tmdb_unavailable'), 'gone',
  'defer: an item that is no longer pending is left alone');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$select public.match_import_item(pg_temp.item('defer:1'), (select movie2 from ids))$$,
  'defer: the person can pick a title for the failed item');
reset role;
select is(
  (select status || '/' || attempts from public.import_items where id = pg_temp.item('defer:1')),
  'pending/0', 'defer: picking a title starts the tries over');

-- ---------------------------------------------------------------- runs that keep breaking

select is((select run_attempts from public.import_jobs where id = (select id from jobs where n = 3)), 1,
  'runs: each claim counts a run');
select is(public.finish_import_job((select id from jobs where n = 3)), 'more', 'runs: an item is still pending');
select is((select run_attempts from public.import_jobs where id = (select id from jobs where n = 3)), 0,
  'runs: a run that gets through a batch starts the count over');
do $$
begin
  for i in 1..5 loop
    update public.import_jobs set locked_until = now() - interval '1 second' where id = (select id from jobs where n = 3);
    perform public.claim_import_job((select id from jobs where n = 3), 60);
  end loop;
end;
$$;
select is((select run_attempts from public.import_jobs where id = (select id from jobs where n = 3)), 5,
  'runs: five runs in a row that never got through a batch');
update public.import_jobs set locked_until = now() - interval '1 second' where id = (select id from jobs where n = 3);
select is(public.claim_import_job((select id from jobs where n = 3), 60), null::bigint,
  'runs: a sixth run is not started');
select is(
  (select status || '/' || (finished_at is not null)::text || '/' || (locked_until is null)::text
     from public.import_jobs where id = (select id from jobs where n = 3)),
  'failed/true/true', 'runs: the stuck job is marked failed');


-- ---------------------------------------------------------------- links in imported reviews

-- A is a new account (just made). An import may carry a review with a link; a direct insert may not.
update public.import_jobs set status = 'cancelled' where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5' and status in ('running', 'pending');
insert into jobs select 4, pg_temp.start(
  '[{"ref":"log:link","kind":"log","title":{"media":"movie","name":"Amélie Rêve","year":2025},
     "watchedOn":"2026-04-01","dated":true,"rating":4,"review":"Reviewed at https://example.com/me","rewatch":false,"liked":false}]'::jsonb,
  '[]'::jsonb);
select public.claim_import_job((select id from jobs where n = 4), 60);
select is(pg_temp.apply('log:link', (select movie2 from ids)), 'applied',
  'import_links: a new account''s imported review with a link is applied');
select is((select count(*) from public.logs where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a5'
             and review = 'Reviewed at https://example.com/me'), 1::bigint,
  'import_links: the review is saved with its link');
select is(coalesce(current_setting('screenbuff.importing', true), ''), 'off',
  'import_links: the flag is switched off again after the item');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok($$insert into public.logs (user_id, title_id, kind, review, source)
  select auth.uid(), (select movie from ids), 'movie', 'see https://spam.example', 'import'$$,
  'P0001', 'links_not_allowed_yet', 'import_links: a direct insert with source=import and a link is still refused');
reset role;

select * from finish();
rollback;
