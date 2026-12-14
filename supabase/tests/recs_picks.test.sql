-- Recommendations: choosing picks (recs_build), reading them (get_my_picks), More like this.
-- Fingerprints here are tiny synthetic vectors: three weights, the other 509 numbers zero.
begin;
select plan(80);

-- ---------------------------------------------------------------- fixtures
-- Picks come only from this file's titles: the seeded pool is set aside (rolled back at the end).
delete from public.recs_pool;

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rp-a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rp-b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rp-c@example.test', '{}', '{}', now(), now()),
  ('dddddddd-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rp-d@example.test', '{}', '{}', now(), now()),
  ('eeeeeeee-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rp-e@example.test', '{}', '{}', now(), now()),
  ('ffffffff-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rp-f@example.test', '{}', '{}', now(), now()),
  ('abababab-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rp-g@example.test', '{}', '{}', now(), now());

insert into public.streaming_providers (id, name, display_priority, country_code)
  values (990001, 'Pickflix', 1, 'US') on conflict do nothing;
insert into public.user_streaming_services (user_id, provider_id)
  values ('aaaaaaaa-0000-0000-0000-0000000000a1', 990001);

-- code -> title id, and which test pool the title belongs to (null = never in the pool).
create temp table fx (code text primary key, id bigint not null, pool_set int);
grant select on fx to public;
create temp sequence fx_tmdb start 991000000;

create function pg_temp.fp(a float8, b float8, c float8) returns extensions.halfvec
language sql immutable as $$
  select (array[a, b, c] || array_fill(0::float8, array[509]))::extensions.vector(512)::extensions.halfvec(512)
$$;

create function pg_temp.add_title(
  p_code text, p_media text, p_vec extensions.halfvec, p_genres text[], p_release date,
  p_keywords text[] default '{}', p_pool_set int default 1) returns bigint
language plpgsql as $$
declare
  tid bigint;
begin
  insert into public.titles (media_type, tmdb_id, name, slug, release_date, genres, original_language)
  values (p_media, nextval('fx_tmdb'),'RP ' || p_code, 'rp-' || lower(p_code),
          p_release, p_genres, 'en')
  returning id into tid;
  insert into fx values (p_code, tid, p_pool_set);
  if p_vec is not null then
    insert into public.title_fingerprints (title_id, embedding, text_md5, model)
      values (tid, p_vec, md5(p_code), 'test');
    insert into public.title_extras (title_id, keywords, origin_countries, fingerprint_text)
      values (tid, p_keywords, '{US}', p_code);
  end if;
  if p_pool_set is not null then
    insert into public.recs_pool (title_id) values (tid);
  end if;
  return tid;
end;
$$;

create function pg_temp.id(p_code text) returns bigint language sql stable as $$
  select id from fx where code = p_code
$$;

create function pg_temp.pick_ids(j jsonb) returns bigint[] language sql immutable as $$
  select coalesce(array_agg((p ->> 'title_id')::bigint order by n), '{}')
  from jsonb_array_elements(j -> 'picks') with ordinality x(p, n)
$$;

-- Loved titles (anchors), one per axis. Not in the pool.
select pg_temp.add_title('AM1', 'movie', pg_temp.fp(1, 0, 0), '{Drama}', '2010-05-01', '{}', null);
select pg_temp.add_title('AM2', 'movie', pg_temp.fp(0, 1, 0), '{Comedy}', '2012-05-01', '{}', null);
select pg_temp.add_title('AT1', 'tv', pg_temp.fp(0, 0, 1), '{Crime}', '2015-05-01', '{drug cartel,heist}', null);

