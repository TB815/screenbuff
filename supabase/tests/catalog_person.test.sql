begin;
select plan(15);

-- Fixtures come from supabase/seed.sql: movie "The Long Intermission" (tmdb 900000001) is fully synced.
-- Another person's credit on that movie must survive this person's updates.
insert into public.people (tmdb_id, name, slug) values (900000090, 'Other Person', 'other-person');
insert into public.credits (title_id, person_id, kind, role, sort_order)
select t.id, p.id, 'cast', 'Bystander', 9
from public.titles t, public.people p
where t.media_type = 'movie' and t.tmdb_id = 900000001 and p.tmdb_id = 900000090;

-- catalog_upsert_person_denied
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
select throws_ok($$select public.catalog_upsert_person('{}')$$, '42501', null,
  'catalog_upsert_person_denied: authenticated');
reset role;
set local role anon;
select throws_ok($$select public.catalog_upsert_person('{}')$$, '42501', null,
  'catalog_upsert_person_denied: anon');
reset role;

-- First run: one known (detailed) title and one unknown title.
select ok(public.catalog_upsert_person($${
  "person": {"tmdb_id":900000080,"name":"Jo Marsh","slug":"jo-marsh","profile_path":"/jo.jpg",
             "known_for_department":"Acting","popularity":7.5,
             "biography":"Grew up by the sea.","birthday":"1980-02-03","deathday":null},
  "stubs": [
    {"kind":"title","media_type":"movie","tmdb_id":900000001,"name":"Stub Name Must Not Win",
     "poster_path":null,"release_date":null,"popularity":0},
    {"kind":"title","media_type":"tv","tmdb_id":900000081,"name":"Brand New Show",
     "poster_path":"/new.jpg","release_date":"2024-05-06","popularity":3}],
  "credits": [
    {"person_tmdb_id":900000080,"kind":"cast","role":"Captain","department":"Acting","sort_order":1,
     "media_type":"movie","title_tmdb_id":900000001},
    {"person_tmdb_id":900000080,"kind":"crew","role":"Director","department":"Directing","sort_order":0,
     "media_type":"tv","title_tmdb_id":900000081}]
}$$::jsonb) is not null, 'catalog_upsert_person_returns_id');

select is(
  (select row(biography, birthday::text, deathday, details_synced_at is not null)::text
   from public.people where tmdb_id = 900000080),
  row('Grew up by the sea.', '1980-02-03', null::date, true)::text,
  'catalog_upsert_person_saves_details'
);
select is(
  (select public.catalog_upsert_person('{"person":{"tmdb_id":900000080,"name":"Jo Marsh"}}'::jsonb)),
  (select id from public.people where tmdb_id = 900000080),
  'catalog_upsert_person_returns_person_id'
);
-- That call had no credits, so put them back for the remaining checks.
select public.catalog_upsert_person($${
  "person": {"tmdb_id":900000080,"name":"Jo Marsh","biography":"Grew up by the sea.","birthday":"1980-02-03"},
  "stubs": [
    {"kind":"title","media_type":"movie","tmdb_id":900000001,"name":"Stub Name Must Not Win"},
    {"kind":"title","media_type":"tv","tmdb_id":900000081,"name":"Brand New Show","release_date":"2024-05-06"}],
  "credits": [
    {"person_tmdb_id":900000080,"kind":"cast","role":"Captain","department":"Acting","sort_order":1,
     "media_type":"movie","title_tmdb_id":900000001},
    {"person_tmdb_id":900000080,"kind":"crew","role":"Director","department":"Directing","sort_order":0,
     "media_type":"tv","title_tmdb_id":900000081}]
}$$::jsonb);

select is(
  (select name || '|' || coalesce(release_date::text, '') || '|' || (details_synced_at is null)::text
   from public.titles where media_type = 'tv' and tmdb_id = 900000081),
  'Brand New Show|2024-05-06|true',
  'catalog_upsert_person_creates_stubs'
);
select is(
  (select name from public.titles where media_type = 'movie' and tmdb_id = 900000001),
  'The Long Intermission',
  'catalog_upsert_person_keeps_detailed_title_name'
);
select isnt(
  (select overview from public.titles where media_type = 'movie' and tmdb_id = 900000001),
  null,
  'catalog_upsert_person_keeps_detailed_title_overview'
);
select is(
  (select count(*) from public.credits c join public.people p on p.id = c.person_id where p.tmdb_id = 900000080),
  2::bigint,
  'catalog_upsert_person_writes_credits'
);

-- Re-run: the cast credit is gone and the role on the show changed.
select public.catalog_upsert_person($${
  "person": {"tmdb_id":900000080,"name":"Jo Marsh"},
  "stubs": [
    {"kind":"title","media_type":"movie","tmdb_id":900000001,"name":"Stub Name Must Not Win"},
    {"kind":"title","media_type":"tv","tmdb_id":900000081,"name":"Brand New Show"}],
  "credits": [
    {"person_tmdb_id":900000080,"kind":"crew","role":"Writer","department":"Writing","sort_order":0,
     "media_type":"tv","title_tmdb_id":900000081}]
}$$::jsonb);
select is(
  (select string_agg(c.kind || ':' || c.role, ',' order by c.role)
   from public.credits c join public.people p on p.id = c.person_id where p.tmdb_id = 900000080),
  'crew:Writer',
  'catalog_upsert_person_replaces_own_credits'
);
select is(
  (select count(*) from public.credits c join public.people p on p.id = c.person_id where p.tmdb_id = 900000090),
  1::bigint,
  'catalog_upsert_person_keeps_other_people_credits'
);
select ok(
  exists (select 1 from public.credits c join public.people p on p.id = c.person_id
          join public.titles t on t.id = c.title_id
          where p.name = 'Dana Okafor' and t.tmdb_id = 900000001),
  'catalog_upsert_person_keeps_seeded_credits'
);

select throws_ok($$select public.catalog_upsert_person('{"stubs":[]}'::jsonb)$$, 'P0001', 'payload_missing_person',
  'catalog_upsert_person_requires_person');

-- catalog_upsert_person_skips_adult: returns null and writes nothing (no person, stubs or credits).
select is(
  public.catalog_upsert_person($${
    "person": {"tmdb_id":900000070,"name":"Adult Person","adult":true},
    "stubs": [{"kind":"title","media_type":"movie","tmdb_id":900000071,"name":"Adult Only Stub"}],
    "credits": [{"person_tmdb_id":900000070,"kind":"cast","role":"X","media_type":"movie","title_tmdb_id":900000071}]
  }$$::jsonb),
  null::bigint,
  'catalog_upsert_person_skips_adult: returns null'
);
select ok(
  not exists (select 1 from public.people where tmdb_id = 900000070)
  and not exists (select 1 from public.titles where tmdb_id = 900000071),
  'catalog_upsert_person_skips_adult: writes nothing'
);

select * from finish();
rollback;
