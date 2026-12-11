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

-- alice's one review, so following her puts something in the feed. Not of The Long Intermission
-- (a web test expects it to be unrated) or Harbor Lights (tests have alice log that show).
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