-- Pool set 1. Near AM1 (four, so the cap of three shows); same genre, decade, language, country.
select pg_temp.add_title('P1', 'movie', pg_temp.fp(1, 0.1, 0), '{Drama}', '2011-05-01');
select pg_temp.add_title('P2', 'movie', pg_temp.fp(1, 0.2, 0), '{Drama}', '2011-05-01');
select pg_temp.add_title('P3', 'movie', pg_temp.fp(1, 0.3, 0), '{Drama}', '2011-05-01');
select pg_temp.add_title('P4', 'movie', pg_temp.fp(1, 0.4, 0), '{Drama}', '2011-05-01');
-- Near AM2: two equally near; Q1 streams on A's service. Q1 is added second (higher id), so only
-- the streaming boost can put it first.
select pg_temp.add_title('Q2', 'movie', pg_temp.fp(0.1, 1, 0), '{Comedy}', '2013-05-01');
select pg_temp.add_title('Q1', 'movie', pg_temp.fp(0.1, 1, 0), '{Comedy}', '2013-05-01');
-- Near AT1.
select pg_temp.add_title('R1', 'tv', pg_temp.fp(0, 0.1, 1), '{Crime}', '2016-05-01');
select pg_temp.add_title('R2', 'tv', pg_temp.fp(0.1, 0, 1), '{Crime}', '2016-05-01');
-- Seen or unreleased: the best taste match of all, so they would win if not excluded.
select pg_temp.add_title('S1', 'movie', pg_temp.fp(1, 0.9, 0.9), '{Drama}', '2011-05-01');
select pg_temp.add_title('S2', 'tv', pg_temp.fp(1, 0.9, 0.9), '{Drama}', '2011-05-01');
select pg_temp.add_title('S3', 'tv', pg_temp.fp(1, 0.9, 0.9), '{Drama}', '2011-05-01');
select pg_temp.add_title('S4', 'movie', pg_temp.fp(1, 0.9, 0.9), '{Drama}', '2011-05-01');
select pg_temp.add_title('S5', 'movie', pg_temp.fp(1, 0.9, 0.9), '{Drama}', '2011-05-01');
select pg_temp.add_title('S6', 'movie', pg_temp.fp(1, 0.9, 0.9), '{Drama}', '2011-05-01');
select pg_temp.add_title('S7', 'movie', pg_temp.fp(1, 0.9, 0.9), '{Drama}', null);
select pg_temp.add_title('S8', 'movie', pg_temp.fp(1, 0.9, 0.9), '{Drama}', current_date + 30);
-- Bold: movies that are only somewhat near the TV anchor AT1 (similarity 0.37 and 0.39).
select pg_temp.add_title('B1', 'movie', pg_temp.fp(-0.6, -0.6, 0.34), '{Crime}', '1995-05-01', '{heist,drug cartel}');
select pg_temp.add_title('B2', 'movie', pg_temp.fp(-0.6, -0.55, 0.34), '{Crime}', '2016-05-01', '{friendship}');
-- Too far from every anchor (0.14).
select pg_temp.add_title('B3', 'movie', pg_temp.fp(-1, -1, 0.2), '{Crime}', '2016-05-01');

insert into public.title_availability (title_id, country_code, provider_id, provider_name, kind, display_priority) values
  (pg_temp.id('Q1'), 'US', 990099, 'Otherflix', 'stream', 1),
  (pg_temp.id('Q1'), 'US', 990001, 'Pickflix', 'stream', 5),
  (pg_temp.id('Q2'), 'US', 990002, 'Rentals', 'rent', 1);

insert into public.seasons (title_id, season_number) values (pg_temp.id('S3'), 1);

-- A: three favorites; logged S1 (movie), S2 (show), S3 (a season); marked S4, S5; watchlisted S6.
insert into public.favorites (user_id, media_type, position, title_id) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'movie', 1, pg_temp.id('AM1')),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'movie', 2, pg_temp.id('AM2')),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'tv', 1, pg_temp.id('AT1'));
insert into public.logs (user_id, title_id, kind) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', pg_temp.id('S1'), 'movie'),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', pg_temp.id('S2'), 'show');
insert into public.logs (user_id, title_id, season_id, kind)
  select 'aaaaaaaa-0000-0000-0000-0000000000a1', s.title_id, s.id, 'season'
  from public.seasons s where s.title_id = pg_temp.id('S3');
