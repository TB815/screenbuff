begin;
select plan(35);

-- Users: A (public) is the one exporting. B is public, C and D are private.
-- A follows B (accepted) and B follows A; A has a pending request to C; D only follows C.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003, show "Harbor Lights" (tmdb 900000002).
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x5a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x5b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x5c@example.test', '{}', '{}', now(), now()),
  ('dddddddd-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x5d@example.test', '{}', '{}', now(), now());
update public.profiles set username = 'x5_alice', display_name = 'Alice', bio = 'Hi there' where id = 'aaaaaaaa-0000-0000-0000-0000000000b5';
update public.profiles set username = 'x5_bob'   where id = 'bbbbbbbb-0000-0000-0000-0000000000b5';
update public.profiles set username = 'x5_carol', is_private = true where id = 'cccccccc-0000-0000-0000-0000000000b5';
update public.profiles set username = 'x5_dave',  is_private = true where id = 'dddddddd-0000-0000-0000-0000000000b5';

create temp table x5_ids as
  select
    (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie') as m1,
    (select id from public.titles where tmdb_id = 900000003 and media_type = 'movie') as m3,
    (select id from public.titles where tmdb_id = 900000002 and media_type = 'tv') as show_id,
    (select s.id from public.seasons s join public.titles t on t.id = s.title_id
       where t.tmdb_id = 900000002 and t.media_type = 'tv' and s.season_number = 1) as season1,
    (select e.id from public.episodes e join public.titles t on t.id = e.title_id
       where t.tmdb_id = 900000002 and e.season_number = 1 and e.episode_number = 2) as ep2;
create temp table x5_out (who text primary key, j jsonb);
grant all on x5_ids, x5_out to authenticated, anon;

-- Follows.
insert into public.follows (follower_id, followee_id, status, accepted_at) values
  ('aaaaaaaa-0000-0000-0000-0000000000b5', 'bbbbbbbb-0000-0000-0000-0000000000b5', 'accepted', now()),
  ('bbbbbbbb-0000-0000-0000-0000000000b5', 'aaaaaaaa-0000-0000-0000-0000000000b5', 'accepted', now()),
  ('aaaaaaaa-0000-0000-0000-0000000000b5', 'cccccccc-0000-0000-0000-0000000000b5', 'pending', null),
  ('dddddddd-0000-0000-0000-0000000000b5', 'cccccccc-0000-0000-0000-0000000000b5', 'accepted', now());

-- Logs: A has a movie (with a tricky review), a whole show and a season. B and C have their own.
insert into public.logs (user_id, title_id, kind, watched_on, rating, review, contains_spoilers, is_rewatch, liked)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', m1, 'movie', '2026-11-01', 4.5,
       E'Great, "fun"\nsecond line', true, true, true from x5_ids;
insert into public.logs (user_id, title_id, kind, watched_on, rating, review)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', show_id, 'show', '2026-11-02', 4.0, 'alice show review' from x5_ids;
insert into public.logs (user_id, title_id, season_id, kind, watched_on, rating)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', show_id, season1, 'season', '2026-11-03', 3.5 from x5_ids;
insert into public.logs (user_id, title_id, kind, watched_on, rating, review)
select 'bbbbbbbb-0000-0000-0000-0000000000b5', m1, 'movie', '2026-11-04', 2.0, 'bob-secret-review' from x5_ids;
insert into public.logs (user_id, title_id, kind, watched_on, rating, review)
select 'cccccccc-0000-0000-0000-0000000000b5', m3, 'movie', '2026-11-05', 1.0, 'carol-secret-review' from x5_ids;

-- An import ref for A's movie log: internal, must never be exported.
insert into public.log_import_refs (log_id, user_id, ref)
select id, user_id, 'letterboxd:x5-secret-ref' from public.logs
where user_id = 'aaaaaaaa-0000-0000-0000-0000000000b5' and kind = 'movie';

-- Top 5, favourites, watchlist, streaming, settings.
insert into public.top5_picks (log_id, rank, episode_id, note)
select l.id, 1, x.ep2, 'the cliffhanger' from public.logs l, x5_ids x
where l.user_id = 'aaaaaaaa-0000-0000-0000-0000000000b5' and l.kind = 'show';
insert into public.favorites (user_id, media_type, position, title_id)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', 'movie', 1, m1 from x5_ids;
insert into public.watchlist (user_id, title_id)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', m3 from x5_ids;
insert into public.watchlist (user_id, title_id)
select 'bbbbbbbb-0000-0000-0000-0000000000b5', m3 from x5_ids;
insert into public.user_streaming_services (user_id, provider_id)
values ('aaaaaaaa-0000-0000-0000-0000000000b5', 900001);
insert into public.notification_settings (user_id, kind, enabled)
values ('aaaaaaaa-0000-0000-0000-0000000000b5', 'follow', false),
       ('bbbbbbbb-0000-0000-0000-0000000000b5', 'comment', false);

-- Lists. A's collaborative list has an entry from A and one from B. B's collaborative list has an
-- entry from B and one from A. C's private list has one from A (A is not approved to see C).
create temp table x5_lists (k text primary key, id bigint);
grant all on x5_lists to authenticated;
with a as (
  insert into public.lists (owner_id, name, description, is_ranked, is_collaborative)
  values ('aaaaaaaa-0000-0000-0000-0000000000b5', 'A Shared', 'ours', true, true) returning id),
b as (
  insert into public.lists (owner_id, name, is_collaborative)
  values ('bbbbbbbb-0000-0000-0000-0000000000b5', 'B Shared', true) returning id),
c as (
  insert into public.lists (owner_id, name, is_collaborative)
  values ('cccccccc-0000-0000-0000-0000000000b5', 'C Secret List', true) returning id)
insert into x5_lists
select 'a', id from a union all select 'b', id from b union all select 'c', id from c;insert into public.list_collaborators (list_id, user_id, status)
select (select id from x5_lists where k = 'a'), 'bbbbbbbb-0000-0000-0000-0000000000b5'::uuid, 'accepted'
union all select (select id from x5_lists where k = 'b'), 'aaaaaaaa-0000-0000-0000-0000000000b5'::uuid, 'accepted'
union all select (select id from x5_lists where k = 'c'), 'aaaaaaaa-0000-0000-0000-0000000000b5'::uuid, 'accepted';
insert into public.list_entries (list_id, title_id, position, note, added_by)
select (select id from x5_lists where k = 'a'), m1, 1, 'alice note', 'aaaaaaaa-0000-0000-0000-0000000000b5'::uuid from x5_ids
union all select (select id from x5_lists where k = 'a'), m3, 2, 'bob-on-alice-note', 'bbbbbbbb-0000-0000-0000-0000000000b5'::uuid from x5_ids
union all select (select id from x5_lists where k = 'b'), m1, 1, 'bob-list-note', 'bbbbbbbb-0000-0000-0000-0000000000b5'::uuid from x5_ids
union all select (select id from x5_lists where k = 'b'), m3, 2, 'my pick', 'aaaaaaaa-0000-0000-0000-0000000000b5'::uuid from x5_ids
union all select (select id from x5_lists where k = 'c'), m1, 1, 'carol-list-note', 'aaaaaaaa-0000-0000-0000-0000000000b5'::uuid from x5_ids;

-- Comments and likes. A comments on B's review and B's list; B comments on A's review.
insert into public.comments (author_id, log_id, body)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', id, 'alice-comment' from public.logs
  where user_id = 'bbbbbbbb-0000-0000-0000-0000000000b5';
insert into public.comments (author_id, list_id, body)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', id, 'alice-list-comment' from x5_lists where k = 'b';
insert into public.comments (author_id, log_id, body)
select 'bbbbbbbb-0000-0000-0000-0000000000b5', id, 'bob-comment' from public.logs
  where user_id = 'aaaaaaaa-0000-0000-0000-0000000000b5' and kind = 'movie';
insert into public.comments (author_id, log_id, body)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', id, 'alice-on-carol-review' from public.logs
  where user_id = 'cccccccc-0000-0000-0000-0000000000b5';
insert into public.comments (author_id, list_id, body)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', id, 'alice-on-carol-list' from x5_lists where k = 'c';
insert into public.review_likes (user_id, log_id)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', id from public.logs where user_id = 'bbbbbbbb-0000-0000-0000-0000000000b5';
insert into public.review_likes (user_id, log_id)
select 'bbbbbbbb-0000-0000-0000-0000000000b5', id from public.logs
  where user_id = 'aaaaaaaa-0000-0000-0000-0000000000b5' and kind = 'movie';
insert into public.list_likes (user_id, list_id)
select 'aaaaaaaa-0000-0000-0000-0000000000b5', id from x5_lists where k = 'b';

-- ---------------------------------------------------------------- export_only_mine

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000b5","role":"authenticated"}';
insert into x5_out select 'a', public.export_my_data();
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000b5","role":"authenticated"}';
insert into x5_out select 'b', public.export_my_data();
reset role;

select is(
  (select array_agg(k order by k) from jsonb_object_keys((select j from x5_out where who = 'a')) k),
  array['comments','favorites','followers','following','idea_votes','ideas','likes','lists','logs','notification_settings','pick_marks','picks_shown','profile','streaming_services','supporter','top5','watchlist'],
  'export_only_mine: the documented keys');
select is((select j #>> '{profile,username}' from x5_out where who = 'a'), 'x5_alice', 'export_only_mine: profile username');
select is((select j #>> '{profile,bio}' from x5_out where who = 'a'), 'Hi there', 'export_only_mine: profile bio');
select is((select (j #>> '{profile,is_private}')::boolean from x5_out where who = 'a'), false, 'export_only_mine: profile privacy');
select is((select jsonb_array_length(j -> 'logs') from x5_out where who = 'a'), 3, 'export_only_mine: only my three logs');
select ok(
  (select j::text not like '%bob-secret-review%' and j::text not like '%carol-secret-review%'
     and j::text not like '%bob-comment%' and j::text not like '%bob-list-note%'
     and j::text not like '%carol-list-note%' from x5_out where who = 'a'),
  'export_only_mine: nothing of B or C text appears');
select ok(
  (select j::text not like '%example.test%' and j::text not like '%x5-secret-ref%'
     and j::text not like '%aaaaaaaa-0000%' from x5_out where who = 'a'),
  'export_only_mine: no email, import ref or internal id');
select is(
  (select jsonb_array_length(j -> 'logs') from x5_out where who = 'b'), 1,
  'export_only_mine: B gets only B''s log');
select ok(
  (select j::text not like '%alice show review%' and j::text not like '%second line%' and j::text not like '%alice-comment%' from x5_out where who = 'b'),
  'export_only_mine: B''s export holds none of A''s text');

-- ---------------------------------------------------------------- export_logs

select is(
  (select l ->> 'review' from x5_out, jsonb_array_elements(j -> 'logs') l where who = 'a' and l ->> 'kind' = 'movie'),
  E'Great, "fun"\nsecond line', 'export_logs: review text kept exactly');
select is(
  (select (l ->> 'rating')::numeric from x5_out, jsonb_array_elements(j -> 'logs') l where who = 'a' and l ->> 'kind' = 'movie'),
  4.5, 'export_logs: rating');
select is(
  (select l ->> 'watched_on' from x5_out, jsonb_array_elements(j -> 'logs') l where who = 'a' and l ->> 'kind' = 'movie'),
  '2026-11-01', 'export_logs: watched_on');
select is(
  (select l ->> 'source' || '/' || (l ->> 'tmdb_id') || '/' || (l ->> 'media') || '/' || (l ->> 'year')
     from x5_out, jsonb_array_elements(j -> 'logs') l where who = 'a' and l ->> 'kind' = 'movie'),
  'app/900000001/movie/2026', 'export_logs: source, tmdb id, media and year');
select ok(
  (select (l ->> 'contains_spoilers')::boolean and (l ->> 'is_rewatch')::boolean and (l ->> 'liked')::boolean
     from x5_out, jsonb_array_elements(j -> 'logs') l where who = 'a' and l ->> 'kind' = 'movie'),
  'export_logs: spoilers, rewatch and liked flags');
select is(
  (select (l ->> 'season_number')::int from x5_out, jsonb_array_elements(j -> 'logs') l where who = 'a' and l ->> 'kind' = 'season'),
  1, 'export_logs: season number');
select is(
  (select l ->> 'media' from x5_out, jsonb_array_elements(j -> 'logs') l where who = 'a' and l ->> 'kind' = 'show'),
  'tv', 'export_logs: a show log is media tv');

-- ---------------------------------------------------------------- export_extras

select is(
  (select (p ->> 'rank') || '/' || (p ->> 'season') || '/' || (p ->> 'episode') || '/' || (p ->> 'note')
     from x5_out, jsonb_array_elements(j -> 'top5') t, jsonb_array_elements(t -> 'episodes') p where who = 'a'),
  '1/1/2/the cliffhanger', 'export_extras: top 5 episode with its note');
select is((select j -> 'favorites' -> 0 ->> 'tmdb_id' from x5_out where who = 'a'), '900000001', 'export_extras: favourite');
select is((select j -> 'watchlist' -> 0 ->> 'tmdb_id' from x5_out where who = 'a'), '900000003', 'export_extras: watchlist');
select is((select j -> 'streaming_services' ->> 0 from x5_out where who = 'a'), 'Lantern+', 'export_extras: streaming service name');
select is(
  (select (j -> 'notification_settings' -> 0 ->> 'kind') || '/' || (j -> 'notification_settings' -> 0 ->> 'enabled') from x5_out where who = 'a'),
  'follow/false', 'export_extras: notification setting');

-- ---------------------------------------------------------------- export_lists

select is(
  (select jsonb_array_length(l -> 'entries') from x5_out, jsonb_array_elements(j -> 'lists') l where who = 'a' and l ->> 'name' = 'A Shared'),
  2, 'export_lists: my own list keeps every entry on it');
select is(
  (select jsonb_array_length(l -> 'entries') || '/' || (l -> 'entries' -> 0 ->> 'note') || '/' || (l ->> 'owner')
     from x5_out, jsonb_array_elements(j -> 'lists') l where who = 'a' and l ->> 'name' = 'B Shared'),
  '1/my pick/x5_bob', 'export_lists: on someone else''s list only what I added');
select is(
  (select count(*) from x5_out, jsonb_array_elements(j -> 'lists') l where who = 'a' and l ->> 'name' = 'C Secret List'),
  0::bigint, 'export_lists: a list of a private person I cannot see is left out');

-- ---------------------------------------------------------------- export_comments_likes

select is(
  (select array_agg(c ->> 'body' order by c ->> 'body') from x5_out, jsonb_array_elements(j -> 'comments') c where who = 'a'),
  array['alice-comment', 'alice-list-comment', 'alice-on-carol-list', 'alice-on-carol-review'], 'export_comments_likes: only comments I wrote');
select is(
  (select jsonb_array_length(j #> '{likes,reviews}') || '/' || jsonb_array_length(j #> '{likes,lists}') from x5_out where who = 'a'),
  '1/1', 'export_comments_likes: likes I gave');

select ok(
  (select j::text not like '%C Secret List%' and j::text not like '%bob-on-alice-note%' from x5_out where who = 'a'),
  'export_comments_likes: no list name of an unseen owner, no collaborator note');
select is(
  (select count(*) from x5_out, jsonb_array_elements(j -> 'comments') c
    where who = 'a' and c ->> 'body' like 'alice-on-carol%'
      and c -> 'title' = 'null'::jsonb and c -> 'list' = 'null'::jsonb and c -> 'owner' = 'null'::jsonb),
  2::bigint, 'export_comments_likes: a comment on an unseen owner names no title, list or owner');
select is(
  (select count(*) from x5_out, jsonb_array_elements(j -> 'lists') l, jsonb_array_elements(l -> 'entries') e
    where who = 'a' and l ->> 'name' = 'A Shared' and e -> 'note' = 'null'::jsonb and (e ->> 'position') = '2'),
  1::bigint, 'export_lists: a collaborator''s note on my list is left out');

-- ---------------------------------------------------------------- export_follow_edges

select is(
  (select array_agg(f ->> 'username' order by f ->> 'username') from x5_out, jsonb_array_elements(j -> 'following') f where who = 'a'),
  array['x5_bob', 'x5_carol'], 'export_follow_edges: following is my edges only');
select is(
  (select f ->> 'status' from x5_out, jsonb_array_elements(j -> 'following') f where who = 'a' and f ->> 'username' = 'x5_carol'),
  'pending', 'export_follow_edges: a private account I have not been approved by shows as pending');
select is(
  (select array_agg(f ->> 'username') from x5_out, jsonb_array_elements(j -> 'followers') f where who = 'a'),
  array['x5_bob'], 'export_follow_edges: followers is my edges only');
select ok((select j::text not like '%x5_dave%' from x5_out where who = 'a'), 'export_follow_edges: a private stranger never appears');

-- ---------------------------------------------------------------- export_privileges

set local role anon;
select throws_ok($$select public.export_my_data()$$, '42501', null, 'export_privileges: signed-out visitors cannot call it');
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok($$select public.export_my_data()$$, 'P0001', 'not_authenticated', 'export_privileges: needs a signed-in person');
reset role;

select * from finish();
rollback;
