-- Recommendations: pick history (what was shown), win counting, the staff stats, the data download.
begin;
select plan(29);

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rm-a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000b7', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rm-b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000c7', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rm-c@example.test', '{}', '{}', now(), now()),
  ('dddddddd-0000-0000-0000-0000000000d7', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rm-d@example.test', '{}', '{}', now(), now());
insert into public.staff (user_id) values ('dddddddd-0000-0000-0000-0000000000d7');

-- Titles: A1-A6 are saved picks for A; W1-W7 are for the win counting; X1 is a loved title (anchor).
create temp table fx (code text primary key, id bigint not null);
grant select on fx to public;
create temp sequence fx_tmdb start 992000000;
insert into public.titles (media_type, tmdb_id, name, slug, release_date, genres, original_language)
select 'movie', nextval('fx_tmdb'), 'RM ' || c, 'rm-' || lower(c), '2015-05-01', '{Drama}', 'en'
from unnest(array['A1','A2','A3','A4','A5','A6','W1','W2','W3','W4','W5','W6','W7','W8','X1']) c;
insert into fx select substr(name, 4), id from public.titles where name like 'RM %';
create function pg_temp.id(p_code text) returns bigint language sql stable as $$ select id from fx where code = p_code $$;

-- A has six saved safe picks (A6 is the sixth; the first five are shown below).
insert into public.recs_picks (user_id, row_kind, position, title_id, anchor_title_id, reason_kind, score)
select 'aaaaaaaa-0000-0000-0000-0000000000a7', 'safe', n, pg_temp.id('A' || n), pg_temp.id('X1'), 'because', 1
from generate_series(1, 6) n;
-- B has one saved bold pick, and one mark.
insert into public.recs_picks (user_id, row_kind, position, title_id, anchor_title_id, reason_kind, score)
values ('bbbbbbbb-0000-0000-0000-0000000000b7', 'bold', 1, pg_temp.id('A1'), pg_temp.id('X1'), 'because', 1);
insert into public.recs_marks (user_id, title_id, mark)
values ('bbbbbbbb-0000-0000-0000-0000000000b7', pg_temp.id('A2'), 'already_seen');
insert into public.recs_history (user_id, title_id, row_kind, method, first_shown_at)
values ('bbbbbbbb-0000-0000-0000-0000000000b7', pg_temp.id('A1'), 'bold', 'fingerprint_v1', now());

-- ---------------------------------------------------------------- recs_history_records_shown
select has_table('public', 'recs_history', 'history: the table exists');
select throws_ok($$set local role authenticated; select * from public.recs_history$$, '42501', null,
  'history: people cannot read it directly');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a7","role":"authenticated"}';
select set_config('rm.first', public.get_my_picks('home', 5)::text, true);
reset role;
select is((select count(*)::int from public.recs_history where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7'), 5,
  'history_records_shown: five picks shown, five history rows');
select ok((select bool_and(first_shown_at is not null and method = 'fingerprint_v1' and row_kind = 'safe'
                           and tapped_at is null and dismissed is null)
           from public.recs_history where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7'),
  'history_records_shown: shown time, method and row set; nothing tapped or dismissed');

update public.recs_history set first_shown_at = now() - interval '5 days'
  where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7';
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a7","role":"authenticated"}';
select set_config('rm.second', public.get_my_picks('home', 6)::text, true);
reset role;
select is((select count(*)::int from public.recs_history where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7'), 6,
  'history_records_shown: a later read adds only the new sixth pick');
select is((select count(*)::int from public.recs_history
           where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7' and first_shown_at = now() - interval '5 days'), 5,
  'history_records_shown: first_shown_at of the first five does not change');

-- Popular rows are not recorded.
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000c7","role":"authenticated"}';
select set_config('rm.popular', public.get_my_picks('home', 5)::text, true);
reset role;
select is(current_setting('rm.popular')::jsonb ->> 'row', 'popular', 'history_popular: C gets the popular row');
select is((select count(*)::int from public.recs_history where user_id = 'cccccccc-0000-0000-0000-0000000000c7'), 0,
  'history_popular: and nothing is recorded for it');

-- ---------------------------------------------------------------- recs_win_counts
-- C: history rows back-dated, with logs. (Everything else in the history is set aside.)
delete from public.recs_history;
insert into public.recs_history (user_id, title_id, row_kind, method, first_shown_at, tapped_at, dismissed)
select 'cccccccc-0000-0000-0000-0000000000c7', pg_temp.id(v.code), v.kind, 'fingerprint_v1',
       now() - make_interval(days => v.ago), case when v.tapped then now() - make_interval(days => v.ago - 1) end, v.dismissed
from (values
  ('W1', 'safe', 25, false, null),                 -- logged 10 days later, rated 4: win
  ('W2', 'safe', 80, true,  null),                 -- rated 3: miss
  ('W3', 'safe', 80, false, null),                 -- imported log: miss
  ('W4', 'safe', 20, false, null),                 -- no log, 20 days: still open
  ('W5', 'safe', 70, false, 'already_seen'),       -- no log, 70 days: miss
  ('W6', 'safe', 10, true,  null),                 -- logged, rated 4.5: win
  ('W7', 'bold', 50, true,  'not_interested'),     -- no log, 50 days: still open
  ('W8', 'bold', 40, false, null)                  -- logged, rated 5: win
) v(code, kind, ago, tapped, dismissed);
-- Only the importer can make an imported log.
select set_config('screenbuff.importing', 'on', true);
insert into public.logs (user_id, title_id, kind, rating, source, created_at) values
  ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('W1'), 'movie', 4,   'app',    now() - interval '15 days'),
  ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('W2'), 'movie', 3,   'app',    now() - interval '70 days'),
  ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('W3'), 'movie', 5,   'import', now() - interval '70 days'),
  ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('W6'), 'movie', 4.5, 'app',    now() - interval '5 days'),
  ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('W8'), 'movie', 5,   'app',    now() - interval '10 days');