insert into public.recs_marks (user_id, title_id, mark) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', pg_temp.id('S4'), 'not_interested'),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', pg_temp.id('S5'), 'already_seen');
insert into public.watchlist (user_id, title_id) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', pg_temp.id('S6'));

-- ---------------------------------------------------------------- recs_safe_row_named_reasons
select is(public.recs_build('aaaaaaaa-0000-0000-0000-0000000000a1'), 9,
  'safe_row: A gets 7 safe and 2 bold picks');
select is(
  (select array_agg(f.code order by f.code) from public.recs_picks p join fx f on f.id = p.title_id
    where p.user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and p.row_kind = 'safe'),
  array['P2', 'P3', 'P4', 'Q1', 'Q2', 'R1', 'R2'],
  'safe_row: the three nearest to each anchor, at most three per anchor (P1 left out)');
select ok(not exists (
  select 1 from public.recs_picks p join public.title_fingerprints f on f.title_id = p.title_id
  where p.user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and p.row_kind = 'safe'
    and p.anchor_title_id is distinct from (
      select a.id from fx a join public.title_fingerprints af on af.title_id = a.id
      where a.code in ('AM1', 'AM2', 'AT1')
      order by af.embedding operator(extensions.<=>) f.embedding limit 1)),
  'safe_row: each pick names the anchor it is nearest to');
select ok((select bool_and(method = 'fingerprint_v1' and reason_kind = 'because' and position > 0)
           from public.recs_picks where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and row_kind = 'safe'),
  'safe_row: method fingerprint_v1, reason because');
select is((select max(n)::int from (select count(*) n from public.recs_picks
            where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and row_kind = 'safe'
            group by anchor_title_id) x), 3, 'safe_row: at most three per anchor');
select is((select built_at from public.recs_users where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1'), now(),
  'safe_row: built_at is set');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a1","role":"authenticated"}';
select set_config('rp.a_home', public.get_my_picks('home', 50)::text, true);
select set_config('rp.a_bold', public.get_my_picks('bold', 50)::text, true);
reset role;

select is(current_setting('rp.a_home')::jsonb ->> 'row', 'safe', 'safe_row: home reads the safe row');
select is(jsonb_array_length(current_setting('rp.a_home')::jsonb -> 'picks'), 7, 'safe_row: all seven safe picks');
select is(
  (select p -> 'anchor' from jsonb_array_elements(current_setting('rp.a_home')::jsonb -> 'picks') p
    where (p ->> 'title_id')::bigint = pg_temp.id('P4')),
  jsonb_build_object('title_id', pg_temp.id('AM1'), 'name', 'RP AM1', 'media_type', 'movie', 'tmdb_id',
                     (select tmdb_id from public.titles where id = pg_temp.id('AM1'))),
  'safe_row: the pick carries its anchor');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(current_setting('rp.a_home')::jsonb -> 'picks' -> 0) k),
  array['anchor', 'differences', 'feeling', 'media_type', 'name', 'poster_path', 'reason_kind', 'release_date',
        'slug', 'title_id', 'tmdb_id', 'watch'],
  'safe_row: pick shape');
