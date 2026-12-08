begin;
select plan(9);

-- Title pages (catalog_upsert) and person pages (catalog_upsert_person) each write credits.
-- They must not overwrite each other: a title keeps its own cast list, and a person keeps the
-- extra credits only their page knows about. Fixtures: supabase/seed.sql's "The Long
-- Intermission" (movie 900000001) and Dana Okafor (900000010).

-- The title's own list: Dana directs, Pat plays the lead.
select public.catalog_upsert($${
  "title": {"media_type":"movie","tmdb_id":900000001,"name":"The Long Intermission","release_date":"2026-03-01"},
  "people": [
    {"tmdb_id":900000010,"name":"Dana Okafor"},
    {"tmdb_id":900000011,"name":"Pat Lindqvist"}],
  "credits": [
    {"person_tmdb_id":900000010,"kind":"crew","role":"Director","department":"Directing","sort_order":0},
    {"person_tmdb_id":900000011,"kind":"cast","role":"Lead","sort_order":1}]
}$$::jsonb);

create temp table title_list_before as
select string_agg(c.kind || ':' || c.role || ':' || p.name, ',' order by c.kind, c.role) as list
from public.credits c
join public.people p on p.id = c.person_id
join public.titles t on t.id = c.title_id
where t.media_type = 'movie' and t.tmdb_id = 900000001 and c.source = 'title';

-- Pat's person page: the lead (also on the title's list) plus a producer credit the title's
-- fixed crew set doesn't keep.
select public.catalog_upsert_person($${
  "person": {"tmdb_id":900000011,"name":"Pat Lindqvist"},
  "stubs": [{"kind":"title","media_type":"movie","tmdb_id":900000001,"name":"The Long Intermission"}],
  "credits": [
    {"person_tmdb_id":900000011,"kind":"cast","role":"Lead","department":"Acting","sort_order":1,
     "media_type":"movie","title_tmdb_id":900000001},
    {"person_tmdb_id":900000011,"kind":"crew","role":"Producer","department":"Production","sort_order":0,
     "media_type":"movie","title_tmdb_id":900000001}]
}$$::jsonb);

select is(
  (select string_agg(c.kind || ':' || c.role || ':' || p.name, ',' order by c.kind, c.role)
   from public.credits c
   join public.people p on p.id = c.person_id
   join public.titles t on t.id = c.title_id
   where t.media_type = 'movie' and t.tmdb_id = 900000001 and c.source = 'title'),
  (select list from title_list_before),
  'person_upsert_leaves_title_cast_list_unchanged'
);
select is(
  (select string_agg(c.kind || ':' || c.role, ',' order by c.kind, c.role)
   from public.credits c join public.people p on p.id = c.person_id
   where p.tmdb_id = 900000011 and c.source = 'person'),
  'cast:Lead,crew:Producer',
  'person_upsert_writes_person_sourced_credits'
);
select throws_ok(
  $$insert into public.credits (title_id, person_id, kind, role, source)
    select t.id, p.id, 'cast', 'X', 'other' from public.titles t, public.people p
    where t.tmdb_id = 900000001 and t.media_type = 'movie' and p.tmdb_id = 900000011$$,
  '23514', null, 'credit_source_must_be_title_or_person'
);

-- Refreshing the title (TMDB now lists only Dana) keeps Pat's person-page credits.
select public.catalog_upsert($${
  "title": {"media_type":"movie","tmdb_id":900000001,"name":"The Long Intermission","release_date":"2026-03-01"},
  "people": [{"tmdb_id":900000010,"name":"Dana Okafor"}],
  "credits": [
    {"person_tmdb_id":900000010,"kind":"crew","role":"Director","department":"Directing","sort_order":0}]
}$$::jsonb);

