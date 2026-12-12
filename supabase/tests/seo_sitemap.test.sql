begin;
select plan(12);

-- People: sm_ok1..3 are public and in good standing, sm_susp is suspended, sm_ban banned,
-- sm_limited limited, sm_priv private. Show A has Top 5s from ok1, ok2, ok3 (and the private
-- one); show B only from ok1, ok2 plus the suspended and the private one.
-- Everything the tests count is made here, so the seed data doesn't matter.
create function public.sm_user(p_id uuid, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = p_id;
end;
$$;

select public.sm_user('11111111-0000-0000-0000-0000000000a1', 'sm_ok1');
select public.sm_user('11111111-0000-0000-0000-0000000000a2', 'sm_ok2');
select public.sm_user('11111111-0000-0000-0000-0000000000a3', 'sm_ok3');
select public.sm_user('11111111-0000-0000-0000-0000000000a4', 'sm_susp');
select public.sm_user('11111111-0000-0000-0000-0000000000a5', 'sm_ban');
select public.sm_user('11111111-0000-0000-0000-0000000000a6', 'sm_limited');
select public.sm_user('11111111-0000-0000-0000-0000000000a7', 'sm_priv');
update public.profiles set is_private = true where id = '11111111-0000-0000-0000-0000000000a7';
insert into public.account_standings (user_id, suspended_until) values
  ('11111111-0000-0000-0000-0000000000a4', now() + interval '14 days'),
  ('11111111-0000-0000-0000-0000000000a5', 'infinity');
insert into public.account_standings (user_id, limited_until)
values ('11111111-0000-0000-0000-0000000000a6', now() + interval '7 days');

insert into public.titles (media_type, tmdb_id, name, slug)
values ('tv', 800000001, 'SM show A', 'sm-show-a'), ('tv', 800000002, 'SM show B', 'sm-show-b');
insert into public.seasons (title_id, season_number)
select id, 1 from public.titles where tmdb_id in (800000001, 800000002) and media_type = 'tv';
insert into public.episodes (tmdb_id, title_id, season_id, season_number, episode_number, name)
select 800100000 + t.tmdb_id % 10 * 10 + e, t.id, s.id, 1, e, 'SM ' || t.name || ' ep ' || e
from public.titles t
join public.seasons s on s.title_id = t.id
cross join generate_series(1, 2) as e
where t.tmdb_id in (800000001, 800000002) and t.media_type = 'tv';

create function public.sm_ep(p_tmdb int, p_n int) returns bigint
language sql as $$
  select e.id from public.episodes e join public.titles t on t.id = e.title_id
  where t.tmdb_id = p_tmdb and t.media_type = 'tv' and e.episode_number = p_n
$$;

-- One show log per person per show, then their picks: (person, show, [episode numbers in rank order]).
create function public.sm_top5(p_user uuid, p_tmdb int, p_eps int[]) returns void
language plpgsql as $$
declare v_log bigint;
begin
  insert into public.logs (user_id, title_id, kind)
  select p_user, t.id, 'show' from public.titles t where t.tmdb_id = p_tmdb and t.media_type = 'tv'
  returning id into v_log;
  for i in 1 .. array_length(p_eps, 1) loop
    insert into public.top5_picks (log_id, rank, episode_id) values (v_log, i, public.sm_ep(p_tmdb, p_eps[i]));
  end loop;
end;
$$;

select public.sm_top5('11111111-0000-0000-0000-0000000000a1', 800000001, array[1, 2]);
select public.sm_top5('11111111-0000-0000-0000-0000000000a2', 800000001, array[1, 2]);
select public.sm_top5('11111111-0000-0000-0000-0000000000a3', 800000001, array[1]);
select public.sm_top5('11111111-0000-0000-0000-0000000000a7', 800000001, array[1]);
select public.sm_top5('11111111-0000-0000-0000-0000000000a1', 800000002, array[1]);
select public.sm_top5('11111111-0000-0000-0000-0000000000a2', 800000002, array[1]);
select public.sm_top5('11111111-0000-0000-0000-0000000000a4', 800000002, array[1]);
select public.sm_top5('11111111-0000-0000-0000-0000000000a7', 800000002, array[1]);

-- ---------------------------------------------------------------- as a signed-out reader
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

-- sitemap_profiles_lists_only_public_good_standing
select is((select count(*) from public.sitemap_profiles(0, 50000) where username = 'sm_ok1'), 1::bigint, 'sitemap_profiles: public ok1 listed');
select is((select count(*) from public.sitemap_profiles(0, 50000) where username = 'sm_ok3'), 1::bigint, 'sitemap_profiles: public ok3 listed');
select is((select count(*) from public.sitemap_profiles(0, 50000) where username = 'sm_susp'), 0::bigint, 'sitemap_profiles: suspended left out');
select is((select count(*) from public.sitemap_profiles(0, 50000) where username = 'sm_ban'), 0::bigint, 'sitemap_profiles: banned left out');
select is((select count(*) from public.sitemap_profiles(0, 50000) where username = 'sm_limited'), 0::bigint, 'sitemap_profiles: limited left out');
select is((select count(*) from public.sitemap_profiles(0, 50000) where username = 'sm_priv'), 0::bigint, 'sitemap_profiles: private left out');
select is(public.sitemap_profiles_count(), (select count(*)::int from public.sitemap_profiles(0, 50000)), 'sitemap_profiles_count matches the list');
select is((select count(*) from public.sitemap_profiles(0, 1)), 1::bigint, 'sitemap_profiles: limit is respected');
select is((select count(*) from public.sitemap_profiles(0, 0)), 0::bigint, 'sitemap_profiles: limit 0 gives nothing');

-- sitemap_best_episode_shows: 3 public good-standing people needed
select is((select count(*) from public.sitemap_best_episode_shows() where tmdb_id = 800000001), 1::bigint, 'best-episode shows: 3 public fans qualifies');
select is((select count(*) from public.sitemap_best_episode_shows() where tmdb_id = 800000002), 0::bigint, 'best-episode shows: suspended and private fans do not count');

-- best_episodes_fans: how many lists pick each episode (the page counts everyone, private too)
select results_eq(
  $$select episode_number, points, lists_total, fans from public.best_episodes((select id from public.titles where tmdb_id = 800000001 and media_type = 'tv'))$$,
  $$select * from (values (1, 20, 4, 4), (2, 8, 4, 2)) as v(e, p, t, f)$$,
  'best_episodes_fans');

select * from finish();
rollback;