select ok((select last_home_at is not null from public.recs_users where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1'),
  'safe_row: reading picks records last_home_at');

-- ---------------------------------------------------------------- recs_never_suggests_seen
select ok(not exists (
  select 1 from public.recs_picks p join fx f on f.id = p.title_id
  where p.user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and f.code like 'S%'),
  'never_seen: no logged, marked, watchlisted or unreleased title is saved');
select ok(not (pg_temp.pick_ids(current_setting('rp.a_home')::jsonb)
               && array(select id from fx where code like 'S%')),
  'never_seen: none of them in get_my_picks(home)');

insert into public.logs (user_id, title_id, kind)
  values ('aaaaaaaa-0000-0000-0000-0000000000a1', pg_temp.id('P4'), 'movie');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a1","role":"authenticated"}';
select set_config('rp.a_home2', public.get_my_picks('home', 50)::text, true);
reset role;
select ok(exists (select 1 from public.recs_picks
                  where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and title_id = pg_temp.id('P4')),
  'never_seen: the saved pick is still there until the next build');
select ok(not (pg_temp.id('P4') = any (pg_temp.pick_ids(current_setting('rp.a_home2')::jsonb))),
  'never_seen: but a pick logged after the build is not returned');
select is(jsonb_array_length(current_setting('rp.a_home2')::jsonb -> 'picks'), 6,
  'never_seen: the other six still are');

-- ---------------------------------------------------------------- recs_bold_differences
select results_eq(
  $$select row_kind, reason_kind, feeling, differences, anchor_title_id from public.recs_picks
    where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and title_id = pg_temp.id('B1')$$,
  $$values ('bold'::text, 'feeling'::text, 'criminal-underworld tension'::text,
            array['media:movie', 'decade:1990']::text[], pg_temp.id('AT1'))$$,
  'bold: a movie near a TV anchor sharing a mapped keyword (alphabetically first feeling, differences in order)');
select results_eq(
  $$select row_kind, reason_kind, feeling, differences from public.recs_picks
    where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and title_id = pg_temp.id('B2')$$,
  $$values ('bold'::text, 'difference'::text, null::text, array['media:movie']::text[])$$,
  'bold: no shared mapped keyword gives reason difference');
select ok(not exists (select 1 from public.recs_picks
                      where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and title_id = pg_temp.id('B3')),
  'bold: below 0.33 to every anchor is in neither row');
select ok(not exists (select 1 from public.recs_picks
                      where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and title_id = pg_temp.id('P1')),
  'bold: a leftover with no difference is not bold');
select is(current_setting('rp.a_bold')::jsonb ->> 'row', 'bold', 'bold: get_my_picks(bold) reads the bold row');
select is(
  (select array_agg(p ->> 'reason_kind' order by p ->> 'reason_kind')
     from jsonb_array_elements(current_setting('rp.a_bold')::jsonb -> 'picks') p),
  array['difference', 'feeling'], 'bold: both bold picks, with their reasons');
select is(
  (select p -> 'differences' from jsonb_array_elements(current_setting('rp.a_bold')::jsonb -> 'picks') p
    where (p ->> 'title_id')::bigint = pg_temp.id('B1')),
  '["media:movie", "decade:1990"]'::jsonb, 'bold: differences come through as a list');

-- ---------------------------------------------------------------- recs_streaming_boost
select ok(
  (select position from public.recs_picks where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1'
     and row_kind = 'safe' and title_id = pg_temp.id('Q1'))
  < (select position from public.recs_picks where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1'
     and row_kind = 'safe' and title_id = pg_temp.id('Q2')),
  'streaming: of two equally near, the one on my service ranks first');
select is(
  (select p -> 'watch' from jsonb_array_elements(current_setting('rp.a_home')::jsonb -> 'picks') p
    where (p ->> 'title_id')::bigint = pg_temp.id('Q1')),
  '{"provider_name": "Pickflix", "kind": "stream", "mine": true}'::jsonb,
  'streaming: watch names my own service first');
select is(
  (select p -> 'watch' from jsonb_array_elements(current_setting('rp.a_home')::jsonb -> 'picks') p
    where (p ->> 'title_id')::bigint = pg_temp.id('Q2')),
  '{"provider_name": "Rentals", "kind": "rent", "mine": false}'::jsonb,
  'streaming: otherwise rent');
select is(
  (select p -> 'watch' from jsonb_array_elements(current_setting('rp.a_home')::jsonb -> 'picks') p
    where (p ->> 'title_id')::bigint = pg_temp.id('R1')),
  'null'::jsonb, 'streaming: null when nowhere');

-- ---------------------------------------------------------------- recs_media_mix
-- B logged only shows. Near each of B's three shows: three movies (closer to B's taste) and three shows.
delete from public.recs_pool;
select pg_temp.add_title('BT1', 'tv', pg_temp.fp(1, 0, 0), '{Drama}', '2010-05-01', '{}', null);
select pg_temp.add_title('BT2', 'tv', pg_temp.fp(0, 1, 0), '{Drama}', '2010-05-01', '{}', null);
select pg_temp.add_title('BT3', 'tv', pg_temp.fp(0, 0, 1), '{Drama}', '2010-05-01', '{}', null);
insert into public.logs (user_id, title_id, kind, rating)
  select 'bbbbbbbb-0000-0000-0000-0000000000b2', id, 'show', 5 from fx where code like 'BT%';
