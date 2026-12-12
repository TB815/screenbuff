begin;
select plan(50);

-- People (all public unless said): ann (counts and hours), ivy (year filter), hal (top lists),
-- fay (no logs), gus (sparse data); bea is private with cy as an accepted follower and dan as a
-- stranger; dee blocks ann; eve is suspended.
-- Everything the tests count is made here, so the seed data doesn't matter.
create function public.st_user(p_id uuid, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = p_id;
end;
$$;

create function public.st_as(p_user uuid) returns void
language sql
as $$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
grant execute on function public.st_as(uuid) to authenticated;

-- A title with a runtime and genres. Returns its id.
create function public.st_title(p_tmdb int, p_type text, p_rt int, p_genres text[]) returns bigint
language sql as $$
  insert into public.titles (media_type, tmdb_id, name, slug, runtime_minutes, genres)
  values (p_type, p_tmdb, 'ST title ' || p_tmdb, 'st-title-' || p_tmdb, p_rt, p_genres)
  returning id
$$;

-- One episode (the season is made when needed).
create function public.st_ep(p_title bigint, p_season int, p_n int, p_rt int, p_air date) returns bigint
language plpgsql as $$
declare
  v_season bigint;
  v_id bigint;
begin
  insert into public.seasons (title_id, season_number) values (p_title, p_season)
  on conflict (title_id, season_number) do nothing;
  select id into v_season from public.seasons where title_id = p_title and season_number = p_season;
  insert into public.episodes (tmdb_id, title_id, season_id, season_number, episode_number, runtime_minutes, air_date)
  values (700000000 + p_title * 1000 + p_season * 100 + p_n, p_title, v_season, p_season, p_n, p_rt, p_air)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.st_log(p_user uuid, p_title bigint, p_kind text, p_on date,
  p_rating numeric default null, p_rewatch boolean default false, p_through int default null,
  p_season int default null) returns void
language sql as $$
  insert into public.logs (user_id, title_id, kind, watched_on, rating, is_rewatch, watched_through_season, season_id)
  values (p_user, p_title, p_kind, p_on, p_rating, p_rewatch, p_through,
    (select s.id from public.seasons s where s.title_id = p_title and s.season_number = p_season))
$$;

select public.st_user('aaaaaaaa-0000-0000-0000-0000000000f7', 'st_ann');
select public.st_user('bbbbbbbb-0000-0000-0000-0000000000f7', 'st_bea');
select public.st_user('cccccccc-0000-0000-0000-0000000000f7', 'st_cy');
select public.st_user('dddddddd-0000-0000-0000-0000000000f7', 'st_dan');
select public.st_user('eeeeeeee-0000-0000-0000-0000000000f7', 'st_dee');
select public.st_user('ffffffff-0000-0000-0000-0000000000f7', 'st_eve');
select public.st_user('11111111-0000-0000-0000-0000000000f7', 'st_fay');
select public.st_user('22222222-0000-0000-0000-0000000000f7', 'st_gus');
select public.st_user('33333333-0000-0000-0000-0000000000f7', 'st_hal');
select public.st_user('44444444-0000-0000-0000-0000000000f7', 'st_ivy');

-- ---------------------------------------------------------------- stats_counts_and_hours

-- ann: one 120-minute movie logged twice (the second a rewatch); three shows.
create temp table st as select
  public.st_title(880000001, 'movie', 120, '{Drama}') as m1,
  public.st_title(880000002, 'tv', 40, '{Drama}') as show_a,    -- check-offs beat "through season 2"
  public.st_title(880000003, 'tv', 40, '{Drama}') as show_b,    -- "through season 1", no check-offs
  public.st_title(880000004, 'tv', 45, '{Drama}') as show_c;    -- nothing: every aired episode
grant select on st to authenticated, anon;

-- show A: 4 aired 50-minute episodes in each of seasons 1 and 2; ann checked off three.
select public.st_ep((select show_a from st), 1, n, 50, date '2020-01-01') from generate_series(1, 4) n;
select public.st_ep((select show_a from st), 2, n, 50, date '2020-02-01') from generate_series(1, 4) n;
-- show B: season 1 has 2 aired 30-minute episodes and one not aired yet; season 2 has 2 aired.
select public.st_ep((select show_b from st), 1, n, 30, date '2020-01-01') from generate_series(1, 2) n;
select public.st_ep((select show_b from st), 1, 3, 30, current_date + 30);
select public.st_ep((select show_b from st), 2, n, 30, date '2020-02-01') from generate_series(1, 2) n;
-- show C: 2 aired 20-minute episodes, 2 aired with no runtime (the show's 45), 1 not aired, 1 undated.
select public.st_ep((select show_c from st), 1, n, 20, date '2020-01-01') from generate_series(1, 2) n;
select public.st_ep((select show_c from st), 1, n, null, date '2020-01-01') from generate_series(3, 4) n;
select public.st_ep((select show_c from st), 1, 5, 20, current_date + 30);
select public.st_ep((select show_c from st), 1, 6, 20, null);

select public.st_log('aaaaaaaa-0000-0000-0000-0000000000f7', (select m1 from st), 'movie', date '2025-01-05', 4);
select public.st_log('aaaaaaaa-0000-0000-0000-0000000000f7', (select m1 from st), 'movie', date '2025-02-05', 3.5, true);
select public.st_log('aaaaaaaa-0000-0000-0000-0000000000f7', (select show_a from st), 'show', date '2025-03-01', null, false, 2);
select public.st_log('aaaaaaaa-0000-0000-0000-0000000000f7', (select show_b from st), 'show', date '2025-03-01', null, false, 1);
select public.st_log('aaaaaaaa-0000-0000-0000-0000000000f7', (select show_c from st), 'show', date '2025-03-01');
insert into public.episode_watches (user_id, episode_id, watched_on)
select 'aaaaaaaa-0000-0000-0000-0000000000f7', e.id, date '2025-03-02'
from public.episodes e where e.title_id = (select show_a from st) and e.season_number = 1 and e.episode_number <= 3;

create temp table ann as select public.profile_stats('st_ann') as s;

select is((select (s->>'films')::int from ann), 1, 'stats_counts_and_hours: a rewatch does not add a film');
select is((select (s->>'shows')::int from ann), 3, 'stats_counts_and_hours: three shows');
select is((select (s->'minutes'->>'movies')::int from ann), 240, 'stats_counts_and_hours: a rewatch adds its hours');
select is((select (s->'minutes'->>'tv')::int from ann), 340, 'stats_counts_and_hours: tv minutes add up');
select is((select (s->>'episodes')::int from ann), 9, 'stats_counts_and_hours: episodes behind those minutes');
select is(public.stats_minutes_for_show('aaaaaaaa-0000-0000-0000-0000000000f7', (select show_a from st), null), 150,
  'stats_counts_and_hours: check-offs beat "through season 2"');
select is(public.stats_minutes_for_show('aaaaaaaa-0000-0000-0000-0000000000f7', (select show_b from st), null), 60,
  'stats_counts_and_hours: "through season 1" counts only season 1''s aired episodes');
select is(public.stats_minutes_for_show('aaaaaaaa-0000-0000-0000-0000000000f7', (select show_c from st), null), 130,
  'stats_counts_and_hours: no hints counts every aired episode, a missing runtime using the show''s');
select is((select s->'ratings' from ann), '[0,0,0,0,0,0,1,1,0,0]'::jsonb,
  'stats_counts_and_hours: ratings 3.5 and 4.0 land in their buckets');

-- ---------------------------------------------------------------- stats_year_filter

-- ivy: two movies, a show with a check-off in each of 2025 and 2024.
create temp table iv as select
  public.st_title(880000011, 'movie', 100, '{}') as m1,
  public.st_title(880000012, 'movie', 90, '{}') as m2,
  public.st_title(880000013, 'tv', 30, '{}') as sh;
grant select on iv to authenticated, anon;
select public.st_ep((select sh from iv), 1, n, 30, date '2020-01-01') from generate_series(1, 3) n;

select public.st_log('44444444-0000-0000-0000-0000000000f7', (select m1 from iv), 'movie', date '2025-03-10');
select public.st_log('44444444-0000-0000-0000-0000000000f7', (select m1 from iv), 'movie', date '2025-03-20', null, true);
select public.st_log('44444444-0000-0000-0000-0000000000f7', (select m1 from iv), 'movie', date '2024-07-01');
select public.st_log('44444444-0000-0000-0000-0000000000f7', (select m2 from iv), 'movie', date '2025-12-31', 5);
select public.st_log('44444444-0000-0000-0000-0000000000f7', (select sh from iv), 'show', date '2025-06-01');
insert into public.episode_watches (user_id, episode_id, watched_on)
select '44444444-0000-0000-0000-0000000000f7', e.id, case e.episode_number when 1 then date '2025-06-01' else date '2024-06-01' end
from public.episodes e where e.title_id = (select sh from iv) and e.episode_number <= 2;

create temp table iv25 as select public.profile_stats('st_ivy', 2025) as s;
create temp table ivall as select public.profile_stats('st_ivy') as s;

select is((select (s->>'films')::int from iv25), 2, 'stats_year_filter: 2025 counts two movies');
select is((select (s->'minutes'->>'movies')::int from iv25), 290, 'stats_year_filter: only 2025 movie logs add hours');
select is((select (s->'minutes'->>'tv')::int from iv25), 30, 'stats_year_filter: only the check-off from 2025 counts');
select is((select (s->>'episodes')::int from iv25), 1, 'stats_year_filter: one episode in 2025');
select is((select s->'months' from iv25), '[0,0,2,0,0,1,0,0,0,0,0,1]'::jsonb, 'stats_year_filter: logs per month');
select is((select s->'ratings' from iv25), '[0,0,0,0,0,0,0,0,0,1]'::jsonb, 'stats_year_filter: only 2025 ratings');
select is((select s->'years' from iv25), '[2025,2024]'::jsonb, 'stats_year_filter: years with logs, newest first');
select is((select s->'months' from ivall), 'null'::jsonb, 'stats_year_filter: all time has no months');
select is((select (s->>'episodes')::int from ivall), 2, 'stats_year_filter: all time counts both check-offs');
select is((select (s->>'films')::int from ivall), 2, 'stats_year_filter: all time films');

-- ---------------------------------------------------------------- stats_top_lists

create temp table hl as select
  public.st_title(880000021, 'movie', 100, '{Drama,Comedy}') as t1,
  public.st_title(880000022, 'movie', 100, '{Drama}') as t2,
  public.st_title(880000023, 'movie', 100, '{Drama,Comedy}') as t3,
  public.st_title(880000024, 'movie', 100, '{Horror}') as t4,
  public.st_title(880000025, 'tv', 30, '{}') as s1,
  public.st_title(880000026, 'tv', 30, '{}') as s2;
grant select on hl to authenticated, anon;
insert into public.people (tmdb_id, name, slug) values
  (880000101, 'Pat Actor', 'pat-actor'), (880000102, 'Late Billed', 'late-billed'),
  (880000103, 'Once Only', 'once-only'), (880000104, 'Dana Director', 'dana-director'),
  (880000105, 'Solo Director', 'solo-director'), (880000106, 'Cal Creator', 'cal-creator');
-- Pat is billed 1st and 10th (sort_order 0 and 9); Late is billed 11th (10) in three titles.
insert into public.credits (title_id, person_id, kind, role, sort_order)
select (select t1 from hl), id, 'cast', 'A', 0 from public.people where tmdb_id = 880000101
union all select (select t2 from hl), id, 'cast', 'A', 9 from public.people where tmdb_id = 880000101
union all select (select t1 from hl), id, 'cast', 'B', 10 from public.people where tmdb_id = 880000102
union all select (select t2 from hl), id, 'cast', 'B', 10 from public.people where tmdb_id = 880000102
union all select (select t3 from hl), id, 'cast', 'B', 10 from public.people where tmdb_id = 880000102
union all select (select t1 from hl), id, 'cast', 'C', 1 from public.people where tmdb_id = 880000103
union all select (select t1 from hl), id, 'crew', 'Director', 0 from public.people where tmdb_id = 880000104
union all select (select t2 from hl), id, 'crew', 'Director', 0 from public.people where tmdb_id = 880000104
union all select (select t3 from hl), id, 'crew', 'Director', 0 from public.people where tmdb_id = 880000105
union all select (select s1 from hl), id, 'crew', 'Creator', 0 from public.people where tmdb_id = 880000106
union all select (select s2 from hl), id, 'crew', 'Creator', 0 from public.people where tmdb_id = 880000106;

select public.st_log('33333333-0000-0000-0000-0000000000f7', t, 'movie', date '2025-04-01')
from (select t1 as t from hl union all select t1 from hl union all select t2 from hl union all select t3 from hl
      union all select t4 from hl union all select t4 from hl union all select t4 from hl) x;
select public.st_log('33333333-0000-0000-0000-0000000000f7', t, 'show', date '2025-04-01')
from (select s1 as t from hl union all select s2 from hl) x;

create temp table hs as select public.profile_stats('st_hal') as s;

select is((select s->'genres' from hs),
  '[{"name":"Drama","count":3},{"name":"Comedy","count":2},{"name":"Horror","count":1}]'::jsonb,
  'stats_top_lists: genres ranked by distinct titles, not by logs');
select is((select jsonb_agg(a->>'name') from hs, jsonb_array_elements(s->'actors') a), '["Pat Actor"]'::jsonb,
  'stats_top_lists: only people billed in the first 10 and in 2 or more titles');
select is((select (s->'actors'->0->>'count')::int from hs), 2, 'stats_top_lists: the actor''s count');
select is((select (s->'actors'->0->>'id')::bigint from hs), (select id from public.people where tmdb_id = 880000101),
  'stats_top_lists: the actor''s id is the people id');
select is((select jsonb_agg(d->>'name') from hs, jsonb_array_elements(s->'directors') d), '["Cal Creator","Dana Director"]'::jsonb,
  'stats_top_lists: a one-title director is left out, and Creator counts for shows');

-- ---------------------------------------------------------------- stats_empty_and_sparse

create temp table fay_all as select public.profile_stats('st_fay') as s;
select is((select s from fay_all),
  jsonb_build_object('films', 0, 'shows', 0, 'episodes', 0,
    'minutes', jsonb_build_object('movies', 0, 'tv', 0),
    'ratings', '[0,0,0,0,0,0,0,0,0,0]'::jsonb,
    'genres', '[]'::jsonb, 'actors', '[]'::jsonb, 'directors', '[]'::jsonb,
    'months', null, 'years', '[]'::jsonb),
  'stats_empty_and_sparse: no logs gives zeros and empty lists');
select is((select public.profile_stats('st_fay', 2025)->'months'), '[0,0,0,0,0,0,0,0,0,0,0,0]'::jsonb,
  'stats_empty_and_sparse: a year with no logs has twelve zero months');

-- gus: a movie with no runtime or genres, a show with no episodes, a season-only show with
-- runtime-less episodes and no show runtime, and a season-only show where only season 2 is logged.
create temp table gs as select
  public.st_title(880000031, 'movie', null, '{}') as m,
  public.st_title(880000032, 'tv', null, '{}') as no_eps,
  public.st_title(880000033, 'tv', null, '{}') as z,
  public.st_title(880000034, 'tv', 20, '{}') as y;
grant select on gs to authenticated, anon;
select public.st_ep((select z from gs), 1, n, null, date '2020-01-01') from generate_series(1, 3) n;
select public.st_ep((select y from gs), 1, n, null, date '2020-01-01') from generate_series(1, 2) n;
select public.st_ep((select y from gs), 2, n, null, date '2020-01-01') from generate_series(1, 2) n;
select public.st_log('22222222-0000-0000-0000-0000000000f7', (select m from gs), 'movie', date '2025-05-01');
select public.st_log('22222222-0000-0000-0000-0000000000f7', (select no_eps from gs), 'show', date '2025-05-01');
select public.st_log('22222222-0000-0000-0000-0000000000f7', (select z from gs), 'season', date '2025-05-01', null, false, null, 1);
select public.st_log('22222222-0000-0000-0000-0000000000f7', (select y from gs), 'season', date '2025-05-01', null, false, null, 2);

create temp table gus as select public.profile_stats('st_gus', 2025) as s;
select is((select (s->'minutes') from gus), '{"movies":0,"tv":40}'::jsonb,
  'stats_empty_and_sparse: no runtime adds nothing; season logs use the show''s runtime');
select is((select (s->>'episodes')::int from gus), 5, 'stats_empty_and_sparse: season logs count their seasons'' aired episodes');
select is((select (s->>'films')::int || '/' || (s->>'shows') from gus), '1/3', 'stats_empty_and_sparse: titles still count');
select is((select s->'genres' from gus), '[]'::jsonb, 'stats_empty_and_sparse: no genres, no genre list');
select is((select position('null' in s::text) from gus), 0, 'stats_empty_and_sparse: nothing is null');

-- ---------------------------------------------------------------- stats_follow_privacy

update public.profiles set is_private = true where id = 'bbbbbbbb-0000-0000-0000-0000000000f7';
insert into public.follows (follower_id, followee_id, status, accepted_at)
values ('cccccccc-0000-0000-0000-0000000000f7', 'bbbbbbbb-0000-0000-0000-0000000000f7', 'accepted', now());
insert into public.blocks (blocker_id, blocked_id)
values ('eeeeeeee-0000-0000-0000-0000000000f7', 'aaaaaaaa-0000-0000-0000-0000000000f7');
insert into public.account_standings (user_id, suspended_until)
values ('ffffffff-0000-0000-0000-0000000000f7', now() + interval '14 days');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.profile_stats('st_bea')$$, '42501', null, 'stats_follow_privacy: signed out can''t see a private account');
select throws_ok($$select public.profile_stats('st_no_such_person')$$, '42501', null, 'stats_follow_privacy: a missing user looks the same');
select throws_ok($$select public.profile_stats('st_eve')$$, '42501', null, 'stats_follow_privacy: signed out can''t see a suspended account');
select lives_ok($$select public.profile_stats('st_ann')$$, 'stats_follow_privacy: signed out can see a public account');
reset role;

set local role authenticated;
select public.st_as('dddddddd-0000-0000-0000-0000000000f7');
select throws_ok($$select public.profile_stats('st_bea')$$, '42501', null, 'stats_follow_privacy: a non-follower can''t see a private account');
select throws_ok($$select public.profile_stats('st_eve')$$, '42501', null, 'stats_follow_privacy: nobody else sees a suspended account');
select public.st_as('cccccccc-0000-0000-0000-0000000000f7');
select lives_ok($$select public.profile_stats('st_bea')$$, 'stats_follow_privacy: an accepted follower can');
select public.st_as('bbbbbbbb-0000-0000-0000-0000000000f7');
select lives_ok($$select public.profile_stats('st_bea')$$, 'stats_follow_privacy: the person themself can');
select public.st_as('aaaaaaaa-0000-0000-0000-0000000000f7');
select throws_ok($$select public.profile_stats('st_dee')$$, '42501', null, 'stats_follow_privacy: a block hides them from the blocked person');
select public.st_as('eeeeeeee-0000-0000-0000-0000000000f7');
select throws_ok($$select public.profile_stats('st_ann')$$, '42501', null, 'stats_follow_privacy: and the blocker can''t see the blocked person');
select throws_ok($$select public.stats_minutes_for_show('aaaaaaaa-0000-0000-0000-0000000000f7', 1, null)$$,
  '42501', null, 'stats_follow_privacy: the internal helper is not callable');
reset role;

-- The internal helpers are for the other functions only: nobody can call them directly.
select ok(not has_function_privilege('anon', 'public.stats_minutes(uuid, int)', 'execute'), 'stats_helpers_private: anon cannot execute stats_minutes');
select ok(not has_function_privilege('authenticated', 'public.stats_minutes(uuid, int)', 'execute'), 'stats_helpers_private: authenticated cannot execute stats_minutes');
select ok(not has_function_privilege('anon', 'public.stats_episode_set(uuid, bigint, int)', 'execute'), 'stats_helpers_private: anon cannot execute stats_episode_set');
select ok(not has_function_privilege('authenticated', 'public.stats_episode_set(uuid, bigint, int)', 'execute'), 'stats_helpers_private: authenticated cannot execute stats_episode_set');
select ok(not has_function_privilege('anon', 'public.stats_minutes_for_show(uuid, bigint, int)', 'execute'), 'stats_helpers_private: anon cannot execute stats_minutes_for_show');
select ok(not has_function_privilege('authenticated', 'public.stats_minutes_for_show(uuid, bigint, int)', 'execute'), 'stats_helpers_private: authenticated cannot execute stats_minutes_for_show');
select ok(not has_function_privilege('anon', 'public.wrapped_today()', 'execute'), 'stats_helpers_private: anon cannot execute wrapped_today');
select ok(not has_function_privilege('authenticated', 'public.wrapped_today()', 'execute'), 'stats_helpers_private: authenticated cannot execute wrapped_today');

select * from finish();
rollback;
