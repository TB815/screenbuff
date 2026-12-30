begin;
select plan(39);

-- Users: A (alice) follows B (public). C is public and not followed. D is private: A's request
-- starts pending and is approved later. E is private and keeps a list nobody else can see.
-- F never claims a username. Everything runs in one transaction, so every now() is the same:
-- the feed's order inside these tests comes entirely from the tie-breaking key.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003, show "Harbor Lights" (tmdb 900000002).
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f6a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f6b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f6c@example.test', '{}', '{}', now(), now()),
  ('dddddddd-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f6d@example.test', '{}', '{}', now(), now()),
  ('eeeeeeee-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f6e@example.test', '{}', '{}', now(), now()),
  ('ffffffff-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f6f@example.test', '{}', '{}', now(), now());
update public.profiles set username = 'f6_alice', display_name = 'Alice Feedwell' where id = 'aaaaaaaa-0000-0000-0000-0000000000f6';
update public.profiles set username = 'f6_bob'   where id = 'bbbbbbbb-0000-0000-0000-0000000000f6';
update public.profiles set username = 'f6_carol' where id = 'cccccccc-0000-0000-0000-0000000000f6';
update public.profiles set username = 'f6_dave'  where id = 'dddddddd-0000-0000-0000-0000000000f6';
update public.profiles set username = 'f6_erin', display_name = 'Erin Quietly' where id = 'eeeeeeee-0000-0000-0000-0000000000f6';
update public.profiles set display_name = 'Alice Nameless' where id = 'ffffffff-0000-0000-0000-0000000000f6';
update public.profiles set is_private = true
  where id in ('dddddddd-0000-0000-0000-0000000000f6', 'eeeeeeee-0000-0000-0000-0000000000f6');

create temp table f6_ids as
  select
    (select id from public.titles where tmdb_id = 900000001 and media_type = 'movie') as m1,
    (select id from public.titles where tmdb_id = 900000002 and media_type = 'tv') as show,
    (select id from public.titles where tmdb_id = 900000003 and media_type = 'movie') as m3,
    (select id from public.episodes where tmdb_id = 900002101) as ep1,
    (select id from public.episodes where tmdb_id = 900002102) as ep2;
grant select on f6_ids to authenticated, anon;

-- Ids of things created along the way.
create temp table f6_k (k text primary key, id bigint);
grant select, insert on f6_k to authenticated, anon;

-- Pages collected by the cursor test.
create temp table f6_pages (n serial, key text);
grant select, insert on f6_pages to authenticated;
grant usage on sequence f6_pages_n_seq to authenticated;

-- ---------------------------------------------------------------- setup: activity

-- A follows B (public: accepted at once) and asks to follow D (private: pending).
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f6","role":"authenticated"}';
select public.follow_user('f6_bob');
select public.follow_user('f6_dave');
insert into public.logs (user_id, title_id, kind) select auth.uid(), m1, 'movie' from f6_ids;

-- B: a plain log, a review, a show log with a Top 5, an import, a list.
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f6","role":"authenticated"}';
with i as (insert into public.logs (user_id, title_id, kind, rating) select auth.uid(), m1, 'movie', 3.5 from f6_ids returning id)
insert into f6_k select 'b_logged', id from i;
with i as (insert into public.logs (user_id, title_id, kind, review, contains_spoilers)
           select auth.uid(), m3, 'movie', 'Dreamy.', true from f6_ids returning id)
insert into f6_k select 'b_reviewed', id from i;
with i as (insert into public.logs (user_id, title_id, kind) select auth.uid(), show, 'show' from f6_ids returning id)
insert into f6_k select 'b_show', id from i;
select public.save_top5((select show from f6_ids),
  (select jsonb_build_array(jsonb_build_object('episode_id', ep1), jsonb_build_object('episode_id', ep2)) from f6_ids));