select pg_temp.add_title(
  'M' || k.media || ax || j, case k.media when 'M' then 'movie' else 'tv' end,
  case ax when 1 then pg_temp.fp(1, k.off + 0.05 * j, 0)
          when 2 then pg_temp.fp(0, 1, k.off + 0.05 * j)
          else pg_temp.fp(k.off + 0.05 * j, 0, 1) end,
  '{Drama}', '2011-05-01', '{}', 2)
from (values ('M', 0.3::float8), ('T', 0.0::float8)) k(media, off),
     generate_series(1, 3) ax, generate_series(1, 3) j;

select ok(public.recs_build('bbbbbbbb-0000-0000-0000-0000000000b2') > 0, 'media_mix: B gets picks');
select is(
  (select count(*)::int from public.recs_picks p join public.titles t on t.id = p.title_id
    where p.user_id = 'bbbbbbbb-0000-0000-0000-0000000000b2' and p.row_kind = 'safe' and t.media_type = 'tv'),
  9, 'media_mix: three shows per loved show');
select is(
  (select count(*)::int from public.recs_picks p join public.titles t on t.id = p.title_id
    where p.user_id = 'bbbbbbbb-0000-0000-0000-0000000000b2' and p.row_kind = 'safe' and t.media_type = 'movie'),
  0, 'media_mix: no movies in the safe row, though they match the taste more closely');

-- ---------------------------------------------------------------- recs_popular_when_too_little
-- C rated one pool title 4 stars and favorited another: two anchors, not enough. C also logged
-- one without a rating. The logged ones are the most popular; the favorite comes next.
update public.titles set popularity = 999999 where id in (pg_temp.id('MM11'), pg_temp.id('MM12'));
update public.titles set popularity = 999998 where id in (pg_temp.id('S7'), pg_temp.id('S8'));
update public.titles set popularity = 500 where id = pg_temp.id('MT11');
update public.titles set popularity = 600 where id = pg_temp.id('MT12');
insert into public.favorites (user_id, media_type, position, title_id)
  values ('cccccccc-0000-0000-0000-0000000000c3', 'tv', 1, pg_temp.id('MT12'));
insert into public.logs (user_id, title_id, kind, rating) values
  ('cccccccc-0000-0000-0000-0000000000c3', pg_temp.id('MM11'), 'movie', 4),
  ('cccccccc-0000-0000-0000-0000000000c3', pg_temp.id('MM12'), 'movie', null);
select is(public.recs_build('cccccccc-0000-0000-0000-0000000000c3'), 0, 'popular: too little saves nothing');

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000c3","role":"authenticated"}';
select set_config('rp.c_home', public.get_my_picks('home')::text, true);
select set_config('rp.c_bold', public.get_my_picks('bold')::text, true);
reset role;

select is(current_setting('rp.c_home')::jsonb ->> 'row', 'popular', 'popular: home falls back to popular');
select is((current_setting('rp.c_home')::jsonb ->> 'needs_build')::boolean, false, 'popular: two anchors need no build');
select is((pg_temp.pick_ids(current_setting('rp.c_home')::jsonb))[1], pg_temp.id('MT11'),
  'popular: most popular first, from the pool');
select ok(not (pg_temp.pick_ids(current_setting('rp.c_home')::jsonb) && array[pg_temp.id('MM11'), pg_temp.id('MM12')]),
  'popular: no logged titles');
