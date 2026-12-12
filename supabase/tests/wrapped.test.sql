begin;
select plan(36);

-- People: ann (the main account), sam (staff), zed (no logs at all). Plus 200 busy people for the
-- percentile tests. Everything the tests count is made here, so the seed data doesn't matter.
create function public.wr_user(p_id uuid, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = p_id;
end;
$$;

create function public.wr_as(p_user uuid) returns void
language sql
as $$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
grant execute on function public.wr_as(uuid) to authenticated;

create function public.wr_title(p_tmdb int, p_type text, p_rt int, p_genres text[], p_name text) returns bigint
language sql as $$
  insert into public.titles (media_type, tmdb_id, name, slug, runtime_minutes, genres)
  values (p_type, p_tmdb, p_name, 'wr-title-' || p_tmdb, p_rt, p_genres)
  returning id
$$;

create function public.wr_ep(p_title bigint, p_season int, p_n int, p_name text) returns bigint
language plpgsql as $$
declare
  v_season bigint;
  v_id bigint;
begin
  insert into public.seasons (title_id, season_number) values (p_title, p_season)
  on conflict (title_id, season_number) do nothing;
  select id into v_season from public.seasons where title_id = p_title and season_number = p_season;
  insert into public.episodes (tmdb_id, title_id, season_id, season_number, episode_number, name, runtime_minutes, air_date)
  values (710000000 + p_title * 1000 + p_season * 100 + p_n, p_title, v_season, p_season, p_n, p_name, 50, date '2020-01-01')
  returning id into v_id;
  return v_id;
end;
$$;

create function public.wr_log(p_user uuid, p_title bigint, p_kind text, p_on date, p_rating numeric default null,
  p_rewatch boolean default false) returns bigint
language sql as $$
  insert into public.logs (user_id, title_id, kind, watched_on, rating, is_rewatch)
  values (p_user, p_title, p_kind, p_on, p_rating, p_rewatch)
  returning id
$$;

select public.wr_user('aaaaaaaa-0000-0000-0000-0000000000f8', 'wr_ann');
select public.wr_user('bbbbbbbb-0000-0000-0000-0000000000f8', 'wr_sam');
select public.wr_user('cccccccc-0000-0000-0000-0000000000f8', 'wr_zed');
insert into public.staff (user_id) values ('bbbbbbbb-0000-0000-0000-0000000000f8');

create temp table wr as select
  public.wr_title(881000001, 'movie', 120, '{Drama,Comedy}', 'Wr Alpha') as m1,
  public.wr_title(881000002, 'movie', 90, '{Drama}', 'Wr Beta') as m2,
  public.wr_title(881000003, 'movie', 100, '{Comedy}', 'Wr Gamma') as m3,
  public.wr_title(881000004, 'movie', 80, '{Drama}', 'Wr Delta') as m4,
  public.wr_title(881000005, 'tv', 40, '{Drama}', 'Wr Show One') as sh1,
  public.wr_title(881000006, 'tv', 40, '{Drama}', 'Wr Show Two') as sh2,
  public.wr_title(881000007, 'tv', 40, '{Drama}', 'Wr Show Three') as sh3;
grant select on wr to authenticated, anon;

select public.wr_ep((select sh1 from wr), 1, n, 'One ep ' || n) from generate_series(1, 2) n;
select public.wr_ep((select sh2 from wr), 2, 4, 'The Good One');
select public.wr_ep((select sh2 from wr), 2, 5, 'The Second One');
select public.wr_ep((select sh3 from wr), 1, 1, 'Never Picked');

-- ann in 2026: Alpha twice (the second a rewatch), Beta 4.5, Gamma 4.5 (later, so it wins the tie),
-- show One (Top 5 pick, earliest), show Two (Top 5 pick, the most recent one with a Top 5), and show
-- Three (the latest show log, but with no Top 5). That is 7 logs. In 2025: one movie.
select public.wr_log('aaaaaaaa-0000-0000-0000-0000000000f8', (select m1 from wr), 'movie', date '2026-01-10', 3);
select public.wr_log('aaaaaaaa-0000-0000-0000-0000000000f8', (select m1 from wr), 'movie', date '2026-01-20', 3.5, true);
select public.wr_log('aaaaaaaa-0000-0000-0000-0000000000f8', (select m2 from wr), 'movie', date '2026-03-01', 4.5);
select public.wr_log('aaaaaaaa-0000-0000-0000-0000000000f8', (select m3 from wr), 'movie', date '2026-06-01', 4.5);
select public.wr_log('aaaaaaaa-0000-0000-0000-0000000000f8', (select sh1 from wr), 'show', date '2026-02-01');
select public.wr_log('aaaaaaaa-0000-0000-0000-0000000000f8', (select sh2 from wr), 'show', date '2026-05-01');
select public.wr_log('aaaaaaaa-0000-0000-0000-0000000000f8', (select sh3 from wr), 'show', date '2026-09-01');
select public.wr_log('aaaaaaaa-0000-0000-0000-0000000000f8', (select m4 from wr), 'movie', date '2025-04-04');

insert into public.top5_picks (log_id, rank, episode_id)
select l.id, 1, (select e.id from public.episodes e where e.title_id = l.title_id and e.episode_number = 2 and e.season_number = 1)
from public.logs l where l.user_id = 'aaaaaaaa-0000-0000-0000-0000000000f8' and l.title_id = (select sh1 from wr);
insert into public.top5_picks (log_id, rank, episode_id)
select l.id, r.rank, (select e.id from public.episodes e where e.title_id = l.title_id and e.episode_number = r.ep)
from public.logs l, (values (1, 4), (2, 5)) r (rank, ep)
where l.user_id = 'aaaaaaaa-0000-0000-0000-0000000000f8' and l.title_id = (select sh2 from wr);

-- sam (staff): one movie in 2026.
select public.wr_log('bbbbbbbb-0000-0000-0000-0000000000f8', (select m1 from wr), 'movie', date '2026-04-04', 5);

create temp table ann_stats as select public.profile_stats('wr_ann', 2026) as s;
grant select on ann_stats to authenticated;

-- ---------------------------------------------------------------- wrapped_opens_on_time

select set_config('screenbuff.today', '2026-11-30', true);
set local role authenticated;
select public.wr_as('aaaaaaaa-0000-0000-0000-0000000000f8');

select throws_ok($$select public.my_wrapped(2026)$$, 'P0001', 'wrapped_not_ready',
  'wrapped_opens_on_time: the current year is not ready before 1 December');
select lives_ok($$select public.my_wrapped(2025)$$, 'wrapped_opens_on_time: a past year opens on any day');
select throws_ok($$select public.my_wrapped(2027)$$, 'P0001', 'wrapped_not_ready',
  'wrapped_opens_on_time: a future year is refused');
select throws_ok($$select public.my_wrapped(2024)$$, 'P0001', 'no_logs',
  'wrapped_opens_on_time: a year with no logs has no Wrapped');
select is(public.my_wrapped_years(), array[2025], 'wrapped_opens_on_time: the year list leaves out the unopened year');

select public.wr_as('bbbbbbbb-0000-0000-0000-0000000000f8');
select is((public.my_wrapped(2026)->>'logged')::int, 1, 'wrapped_opens_on_time: staff can open it early');
select throws_ok($$select public.my_wrapped(2027)$$, 'P0001', 'wrapped_not_ready',
  'wrapped_opens_on_time: staff still can''t open a future year');
select is(public.my_wrapped_years(), array[2026], 'wrapped_opens_on_time: staff see the early year in the list');

select public.wr_as('cccccccc-0000-0000-0000-0000000000f8');
select throws_ok($$select public.my_wrapped(2025)$$, 'P0001', 'no_logs', 'wrapped_opens_on_time: a person with no logs has none');
select is(public.my_wrapped_years(), array[]::int[], 'wrapped_opens_on_time: and no years to list');

reset role;
select set_config('screenbuff.today', '2026-12-01', true);
set local role authenticated;
select public.wr_as('aaaaaaaa-0000-0000-0000-0000000000f8');
select lives_ok($$select public.my_wrapped(2026)$$, 'wrapped_opens_on_time: it opens on 1 December');
select is(public.my_wrapped_years(), array[2026, 2025], 'wrapped_opens_on_time: the year list then has both, newest first');
reset role;

-- With nothing set, "today" is the US Eastern date (which is what 1 December is counted in).
select set_config('screenbuff.today', '', true);
select is(public.wrapped_today(), (now() at time zone 'America/New_York')::date,
  'wrapped_opens_on_time: with nothing set, today is the US Eastern date');

-- ---------------------------------------------------------------- wrapped_values

select set_config('screenbuff.today', '2026-12-01', true);
set local role authenticated;
select public.wr_as('aaaaaaaa-0000-0000-0000-0000000000f8');
create temp table ann_w as select public.my_wrapped(2026) as w;

select is((select (w->>'year')::int from ann_w), 2026, 'wrapped_values: the year');
select is((select (w->>'logged')::int from ann_w), 7, 'wrapped_values: logged counts every log, rewatches too');
select is((select (w->>'minutes')::int from ann_w),
  (select (s->'minutes'->>'movies')::int + (s->'minutes'->>'tv')::int from ann_stats),
  'wrapped_values: minutes match profile_stats for the year');
select cmp_ok((select (w->>'minutes')::int from ann_w), '>', 0, 'wrapped_values: and there are some');
select is((select w->'top_genre' from ann_w), '{"name":"Drama","count":5}'::jsonb,
  'wrapped_values: top genre by titles logged');
select is((select w->'top_episode' from ann_w),
  '{"season":2,"episode":4,"name":"The Good One","show":"Wr Show Two"}'::jsonb,
  'wrapped_values: top episode is rank 1 of the most recent show review that has a Top 5');
select is((select w->'top_rated' from ann_w), '{"name":"Wr Gamma","rating":4.5}'::jsonb,
  'wrapped_values: top rated breaks ties by the latest log');
select is((select w->'percentile' from ann_w), 'null'::jsonb, 'wrapped_values: no percentile below 200 people');
select is((select count(*)::int from jsonb_object_keys((select w from ann_w))), 7, 'wrapped_values: the shape has seven keys');
reset role;

-- Parity on the harder cases: kim has a season log (show Two, season 2: two aired 50-minute
-- episodes), an episode check-off with no show log (show One, one episode) and a 120-minute movie.
select public.wr_user('dddddddd-0000-0000-0000-0000000000f8', 'wr_kim');
select public.wr_log('dddddddd-0000-0000-0000-0000000000f8', (select m1 from wr), 'movie', date '2026-02-02');
insert into public.logs (user_id, title_id, season_id, kind, watched_on)
select 'dddddddd-0000-0000-0000-0000000000f8', s.title_id, s.id, 'season', date '2026-03-03'
from public.seasons s where s.title_id = (select sh2 from wr) and s.season_number = 2;
insert into public.episode_watches (user_id, episode_id, watched_on)
select 'dddddddd-0000-0000-0000-0000000000f8', e.id, date '2026-04-04'
from public.episodes e where e.title_id = (select sh1 from wr) and e.episode_number = 1;
create temp table kim_stats as select public.profile_stats('wr_kim', 2026) as s;
grant select on kim_stats to authenticated;
set local role authenticated;
select public.wr_as('dddddddd-0000-0000-0000-0000000000f8');
select is((select (s->'minutes'->>'tv')::int from kim_stats), 150,
  'wrapped_values: a season log plus a check-off give 150 TV minutes in profile_stats');
select is((public.my_wrapped(2026)->>'minutes')::int, 270, 'wrapped_values: my_wrapped counts the same 150 plus the 120-minute movie');
select is((public.my_wrapped(2026)->>'minutes')::int,
  (select (s->'minutes'->>'movies')::int + (s->'minutes'->>'tv')::int from kim_stats),
  'wrapped_values: and that equals profile_stats');
reset role;

-- ---------------------------------------------------------------- wrapped_percentile

-- 200 people with logs in 2020: 19 with 50 logs, person 20 ("A") with 30, 80 with 10, person 101 ("M") with 5,
-- and 99 with 1.
-- All inserted in one go. The last person (200) gets their log later, so there are 199 for a moment.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select ('cafe0000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'wrp' || i || '@example.test', '{}', '{}', now(), now()
from generate_series(1, 200) i;

insert into public.logs (user_id, title_id, kind, watched_on)
select ('cafe0000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, (select m1 from wr), 'movie', date '2020-05-05'
from generate_series(1, 199) i
cross join lateral generate_series(1, case
  when i <= 19 then 50 when i = 20 then 30 when i <= 100 then 10 when i = 101 then 5 else 1 end) n;

select set_config('screenbuff.today', '2026-11-30', true);
set local role authenticated;
select public.wr_as('cafe0000-0000-0000-0000-000000000020'); -- person 20, the one with 30
select is((select public.my_wrapped(2020)->'percentile' from (select 1) x), 'null'::jsonb,
  'wrapped_percentile: 199 active people is too few');
reset role;

insert into public.logs (user_id, title_id, kind, watched_on)
values ('cafe0000-0000-0000-0000-000000000200', (select m1 from wr), 'movie', date '2020-05-05');

set local role authenticated;
select public.wr_as('cafe0000-0000-0000-0000-000000000020');
select is((select public.my_wrapped(2020)->'percentile' from (select 1) x), '10'::jsonb,
  'wrapped_percentile: 19 people ahead of 200 is the top 10%');
select public.wr_as('cafe0000-0000-0000-0000-000000000101'); -- person 101, the one with 5
select is((select public.my_wrapped(2020)->'percentile' from (select 1) x), 'null'::jsonb,
  'wrapped_percentile: the middle of the pack gets none');
select public.wr_as('cafe0000-0000-0000-0000-000000000001'); -- person 1, the top
select is((select public.my_wrapped(2020)->'percentile' from (select 1) x), '1'::jsonb,
  'wrapped_percentile: the very top is at least 1');
reset role;

-- ---------------------------------------------------------------- wrapped_is_own_only

select is((select p.pronargs from pg_proc p where p.proname = 'my_wrapped' and p.pronamespace = 'public'::regnamespace), 1::smallint,
  'wrapped_is_own_only: my_wrapped takes only a year');
select is((select p.proargtypes::text from pg_proc p where p.proname = 'my_wrapped' and p.pronamespace = 'public'::regnamespace), '23',
  'wrapped_is_own_only: and that is an integer, not a username');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.my_wrapped(2025)$$, '42501', null, 'wrapped_is_own_only: signed out can''t call it');
select throws_ok($$select public.my_wrapped_years()$$, '42501', null, 'wrapped_is_own_only: or the year list');
reset role;

set local role authenticated;
select throws_ok($$select public.wrapped_today()$$, '42501', null, 'wrapped_is_own_only: the date helper is internal');
select public.wr_as('aaaaaaaa-0000-0000-0000-0000000000f8');
select is((select (public.my_wrapped(2025)->>'logged')::int), 1, 'wrapped_is_own_only: ann sees her own numbers, not sam''s');
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok($$select public.my_wrapped(2025)$$, 'P0001', 'not_authenticated', 'wrapped_is_own_only: a session with no user is refused');
reset role;

select * from finish();
rollback;