-- Only the importer can make an imported log.
select set_config('screenbuff.importing', 'on', true);
with i as (insert into public.logs (user_id, title_id, kind, source) select auth.uid(), m3, 'movie', 'import' from f6_ids returning id)
insert into f6_k select 'b_import', id from i;
select set_config('screenbuff.importing', 'off', true);
insert into f6_k values ('b_list', public.create_list('Train Movies', null, false, false));
select public.add_to_list((select id from f6_k where k = 'b_list'), (select m1 from f6_ids), null);
select public.add_to_list((select id from f6_k where k = 'b_list'), (select m3 from f6_ids), null);

-- C (not followed) logs something.
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f6","role":"authenticated"}';
with i as (insert into public.logs (user_id, title_id, kind) select auth.uid(), m1, 'movie' from f6_ids returning id)
insert into f6_k select 'c_log', id from i;

-- D (private) logs something and makes a list.
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f6","role":"authenticated"}';
with i as (insert into public.logs (user_id, title_id, kind) select auth.uid(), m1, 'movie' from f6_ids returning id)
insert into f6_k select 'd_log', id from i;
insert into f6_k values ('d_list', public.create_list('Dave Private Picks', null, false, false));

-- E (private, nobody follows) makes a list.
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f6","role":"authenticated"}';
insert into f6_k values ('e_list', public.create_list('Secret Garden Films', null, false, false));

-- ---------------------------------------------------------------- feed_shows_followees_only

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f6","role":"authenticated"}';
select ok(exists (select 1 from public.feed(null, null, 50) where log_id = (select id from f6_k where k = 'b_logged')),
  'feed_shows_followees_only: B''s log appears');
select ok(not exists (select 1 from public.feed(null, null, 50) where log_id = (select id from f6_k where k = 'c_log')),
  'feed_shows_followees_only: C''s log does not');
select is((select count(*) from public.feed(null, null, 50) where actor_id = auth.uid()), 0::bigint,
  'feed_shows_followees_only: none of A''s own activity');
select is((select count(*) from public.feed(null, null, 50) where actor_id = 'cccccccc-0000-0000-0000-0000000000f6'), 0::bigint,
  'feed_shows_followees_only: nothing at all from C');

-- ---------------------------------------------------------------- feed_kinds

select is(
  (select row(kind, key, username, title_id, media_type, tmdb_id, title_name, rating, review)::text
   from public.feed(null, null, 50) where log_id = (select id from f6_k where k = 'b_logged')),
  (select row('logged', 'logged:' || k.id, 'f6_bob', i.m1, 'movie', 900000001, 'The Long Intermission', 3.5::numeric, null::text)::text
   from f6_k k, f6_ids i where k.k = 'b_logged'),
  'feed_kinds: a log without a review is logged');
select is(
  (select row(kind, key, review, contains_spoilers)::text
   from public.feed(null, null, 50) where log_id = (select id from f6_k where k = 'b_reviewed')),
  (select row('reviewed', 'reviewed:' || id, 'Dreamy.', true)::text from f6_k where k = 'b_reviewed'),
  'feed_kinds: a log with a review is reviewed');
select is(
  (select row(kind, key, title_id, title_name)::text
   from public.feed(null, null, 50) where kind = 'ranked'),
  (select row('ranked', 'ranked:' || k.id, i.show, 'Harbor Lights')::text from f6_k k, f6_ids i where k.k = 'b_show'),
  'feed_kinds: a saved Top 5 is one ranked row for its log');
select is(
  (select row(kind, key, list_name, list_count, actor_id)::text
   from public.feed(null, null, 50) where list_id = (select id from f6_k where k = 'b_list')),
  (select row('listed', 'listed:' || id, 'Train Movies', 2, 'bbbbbbbb-0000-0000-0000-0000000000f6'::uuid)::text from f6_k where k = 'b_list'),
  'feed_kinds: a new list is listed, with its title count');
select is(
  (select at from public.feed(null, null, 50) where kind = 'ranked'),
  (select max(created_at) from public.top5_picks where log_id = (select id from f6_k where k = 'b_show')),
  'feed_kinds: ranked is timed at the latest pick');

-- ---------------------------------------------------------------- feed_skips_imports

select ok(not exists (select 1 from public.feed(null, null, 50) where log_id = (select id from f6_k where k = 'b_import')),
  'feed_skips_imports: an imported log is not in the feed');