select ok(not (pg_temp.id('MT12') = any (pg_temp.pick_ids(current_setting('rp.c_home')::jsonb))),
  'popular: no favorited titles');
select ok((select bool_and(p ->> 'reason_kind' = 'popular' and p -> 'anchor' = 'null'::jsonb)
           from jsonb_array_elements(current_setting('rp.c_home')::jsonb -> 'picks') p),
  'popular: reason popular, no anchor');
select is(current_setting('rp.c_bold')::jsonb - 'needs_build', '{"row": "bold", "picks": []}'::jsonb,
  'popular: the bold row is empty, never popular');

-- ---------------------------------------------------------------- recs_popular_falls_back_to_titles
delete from public.recs_pool;
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000c3","role":"authenticated"}';
select set_config('rp.c_home2', public.get_my_picks('home')::text, true);
reset role;
select is(current_setting('rp.c_home2')::jsonb ->> 'row', 'popular', 'popular_titles: still popular');
select is(jsonb_array_length(current_setting('rp.c_home2')::jsonb -> 'picks'), 10, 'popular_titles: ten from all titles');
select ok(not (pg_temp.pick_ids(current_setting('rp.c_home2')::jsonb)
               && array[pg_temp.id('MM11'), pg_temp.id('MM12'), pg_temp.id('S7'), pg_temp.id('S8')]),
  'popular_titles: still no seen or unreleased titles');

-- ---------------------------------------------------------------- recs_tapped_pick_survives_rebuild
-- Pool set 1 again, without P2 and P3. A tapped P3 (saved in the first build).
insert into public.recs_pool (title_id) select id from fx where pool_set = 1 and code not in ('P2', 'P3');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a1","role":"authenticated"}';
select public.tap_pick(pg_temp.id('P3'), 'safe');
reset role;
select ok((select tapped_at is not null from public.recs_picks
           where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and title_id = pg_temp.id('P3')),
  'tapped: tap_pick records the tap');
select ok(public.recs_build('aaaaaaaa-0000-0000-0000-0000000000a1') > 0, 'tapped: rebuild');
select is((select position::int from public.recs_picks
           where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and row_kind = 'safe' and title_id = pg_temp.id('P3')),
  1, 'tapped: the tapped pick stays, first');
