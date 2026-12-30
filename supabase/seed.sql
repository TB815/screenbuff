-- Local development seed: two test users (password for both: "password123").
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'alice@example.test', extensions.crypt('password123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'bob@example.test', extensions.crypt('password123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'email',
   '{"sub":"11111111-1111-1111-1111-111111111111","email":"alice@example.test","email_verified":true}', now(), now(), now()),
  ('22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', 'email',
   '{"sub":"22222222-2222-2222-2222-222222222222","email":"bob@example.test","email_verified":true}', now(), now(), now());

-- The signup trigger already created both profiles (username null); alice claims hers.
update public.profiles set username = 'alice', display_name = 'Alice'
  where id = '11111111-1111-1111-1111-111111111111';

-- ---------------------------------------------------------------- fictional catalog fixtures
-- Invented titles (tmdb ids 9000000xx) used by tests and local development; never real titles.
insert into public.titles
  (media_type, tmdb_id, name, original_name, slug, overview, release_date, status, runtime_minutes, genres, popularity, number_of_seasons, details_synced_at)
values
  ('movie', 900000001, 'The Long Intermission', null, 'the-long-intermission',
   'A projectionist keeps an empty cinema running through one very long night.',
   '2026-03-01', 'Released', 104, '{Drama,Comedy}', 12, null, now()),
  ('tv', 900000002, 'Harbor Lights', null, 'harbor-lights',
   'Two seasons in a small port town where the lighthouse keeper knows everyone''s secrets.',
   '2025-09-12', 'Returning Series', 45, '{Drama,Mystery}', 20, 2, now()),
  ('movie', 900000003, 'Amélie Rêve', 'Le Fabuleux Rêve d''Amélie Poulain', 'amelie-reve',
   'A daydreaming courier maps the city by the dreams of its residents.',
   '2025-11-07', 'Released', 98, '{Romance,Fantasy}', 8, null, now());

insert into public.seasons (title_id, season_number, name, air_date, episode_count)
select t.id, s, 'Season ' || s, date '2025-09-12' + (s - 1) * 365, 6
from public.titles t, generate_series(1, 2) as s
where t.tmdb_id = 900000002 and t.media_type = 'tv';

insert into public.episodes (tmdb_id, title_id, season_id, season_number, episode_number, name, air_date, runtime_minutes)
select 900002000 + s * 100 + e, t.id, se.id, s, e, 'Episode ' || e,
       date '2025-09-12' + (s - 1) * 365 + (e - 1) * 7, 45
from public.titles t
cross join generate_series(1, 2) as s
cross join generate_series(1, 6) as e
join public.seasons se on se.title_id = t.id and se.season_number = s
where t.tmdb_id = 900000002 and t.media_type = 'tv';

insert into public.people (tmdb_id, name, slug, known_for_department, popularity)
values (900000010, 'Dana Okafor', 'dana-okafor', 'Directing', 5);

insert into public.credits (title_id, person_id, kind, role, department, sort_order)
select t.id, p.id, 'crew', 'Director', 'Directing', 0
from public.titles t, public.people p
where t.tmdb_id in (900000001, 900000003) and t.media_type = 'movie' and p.tmdb_id = 900000010;

-- alice's one review, so following her puts something in the feed. Not of Harbor Lights
-- (tests have alice log that show) or Midnight Cartographers (a web test expects it to be unrated).
insert into public.logs (user_id, title_id, kind, watched_on, rating, review, contains_spoilers, source)
select '11111111-1111-1111-1111-111111111111', t.id, 'movie', current_date, 4,
       'A sweet, strange daydream of a film.', false, 'app'
from public.titles t
where t.tmdb_id = 900000003 and t.media_type = 'movie';

insert into public.streaming_providers (id, name, display_priority, country_code) values
  (900001, 'Lantern+', 1, 'US'),
  (900002, 'Orbit', 2, 'US'),
  (900003, 'Reelhouse', 3, 'US');