-- ---------------------------------------------------------------- feed_respects_privacy

select is((select count(*) from public.feed(null, null, 50) where actor_id = 'dddddddd-0000-0000-0000-0000000000f6'), 0::bigint,
  'feed_respects_privacy: pending request shows nothing of D''s');
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-0000000000f6","role":"authenticated"}';
select public.answer_follow_request('f6_alice', true);
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f6","role":"authenticated"}';
select ok(exists (select 1 from public.feed(null, null, 50) where log_id = (select id from f6_k where k = 'd_log')),
  'feed_respects_privacy: once approved, D''s log appears');
select ok(exists (select 1 from public.feed(null, null, 50) where list_id = (select id from f6_k where k = 'd_list')),
  'feed_respects_privacy: once approved, D''s list appears');

-- ---------------------------------------------------------------- feed limits and signed-out

select is((select count(*) from public.feed(null, null, 0)), 1::bigint, 'feed_limit: 0 is clamped to 1');
select is((select count(*) from public.feed(null, null, null)), 7::bigint, 'feed_limit: null uses the default (all 7 here)');

-- ---------------------------------------------------------------- feed_cursor_no_dupes_on_ties

-- B logs 30 titles in this one transaction: identical created_at.
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f6","role":"authenticated"}';
with i as (
  insert into public.logs (user_id, title_id, kind, watched_on)
  select auth.uid(), m1, 'movie', current_date - n from f6_ids, generate_series(1, 30) as n
  returning id
)
insert into f6_k select 'tie_' || row_number() over (order by id), id from i;
select is((select count(distinct created_at) from public.logs where user_id = auth.uid() and source = 'app' and kind = 'movie'),
  1::bigint, 'feed_cursor_no_dupes_on_ties: the burst shares one timestamp');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f6","role":"authenticated"}';
do $$
declare
  v_at timestamptz := null;
  v_key text := null;
  v_got int;
  v_guard int := 0;
  r record;
begin
  loop
    v_got := 0;
    for r in select f.at, f.key from public.feed(v_at, v_key, 7) f loop
      insert into f6_pages (key) values (r.key);
      v_at := r.at;
      v_key := r.key;
      v_got := v_got + 1;
    end loop;
    exit when v_got = 0;
    v_guard := v_guard + 1;
    exit when v_guard > 20;
  end loop;
end;
$$;

select is((select count(*) from f6_pages), 37::bigint, 'feed_cursor_no_dupes_on_ties: paging returns all 37 items');
select is((select count(distinct key) from f6_pages), 37::bigint, 'feed_cursor_no_dupes_on_ties: no item repeats');
select is(
  (select count(*) from f6_k k join f6_pages p on p.key = 'logged:' || k.id where k.k like 'tie\_%'),
  30::bigint, 'feed_cursor_no_dupes_on_ties: each of the 30 burst logs appears exactly once');
select is(
  (select array_agg(key order by n) from f6_pages),
  (select array_agg(key) from public.feed(null, null, 50)),
  'feed_cursor_no_dupes_on_ties: pages concatenate to the same stable order as one big page');
select is((select count(*) from public.feed(null, null, 1000)), 37::bigint, 'feed_limit: 1000 is clamped (to 50, all 37 here)');

-- ---------------------------------------------------------------- feed_cursor_older_items

-- Backdate three items (as postgres) so some rows are genuinely older, not just tied.
reset role;
update public.logs set created_at = now() - interval '1 day' where id = (select id from f6_k where k = 'b_logged');
update public.logs set created_at = now() - interval '2 days' where id = (select id from f6_k where k = 'b_reviewed');
update public.lists set created_at = now() - interval '3 days' where id = (select id from f6_k where k = 'd_list');
create temp table f6_pages2 (n serial, key text);
grant select, insert on f6_pages2 to authenticated;
grant usage on sequence f6_pages2_n_seq to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f6","role":"authenticated"}';
do $$
declare
  v_at timestamptz := null;
  v_key text := null;
  v_got int;
  v_guard int := 0;
  r record;