select is(
  (select string_agg(c.kind || ':' || c.role, ',' order by c.kind, c.role)
   from public.credits c join public.people p on p.id = c.person_id
   where p.tmdb_id = 900000011 and c.source = 'person'),
  'cast:Lead,crew:Producer',
  'title_upsert_keeps_person_sourced_credits'
);
select is(
  (select string_agg(c.kind || ':' || c.role || ':' || p.name, ',' order by c.kind, c.role)
   from public.credits c
   join public.people p on p.id = c.person_id
   join public.titles t on t.id = c.title_id
   where t.media_type = 'movie' and t.tmdb_id = 900000001 and c.source = 'title'),
  'crew:Director:Dana Okafor',
  'title_upsert_replaces_only_title_sourced_credits'
);

-- The reverse: put Pat back on the title's list, then refresh Pat's page with only the
-- producer credit. The title's lead credit stays.
select public.catalog_upsert($${
  "title": {"media_type":"movie","tmdb_id":900000001,"name":"The Long Intermission","release_date":"2026-03-01"},
  "people": [
    {"tmdb_id":900000010,"name":"Dana Okafor"},
    {"tmdb_id":900000011,"name":"Pat Lindqvist"}],
  "credits": [
    {"person_tmdb_id":900000010,"kind":"crew","role":"Director","department":"Directing","sort_order":0},
    {"person_tmdb_id":900000011,"kind":"cast","role":"Lead","sort_order":1}]
}$$::jsonb);
select public.catalog_upsert_person($${
  "person": {"tmdb_id":900000011,"name":"Pat Lindqvist"},
  "stubs": [{"kind":"title","media_type":"movie","tmdb_id":900000001,"name":"The Long Intermission"}],
  "credits": [
    {"person_tmdb_id":900000011,"kind":"crew","role":"Producer","department":"Production","sort_order":0,
     "media_type":"movie","title_tmdb_id":900000001}]
}$$::jsonb);

select is(
  (select string_agg(c.kind || ':' || c.role || ':' || p.name, ',' order by c.kind, c.role)
   from public.credits c
   join public.people p on p.id = c.person_id
   join public.titles t on t.id = c.title_id
   where t.media_type = 'movie' and t.tmdb_id = 900000001 and c.source = 'title'),
  (select list from title_list_before),
  'person_upsert_keeps_title_sourced_credits'
);
select is(
  (select string_agg(c.kind || ':' || c.role, ',' order by c.kind, c.role)
   from public.credits c join public.people p on p.id = c.person_id
   where p.tmdb_id = 900000011 and c.source = 'person'),
  'crew:Producer',
  'person_upsert_replaces_only_person_sourced_credits'
);

-- ---------------------------------------------------------------- title_reviews order
-- Two reviews with the same likes and the same created_at (one transaction): newest id first.
-- The seed's own review of this film goes first, so these are the only two.
delete from public.logs where title_id = (select id from public.titles where tmdb_id = 900000003 and media_type = 'movie');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('dddddddd-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rd@example.test', '{}', '{}', now(), now()),
  ('eeeeeeee-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 're@example.test', '{}', '{}', now(), now());
insert into public.logs (user_id, title_id, kind, rating, review)
select u, t.id, 'movie', 4, 'Tied review'
from public.titles t, unnest(array['dddddddd-0000-0000-0000-00000000000d', 'eeeeeeee-0000-0000-0000-00000000000e']::uuid[]) u
where t.media_type = 'movie' and t.tmdb_id = 900000003;

select is(
  (select array_agg(r.log_id) from public.title_reviews(
     (select id from public.titles where media_type = 'movie' and tmdb_id = 900000003)) r),
  (select array_agg(l.id order by l.id desc) from public.logs l
   join public.titles t on t.id = l.title_id
   where t.media_type = 'movie' and t.tmdb_id = 900000003 and l.review is not null),
  'title_reviews_breaks_ties_by_newest_id'
);
select is(
  (select count(*) from public.logs l join public.titles t on t.id = l.title_id
   where t.media_type = 'movie' and t.tmdb_id = 900000003 and l.review is not null),
  2::bigint,
  'title_reviews_tie_fixture_has_two_reviews'
);

select * from finish();
rollback;