select set_config('screenbuff.importing', 'off', true);

-- Decided in a different window than shown: A3 shown 35 days ago and won 10 days later (25 days ago);
-- A4 shown 50 days ago, won 40 days ago; A5 shown 75 days ago, no log (a miss 15 days ago);
-- A6 shown 100 days ago, no log (a miss 40 days ago).
insert into public.recs_history (user_id, title_id, row_kind, method, first_shown_at)
select 'cccccccc-0000-0000-0000-0000000000c7', pg_temp.id(v.code), 'safe', 'fingerprint_v1', now() - make_interval(days => v.ago)
from (values ('A3', 35), ('A4', 50), ('A5', 75), ('A6', 100)) v(code, ago);
insert into public.logs (user_id, title_id, kind, rating, source, created_at) values
  ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('A3'), 'movie', 4, 'app', now() - interval '25 days'),
  ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('A4'), 'movie', 4, 'app', now() - interval '40 days');

-- Staff reads the stats.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000d7","role":"authenticated"}';
select set_config('rm.stats', public.recs_stats()::text, true);
reset role;

select is(current_setting('rm.stats')::jsonb #> '{safe,30}',
  '{"shown":3,"tapped":1,"not_interested":0,"already_seen":0,"wins":3,"misses":4,"still_open":1}'::jsonb,
  'win_counts: safe, last 30 days (wins W1, W6, A3 when logged; misses W2, W3, W5, A5 when decided; W4 still open)');
select is(current_setting('rm.stats')::jsonb #> '{safe,90}',
  '{"shown":9,"tapped":2,"not_interested":0,"already_seen":1,"wins":4,"misses":5,"still_open":1}'::jsonb,
  'win_counts: safe, last 90 days (A4 is a win, A6 shown 100 days ago is a miss decided 40 days ago)');
select is(current_setting('rm.stats')::jsonb #> '{bold,30}',
  '{"shown":0,"tapped":0,"not_interested":0,"already_seen":0,"wins":1,"misses":0,"still_open":0}'::jsonb,
  'win_counts: bold, last 30 days (nothing shown, but W8 was won 10 days ago)');
select is(current_setting('rm.stats')::jsonb #> '{bold,90}',
  '{"shown":2,"tapped":1,"not_interested":1,"already_seen":0,"wins":1,"misses":0,"still_open":1}'::jsonb,
  'win_counts: bold, last 90 days');