begin
  loop
    v_got := 0;
    for r in select f.at, f.key from public.feed(v_at, v_key, 7) f loop
      insert into f6_pages2 (key) values (r.key);
      v_at := r.at;
      v_key := r.key;
      v_got := v_got + 1;
    end loop;
    exit when v_got = 0;
    v_guard := v_guard + 1;
    exit when v_guard > 20;
  end loop;
end;
$$;

select is((select row(count(*), count(distinct key))::text from f6_pages2), row(37::bigint, 37::bigint)::text,
  'feed_cursor_older_items: paging returns all 37 items once each');
select is(
  (select array_agg(key order by n) from f6_pages2),
  (select array_agg(key) from public.feed(null, null, 50)),
  'feed_cursor_older_items: pages concatenate to the one-big-page order');
select is(
  (select array_agg(key order by n) from (select key, n from f6_pages2 order by n desc limit 3) x),
  (select array['logged:' || a.id, 'reviewed:' || b.id, 'listed:' || c.id]
   from f6_k a, f6_k b, f6_k c where a.k = 'b_logged' and b.k = 'b_reviewed' and c.k = 'd_list'),
  'feed_cursor_older_items: older items come last, newest first');
select is(
  (select array_agg(key) from public.feed(now(), null, 50)),
  (select array['logged:' || a.id, 'reviewed:' || b.id, 'listed:' || c.id]
   from f6_k a, f6_k b, f6_k c where a.k = 'b_logged' and b.k = 'b_reviewed' and c.k = 'd_list'),
  'feed_cursor_older_items: a cursor at now returns only the older items');

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*) from public.feed()), 0::bigint, 'feed_signed_out: no rows');

-- ---------------------------------------------------------------- search_finds_people_and_lists

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000f6","role":"authenticated"}';
select ok(exists (select 1 from public.search_people_lists('alce') where kind = 'person' and username = 'f6_alice'),
  'search_finds_people_and_lists: alce finds alice');
select is(
  (select row(user_id, display_name)::text from public.search_people_lists('alce') where username = 'f6_alice'),
  row('aaaaaaaa-0000-0000-0000-0000000000f6'::uuid, 'Alice Feedwell')::text,
  'search_finds_people_and_lists: person row carries id and display name');
select ok(exists (select 1 from public.search_people_lists('feedwel') where username = 'f6_alice'),
  'search_finds_people_and_lists: display names are searched too');
select ok(not exists (select 1 from public.search_people_lists('alice nameless') where user_id = 'ffffffff-0000-0000-0000-0000000000f6'),
  'search_finds_people_and_lists: people without a username never appear');
select is(
  (select row(kind, list_id, owner_username, list_count)::text
   from public.search_people_lists('trian movies') where list_name = 'Train Movies'),
  (select row('list', id, 'f6_bob', 2)::text from f6_k where k = 'b_list'),
  'search_finds_people_and_lists: trian movies finds Train Movies');
select ok(exists (select 1 from public.search_people_lists('erin quietly') where username = 'f6_erin'),
  'search_finds_people_and_lists: a private person still appears');
select ok(not exists (select 1 from public.search_people_lists('secret garden') where kind = 'list'),
  'search_finds_people_and_lists: a private user''s list is hidden from strangers');
select is((select count(*) from public.search_people_lists('f6', 1)), 1::bigint, 'search_limit: max_results is honoured');
select is((select count(*) from public.search_people_lists('f6', 1000)) <= 50, true, 'search_limit: max_results is clamped to 50');
select is((select count(*) from public.search_people_lists('a')), 0::bigint, 'search_short_query: one character returns nothing');

-- The private list is visible to its owner.
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-0000000000f6","role":"authenticated"}';
select ok(exists (select 1 from public.search_people_lists('secret garden') where list_id = (select id from f6_k where k = 'e_list')),
  'search_finds_people_and_lists: the owner finds their own private list');

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select ok(exists (select 1 from public.search_people_lists('trian movies') where list_name = 'Train Movies'),
  'search_signed_out: public lists are searchable signed out');
select ok(not exists (select 1 from public.search_people_lists('dave private') where kind = 'list'),
  'search_signed_out: private lists are not');

reset role;
select * from finish();
rollback;