select ok(not exists (select 1 from public.recs_picks
                      where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1' and title_id in (pg_temp.id('P2'), pg_temp.id('P4'))),
  'tapped: untapped picks are replaced');

-- ---------------------------------------------------------------- recs_needs_build_and_users_to_build
select ok(not ('dddddddd-0000-0000-0000-0000000000d4' = any (public.recs_users_to_build(1000))),
  'needs_build: D is not queued before opening Home');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000d4","role":"authenticated"}';
select is((public.get_my_picks('home') ->> 'needs_build')::boolean, false, 'needs_build: false with no ratings');
reset role;
insert into public.favorites (user_id, media_type, position, title_id) values
  ('dddddddd-0000-0000-0000-0000000000d4', 'movie', 1, pg_temp.id('AM1')),
  ('dddddddd-0000-0000-0000-0000000000d4', 'movie', 2, pg_temp.id('AM2')),
  ('dddddddd-0000-0000-0000-0000000000d4', 'tv', 1, pg_temp.id('AT1'));
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000d4","role":"authenticated"}';
select is((public.get_my_picks('home') ->> 'needs_build')::boolean, true, 'needs_build: true after three favorites');
reset role;
select ok('dddddddd-0000-0000-0000-0000000000d4' = any (public.recs_users_to_build(1000)),
  'needs_build: queued once they have read picks');
select ok(public.recs_build('dddddddd-0000-0000-0000-0000000000d4') > 0, 'needs_build: build');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000d4","role":"authenticated"}';
select is((public.get_my_picks('home') ->> 'needs_build')::boolean, false, 'needs_build: false after the build');
reset role;
select ok(not ('dddddddd-0000-0000-0000-0000000000d4' = any (public.recs_users_to_build(1000))),
  'needs_build: not queued after the build');
select is(public.recs_claim_kick('dddddddd-0000-0000-0000-0000000000d4'), true, 'claim_kick: first kick claimed');
-- D's picks were built a minute ago; a second kick now (say, after an import) is refused but remembered.
update public.recs_users set built_at = now() - interval '1 minute'
  where user_id = 'dddddddd-0000-0000-0000-0000000000d4';
select is(public.recs_claim_kick('dddddddd-0000-0000-0000-0000000000d4'), false, 'claim_kick: not again within 10 minutes');
select is((select wanted_at from public.recs_users where user_id = 'dddddddd-0000-0000-0000-0000000000d4'), now(),
  'claim_kick: a refused kick records that picks are wanted');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000d4","role":"authenticated"}';
select is((public.get_my_picks('home') ->> 'needs_build')::boolean, true,
  'claim_kick: after a refused kick, Home asks for a build again');
reset role;
select ok('dddddddd-0000-0000-0000-0000000000d4' = any (public.recs_users_to_build(1000)),
  'claim_kick: after a refused kick, the nightly run builds them');

-- G opened Home with two favorites and was built (nothing to go on). Then a third favorite.
insert into public.favorites (user_id, media_type, position, title_id) values
  ('abababab-0000-0000-0000-0000000000a7', 'movie', 1, pg_temp.id('AM1')),
  ('abababab-0000-0000-0000-0000000000a7', 'movie', 2, pg_temp.id('AM2'));
set local role authenticated;
set local request.jwt.claims = '{"sub":"abababab-0000-0000-0000-0000000000a7","role":"authenticated"}';
select public.get_my_picks('home');
reset role;
select public.recs_build('abababab-0000-0000-0000-0000000000a7');
insert into public.favorites (user_id, media_type, position, title_id)
  values ('abababab-0000-0000-0000-0000000000a7', 'tv', 1, pg_temp.id('AT1'));
set local role authenticated;
set local request.jwt.claims = '{"sub":"abababab-0000-0000-0000-0000000000a7","role":"authenticated"}';
select is((public.get_my_picks('home') ->> 'needs_build')::boolean, true,
  'needs_build: true on the third favorite, though a too-little build ran today');
reset role;

-- F asked for picks 40 days ago and hasn't opened Home since.
insert into public.recs_users (user_id, last_home_at, wanted_at)
  values ('ffffffff-0000-0000-0000-0000000000f6', now() - interval '40 days', now() - interval '40 days');
select is((public.recs_users_to_build(1000))[1], 'ffffffff-0000-0000-0000-0000000000f6'::uuid,
  'users_to_build: an unmet request is queued, first');
select is(public.recs_build('ffffffff-0000-0000-0000-0000000000f6'), 0, 'users_to_build: F built (nothing to go on)');
select ok(not ('ffffffff-0000-0000-0000-0000000000f6' = any (public.recs_users_to_build(1000))),
  'users_to_build: an old request already built for, from an inactive person, is not queued again');

-- ---------------------------------------------------------------- more_like_this_rows
select pg_temp.add_title('NF', 'movie', null, '{Drama}', '2011-05-01', '{}', null);
set local role anon;
select is((select title_id from public.more_like_this(pg_temp.id('P1')) limit 1), pg_temp.id('P4'),
  'more_like_this: nearest pool title first');
select ok(not exists (select 1 from public.more_like_this(pg_temp.id('P1'), 50)
                      where title_id in (pg_temp.id('P1'), pg_temp.id('S7'), pg_temp.id('S8'))),
  'more_like_this: never itself, never unreleased');
select ok((select count(*) from public.more_like_this(pg_temp.id('P1'), 50)
           where title_id in (pg_temp.id('Q1'), pg_temp.id('R1'), pg_temp.id('R2'))) = 3,
  'more_like_this: signed out drops nothing personal');
reset role;

insert into public.logs (user_id, title_id, kind)
  values ('eeeeeeee-0000-0000-0000-0000000000e5', pg_temp.id('P4'), 'movie');
insert into public.recs_marks (user_id, title_id, mark) values
  ('eeeeeeee-0000-0000-0000-0000000000e5', pg_temp.id('Q1'), 'already_seen'),
  ('eeeeeeee-0000-0000-0000-0000000000e5', pg_temp.id('R1'), 'not_interested');
insert into public.favorites (user_id, media_type, position, title_id)
  values ('eeeeeeee-0000-0000-0000-0000000000e5', 'tv', 1, pg_temp.id('R2'));
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000e5","role":"authenticated"}';
select ok(not exists (select 1 from public.more_like_this(pg_temp.id('P1'), 50)
                      where title_id in (pg_temp.id('P4'), pg_temp.id('Q1'))),
  'more_like_this: signed in drops logged and already seen');
select ok(not exists (select 1 from public.more_like_this(pg_temp.id('P1'), 50) where title_id = pg_temp.id('R2')),
  'more_like_this: signed in drops favorited');
select ok(exists (select 1 from public.more_like_this(pg_temp.id('P1'), 50) where title_id = pg_temp.id('R1')),
  'more_like_this: but keeps not interested');

-- ---------------------------------------------------------------- more_like_this_empty_without_fingerprint
select is((select count(*)::int from public.more_like_this(pg_temp.id('NF'))), 0,
  'more_like_this: no fingerprint, no rows');
reset role;

-- ---------------------------------------------------------------- limits
-- Sixty released pool titles, far from every other fixture.
select pg_temp.add_title('X' || n, 'movie', pg_temp.fp(0, 0, -1 - n * 0.01), '{Drama}', '2011-05-01', '{}', 3)
from generate_series(1, 60) n;
set local role anon;
select is((select count(*)::int from public.more_like_this(pg_temp.id('X1'), 1000)), 24,
  'limits: more_like_this returns at most 24');
select is((select count(*)::int from public.more_like_this(pg_temp.id('X1'), 0)), 1,
  'limits: more_like_this returns at least 1');
reset role;
delete from public.recs_picks where user_id = 'abababab-0000-0000-0000-0000000000a7';
insert into public.recs_picks (user_id, row_kind, position, title_id, reason_kind, score)
  select 'abababab-0000-0000-0000-0000000000a7', 'safe', n, pg_temp.id('X' || n), 'because', 0
  from generate_series(1, 60) n;
set local role authenticated;
set local request.jwt.claims = '{"sub":"abababab-0000-0000-0000-0000000000a7","role":"authenticated"}';
select is(jsonb_array_length(public.get_my_picks('home', 1000) -> 'picks'), 50,
  'limits: get_my_picks returns at most 50');
select is(public.get_my_picks('home', 0) -> 'picks' -> 0 ->> 'title_id', pg_temp.id('X1')::text,
  'limits: get_my_picks returns at least 1 (the saved pick, not popular)');
select is(jsonb_array_length(public.get_my_picks('home', -5) -> 'picks'), 1,
  'limits: a negative limit is treated as 1');
reset role;

-- ---------------------------------------------------------------- recs_build_locked
select ok(not has_function_privilege('authenticated', 'public.recs_build(uuid)', 'execute'), 'locked: recs_build');
select ok(not has_function_privilege('authenticated', 'public.recs_users_to_build(int)', 'execute'),
  'locked: recs_users_to_build');
select ok(not has_function_privilege('authenticated', 'public.recs_claim_kick(uuid)', 'execute'), 'locked: recs_claim_kick');
select ok(not has_function_privilege('anon', 'public.get_my_picks(text, int)', 'execute'), 'locked: get_my_picks needs sign-in');
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.recs_picks where user_id = 'aaaaaaaa-0000-0000-0000-0000000000a1'), 0,
  'locked: B cannot read A''s picks');
select ok((select count(*) from public.recs_picks) > 0, 'locked: B reads their own');
select throws_ok($$update public.recs_picks set score = 0$$, '42501', null, 'locked: picks are not writable');
reset role;

select * from finish();
rollback;
