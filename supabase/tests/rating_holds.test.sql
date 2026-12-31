begin;
select no_plan();

-- Review-bombing alerts (20261220000003_rating_holds.sql, 20261231000001_import_waves.sql).
-- People n_1.. are new accounts, o_1.. have been here a while (10 days, three logs), sam is staff.
-- The films (f1..) and the show (tv) are made here, one per case.
create function public.rh_uid(p_n int) returns uuid language sql immutable
as $$ select ('c7000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$;
grant execute on function public.rh_uid(int) to authenticated, anon;
create function public.rh_new(p_n int) returns uuid language sql immutable as $$ select public.rh_uid(p_n) $$;
create function public.rh_old(p_n int) returns uuid language sql immutable as $$ select public.rh_uid(1000 + p_n) $$;

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select public.rh_uid(n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rh' || n || '@example.test', '{}', '{}', now(), now()
from (select generate_series(1, 80) union all select generate_series(1001, 1080) union all select 9001) x (n);
update public.profiles set username = 'rh_sam' where id = public.rh_uid(9001);
insert into public.staff (user_id) values (public.rh_uid(9001));

create temp table rh (k text primary key, id bigint);
insert into public.titles (tmdb_id, media_type, name, slug, release_date)
select 970000000 + n, 'movie', 'RH film ' || n, 'rh-film-' || n, '1995-01-01' from generate_series(1, 36) n;
insert into rh select 'f' || (tmdb_id - 970000000), id from public.titles where tmdb_id between 970000001 and 970000036 and media_type = 'movie';
insert into public.titles (tmdb_id, media_type, name, slug) values (970000001, 'tv', 'RH show', 'rh-show');
insert into rh select 'tv', id from public.titles where tmdb_id = 970000001 and media_type = 'tv';
insert into public.seasons (title_id, season_number, name) select id, 1, 'Season 1' from rh where k = 'tv';
create function public.rh_id(p_k text) returns bigint language sql stable as $$ select id from pg_temp.rh where k = p_k $$;

update public.profiles set created_at = now() - interval '10 days'
  where id in (select public.rh_old(n) from generate_series(1, 80) n);
insert into public.logs (user_id, title_id, kind, created_at)
select public.rh_old(n), public.rh_id('f30'), 'movie', now() - interval '9 days' from generate_series(1, 80) n, generate_series(1, 3);

-- Ratings p_from..p_to of new ('n') or older ('o') accounts, p_ago before now.
create function public.rh_rate(p_film text, p_who text, p_from int, p_to int, p_rating numeric,
  p_ago interval default '1 hour', p_source text default 'app') returns void language plpgsql as $$
begin
  -- Only the importer can make an imported log.
  perform set_config('screenbuff.importing', case when p_source = 'import' then 'on' else 'off' end, true);
  insert into public.logs (user_id, title_id, kind, rating, created_at, source)
  select case p_who when 'n' then public.rh_new(n) else public.rh_old(n) end, public.rh_id(p_film), 'movie', p_rating, now() - p_ago, p_source
  from generate_series(p_from, p_to) n;
  perform set_config('screenbuff.importing', 'off', true);
end $$;
create function public.rh_hold(p_film text) returns public.rating_holds language sql stable as $$
  select h.* from public.rating_holds h where h.title_id = public.rh_id(p_film) order by h.id desc limit 1 $$;
create function public.rh_flagged(p_film text) returns boolean language sql stable as $$
  select exists (select 1 from public.rating_holds h where h.title_id = public.rh_id(p_film)) $$;
create function public.rh_score(p_film text) returns text language sql stable as $$
  select concat_ws('/', total, average) from public.title_rating_summary(public.rh_id(p_film)) $$;
create function public.rh_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_n is null then '' else json_build_object('sub', public.rh_uid(p_n), 'role', 'authenticated')::text end, true) $$;
grant execute on function public.rh_as(int) to authenticated, anon;

-- The same summary worked out another way: one person at a time, from the plain rows.
create function public.rh_fresh(p_title bigint) returns text language plpgsql stable as $$
declare
  u uuid; r numeric; v_n int := 0; v_sum numeric := 0; v_h int[] := array_fill(0, array[10]);
begin
  for u in select distinct user_id from public.logs where title_id = p_title loop
    select l.rating into r from public.logs l
      where l.user_id = u and l.title_id = p_title and l.kind <> 'season' and l.rating is not null
        and l.id not in (select hl.log_id from public.rating_hold_logs hl where hl.hold_id in
                          (select h.id from public.rating_holds h where h.status = 'kept_out' or (h.status = 'open' and not h.imported)))
      order by l.watched_on desc, l.created_at desc, l.id desc limit 1;
    if found then
      v_n := v_n + 1; v_sum := v_sum + r; v_h[(r * 2)::int] := v_h[(r * 2)::int] + 1;
    end if;
  end loop;
  return row(case when v_n > 0 then round(v_sum / v_n, 2) end, v_n, v_h)::text;
end $$;
create function public.rh_exact(p_film text) returns boolean language sql stable as $$
  select row(s.average, s.total, s.histogram)::text = public.rh_fresh(public.rh_id(p_film)) from public.title_rating_summary(public.rh_id(p_film)) s $$;

-- ---------------------------------------------------------------- off_changes_nothing
select public.rh_rate('f1', 'n', 1, 40, 0.5);
select is(public.ratings_scan(), 0, 'off_changes_nothing: the scan does nothing');
select is(public.rh_flagged('f1'), false, 'off_changes_nothing: no hold');
select is(public.rh_score('f1'), '40/0.50', 'off_changes_nothing: all count');
delete from public.logs where title_id = public.rh_id('f1');
update public.check_settings set enabled = true where id;

-- ---------------------------------------------------------------- all_three_signals_needed, at the edges
-- Enough of them: 29 or 30 people.
select public.rh_rate('f1', 'n', 1, 29, 0.5);
select public.rh_rate('f2', 'n', 1, 30, 0.5);
-- One person many times is one person.
select public.rh_rate('f3', 'n', 1, 29, 0.5), public.rh_rate('f3', 'n', 1, 5, 0.5, '2 hours');
-- Fast: 30 against 168 or 169 in 28 days (6 a day is five times too many to be unusual at 168).
create function public.rh_history(p_film text, p_count int) returns void language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select public.rh_uid(2000 + n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rh' || (2000 + n) || '@example.test', '{}', '{}', now(), now()
  from generate_series(1, p_count) n on conflict do nothing;
  insert into public.logs (user_id, title_id, kind, rating, created_at)
  select public.rh_uid(2000 + n), public.rh_id(p_film), 'movie', 3, now() - interval '2 days' - (n % 25) * interval '1 day' from generate_series(1, p_count) n;
end $$;
select public.rh_history('f4', 168), public.rh_rate('f4', 'n', 1, 30, 0.5);
select public.rh_history('f5', 169), public.rh_rate('f5', 'n', 1, 30, 0.5);
-- At one end: 70 of 100, or 69.
select public.rh_rate('f6', 'n', 1, 70, 2), public.rh_rate('f6', 'o', 1, 30, 3);
select public.rh_rate('f7', 'n', 1, 69, 1), public.rh_rate('f7', 'o', 1, 30, 3), public.rh_rate('f7', 'n', 70, 70, 2.5);
select public.rh_rate('f8', 'n', 1, 70, 4.5), public.rh_rate('f8', 'o', 1, 30, 4);
-- Both ends together aren't one end.
select public.rh_rate('f9', 'n', 1, 20, 0.5), public.rh_rate('f9', 'n', 21, 40, 5);
-- From new accounts: 50 of 100, or 49.
select public.rh_rate('f10', 'n', 1, 50, 0.5), public.rh_rate('f10', 'o', 1, 50, 0.5);
select public.rh_rate('f11', 'n', 1, 49, 0.5), public.rh_rate('f11', 'o', 1, 51, 0.5);
-- Exactly 24 hours old is too old.
select public.rh_rate('f12', 'n', 1, 29, 0.5), public.rh_rate('f12', 'n', 30, 30, 0.5, '24 hours');

select is(public.ratings_scan(), 5, 'all_three_signals_needed: five titles are flagged');
select is(public.rh_flagged('f1'), false, 'all_three_signals_needed: 29 ratings are too few');
select is(public.rh_flagged('f2'), true, 'all_three_signals_needed: 30 are enough');
select is(public.rh_flagged('f3'), false, 'all_three_signals_needed: one person counts once');
select is(public.rh_flagged('f4'), true, 'all_three_signals_needed: exactly five times the usual');
select is(public.rh_flagged('f5'), false, 'all_three_signals_needed: just under five times');
select is(public.rh_flagged('f6'), true, 'all_three_signals_needed: 70% at 2 stars or less');
select is(public.rh_flagged('f7'), false, 'all_three_signals_needed: 69% at one end');
select is(public.rh_flagged('f8'), true, 'all_three_signals_needed: 70% at 4.5 and above');
select is(public.rh_flagged('f9'), false, 'all_three_signals_needed: split between both ends');
select is(public.rh_flagged('f10'), true, 'all_three_signals_needed: 50% from new accounts');
select is(public.rh_flagged('f11'), false, 'all_three_signals_needed: 49% from new accounts');
select is(public.rh_flagged('f12'), false, 'all_three_signals_needed: only the last 24 hours');
select is(public.ratings_scan(), 0, 'all_three_signals_needed: nothing new the second time');

-- ---------------------------------------------------------------- busy_release_not_flagged
select public.rh_rate('f13', 'o', 1, 80, 5), public.rh_rate('f13', 'n', 1, 40, 5);
select public.ratings_scan();
select is(public.rh_flagged('f13'), false, 'busy_release_not_flagged: loved by many, mostly older accounts');

-- ---------------------------------------------------------------- imports_apart
select public.rh_rate('f14', 'n', 1, 40, 0.5, '1 hour', 'import');
-- 29 in the app and an import: still 29.
select public.rh_rate('f15', 'n', 1, 29, 0.5), public.rh_rate('f15', 'n', 30, 40, 0.5, '1 hour', 'import');
-- An imported past isn't a busy past, and imports beside a flood still count.
select public.rh_history('f16', 200);
update public.logs set source = 'import', rated_at = null where title_id = public.rh_id('f16');
select public.rh_rate('f16', 'n', 1, 30, 0.5), public.rh_rate('f16', 'n', 31, 32, 4, '1 hour', 'import');
select is(public.ratings_scan(), 2, 'imports_apart: two flags');
select is(public.rh_flagged('f14'), true, 'imports_apart: a wave of imports is its own');
select is(public.rh_score('f14'), '40/0.50', 'imports_apart: and only an alert: all still count');
select is(public.rh_flagged('f15'), false, 'imports_apart: imports don''t make up the number');
select is(public.rh_flagged('f16'), true, 'imports_apart: not in the history');
select is(public.rh_score('f16'), '202/3.01', 'imports_apart: not left out with the others');

-- ---------------------------------------------------------------- score_leaves_them_out
-- f10: 50 new and 50 older accounts, all half a star.
select is(public.rh_score('f10'), '50/0.50', 'score_leaves_them_out: the older accounts still count, however low');
select is((select count(*)::int from public.rating_hold_logs hl join public.logs l on l.id = hl.log_id
           where hl.hold_id = (public.rh_hold('f10')).id and l.user_id in (select public.rh_old(n) from generate_series(1, 80) n)), 0,
  'score_leaves_them_out: only new accounts are in the hold');
select is(public.rh_score('f4'), '168/3.00', 'score_leaves_them_out: the ratings from before count');
select is((select rating from public.logs where title_id = public.rh_id('f10') and user_id = public.rh_new(1)), 0.5, 'score_leaves_them_out: the rating itself is untouched');
-- What each person had before the window counts again; both of someone's ratings in it are left out.
select public.rh_rate('f17', 'n', 1, 1, 4, '3 days'), public.rh_rate('f17', 'n', 1, 30, 0.5), public.rh_rate('f17', 'n', 2, 2, 1, '2 hours');
select public.ratings_scan();
select is(public.rh_score('f17'), '1/4.00', 'score_leaves_them_out: one person, several ratings');
-- Waiting doesn't let them back in: new is written down when it is flagged.
update public.profiles set created_at = now() - interval '10 days' where id in (select public.rh_new(n) from generate_series(1, 80) n);
insert into public.logs (user_id, title_id, kind, created_at)
select public.rh_new(n), public.rh_id('f30'), 'movie', now() - interval '9 days' from generate_series(1, 50) n, generate_series(1, 3);
select public.ratings_scan();
select is(public.rh_score('f10'), '50/0.50', 'score_leaves_them_out: still out once the accounts are older');
delete from public.logs where title_id = public.rh_id('f30') and user_id in (select public.rh_new(n) from generate_series(1, 80) n);
update public.profiles set created_at = now() where id in (select public.rh_new(n) from generate_series(1, 80) n);
-- Shows: the show's own rating counts, a season's doesn't.
insert into public.logs (user_id, title_id, kind, rating) select public.rh_new(n), public.rh_id('tv'), 'show', 0.5 from generate_series(1, 29) n;
insert into public.logs (user_id, title_id, season_id, kind, rating)
select public.rh_new(n), public.rh_id('tv'), (select min(s.id) from public.seasons s where s.title_id = public.rh_id('tv')), 'season', 0.5 from generate_series(20, 60) n;
select public.ratings_scan();
select is(public.rh_flagged('tv'), false, 'score_leaves_them_out: seasons don''t count toward the number');
insert into public.logs (user_id, title_id, kind, rating) values (public.rh_new(30), public.rh_id('tv'), 'show', 0.5);
select is(public.ratings_scan(), 1, 'score_leaves_them_out: a show');
select is((select count(*)::int from public.rating_hold_logs where hold_id = (public.rh_hold('tv')).id), 30, 'score_leaves_them_out: no seasons in it');

-- The supporter page's "everyone" agrees with the title's score.
update public.profiles set supporter = true where id = public.rh_old(80);
delete from public.logs where user_id = public.rh_old(80) and title_id <> public.rh_id('f30');
select public.rh_rate('f4', 'o', 80, 80, 5);
update public.logs set created_at = now() - interval '5 days', rated_at = now() - interval '5 days' where user_id = public.rh_old(80) and title_id = public.rh_id('f4');
select public.rh_as(1080);
select is((public.supporter_stats() -> 'vsEveryone' ->> 'everyone')::numeric, 3.00, 'score_leaves_them_out: supporter stats agree');
select public.rh_as(null);

-- ---------------------------------------------------------------- later_ratings_join_open_hold
-- f2 has 30 left out. The next day: more new accounts, and older ones.
select public.rh_rate('f2', 'n', 31, 33, 0.5, '0'), public.rh_rate('f2', 'n', 34, 34, 3, '0'), public.rh_rate('f2', 'o', 1, 2, 4, '0');
select is(public.rh_score('f2'), '6/2.08', 'later_ratings_join_open_hold: until the next sweep they count');
select is(public.ratings_scan(), 0, 'later_ratings_join_open_hold: no second case');
select is(public.rh_score('f2'), '2/4.00', 'later_ratings_join_open_hold: new accounts join, older ones count');
select is((select count(*)::int from public.rating_holds where title_id = public.rh_id('f2')), 1, 'later_ratings_join_open_hold: one hold');
select is((public.rh_hold('f2')).stats ->> 'ratings', '36', 'later_ratings_join_open_hold: the numbers follow');
select throws_ok($$insert into public.rating_holds (title_id, window_start, window_end, joins_from, last_rating_at) values (public.rh_id('f2'), now(), now(), now(), now())$$,
  '23505', null, 'later_ratings_join_open_hold: never two open at once');
-- The wave is over a day after its last rating: a later newcomer simply counts.
update public.rating_holds set window_start = window_start - interval '3 days', window_end = window_end - interval '3 days',
  last_rating_at = last_rating_at - interval '3 days' where title_id = public.rh_id('f2');
update public.logs set created_at = created_at - interval '3 days', rated_at = rated_at - interval '3 days' where title_id = public.rh_id('f2');
select public.rh_rate('f2', 'n', 35, 35, 4, '0');
select public.ratings_scan();
select is(public.rh_score('f2'), '3/4.00', 'later_ratings_join_open_hold: not after the wave is over');
-- Unless it starts again: then that day joins the open case, not the quiet days before it.
select public.rh_rate('f2', 'n', 36, 36, 4, '30 hours'), public.rh_rate('f2', 'n', 37, 75, 0.5, '0');
select is(public.ratings_scan(), 0, 'later_ratings_join_open_hold: a second wave, same case');
select is(public.rh_score('f2'), '3/4.00', 'later_ratings_join_open_hold: the quiet days still count');

-- ---------------------------------------------------------------- staff: the case
select is((select count(*)::int from public.moderation_actions where target_kind = 'ratings'), 0, 'staff_case: nothing decided yet');
insert into public.logs (user_id, title_id, kind, rating, review) values (public.rh_old(1), public.rh_id('f29'), 'movie', 3, 'RH words');
delete from public.content_checks where user_id = public.rh_old(1); -- it would be a case of its own
insert into public.reports (reporter_id, target_kind, target_user_id, log_id, reason, snapshot)
select public.rh_old(2), 'review', public.rh_old(1), l.id, r.reason, jsonb_build_object('id', l.id::text, 'review', 'RH words')
from public.logs l cross join (values ('harassment')) r (reason) where l.title_id = public.rh_id('f29');
select public.rh_as(9001);
set local role authenticated;
select is((select array_agg(target_kind order by n) from (select target_kind, row_number() over () n from public.mod_queue()) q where n <= 2),
  array['review', 'ratings'], 'staff_case: below a serious report');
select is((select count(*)::int from public.mod_queue() where case_key like 'ratings:%'),
  (select public.mod_open_count() - 1), 'staff_case: counted among the open cases');
select is((select row(target_user_id, username, report_count, top_reason)::text from public.mod_queue() where preview like 'RH film 10 (1995)%'),
  row(null::uuid, null::text, 0, 'unusual_ratings')::text, 'staff_case: nobody is reported');
reset role;
select is((select preview from public.mod_queue() where case_key = 'ratings:' || (public.rh_hold('f10')).id),
  'RH film 10 (1995) · 100 ratings, 50 from new accounts', 'staff_case: the title and numbers');
create temp table rc as select public.mod_case('ratings:' || (public.rh_hold('f10')).id) as c;
select is((select c -> 'ratings' ->> 'title_name' from rc), 'RH film 10', 'staff_case: title');
select is((select c -> 'ratings' -> 'stats' from rc),
  '{"ratings": 100, "low": 100, "high": 0, "from_new": 50, "usual_per_day": 0.0, "low_max": 2, "high_min": 4.5, "imported": false}'::jsonb, 'staff_case: numbers');
select is((select c -> 'ratings' ->> 'left_out' from rc), '50', 'staff_case: how many are left out');
select is((select c -> 'author' from rc), 'null'::jsonb, 'staff_case: no author');
select throws_ok($$select public.mod_case('ratings:999999999')$$, 'P0001', 'case_not_found', 'staff_case: unknown');
select throws_ok($$select public.mod_case('ratings:abc')$$, 'P0001', 'case_not_found', 'staff_case: not a number');
select throws_ok($$select public.mod_dismiss('ratings:' || (public.rh_hold('f10')).id)$$, 'P0001', 'case_not_found', 'staff_case: an older phone''s Dismiss does nothing');
select throws_ok($$select public.mod_act('ratings:' || (public.rh_hold('f10')).id, true, 'ban', 'other')$$, 'P0001', 'case_not_found', 'staff_case: nor do its other buttons');
select throws_ok($$select public.mod_ratings_decide((public.rh_hold('f10')).id, null)$$, 'P0001', 'invalid_action', 'staff_case: an answer is needed');

-- ---------------------------------------------------------------- count_them_restores
create temp table notices as select count(*) n from public.account_notices;
select lives_ok($$select public.mod_ratings_decide((public.rh_hold('f10')).id, true)$$, 'count_them_restores: works');
select is(public.rh_score('f10'), '100/0.50', 'count_them_restores: all count at once');
select is((public.rh_hold('f10')).status, 'counted', 'count_them_restores: status');
select throws_ok($$select public.mod_ratings_decide((public.rh_hold('f10')).id, false)$$, 'P0001', 'case_not_found', 'count_them_restores: once');
select throws_ok($$select public.mod_case('ratings:' || (public.rh_hold('f10')).id)$$, 'P0001', 'case_not_found', 'count_them_restores: out of the queue');
select is(public.ratings_scan(), 0, 'count_them_restores: the same ratings raise no new case');
select is(public.rh_score('f10'), '100/0.50', 'count_them_restores: and stay counted');
select is((select row(action, username, target_kind, preview, automatic)::text from public.mod_recent(1)),
  row('count_ratings', null::text, 'ratings', 'RH film 10 (1995)', false)::text, 'count_them_restores: in Recent actions');

-- ---------------------------------------------------------------- keep_them_out
select public.mod_ratings_decide((public.rh_hold('f6')).id, false);
select is(public.rh_score('f6'), '30/3.00', 'keep_them_out: they stay out');
select is(public.ratings_scan(), 0, 'keep_them_out: the same ratings raise no new case');
select is((select action from public.mod_recent(1)), 'keep_out_ratings', 'keep_them_out: in Recent actions');
-- Decided an hour ago, and the wave goes on: 29 more are too few, 30 make a new case.
update public.rating_holds set decided_at = now() - interval '30 minutes' where title_id = public.rh_id('f6');
select public.rh_rate('f6', 'n', 1, 29, 0.5, '10 minutes');
select is(public.ratings_scan(), 0, 'keep_them_out: 29 further ratings');
select public.rh_rate('f6', 'n', 30, 30, 0.5, '10 minutes');
select is(public.ratings_scan(), 1, 'keep_them_out: 30 further ratings make a new case');
select is(public.rh_score('f6'), '30/3.00', 'keep_them_out: both waves are out');

-- ---------------------------------------------------------------- undo
select public.mod_undo((select max(id) from public.moderation_actions where action = 'count_ratings'));
select is((public.rh_hold('f10')).status, 'open', 'undo: open again');
select is(public.rh_score('f10'), '50/0.50', 'undo: left out again at once');
select is((select row(action, target_kind, preview)::text from public.mod_recent(1)), row('undo', 'ratings', 'RH film 10 (1995)')::text, 'undo: in Recent actions');
select throws_ok($$select public.mod_undo((select max(id) from public.moderation_actions where action = 'count_ratings'))$$, 'P0001', 'already_undone', 'undo: once');
select throws_ok($$select public.mod_undo((select max(id) from public.moderation_actions where action = 'undo'))$$, 'P0001', 'nothing_to_undo', 'undo: not an undo');
select public.mod_ratings_decide((public.rh_hold('f10')).id, false);
select is(public.rh_score('f10'), '50/0.50', 'undo: decided the other way');
-- f6 has a newer open case: undoing the first makes them one.
create temp table f6 as select min(id) first_id from public.rating_holds where title_id = public.rh_id('f6');
select lives_ok($$select public.mod_undo((select max(id) from public.moderation_actions where action = 'keep_out_ratings' and rating_hold_id = (select first_id from f6)))$$,
  'undo: with a newer case open');
select is((select array_agg(id || status) from public.rating_holds where title_id = public.rh_id('f6')), array[(select first_id || 'open' from f6)], 'undo: they become one case');
select is((select count(*)::int from public.rating_hold_logs where hold_id = (select first_id from f6)), 100, 'undo: with all the ratings of both');
select is(public.rh_score('f6'), '30/3.00', 'undo: the score is the same');
select is((select count(*) from public.account_notices), (select n from notices), 'undo: no author is ever told anything');
select is((select count(*)::int from public.moderation_actions where target_kind = 'ratings' and target_user_id is not null), 0, 'undo: and nobody has a strike');

-- ---------------------------------------------------------------- source_cannot_be_forged
-- Someone signed in says their ratings are imports. They are saved, as what they are.
do $$
begin
  for n in 1..30 loop
    perform public.rh_as(n);
    set local role authenticated;
    insert into public.logs (user_id, title_id, kind, rating, source) values (auth.uid(), (select id from public.titles where slug = 'rh-film-19'), 'movie', 0.5, 'import');
    reset role;
  end loop;
  perform public.rh_as(null);
end $$;
select is((select count(*)::int from public.logs where title_id = public.rh_id('f19') and source = 'app'), 30, 'source_cannot_be_forged: saved as app ratings');
select is(public.ratings_scan(), 1, 'source_cannot_be_forged: and flagged');
-- The spoiler check, the queue's order and the feed don't believe it either.
select public.rh_as(1040);
set local role authenticated;
insert into public.logs (user_id, title_id, kind, rating, review, source)
  values (auth.uid(), (select id from public.titles where slug = 'rh-film-28'), 'movie', 3, 'RH forged', 'import');
reset role;
select is((select row(k.priority, l.source)::text from public.content_checks k join public.logs l on l.id = k.log_id where k.held_body = 'RH forged'),
  row(0, 'app')::text, 'source_cannot_be_forged: its words are checked like any others');
insert into public.follows (follower_id, followee_id, status, accepted_at) values (public.rh_old(41), public.rh_old(40), 'accepted', now());
select public.rh_as(1041);
select is((select count(*)::int from public.feed() f where f.title_id = public.rh_id('f28')), 1, 'source_cannot_be_forged: and it is in the feed');
select public.rh_as(null);
select public.rh_rate('f28', 'o', 42, 42, 3, '0', 'import');
select is((select source from public.logs where title_id = public.rh_id('f28') and user_id = public.rh_old(42)), 'import', 'source_cannot_be_forged: the importer still can');

-- ---------------------------------------------------------------- rated_later
create function public.rh_shift(p_film text, p_by interval) returns void language sql as $$
  update public.logs set created_at = created_at - p_by, rated_at = rated_at - p_by where title_id = public.rh_id(p_film);
  update public.rating_holds set window_start = window_start - p_by, window_end = window_end - p_by,
    last_rating_at = last_rating_at - p_by, decided_at = decided_at - p_by, joins_from = joins_from - p_by, created_at = created_at - p_by where title_id = public.rh_id(p_film);
$$;
create function public.rh_rated(p_film text, p_who uuid) returns timestamptz language sql stable as $$
  select rated_at from public.logs where title_id = public.rh_id(p_film) and user_id = p_who $$;
-- Logs from 25 hours ago without a rating, all rated now. Imported blanks rated by hand are ratings too.
select public.rh_rate('f20', 'n', 1, 15, null, '25 hours'), public.rh_rate('f20', 'n', 16, 30, null, '25 hours', 'import');
select is(public.rh_rated('f20', public.rh_new(1)), null, 'rated_later: no rating, no time');
update public.logs set rating = 0.5 where title_id = public.rh_id('f20');
select is(public.rh_rated('f20', public.rh_new(1)), now(), 'rated_later: the time is when the rating appeared');
select is(public.ratings_scan(), 1, 'rated_later: flagged');
select is(public.rh_score('f20'), '0', 'rated_later: and left out');
-- Old good ratings changed to bad ones.
select public.rh_rate('f21', 'n', 1, 30, 4, '25 hours');
select public.ratings_scan();
select is(public.rh_flagged('f21'), false, 'rated_later: good ones from yesterday');
update public.logs set liked = true, watched_on = watched_on - 1, contains_spoilers = true, rating = rating where title_id = public.rh_id('f21');
select is(public.rh_rated('f21', public.rh_new(1)), now() - interval '25 hours', 'rated_later: other edits, and the same rating again, change nothing');
update public.logs set rating = 0.5 where title_id = public.rh_id('f21');
-- Back and forth is still one rating by one person.
update public.logs set rating = 5 where title_id = public.rh_id('f21');
update public.logs set rating = 0.5 where title_id = public.rh_id('f21');
select is(public.ratings_scan(), 1, 'rated_later: changed today');
select is((public.rh_hold('f21')).stats ->> 'ratings', '30', 'rated_later: each person once');
-- The importer doesn't make anything look recent.
select public.rh_rate('f22', 'n', 1, 30, null, '1 hour', 'import');
select set_config('screenbuff.importing', 'on', true);
update public.logs set rating = 0.5 where title_id = public.rh_id('f22');
select set_config('screenbuff.importing', 'off', true);
select is(public.rh_rated('f22', public.rh_new(1)), null, 'rated_later: filled in by an import, no time');
select is(public.ratings_scan(), 1, 'rated_later: but it counts as imported now');
select is((public.rh_hold('f22')).imported, true, 'rated_later: in a case about imports');
-- Rows from before the column.
select public.rh_rate('f23', 'n', 1, 30, 0.5);
update public.logs set rated_at = null where title_id = public.rh_id('f23');
select is(public.ratings_scan(), 1, 'rated_later: older rows go by when they were logged');
select public.rh_as(1);
set local role authenticated;
select throws_ok($$update public.logs set rated_at = '2020-01-01' where user_id = auth.uid()$$, '42501', null, 'rated_later: nobody can write it');
select throws_ok($$update public.logs set imported_at = now() where user_id = auth.uid()$$, '42501', null, 'rated_later: nor when it was imported');
select throws_ok($$insert into public.logs (user_id, title_id, kind, rating, rated_at) values (auth.uid(), 1, 'movie', 1, '2020-01-01')$$, '42501', null, 'rated_later: nor when logging');
reset role;
select public.rh_as(9001);

-- ---------------------------------------------------------------- held_rating_changes
-- Open or kept out: it stays out. Counted: the new value is a new rating, which a new wave may take.
select public.rh_shift('f23', '10 minutes');
update public.logs set rating = 5 where title_id = public.rh_id('f23') and user_id = public.rh_new(1);
select is(public.rh_rated('f23', public.rh_new(1)), now() - interval '70 minutes', 'held_rating_changes: it keeps its time');
select public.ratings_scan();
select is(public.rh_score('f23'), '0', 'held_rating_changes: still out while open');
select public.mod_ratings_decide((public.rh_hold('f23')).id, false);
select public.rh_shift('f23', '1 hour');
update public.logs set rating = 1 where title_id = public.rh_id('f23');
select is(public.ratings_scan(), 0, 'held_rating_changes: kept out ones raise no new case');
select is(public.rh_score('f23'), '0', 'held_rating_changes: and stay out');
select public.mod_ratings_decide((public.rh_hold('f21')).id, true);
select public.rh_shift('f21', '1 hour');
update public.logs set liked = false where title_id = public.rh_id('f21');
select is(public.ratings_scan(), 0, 'held_rating_changes: counted ones raise none either');
update public.logs set rating = 1 where title_id = public.rh_id('f21');
select is(public.ratings_scan(), 1, 'held_rating_changes: unless they all change');

-- ---------------------------------------------------------------- waves_keep_their_own
-- Three waves a day apart, each decided, then undone and decided again in several orders. The score is
-- compared with the list of waves that should be out (30 people each), and with the independent sum.
create temp table w (film text, wave int, hold bigint);
create function public.rh_wave(p_film text, p_wave int, p_count boolean) returns void language plpgsql as $$
begin
  perform public.rh_shift(p_film, '2 hours');
  perform public.rh_rate(p_film, 'n', p_wave * 20 - 19, p_wave * 20 + 10, 0.5, '1 hour');
  if public.ratings_scan() <> 1 then raise exception 'wave % of % not flagged', p_wave, p_film; end if;
  insert into pg_temp.w values (p_film, p_wave, (public.rh_hold(p_film)).id);
  if p_count is not null then perform public.mod_ratings_decide((public.rh_hold(p_film)).id, p_count); end if;
end $$;
create function public.rh_undo(p_film text, p_wave int) returns void language sql as $$
  select public.mod_undo((select max(a.id) from public.moderation_actions a
    where a.undone_at is null and a.action <> 'undo' and a.rating_hold_id = (select hold from pg_temp.w where film = p_film and wave = p_wave))) $$;
create function public.rh_redo(p_film text, p_wave int, p_count boolean) returns void language sql as $$
  select public.mod_ratings_decide((select hold from pg_temp.w where film = p_film and wave = p_wave), p_count) $$;
-- After every step: right now, and after the next sweep, exactly the waves in p_out are left out.
create function public.rh_out(p_film text, p_out int[], p_what text) returns setof text language plpgsql as $$
declare
  v_logs int := (select count(*) from public.logs where title_id = public.rh_id(p_film));
  v_state text;
begin
  for i in 1..2 loop
    if i = 2 then perform public.ratings_scan(); end if;
    v_state := (select count(*) from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
                where h.title_id = public.rh_id(p_film) and h.status <> 'counted')
      || ' out, ' || case when public.rh_exact(p_film) then 'exact' else 'drifted' end
      || ', ' || (select count(*) - count(distinct hl.log_id) from public.rating_hold_logs hl join public.rating_holds h on h.id = hl.hold_id
                  where h.title_id = public.rh_id(p_film)) || ' twice';
    return next is(v_state, 30 * cardinality(p_out) || ' out, exact, 0 twice', 'waves_keep_their_own: ' || p_film || ', ' || p_what || case i when 2 then ', next sweep' else '' end);
  end loop;
end $$;

select public.rh_wave('f24', 1, false);
select public.rh_wave('f24', 2, true);
select public.rh_out('f24', '{1}', 'keep out 1, count 2');
select public.rh_undo('f24', 1);
select public.rh_out('f24', '{1}', 'undo 1: wave 2 stays counted');
select public.rh_redo('f24', 1, true);
select public.rh_out('f24', '{}', 'count 1 instead');
select public.rh_undo('f24', 2);
select public.rh_out('f24', '{2}', 'undo 2');

select public.rh_wave('f25', 1, true);
select public.rh_wave('f25', 2, false);
select public.rh_undo('f25', 1);
select public.rh_out('f25', '{1,2}', 'count 1, keep out 2, undo 1');
select public.rh_redo('f25', 1, true);
select public.rh_undo('f25', 2);
select public.rh_out('f25', '{2}', 'count 1 again, undo 2');

select public.rh_wave('f26', 1, false);
select public.rh_wave('f26', 2, true);
select public.rh_wave('f26', 3, null);
select public.rh_out('f26', '{1,3}', 'three waves, the last one open');
select public.rh_undo('f26', 1);
select public.rh_out('f26', '{1,3}', 'undo 1: joined with 3, not with 2');
select is((select stats ->> 'ratings' from public.rating_holds where id = (select hold from w where film = 'f26' and wave = 1)), '60', 'waves_keep_their_own: its numbers leave out wave 2');
select is((select count(*)::int from public.rating_holds where title_id = public.rh_id('f26')), 2, 'waves_keep_their_own: one open case, one counted');
select public.rh_redo('f26', 1, true);
select public.rh_out('f26', '{}', 'count those');
select public.rh_undo('f26', 2);
select public.rh_out('f26', '{2}', 'undo 2');
select public.rh_redo('f26', 2, false);
select public.rh_undo('f26', 1);
select public.rh_out('f26', '{1,2,3}', 'keep out 2, undo 1 and 3');

select public.rh_wave('f27', 1, true);
select public.rh_wave('f27', 2, false);
select public.rh_wave('f27', 3, true);
select public.rh_undo('f27', 1);
select public.rh_out('f27', '{1,2}', 'undo the first of three');
-- Someone new who rated between two decisions and wasn't in a wave has always counted, and still does.
select public.rh_redo('f27', 1, false);
select public.rh_shift('f27', '1 hour');
select public.rh_rate('f27', 'n', 75, 75, 4, '30 minutes');
select public.rh_undo('f27', 3);
select public.mod_ratings_decide((select hold from w where film = 'f27' and wave = 3), true);
select public.rh_shift('f27', '1 minute');
select public.rh_undo('f27', 2);
select public.ratings_scan();
select is(public.rh_score('f27'), '31/0.61', 'waves_keep_their_own: a reopened case takes nothing from before a later decision');

-- A merge keeps the earliest window and the latest starting point, whichever case is reopened.
select public.rh_wave('f31', 1, true);
select public.rh_shift('f31', '1 hour');
-- Between the decision about wave 1 and wave 2, someone new rates after a day of quiet: counted.
select public.rh_rate('f31', 'n', 75, 75, 4, '90 minutes');
update public.logs set created_at = now() - interval '150 minutes', rated_at = now() - interval '150 minutes'
  where title_id = public.rh_id('f31') and user_id = public.rh_new(75);
update public.rating_holds set decided_at = now() - interval '2 hours' where title_id = public.rh_id('f31');
select public.rh_wave('f31', 2, null);
select public.rh_undo('f31', 1);
select public.ratings_scan();
select is(public.rh_score('f31'), '1/4.00', 'waves_keep_their_own: someone counted before the second wave stays counted after a merge');
select public.rh_wave('f32', 1, false);
select public.rh_wave('f32', 2, false);
select public.rh_undo('f32', 1), public.rh_undo('f32', 2);
select is((select row(h.id, h.window_start = (select min(x.created_at) from public.logs x where x.title_id = h.title_id) - interval '23 hours', h.stats ->> 'ratings')::text from public.rh_hold('f32') h),
  (select row(hold, true, '50')::text from w where film = 'f32' and wave = 2), 'waves_keep_their_own: one case for both, from the first wave on');

-- ---------------------------------------------------------------- keep_out_numbers
-- What arrived since the last sweep is in the numbers written down.
select public.rh_rate('f1', 'n', 41, 60, 0.5, '30 minutes');
select public.ratings_scan();
select public.rh_rate('f1', 'n', 61, 65, 0.5, '0');
select public.mod_ratings_decide((public.rh_hold('f1')).id, false);
select is((select row(snapshot -> 'stats' ->> 'ratings', snapshot -> 'stats' ->> 'from_new', (snapshot ->> 'window_end')::timestamptz)::text
           from public.moderation_actions where rating_hold_id = (public.rh_hold('f1')).id), row('54', '54', now())::text, 'keep_out_numbers: in the record');
select is((public.rh_hold('f1')).stats ->> 'ratings', '54', 'keep_out_numbers: and on the hold');

-- ---------------------------------------------------------------- imports_alert
-- The same signs as in the app, counted on their own. Nothing is left out unless staff say so.
select public.rh_rate('f33', 'n', 1, 29, 2, '1 hour', 'import');
-- 16 of 30 from older accounts; and 30 people who don't agree.
select public.rh_rate('f34', 'n', 1, 14, 0.5, '1 hour', 'import'), public.rh_rate('f34', 'o', 1, 16, 0.5, '1 hour', 'import');
select public.rh_rate('f35', 'n', 1, 20, 0.5, '1 hour', 'import'), public.rh_rate('f35', 'n', 21, 30, 3.5, '1 hour', 'import');
select is(public.ratings_scan(), 0, 'imports_alert: too few, too few new accounts, or not at one end');
select public.rh_rate('f33', 'n', 30, 30, 2, '1 hour', 'import');
select is(public.ratings_scan(), 1, 'imports_alert: 30 are enough');
select is(public.rh_score('f33'), '30/2.00', 'imports_alert: all still count');
create temp table imp as select (public.rh_hold('f33')).id as id;
select is((select preview from public.mod_queue() where case_key = 'ratings:' || (select id from imp)),
  'RH film 33 (1995) · 30 imported ratings, 30 from new accounts', 'imports_alert: the queue says they are imported');
select is((select row(c -> 'ratings' -> 'stats' ->> 'imported', c -> 'ratings' ->> 'left_out')::text from public.mod_case('ratings:' || (select id from imp)) c),
  row('true', '30')::text, 'imports_alert: so does the case, with how many could be kept out');
select public.rh_rate('f33', 'n', 31, 32, 2, '0', 'import');
select is(public.ratings_scan(), 0, 'imports_alert: later ones join, no second case');
select is((select count(*)::int from public.rating_hold_logs where hold_id = (select id from imp)), 32, 'imports_alert: they are in it');
select is(public.rh_score('f33'), '32/2.00', 'imports_alert: and count');
-- A wave in the app beside it is a case of its own, left out as always.
select public.rh_rate('f33', 'n', 41, 70, 5);
select is(public.ratings_scan(), 1, 'imports_alert: a wave in the app beside it');
select is((select array_agg(h.imported order by h.id) from public.rating_holds h where h.title_id = public.rh_id('f33') and h.status = 'open'), array[true, false], 'imports_alert: two open cases');
select is(public.rh_score('f33'), '32/2.00', 'imports_alert: only the one in the app is left out');
-- Decided and undone, without touching the other.
select public.mod_ratings_decide((select id from imp), false);
select is(public.rh_score('f33'), '0', 'imports_alert: kept out');
select ok(public.rh_exact('f33'), 'imports_alert: kept out, exact');
select is((select row(action, preview)::text from public.mod_recent(1)), row('keep_out_ratings', 'RH film 33 (1995), imported ratings')::text, 'imports_alert: in Recent actions');
update public.logs set rating = 1 where title_id = public.rh_id('f33') and user_id = public.rh_new(1);
select is(public.ratings_scan(), 0, 'imports_alert: kept out ones raise no new case');
select is(public.rh_score('f33'), '0', 'imports_alert: and stay out when changed by hand');
select public.mod_undo((select max(id) from public.moderation_actions where rating_hold_id = (select id from imp) and action = 'keep_out_ratings'));
select is(public.rh_score('f33'), '32/1.97', 'imports_alert: undone, they count again');
select is((select count(*)::int from public.rating_holds where title_id = public.rh_id('f33') and status = 'open'), 2, 'imports_alert: not joined with the case about the app');
select is(public.ratings_scan(), 0, 'imports_alert: the next sweep adds nothing');
select is(public.rh_score('f33'), '32/1.97', 'imports_alert: and changes nothing');
select public.mod_ratings_decide((select id from imp), true);
select is(public.rh_score('f33'), '32/1.97', 'imports_alert: counted');
select is(public.ratings_scan(), 0, 'imports_alert: the same ones raise no new case');
-- The supporter page agrees while an alert is open.
select public.rh_rate('f36', 'o', 80, 80, 4, '30 hours'), public.rh_rate('f36', 'n', 1, 30, 1, '1 hour', 'import');
select public.ratings_scan();
delete from public.logs where user_id = public.rh_old(80) and title_id not in (public.rh_id('f36'), public.rh_id('f30'));
select public.rh_as(1080);
select is((public.supporter_stats() -> 'vsEveryone' ->> 'everyone')::numeric, 1.00, 'imports_alert: supporter stats agree');
select public.rh_as(9001);
select ok(public.rh_exact(k), 'imports_alert: exact, ' || k) from unnest(array['f14', 'f16', 'f22', 'f33', 'f36']) k;

-- ---------------------------------------------------------------- never_drifts
-- Edits, deletions and closed accounts in every state, then every step again.
do $$
declare
  k text;
  a bigint;
begin
  foreach k in array array['f6', 'f8', 'f10', 'f17'] loop
    update public.logs set rating = 5 where title_id = public.rh_id(k) and user_id in (public.rh_new(1), public.rh_old(1));
    update public.logs set rating = null where title_id = public.rh_id(k) and user_id in (public.rh_new(2), public.rh_old(2));
    delete from public.logs where title_id = public.rh_id(k) and user_id in (public.rh_new(3), public.rh_old(3));
    if not public.rh_exact(k) then raise exception 'drift after edits: %', k; end if;
    perform public.ratings_scan();
    if not public.rh_exact(k) then raise exception 'drift after a sweep: %', k; end if;
    if (public.rh_hold(k)).status = 'open' then
      perform public.mod_ratings_decide((public.rh_hold(k)).id, true);
      if not public.rh_exact(k) then raise exception 'drift after counting: %', k; end if;
      update public.logs set rating = 2 where title_id = public.rh_id(k) and user_id in (public.rh_new(2), public.rh_new(4));
      select max(id) into a from public.moderation_actions where rating_hold_id = (public.rh_hold(k)).id and action = 'count_ratings';
      perform public.mod_undo(a);
      if not public.rh_exact(k) then raise exception 'drift after undo: %', k; end if;
      perform public.mod_ratings_decide((public.rh_hold(k)).id, false);
      if not public.rh_exact(k) then raise exception 'drift after keeping out: %', k; end if;
    end if;
  end loop;
end $$;
select ok(public.rh_exact(k), 'never_drifts: ' || k) from unnest(array['f2', 'f4', 'f6', 'f8', 'f10', 'f16', 'f17', 'tv']) k;
-- A held rating changed by its author is still held; one they delete is gone.
select is((select count(*)::int from public.rating_hold_logs where log_id not in (select id from public.logs)), 0, 'never_drifts: deleted ratings leave the hold');
select lives_ok($$delete from auth.users where id = public.rh_new(5)$$, 'never_drifts: a hold doesn''t stop someone deleting their account');
select lives_ok($$delete from public.logs where title_id = public.rh_id('f8')$$, 'never_drifts: nor deleting every rating');
select ok(public.rh_exact(k), 'never_drifts: after a closed account, ' || k) from unnest(array['f2', 'f8', 'f10', 'tv']) k;
update public.profiles set is_private = true where id in (public.rh_old(10), public.rh_new(10));
select ok(public.rh_exact('f10'), 'never_drifts: private accounts count as before');

-- ---------------------------------------------------------------- off_again
update public.check_settings set enabled = false where id;
select public.rh_rate('f18', 'n', 11, 60, 0.5);
select is(public.ratings_scan(), 0, 'off_changes_nothing: switched off again, no new cases');
select lives_ok($$select public.mod_ratings_decide((public.rh_hold('tv')).id, true)$$, 'off_changes_nothing: but an open case can still be decided');

-- ---------------------------------------------------------------- clients_cannot_read
select public.rh_as(1001);
set local role authenticated;
select throws_ok($$select * from public.rating_holds$$, '42501', null, 'clients_cannot_read: holds');
select throws_ok($$select * from public.rating_hold_logs$$, '42501', null, 'clients_cannot_read: whose ratings');
select throws_ok($$select public.ratings_scan()$$, '42501', null, 'clients_cannot_read: the scan');
select throws_ok($$select * from public.rating_flood(1, false, null, now(), now(), true)$$, '42501', null, 'clients_cannot_read: the numbers');
select throws_ok($$select * from public.rating_hold_add(1, 1, false, now(), now())$$, '42501', null, 'clients_cannot_read: adding to a hold');
select throws_ok($$select public.mod_ratings_decide(1, true)$$, '42501', null, 'clients_cannot_read: deciding');
select throws_ok($$select public.mod_case('ratings:1')$$, '42501', null, 'clients_cannot_read: a case');
set local role anon;
select throws_ok($$select * from public.rating_holds$$, '42501', null, 'clients_cannot_read: holds, signed out');
select throws_ok($$select public.mod_ratings_decide(1, true)$$, '42501', null, 'clients_cannot_read: deciding, signed out');
select lives_ok($$select * from public.title_rating_summary(1)$$, 'clients_cannot_read: the score is still for everyone');
reset role;

select * from finish();
rollback;
