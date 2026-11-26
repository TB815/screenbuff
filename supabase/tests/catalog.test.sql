begin;
select plan(20);

-- Seed fixtures (supabase/seed.sql) are loaded by db reset.

-- catalog_public_read: anon can select from every catalog table
set local role anon;
select lives_ok(
  $$select (select count(*) from public.titles), (select count(*) from public.seasons),
           (select count(*) from public.episodes), (select count(*) from public.people),
           (select count(*) from public.credits), (select count(*) from public.catalog_lists),
           (select count(*) from public.streaming_providers)$$,
  'catalog_public_read'
);
select is((select count(*) from public.streaming_providers), 3::bigint, 'catalog_public_read: providers seeded');
reset role;

-- catalog_writes_denied
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
select throws_ok(
  $$insert into public.titles (media_type, tmdb_id, name, slug) values ('movie', 1, 'x', 'x')$$,
  '42501', null, 'catalog_writes_denied: insert into titles'
);
select throws_ok($$select public.catalog_upsert('{}')$$, '42501', null,
  'catalog_writes_denied: catalog_upsert');
reset role;

-- search
select is(
  (select name from public.search_catalog('amelie') limit 1),
  'Amélie Rêve',
  'search_titles_ignores_accents'
);
select is(
  (select name from public.search_catalog('harbr lights') limit 1),
  'Harbor Lights',
  'search_titles_tolerates_typos'
);
select is(
  (select name from public.search_catalog('amelei reve') limit 1),
  'Amélie Rêve',
  'search_tolerates_typos_with_long_original_name'
);
select is(
  (select name from public.search_catalog('amelei') limit 1),
  'Amélie Rêve',
  'search_tolerates_single_word_typo'
);
select is((select count(*) from public.search_catalog('zzqx')), 0::bigint, 'search_nonsense_returns_nothing');
insert into public.titles (media_type, tmdb_id, name, slug)
select 'movie', 910000000 + n, 'Harbor Test ' || n, 'harbor-test-' || n from generate_series(1, 65) n;
select is(
  (select count(*) from public.search_catalog('harbor test', 1000)),
  50::bigint,
  'search_catalog_clamps_max_results'
);
select ok(
  exists (select 1 from public.search_catalog('okafor') where kind = 'person'),
  'search_catalog_finds_people'
);
select is((select count(*) from public.search_catalog('a')), 0::bigint, 'search_catalog_short_query_empty');

-- catalog_upsert_replaces_credits
select public.catalog_upsert($${
  "title": {"media_type":"movie","tmdb_id":900000001,"name":"The Long Intermission","release_date":"2026-03-01"},
  "people": [
    {"tmdb_id":900000010,"name":"Dana Okafor"},
    {"tmdb_id":900000011,"name":"Pat Lindqvist"},
    {"tmdb_id":900000012,"name":"Sam Reyes"}],
  "credits": [
    {"person_tmdb_id":900000010,"kind":"crew","role":"Director","department":"Directing","sort_order":0},
    {"person_tmdb_id":900000011,"kind":"cast","role":"Lead","sort_order":1},
    {"person_tmdb_id":900000012,"kind":"cast","role":"Friend","sort_order":2}]
}$$::jsonb);
select public.catalog_upsert($${
  "title": {"media_type":"movie","tmdb_id":900000001,"name":"The Long Intermission","release_date":"2026-03-01"},
  "people": [
    {"tmdb_id":900000010,"name":"Dana Okafor"},
    {"tmdb_id":900000011,"name":"Pat Lindqvist"}],
  "credits": [
    {"person_tmdb_id":900000010,"kind":"crew","role":"Director","department":"Directing","sort_order":0},
    {"person_tmdb_id":900000011,"kind":"cast","role":"Lead","sort_order":1}]
}$$::jsonb);
select is(
  (select count(*) from public.credits c join public.titles t on t.id = c.title_id where t.tmdb_id = 900000001),
  2::bigint,
  'catalog_upsert_replaces_credits'
);

-- catalog_upsert_keeps_missing_episodes
select public.catalog_upsert($${
  "title": {"media_type":"tv","tmdb_id":900000002,"name":"Harbor Lights"},
  "seasons": [{"season_number":1,"name":"Season 1","episode_count":2}],
  "episodes": [
    {"tmdb_id":900002101,"season_number":1,"episode_number":1,"name":"Pilot"},
    {"tmdb_id":900002102,"season_number":1,"episode_number":2,"name":"Tides"}]
}$$::jsonb);
select ok(
  (select removed_at is not null from public.episodes where tmdb_id = 900002103),
  'catalog_upsert_keeps_missing_episodes: missing S1E3 kept and marked removed'
);
select is(
  (select count(*) from public.episodes where tmdb_id between 900002201 and 900002206 and removed_at is not null),
  0::bigint,
  'catalog_upsert_only_removes_episodes_in_bundle_seasons'
);
select ok(
  (select removed_at is null from public.episodes where tmdb_id = 900002101),
  'catalog_upsert_keeps_missing_episodes: present episode not removed'
);
select public.catalog_upsert($${
  "title": {"media_type":"tv","tmdb_id":900000002,"name":"Harbor Lights"},
  "seasons": [{"season_number":1,"name":"Season 1","episode_count":3}],
  "episodes": [
    {"tmdb_id":900002101,"season_number":1,"episode_number":1,"name":"Pilot"},
    {"tmdb_id":900002103,"season_number":1,"episode_number":3,"name":"Fog"}]
}$$::jsonb);
select ok(
  (select removed_at is null from public.episodes where tmdb_id = 900002103),
  'catalog_upsert_keeps_missing_episodes: returning episode clears removed_at'
);

-- catalog_upsert_skips_adult
select public.catalog_upsert($${
  "title": {"media_type":"movie","tmdb_id":900000099,"name":"Adult Fixture","adult":true}
}$$::jsonb);
select is((select count(*) from public.titles where tmdb_id = 900000099), 0::bigint, 'catalog_upsert_skips_adult');

-- stubs_never_overwrite_details
update public.titles set overview = 'Real overview', details_synced_at = now() where tmdb_id = 900000003;
select public.catalog_upsert_stubs($$[
  {"kind":"title","media_type":"movie","tmdb_id":900000003,"name":"Stub Name","poster_path":"/stub.jpg","popularity":1}
]$$::jsonb);
select is(
  (select overview from public.titles where tmdb_id = 900000003),
  'Real overview',
  'stubs_never_overwrite_details'
);

-- stubs create new rows
select is(
  (select count(*) from public.catalog_upsert_stubs($$[
    {"kind":"title","media_type":"movie","tmdb_id":900000050,"name":"New Stub","release_date":"2026-05-05"}
  ]$$::jsonb)),
  1::bigint,
  'stubs_create_new_rows'
);

select * from finish();
rollback;