-- ---------------------------------------------------------------- established account for e2e
-- Accounts under 3 days old, or with fewer than 3 logs, get 10 comments a day and no links
-- (is_new_account). The comment-paging web test needs an established one: signs in by email code
-- like everyone else, already onboarded, joined long ago, with 3 plain "watched" logs (no rating or
-- review, so no title's community rating or review list changes).
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'e2e_veteran@example.test', extensions.crypt('password123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values
  ('33333333-3333-3333-3333-333333333333', '33333333-3333-3333-3333-333333333333', '33333333-3333-3333-3333-333333333333', 'email',
   '{"sub":"33333333-3333-3333-3333-333333333333","email":"e2e_veteran@example.test","email_verified":true}', now(), now(), now());

update public.profiles
  set username = 'veteran', display_name = 'Veteran', created_at = '2026-01-01', onboarded_at = '2026-01-01'
  where id = '33333333-3333-3333-3333-333333333333';

insert into public.logs (user_id, title_id, kind, watched_on, source)
select '33333333-3333-3333-3333-333333333333', t.id, 'movie', d, 'app'
from public.titles t, (values (date '2026-01-02'), (date '2026-01-03'), (date '2026-01-04')) as v (d)
where t.tmdb_id = 900000003 and t.media_type = 'movie';

-- ---------------------------------------------------------------- staff account for tests
-- The one account that can use the moderation screens (public.staff). In production, Tyler's own
-- account is made staff with one SQL line (docs/runbook.md); no screen can do it.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'e2e_staff@example.test', extensions.crypt('password123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values
  ('44444444-4444-4444-4444-444444444444', '44444444-4444-4444-4444-444444444444', '44444444-4444-4444-4444-444444444444', 'email',
   '{"sub":"44444444-4444-4444-4444-444444444444","email":"e2e_staff@example.test","email_verified":true}', now(), now(), now());

update public.profiles
  set username = 'staffer', display_name = 'Staffer', created_at = '2026-01-01', onboarded_at = '2026-01-01'
  where id = '44444444-4444-4444-4444-444444444444';

insert into public.staff (user_id) values ('44444444-4444-4444-4444-444444444444');

-- ---------------------------------------------------------------- recommendations
-- Four pool-only titles (no test uses them) plus extras and synthetic fingerprints for them and the
-- three fictional titles above (which are not in the pool). Fingerprints are 512 numbers with a few
-- non-zero positions, so similarity is easy to reason about:
--   * The Quiet Ferry is the closest pool title to The Long Intermission (cosine about 0.96), then
--     Midnight Cartographers (about 0.53).
--   * A taste of 2.5 x Long Intermission + 2 x Amelie Reve + 2 x Harbor Lights is closest to The
--     Quiet Ferry of the four pool titles (about 0.75; next is Midnight Cartographers, about 0.57).
--   * Lantern Season is under 0.33 similar to all three original titles (about 0.16 at most).
insert into public.titles
  (media_type, tmdb_id, name, slug, overview, release_date, status, runtime_minutes, genres, popularity, number_of_seasons, details_synced_at)
values
  ('movie', 900000062, 'The Quiet Ferry', 'the-quiet-ferry',
   'A night-shift ferry pilot ferries strangers across a foggy bay and learns their secrets.',
   '2025-04-18', 'Released', 101, '{Drama}', 30, null, now()),
  ('tv', 900000063, 'Saltwater Kings', 'saltwater-kings',
   'Rival fishing families in a cold harbor town fight for one last season of quota.',
   '2024-10-03', 'Returning Series', 50, '{Drama,Crime}', 25, 1, now()),
  ('movie', 900000064, 'Midnight Cartographers', 'midnight-cartographers',
   'Two mapmakers redraw a city after dark, one rooftop at a time.',
   '2025-07-25', 'Released', 112, '{Mystery,Adventure}', 22, null, now()),
  ('tv', 900000065, 'Lantern Season', 'lantern-season',
   'A village festival is overtaken by a very long, very strange winter.',
   '2025-01-10', 'Returning Series', 40, '{Fantasy,Drama}', 18, 1, now());

insert into public.recs_pool (title_id)
select id from public.titles where tmdb_id between 900000062 and 900000065;

-- Netflix (id 8) is not in streaming_providers; title_availability keeps its own provider names.
create temp table seed_recs (tmdb_id int, media_type text, text_for_vec text, kws text[], positions int[], vals real[]);
insert into seed_recs values
  (900000001, 'movie', 'A projectionist keeps an empty cinema running through one very long night.', '{loneliness}',        '{1,2}',   '{4,3}'),
  (900000002, 'tv',    'Two seasons in a small port town where the lighthouse keeper knows everyone''s secrets.', '{small town}', '{3,4}', '{4,3}'),
  (900000003, 'movie', 'A daydreaming courier maps the city by the dreams of its residents.', '{romance}',               '{5,6}',   '{4,3}'),
  (900000062, 'movie', 'A night-shift ferry pilot ferries strangers across a foggy bay.',  '{loneliness,friendship}',     '{1,2,3}', '{3,2,1}'),
  (900000063, 'tv',    'Rival fishing families in a cold harbor town fight for one last season.', '{organized crime}',    '{2,6,7}', '{1,2,3}'),
  (900000064, 'movie', 'Two mapmakers redraw a city after dark, one rooftop at a time.',  '{investigation}',              '{1,4,7}', '{2,2,1}'),
  (900000065, 'tv',    'A village festival is overtaken by a very long, very strange winter.', '{supernatural}',          '{1,7,8}', '{1,3,4}');

insert into public.title_extras (title_id, keywords, origin_countries, fingerprint_text)
select t.id, s.kws, '{US}', s.text_for_vec
from seed_recs s join public.titles t on t.tmdb_id = s.tmdb_id and t.media_type = s.media_type;

insert into public.title_fingerprints (title_id, embedding, text_md5, model)
select t.id,
       (select array_agg(coalesce((select s.vals[i] from generate_subscripts(s.positions, 1) i where s.positions[i] = g), 0)::real order by g)
          from generate_series(1, 512) g)::extensions.halfvec(512),
       md5(s.text_for_vec), 'seed'
from seed_recs s join public.titles t on t.tmdb_id = s.tmdb_id and t.media_type = s.media_type;

drop table seed_recs;

insert into public.title_availability (title_id, country_code, provider_id, provider_name, kind, display_priority)
select id, 'US', 8, 'Netflix', 'stream', 1
from public.titles where tmdb_id = 900000062 and media_type = 'movie';
-- Also on Orbit, a service people can pick at sign-up, so tests can see "one of your services".
insert into public.title_availability (title_id, country_code, provider_id, provider_name, kind, display_priority)
select id, 'US', 900002, 'Orbit', 'stream', 2
from public.titles where tmdb_id = 900000062 and media_type = 'movie';

-- ---------------------------------------------------------------- supporter account
-- A supporter (set straight on the profile; no billing records), so More stats and the badge can be
-- tried locally and in tests. Three rated logs: Amelie Reve twice (the second is a rewatch) and
-- Harbor Lights. Not The Long Intermission, which a web test expects to have no ratings.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'supporter@example.test', extensions.crypt('password123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values
  ('55555555-5555-5555-5555-555555555555', '55555555-5555-5555-5555-555555555555', '55555555-5555-5555-5555-555555555555', 'email',
   '{"sub":"55555555-5555-5555-5555-555555555555","email":"supporter@example.test","email_verified":true}', now(), now(), now());

update public.profiles
  set username = 'seedsupporter', display_name = 'Seed Supporter', created_at = '2026-01-01', onboarded_at = '2026-01-01',
      supporter = true
  where id = '55555555-5555-5555-5555-555555555555';

insert into public.logs (user_id, title_id, kind, watched_on, rating, is_rewatch, source)
select '55555555-5555-5555-5555-555555555555', t.id, v.kind, v.d, v.rating, v.rewatch, 'app'
from (values
  (900000003, 'movie', 'movie', date '2026-02-14', 4.5, false),
  (900000003, 'movie', 'movie', date '2026-06-17', 5.0, true),
  (900000002, 'tv', 'show', date '2026-03-02', 4.0, false)
) as v (tmdb_id, media_type, kind, d, rating, rewatch)
join public.titles t on t.tmdb_id = v.tmdb_id and t.media_type = v.media_type;

-- ---------------------------------------------------------------- lapsed member
-- Has a billing account but isn't a supporter (say, a payment that stopped going through), so the
-- way to Manage membership can be tried. The Stripe customer is made up.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'lapsed@example.test', extensions.crypt('password123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values
  ('66666666-6666-6666-6666-666666666666', '66666666-6666-6666-6666-666666666666', '66666666-6666-6666-6666-666666666666', 'email',
   '{"sub":"66666666-6666-6666-6666-666666666666","email":"lapsed@example.test","email_verified":true}', now(), now(), now());

update public.profiles
  set username = 'seedlapsed', display_name = 'Seed Lapsed', created_at = '2026-01-01', onboarded_at = '2026-01-01'
  where id = '66666666-6666-6666-6666-666666666666';

insert into public.billing_customers (user_id, stripe_customer_id)
values ('66666666-6666-6666-6666-666666666666', 'cus_seed_lapsed');