-- A log made more than 60 days after the pick was shown is not a win.
insert into public.recs_history (user_id, title_id, row_kind, method, first_shown_at)
values ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('A1'), 'safe', 'fingerprint_v1', now() - interval '80 days');
insert into public.logs (user_id, title_id, kind, rating, source, created_at)
values ('cccccccc-0000-0000-0000-0000000000c7', pg_temp.id('A1'), 'movie', 5, 'app', now() - interval '5 days');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000d7","role":"authenticated"}';
select is(public.recs_stats() #>> '{safe,90,wins}', '4', 'win_counts: a log after the 60 days is not a win');
select is(public.recs_stats() #>> '{safe,90,misses}', '6', 'win_counts: it is a miss');
reset role;
delete from public.recs_history where title_id = pg_temp.id('A1');

-- ---------------------------------------------------------------- recs_stats_staff_only
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok($$select public.recs_stats()$$, 'P0001', 'not_staff', 'stats_staff_only: a non-staff person is refused');
reset role;
set local role anon;
select throws_ok($$select public.recs_stats()$$, '42501', null, 'stats_staff_only: signed-out visitors are refused');
reset role;
select is((select array_agg(k order by k) from jsonb_object_keys(current_setting('rm.stats')::jsonb) k),
  array['bold', 'safe'], 'stats_staff_only: rows are safe and bold');
select is((select array_agg(k order by k) from jsonb_object_keys(current_setting('rm.stats')::jsonb -> 'safe') k),
  array['30', '90'], 'stats_staff_only: windows are 30 and 90');
select is((select array_agg(k order by k) from jsonb_object_keys(current_setting('rm.stats')::jsonb #> '{safe,30}') k),
  array['already_seen', 'misses', 'not_interested', 'shown', 'still_open', 'tapped', 'wins'],
  'stats_staff_only: counts only');
select ok(current_setting('rm.stats') !~* 'cccccccc|aaaaaaaa|bbbbbbbb|dddddddd|username',
  'stats_staff_only: no user ids or usernames in the result');

-- ---------------------------------------------------------------- tap and mark reach the history
insert into public.recs_history (user_id, title_id, row_kind, method, first_shown_at)
values ('aaaaaaaa-0000-0000-0000-0000000000a7', pg_temp.id('A1'), 'safe', 'fingerprint_v1', now() - interval '3 days'),
       ('aaaaaaaa-0000-0000-0000-0000000000a7', pg_temp.id('A2'), 'safe', 'fingerprint_v1', now() - interval '3 days');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a7","role":"authenticated"}';
select public.tap_pick(pg_temp.id('A1'), 'safe');
select public.mark_pick(pg_temp.id('A2'), 'not_interested');
reset role;
select ok((select tapped_at is not null from public.recs_history
           where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7' and title_id = pg_temp.id('A1')),
  'tap_history: the tap is recorded');
update public.recs_history set tapped_at = now() - interval '2 days'
  where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7' and title_id = pg_temp.id('A1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a7","role":"authenticated"}';
select public.tap_pick(pg_temp.id('A1'), 'safe');
reset role;
select is((select tapped_at from public.recs_history
           where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7' and title_id = pg_temp.id('A1')),
  now() - interval '2 days', 'tap_history: only the first tap counts');
select is((select dismissed from public.recs_history
           where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a7' and title_id = pg_temp.id('A2')),
  'not_interested', 'mark_history: the mark is recorded on the history row');

-- ---------------------------------------------------------------- recs_export_includes_marks
insert into public.recs_history (user_id, title_id, row_kind, method, first_shown_at)
values ('bbbbbbbb-0000-0000-0000-0000000000b7', pg_temp.id('A1'), 'bold', 'fingerprint_v1', now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a7","role":"authenticated"}';
select set_config('rm.export_a', public.export_my_data()::text, true);
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000b7","role":"authenticated"}';
select set_config('rm.export_b', public.export_my_data()::text, true);
reset role;

select ok(current_setting('rm.export_a')::jsonb ?& array['profile', 'logs', 'top5', 'favorites', 'watchlist', 'lists',
  'comments', 'likes', 'following', 'followers', 'streaming_services', 'notification_settings', 'pick_marks', 'picks_shown'],
  'export: every earlier key is still there, plus pick_marks and picks_shown');
select is(current_setting('rm.export_a')::jsonb -> 'pick_marks' -> 0 ->> 'mark', 'not_interested',
  'export: A has the mark A made');
select is(jsonb_array_length(current_setting('rm.export_a')::jsonb -> 'pick_marks'), 1, 'export: and only that one');
select is((current_setting('rm.export_a')::jsonb -> 'pick_marks' -> 0 -> 'title') - 'tmdb_id',
  '{"media_type":"movie","name":"RM A2"}'::jsonb, 'export: marks name the title by type and name');
select is(jsonb_array_length(current_setting('rm.export_a')::jsonb -> 'picks_shown'), 2,
  'export: A sees its two shown picks, not B''s');
select is((current_setting('rm.export_b')::jsonb -> 'pick_marks' -> 0 ->> 'mark', jsonb_array_length(current_setting('rm.export_b')::jsonb -> 'picks_shown')::text)::text,
  '(already_seen,1)', 'export: B sees only B''s mark and shown pick');

select * from finish();
rollback;
