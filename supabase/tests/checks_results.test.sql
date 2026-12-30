begin;
select no_plan();

-- What happens with the results of the automatic checks (20261220000001_checks_results.sql).
-- People: ann writes things, bob is her friend, cat is a stranger, new is a new account, sam is staff.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003, show 900000002.
create function public.cr_uid(p_n int) returns uuid language sql immutable
as $$ select ('c6000000-0000-0000-0000-00000000000' || p_n)::uuid $$;
grant execute on function public.cr_uid(int) to authenticated, anon;

create function public.cr_user(p_n int, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (public.cr_uid(p_n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = public.cr_uid(p_n);
end;
$$;

-- Become someone (null = nobody, like the service). The role is switched separately.
create function public.cr_as(p_n int) returns void
language sql
as $$ select set_config('request.jwt.claims',
        case when p_n is null then '' else json_build_object('sub', public.cr_uid(p_n), 'role', 'authenticated')::text end, true) $$;
grant execute on function public.cr_as(int) to authenticated, anon;

select public.cr_user(1, 'cr_ann');
select public.cr_user(2, 'cr_bob');
select public.cr_user(3, 'cr_cat');
select public.cr_user(4, 'cr_sam');
select public.cr_user(5, 'cr_new');
update public.profiles set created_at = now() - interval '10 days' where username::text like 'cr\_%' and username::text <> 'cr_new';
insert into public.staff (user_id) values (public.cr_uid(4));
insert into public.follows (follower_id, followee_id, status, accepted_at) values
  (public.cr_uid(1), public.cr_uid(2), 'accepted', now()),
  (public.cr_uid(2), public.cr_uid(1), 'accepted', now());

create temp table cr (k text primary key, id bigint);
grant select, insert on cr to authenticated, anon;
insert into cr
select 'm1', id from public.titles where tmdb_id = 900000001 and media_type = 'movie'
union all select 'm3', id from public.titles where tmdb_id = 900000003 and media_type = 'movie'
union all select 'show', id from public.titles where tmdb_id = 900000002 and media_type = 'tv';
insert into cr select 'ep' || row_number() over (order by e.season_number, e.episode_number), e.id
  from public.episodes e where e.title_id = (select id from cr where k = 'show');
create function public.cr_id(p_k text) returns bigint language sql stable as $$ select id from pg_temp.cr where k = p_k $$;
grant execute on function public.cr_id(text) to authenticated, anon;

-- Three logs each, so ann, bob and cat are not new accounts.
insert into public.logs (user_id, title_id, kind, rating)
select p.id, public.cr_id('m3'), 'movie', 3
from public.profiles p, generate_series(1, 3)
where p.username::text in ('cr_ann', 'cr_bob', 'cr_cat');

-- Someone's newest check of a kind, and answering it the way the service does.
create function public.cr_check(p_kind text, p_user int default 1) returns public.content_checks
language sql stable as $$
  select c.* from public.content_checks c where c.kind = p_kind and c.user_id = public.cr_uid(p_user) order by c.id desc limit 1
$$;
create function public.cr_fin(p_kind text, p_outcome text, p_reason text default null, p_user int default 1) returns boolean
language plpgsql as $$
declare
  c public.content_checks := public.cr_check(p_kind, p_user);
begin
  return public.checks_finish(c.id, c.version, p_outcome, p_reason);
end;
$$;
-- Deciding a check the way the Moderation screen does, with the version it shows.
create function public.cr_dec(p_id bigint, p_approve boolean, p_reason text, p_strike text default null) returns void
language sql as $$
  select public.mod_check_decide(p_id, p_approve, p_reason, (select version from public.content_checks where id = p_id), p_strike)
$$;
create function public.cr_cid(p_k text) returns bigint language sql stable as $$
  select id from public.content_checks where log_id = public.cr_id(p_k) $$;
-- A new review by someone, its log id kept under p_k.
create function public.cr_review(p_k text, p_user int, p_text text) returns void
language plpgsql as $$
declare
  v_id bigint;
begin
  perform public.cr_as(p_user);
  insert into public.logs (user_id, title_id, kind, rating, review)
    values (public.cr_uid(p_user), public.cr_id('m1'), 'movie', 4, p_text) returning id into v_id;
  insert into pg_temp.cr values (p_k, v_id);
  perform public.cr_as(null);
end;
$$;
create function public.cr_text(p_k text) returns text language sql stable as $$
  select review from public.logs where id = public.cr_id(p_k) $$;
create function public.cr_n(p_user int, p_kind text) returns int language sql stable as $$
  select count(*)::int from public.notifications n where n.recipient_id = public.cr_uid(p_user) and n.kind = p_kind $$;
create function public.cr_notices(p_user int) returns int language sql stable as $$
  select count(*)::int from public.account_notices n where n.user_id = public.cr_uid(p_user) $$;
create function public.cr_last_notice(p_user int) returns text language sql stable as $$
  select n.message from public.account_notices n where n.user_id = public.cr_uid(p_user) order by n.id desc limit 1 $$;

-- Text from before the checks, for the backfill further down.
select public.cr_review('old', 3, 'CR old review');
select public.cr_review('old2', 3, 'CR old review two');
update public.profiles set bio = 'CR old bio' where id = public.cr_uid(3);

update public.check_settings set enabled = true, last_free_ok_at = now();

-- ---------------------------------------------------------------- approve_shows_everywhere
select public.cr_review('r1', 1, 'CR review one');
select public.cr_as(1);
update public.profiles set display_name = 'CR Ann', bio = 'CR bio' where id = public.cr_uid(1);
select public.claim_username('cr_anna');
insert into cr values ('list', public.create_list('CR list', 'CR desc', false, true));
select public.add_to_list(public.cr_id('list'), public.cr_id('m1'), 'CR note');
insert into cr values ('idea', public.suggest_idea('CR idea', 'CR idea body'));
with x as (insert into public.logs (user_id, title_id, kind, rating) values (public.cr_uid(1), public.cr_id('show'), 'show', 4) returning id)
insert into cr select 'showlog', id from x;
create function public.cr_top5(p_ep1 text, p_first text, p_ep2 text, p_second text) returns void language sql as $$
  select public.save_top5(public.cr_id('show'), jsonb_build_array(
    jsonb_build_object('episode_id', public.cr_id(p_ep1), 'note', p_first),
    jsonb_build_object('episode_id', public.cr_id(p_ep2), 'note', p_second)))
$$;
select public.cr_top5('ep1', 'CR pick one', 'ep2', null);
-- Moved down the ranking while its note waits: the note must land on the episode, not the rank.
select public.cr_top5('ep2', null, 'ep1', 'CR pick one');
insert into cr values ('com', public.post_comment(null, public.cr_id('list'), 'CR comment @cr_bob'));
select public.cr_as(null);

select is((select count(*)::int from public.content_checks where user_id = public.cr_uid(1) and status = 'pending'), 9,
  'approve_shows_everywhere: nine kinds wait');
select is((select string_agg(kind || '=' || body, '; ' order by kind collate "C") from public.checks_claim(50, 60)),
  E'bio=CR bio; comment=CR comment @cr_bob; display_name=CR Ann; idea=CR idea\nCR idea body; list=CR list\nCR desc; list_note=CR note; review=CR review one; top5_note=CR pick one; username=cr_anna',
  'claim: the text of every kind');
select is((select count(*)::int from public.checks_claim(50, 60)), 0, 'claim: nothing is handed out twice');
select is((select count(*)::int from public.content_checks where kind <> 'list' and user_id = public.cr_uid(1)
    and not public.checks_finish(id, version, 'approve', null)), 0, 'approve_shows_everywhere: all answered');
select is(public.cr_n(2, 'mention'), 0, 'approve_shows_everywhere: the mention waits for the list');
select ok(public.cr_fin('list', 'approve'), 'approve_shows_everywhere: the list too');
select is(public.cr_n(2, 'mention'), 1, 'approve_shows_everywhere: then the mention goes out');
select is((select count(*)::int from public.content_checks where status = 'approved' and held_body is null and lease_until is null), 9,
  'approve_shows_everywhere: marked approved, no text kept');
select is(public.cr_fin('review', 'approve'), false, 'finish: a second answer does nothing');
set local role authenticated;
select public.cr_as(3);
select is((select review from public.logs where id = public.cr_id('r1')), 'CR review one', 'approve_shows_everywhere: review');
select is((select count(*)::int from public.title_reviews(public.cr_id('m1')) r where r.log_id = public.cr_id('r1')), 1, 'approve_shows_everywhere: title page');
select is((select row(username::text, display_name, bio)::text from public.profiles where id = public.cr_uid(1)),
  row('cr_anna', 'CR Ann', 'CR bio')::text, 'approve_shows_everywhere: profile');
select is((select name from public.lists where id = public.cr_id('list')), 'CR list', 'approve_shows_everywhere: list');
select is((select note from public.list_entries where list_id = public.cr_id('list')), 'CR note', 'approve_shows_everywhere: list note');
select is((select count(*)::int from public.search_people_lists('CR list')), 1, 'approve_shows_everywhere: search');
select is((select body from public.comments where id = public.cr_id('com')), 'CR comment @cr_bob', 'approve_shows_everywhere: comment');
select isnt(public.get_idea(public.cr_id('idea')), null, 'approve_shows_everywhere: idea');
select is((select string_agg(rank || ':' || coalesce(note, '-'), ',' order by rank) from public.top5_picks where log_id = public.cr_id('showlog')),
  '1:-,2:CR pick one', 'approve_shows_everywhere: Top 5 note, on the right episode');
reset role;
select public.cr_as(null);
select is((select count(*)::int from public.content_checks where status = 'pending'), 0, 'approve_shows_everywhere: letting text through queues nothing');
select throws_ok($$select public.checks_finish(1, 1, 'maybe', null)$$, 'P0001', 'invalid_outcome', 'finish: only the known outcomes');
select is(public.checks_finish(-1, 1, 'approve', null), false, 'finish: a check that is gone');

-- ---------------------------------------------------------------- claim: context and signs
select public.cr_review('ctx', 2, 'CR see www.example.com');
select public.cr_as(2);
insert into cr values ('ctxcom', public.post_comment(public.cr_id('r1'), null, 'CR I disagree'));
select public.cr_as(null);
create temp table claimed as select * from public.checks_claim(50, 60);
select is((select context from claimed where kind = 'review'),
  (select jsonb_build_object('title_name', t.name, 'year', extract(year from t.release_date)::int, 'type', 'movie') from public.titles t where t.id = public.cr_id('m1')),
  'claim: a review comes with its title''s name, year and type, and nothing else');
select is((select context ->> 'replying_to' from claimed where kind = 'comment'), 'CR review one', 'claim: a comment comes with the review it answers');
select is((select string_agg(kind || ':' || has_link || ':' || new_account || ':' || repeated, ',' order by kind) from claimed),
  'comment:false:false:false,review:true:false:false', 'claim: link, new account and repeat signs');
select public.cr_fin('review', 'approve', null, 2), public.cr_fin('comment', 'approve', null, 2);

select public.cr_review('rep1', 2, 'CR buy my thing');
select public.cr_review('rep2', 2, 'cr buy my thing ');
select is((select bool_or(repeated) from public.checks_claim(50, 60)), false, 'claim: the same text twice is not a repeat');
select public.checks_finish(id, version, 'approve', null) from public.content_checks where log_id in (public.cr_id('rep1'), public.cr_id('rep2'));
select public.cr_review('rep3', 2, 'CR buy my thing');
select is((select string_agg(new_account || ':' || repeated, ',') from public.checks_claim(50, 60)), 'false:true', 'claim: on a third target it is');
delete from public.logs where id in (public.cr_id('rep1'), public.cr_id('rep2'), public.cr_id('rep3'));

-- Priority, then age.
select public.cr_review('p1', 1, 'CR import'), public.cr_review('p2', 1, 'CR younger'), public.cr_review('p3', 1, 'CR older');
update public.content_checks set priority = 1, created_at = now() - interval '2 days' where held_body = 'CR import';
update public.content_checks set created_at = now() - interval '1 hour' where held_body = 'CR older';
select is((select string_agg(body, ',') from public.checks_claim(2, 60)), 'CR older,CR younger', 'claim: priority, then age, and no more than asked');
select is((select string_agg(body, ',') from public.checks_claim(2, 60)), 'CR import', 'claim: the rest next time');

-- ---------------------------------------------------------------- retry and crashes
select is((select bool_and(public.checks_finish(id, version, 'retry', null)) from public.content_checks where held_body in ('CR older', 'CR younger')), true, 'retry: accepted');
select is((select count(*)::int from public.checks_claim(50, 60)), 0, 'retry: not handed out again straight away');
do $$
begin
  for i in 1..8 loop
    update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR older';
    perform public.checks_claim(50, 60);
    perform public.checks_finish(id, version, 'retry', null) from public.content_checks where held_body = 'CR older';
  end loop;
end;
$$;
select is((select row(status, attempts)::text from public.content_checks where held_body = 'CR older'), row('pending', 0)::text,
  'retry: a service being down never uses up the attempts');
do $$
begin
  for i in 1..4 loop
    update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR younger';
    perform public.checks_claim(50, 60);
  end loop;
end;
$$;
select is((select row(status, attempts)::text from public.content_checks where held_body = 'CR younger'), row('pending', 4)::text, 'crash: four times, still trying');
update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR younger';
select is((select count(*)::int from public.checks_claim(50, 60)), 1, 'crash: a fifth try');
update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR younger';
select is((select count(*)::int from public.checks_claim(50, 60)), 0, 'crash: no sixth');
select is((select row(status, reason, lease_until)::text from public.content_checks where held_body = 'CR younger'),
  row('needs_staff', 'failed', null::timestamptz)::text, 'crash: five times goes to staff');
delete from public.logs where id in (public.cr_id('p1'), public.cr_id('p2'), public.cr_id('p3'));

-- 'failed': the free check works, but not on this text. Waits like retry, and uses up an attempt.
select public.cr_review('f1', 1, 'CR odd'), public.cr_review('f2', 1, 'CR untried');
update public.content_checks set created_at = now() - interval '1 hour' where held_body = 'CR odd';
update public.content_checks set priority = 1 where held_body = 'CR untried';
select is((select string_agg(body, ',') from public.checks_claim(1, 60)), 'CR odd', 'failed: first in line');
select is((select public.checks_finish(id, version, 'failed', null) from public.content_checks where held_body = 'CR odd'), true, 'failed: accepted');
select is((select row(status, attempts, lease_until = now() + interval '1 minute')::text from public.content_checks where held_body = 'CR odd'),
  row('pending', 1, true)::text, 'failed: keeps the attempt and waits a minute');
update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR odd';
select is((select string_agg(body, ',') from public.checks_claim(1, 60)), 'CR odd', 'failed: a new post that failed still comes before untried imports');
select public.checks_finish(id, version, 'retry', null) from public.content_checks where held_body = 'CR odd';
update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR odd';
update public.content_checks set priority = 0 where held_body = 'CR untried';
select is((select string_agg(body, ',') from public.checks_claim(1, 60)), 'CR untried', 'failed: but behind a newer post that was not tried yet');
select is((select public.checks_finish(id, version - 1, 'failed', null) from public.content_checks where held_body = 'CR untried'), false, 'failed: a stale version is ignored');
select is((select row(status, attempts, lease_until = now() + interval '60 seconds')::text from public.content_checks where held_body = 'CR untried'),
  row('pending', 1, true)::text, 'failed: and changes nothing');
do $$
begin
  for i in 2..5 loop
    update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR odd';
    perform public.checks_claim(50, 60);
    perform public.checks_finish(id, version, 'failed', null) from public.content_checks where held_body = 'CR odd';
  end loop;
end;
$$;
select is((select row(status, attempts)::text from public.content_checks where held_body = 'CR odd'), row('pending', 5)::text, 'failed: five times');
update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR odd';
select is((select count(*)::int from public.checks_claim(50, 60)), 0, 'failed: no sixth try');
select is((select row(status, reason)::text from public.content_checks where held_body = 'CR odd'), row('needs_staff', 'failed')::text, 'failed: then staff');
delete from public.logs where id in (public.cr_id('f1'), public.cr_id('f2'));

-- 'busy': the free check works, but put this text off (too many requests, say). Uses up no attempt, but
-- twenty of them mean staff. 'retry' is a real outage and counts nothing.
select public.cr_review('b1', 1, 'CR big'), public.cr_review('b2', 1, 'CR fresh');
update public.content_checks set created_at = now() - interval '1 hour' where held_body = 'CR big';
select is((select string_agg(body, ',') from public.checks_claim(1, 60)), 'CR big', 'busy: first in line');
select is((select public.checks_finish(id, version, 'retry', null) from public.content_checks where held_body = 'CR big'), true, 'busy: an outage first');
select is((select row(attempts, busy_retries)::text from public.content_checks where held_body = 'CR big'), row(0, 0)::text, 'retry: an outage counts nothing');
update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR big';
select is((select string_agg(body, ',') from public.checks_claim(1, 60)), 'CR fresh', 'order: handed out before, so behind a newer one that was not');
select public.checks_finish(id, version, 'approve', null) from public.content_checks where held_body = 'CR fresh';
select public.cr_review('b3', 1, 'CR import two');
update public.content_checks set priority = 1, created_at = now() - interval '2 days' where held_body = 'CR import two';
select is((select string_agg(body, ',') from public.checks_claim(1, 60)), 'CR big', 'order: but still before imports that were never handed out');
delete from public.logs where id = public.cr_id('b3');
select is((select public.checks_finish(id, version - 1, 'busy', null) from public.content_checks where held_body = 'CR big'), false, 'busy: a stale version is ignored');
select is((select public.checks_finish(id, version, 'busy', null) from public.content_checks where held_body = 'CR big'), true, 'busy: accepted');
select is((select row(status, attempts, busy_retries, lease_until = now() + interval '1 minute')::text from public.content_checks where held_body = 'CR big'),
  row('pending', 0, 1, true)::text, 'busy: waits a minute and counts by itself');
select public.cr_as(1);
update public.logs set review = 'CR bigger' where id = public.cr_id('b1');
select public.cr_as(null);
select is((select row(attempts, busy_retries, lease_until)::text from public.content_checks where held_body = 'CR bigger'),
  row(0, 0, null::timestamptz)::text, 'busy: new text starts again, as never handed out');
do $$
begin
  for i in 1..20 loop
    update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR bigger';
    perform public.checks_claim(50, 60);
    perform public.checks_finish(id, version, 'busy', null) from public.content_checks where held_body = 'CR bigger';
  end loop;
end;
$$;
select is((select row(status, attempts, busy_retries)::text from public.content_checks where held_body = 'CR bigger'), row('pending', 0, 20)::text, 'busy: twenty times');
update public.content_checks set lease_until = now() - interval '1 second' where held_body = 'CR bigger';
select is((select count(*)::int from public.checks_claim(50, 60)), 0, 'busy: no more tries');
select is((select row(status, reason)::text from public.content_checks where held_body = 'CR bigger'), row('needs_staff', 'failed')::text, 'busy: then staff');
delete from public.logs where id in (public.cr_id('b1'), public.cr_id('b2'));
-- After an outage, everything has been handed out once. Five older texts that always get 429 must not be
-- the first ones back every time.
select public.cr_review('q' || n, 1, 'CR always 429 ' || n) from generate_series(1, 5) n;
select public.cr_review('g' || n, 1, 'CR good ' || n) from generate_series(1, 6) n;
update public.content_checks set created_at = now() - interval '1 hour' where held_body like 'CR always 429%';
do $$
begin
  perform public.checks_claim(50, 60);
  perform public.checks_finish(id, version, 'retry', null) from public.content_checks where held_body ~ '^CR (always 429|good)';
  -- One run a minute, five texts each: the good ones are let through.
  for i in 1..3 loop
    update public.content_checks set lease_until = lease_until - interval '61 seconds' where lease_until is not null;
    perform public.checks_finish(c.id, c.version, case when c.body like 'CR good%' then 'approve' else 'busy' end, null)
      from public.checks_claim(5, 60) c;
  end loop;
end;
$$;
select is((select count(*)::int from public.content_checks where held_body like 'CR good%'), 0, 'order: after an outage, older texts that always get 429 don''t hold up good ones');
delete from public.logs where review like 'CR good%' or id in (select log_id from public.content_checks where held_body like 'CR always 429%');

select public.cr_review('b4', 1, 'CR unclear four');
select public.cr_fin('review', 'claude', 'spam');
select count(*) from public.checks_claim(50, 60);
select public.cr_fin('review', 'busy');
select is((select row(status, reason)::text from public.content_checks where log_id = public.cr_id('b4')), row('needs_staff', 'spam')::text,
  'busy: on a check that waits for Claude it means staff, with the first reason');
delete from public.logs where id = public.cr_id('b4');

-- 'claude': stays waiting, for the second reader.
select public.cr_review('cl', 1, 'CR unclear');
select count(*) from public.checks_claim(50, 60);
select ok(public.cr_fin('review', 'claude', 'harassment'), 'claude: accepted');
select is((select row(body, status)::text from public.checks_claim(50, 60)), row('CR unclear', 'needs_claude')::text, 'claude: handed out again, marked');
select is(public.cr_text('cl'), null, 'claude: still hidden');

-- ---------------------------------------------------------------- one_claude_call_per_text
-- Claude is only called for a check handed out as needs_claude, and that happens once per text.
select is(public.cr_fin('review', 'claude', 'harassment'), false, 'one_claude_call_per_text: a late "claude" from a slow worker is refused');
select is((select row(status, lease_until > now())::text from public.content_checks where log_id = public.cr_id('cl')), row('needs_claude', true)::text,
  'one_claude_call_per_text: and leaves the current worker''s turn alone');
update public.content_checks set lease_until = now() - interval '1 second' where log_id = public.cr_id('cl');
select is((select count(*)::int from public.checks_claim(50, 60)), 0, 'one_claude_call_per_text: a crash is not tried again');
select is((select row(status, reason)::text from public.content_checks where log_id = public.cr_id('cl')), row('needs_staff', 'harassment')::text,
  'one_claude_call_per_text: it goes to staff');
select public.cr_review('cl2', 1, 'CR unclear too');
update public.content_checks set attempts = 3 where log_id = public.cr_id('cl2');
select public.cr_fin('review', 'claude', 'spam');
select is((select row(status, attempts, lease_until)::text from public.content_checks where log_id = public.cr_id('cl2')), row('needs_claude', 0, null::timestamptz)::text,
  'one_claude_call_per_text: earlier crashes of the free check are forgotten');
select is((select count(*)::int from public.checks_claim(50, 60)), 1, 'one_claude_call_per_text: handed out');
select is(public.cr_fin('review', 'retry'), true, 'one_claude_call_per_text: "retry" is accepted');
select is((select row(status, reason)::text from public.content_checks where log_id = public.cr_id('cl2')), row('needs_staff', 'spam')::text,
  'one_claude_call_per_text: but means staff');
delete from public.logs where id = public.cr_id('cl2');
select public.cr_review('cl3', 1, 'CR unclear three');
select public.cr_fin('review', 'claude', 'spam');
select count(*) from public.checks_claim(50, 60);
select is(public.cr_fin('review', 'failed'), true, 'one_claude_call_per_text: "failed" is accepted');
select is((select row(status, reason)::text from public.content_checks where log_id = public.cr_id('cl3')), row('needs_staff', 'spam')::text,
  'one_claude_call_per_text: and means staff, with the first reason');
delete from public.logs where id = public.cr_id('cl3');

-- ---------------------------------------------------------------- stale_version_ignored
create temp table stale as select id, version from public.content_checks where log_id = public.cr_id('cl');
select public.cr_as(1);
update public.logs set review = 'CR changed' where id = public.cr_id('cl');
select public.cr_as(null);
select is((select public.checks_finish(id, version, 'approve', null) from stale), false, 'stale_version_ignored: approve');
select is((select public.checks_finish(id, version, 'reject', 'spam') from stale), false, 'stale_version_ignored: reject');
select is(public.cr_text('cl'), null, 'stale_version_ignored: the new text still waits');
select is((select row(held_body, status)::text from public.content_checks where log_id = public.cr_id('cl')), row('CR changed', 'pending')::text,
  'stale_version_ignored: untouched');
select is(public.cr_notices(1), 0, 'stale_version_ignored: and nobody is told anything');

-- ---------------------------------------------------------------- reject_hides_and_notifies_author
select ok(public.cr_fin('review', 'reject', 'harassment'), 'reject_hides: accepted');
select is(public.cr_text('cl'), null, 'reject_hides: hidden');
select is((select row(held_body, status, reason)::text from public.content_checks where log_id = public.cr_id('cl')),
  row('CR changed', 'rejected', 'harassment')::text, 'reject_hides: the author can still read it');
select is(public.cr_last_notice(1),
  (select 'Your review of ' || t.name || ' was removed because it broke the community guidelines (harassment). If you think we got this wrong, email support@screenbuff.app.'
     from public.titles t where t.id = public.cr_id('m1')), 'reject_notifies: the same sentence as a moderator''s removal');
select is((select row(staff_id, action, target_kind, log_id, reason, automatic)::text from public.moderation_actions where target_user_id = public.cr_uid(1)),
  row(null::uuid, 'remove', 'review', public.cr_id('cl'), 'harassment', true)::text, 'reject_hides: recorded as automatic');
select is((select snapshot::text like '%CR changed%' from public.moderation_actions where target_user_id = public.cr_uid(1)), false,
  'reject_hides: the record holds no copy of the text');
select is((select count(*)::int from public.log_review_removals where log_id = public.cr_id('cl')), 0, 'reject_hides: the author may write another');
select is((select count(*)::int from public.checks_claim(50, 60)), 0, 'reject_hides: done with');
select is(public.cr_fin('review', 'reject', 'harassment'), false, 'reject_hides: answering again does nothing');
select is(public.cr_notices(1), 1, 'reject_hides: one notice');
-- Saving the form again with the same words must not bring it back, even with the checks off.
update public.check_settings set enabled = false;
select public.cr_as(1);
update public.logs set review = 'CR changed', rating = 2 where id = public.cr_id('cl');
select public.cr_as(null);
select is(public.cr_text('cl'), null, 'reject_hides: the same words saved again with checks off');
update public.check_settings set enabled = true;

-- ---------------------------------------------------------------- auto_reject_is_not_a_strike
select public.cr_as(3);
select public.report_content('review', public.cr_id('r1')::text, 'spam', null);
select public.cr_as(4);
select is((select (c #>> '{author,strikes_12mo}') || ':' || (c ->> 'suggested_action') from public.mod_case('review:' || public.cr_id('r1')) c),
  '0:warn', 'auto_reject_is_not_a_strike');
select is((select row(action, target_kind, automatic, preview, username)::text from public.mod_recent(1)),
  row('remove', 'review', true, 'CR changed', 'cr_anna')::text, 'mod_recent: shows automatic removals, with the text');

-- ---------------------------------------------------------------- undo_auto_reject
select lives_ok($$select public.mod_undo((select id from public.mod_recent(1)))$$, 'undo_auto_reject: works');
select is(public.cr_text('cl'), 'CR changed', 'undo_auto_reject: the text is public');
select is((select row(status, held_body)::text from public.content_checks where log_id = public.cr_id('cl')), row('approved', null::text)::text,
  'undo_auto_reject: approved, not checked again');
select is(public.cr_last_notice(1), 'We looked again and put things back. Sorry about that.', 'undo_auto_reject: the author is told');
select throws_ok($$select public.mod_undo((select id from public.moderation_actions where automatic))$$, 'P0001', 'already_undone', 'undo_auto_reject: once');
select public.cr_as(null);

-- Rejected, then rewritten: undo must not let the newer words through.
select public.cr_review('un', 1, 'CR bad words');
select public.cr_fin('review', 'reject', 'spam');
select public.cr_as(1);
update public.logs set review = 'CR newer words' where id = public.cr_id('un');
select public.cr_as(4);
select throws_ok($$select public.mod_undo((select id from public.mod_recent(1)))$$, 'P0001', 'nothing_to_undo', 'undo_auto_reject: only that exact text');
select is(public.cr_text('un'), null, 'undo_auto_reject: the newer words still wait');
select public.cr_as(null);
select public.cr_fin('review', 'approve');

-- A list: held, not removed.
select public.cr_as(1);
insert into cr values ('badlist', public.create_list('CR bad list', null, false, false));
select public.cr_as(null);
select public.cr_fin('list', 'reject', 'sexual');
select is((select row(held_at is not null, removed_at)::text from public.lists where id = public.cr_id('badlist')), row(true, null::timestamptz)::text,
  'reject_hides: a list stays held, not removed');
select is((public.cr_check('list')).status, 'rejected', 'reject_hides: and keeps its check');
select is(public.cr_last_notice(1) like 'Your list "CR bad list" was removed%(sexual or graphic content)%', true, 'reject_notifies: a list');
select public.cr_as(4);
select public.mod_undo((select id from public.mod_recent(1)));
select public.cr_as(null);
select is((select held_at from public.lists where id = public.cr_id('badlist')), null, 'undo_auto_reject: a list');

-- ---------------------------------------------------------------- reject_live_text: every other kind, public when it is refused
create function public.cr_live() returns text language sql stable as $$
  select concat_ws(',',
    'bio=' || coalesce(p.bio, '-'), 'name=' || coalesce(p.display_name, '-'),
    'note=' || coalesce((select note from public.list_entries where list_id = public.cr_id('list')), '-'),
    'top5=' || coalesce((select note from public.top5_picks where log_id = public.cr_id('showlog') and episode_id = public.cr_id('ep1')), '-'),
    'list=' || (select held_at is null from public.lists where id = public.cr_id('list')),
    'comment=' || (select held_at is null from public.comments where id = public.cr_id('com')),
    'idea=' || (select held_at is null from public.ideas where id = public.cr_id('idea')))
  from public.profiles p where p.id = public.cr_uid(1)
$$;
select is(public.cr_live(), 'bio=CR bio,name=CR Ann,note=CR note,top5=CR pick one,list=true,comment=true,idea=true', 'reject_live_text: public before');
create temp table live as select id, version from public.content_checks
  where user_id = public.cr_uid(1) and kind not in ('review', 'username') and list_id is distinct from public.cr_id('badlist');
update public.content_checks set status = 'pending' where id in (select id from live);
select is((select count(*)::int from live where public.checks_finish(id, version, 'reject', 'spam')), 7, 'reject_live_text: seven kinds refused');
select is(public.cr_live(), 'bio=-,name=-,note=-,top5=-,list=false,comment=false,idea=false', 'reject_live_text: all hidden');
select is((select string_agg(kind || '=' || coalesce(held_body, ''), ',' order by kind collate "C") from public.content_checks join live using (id) where status = 'rejected'),
  'bio=CR bio,comment=,display_name=CR Ann,idea=,list=,list_note=CR note,top5_note=CR pick one', 'reject_live_text: the words are put aside');
select public.cr_as(4);
select count(public.mod_undo(a.id)) from public.moderation_actions a join live on live.id = a.check_id where a.undone_at is null and a.action = 'remove';
select public.cr_as(null);
select is(public.cr_live(), 'bio=CR bio,name=CR Ann,note=CR note,top5=CR pick one,list=true,comment=true,idea=true', 'reject_live_text: undo puts all of it back');

-- ---------------------------------------------------------------- username_reject_reserves
select public.cr_as(3);
select public.claim_username('cr_badname');
select public.cr_as(null);
select ok(public.cr_fin('username', 'reject', 'harassment', 3), 'username_reject_reserves: accepted');
select is((select username::text from public.profiles where id = public.cr_uid(3)), null, 'username_reject_reserves: taken away');
select is((select count(*)::int from public.reserved_usernames where name::text = 'cr_badname'), 1, 'username_reject_reserves: reserved');
select is(public.cr_last_notice(3) like 'Your username was removed because%', true, 'username_reject_reserves: told');
select public.cr_as(3);
select throws_ok($$select public.claim_username('cr_badname')$$, 'P0001', 'username_reserved', 'username_reject_reserves: can''t be taken again');
select public.cr_as(4);
select is((select row(username, target_kind, preview)::text from public.mod_recent(1)), row('cr_badname', 'username', 'cr_badname')::text,
  'username_reject_reserves: in Recent actions');
select public.mod_undo((select id from public.mod_recent(1)));
select is((select username::text from public.profiles where id = public.cr_uid(3)), 'cr_badname', 'undo_auto_reject: the username is back');
select is((select count(*)::int from public.reserved_usernames where name::text = 'cr_badname'), 0, 'undo_auto_reject: and not reserved');
select is((select count(*)::int from public.content_checks where kind = 'username' and user_id = public.cr_uid(3)), 0, 'undo_auto_reject: and not checked again');
update public.profiles set username = 'cr_cat' where id = public.cr_uid(3);
select public.cr_as(null);
-- Taken away again, but this time another name was picked before the undo.
update public.profiles set username = 'cr_badname' where id = public.cr_uid(3);
select public.cr_fin('username', 'reject', 'harassment', 3);
update public.profiles set username = 'cr_cat' where id = public.cr_uid(3);
create temp table un0 as select public.cr_notices(3) as n;
select public.cr_as(4);
select public.mod_undo((select max(id) from public.moderation_actions where action = 'remove' and target_kind = 'username'));
select public.cr_as(null);
select is((select username::text from public.profiles where id = public.cr_uid(3)), 'cr_cat', 'undo_username: the newer name stays');
select is(public.cr_notices(3), (select n from un0), 'undo_username: no "put things back" when nothing was');
delete from public.content_checks where kind = 'username';
delete from public.reports;

-- ---------------------------------------------------------------- staff_case_approve_and_remove, risk_ranks_top_no_notice
create temp table before as select public.cr_notices(1) as notices, (select count(*)::int from public.moderation_actions) as actions;
select public.cr_review('s1', 1, 'CR unsure one'), public.cr_review('s2', 1, 'CR unsure two'), public.cr_review('s3', 1, 'CR at risk');
select public.checks_finish(id, version, 'staff', 'spam') from public.content_checks where held_body like 'CR unsure%';
-- Even a reject with this reason only goes to staff.
select public.checks_finish(id, version, 'reject', 'risk') from public.content_checks where held_body = 'CR at risk';
select is(row(public.cr_notices(1), (select count(*)::int from public.moderation_actions))::text, (select row(notices, actions)::text from before),
  'risk_ranks_top_no_notice: no notice and no removal');
select is((select status from public.content_checks where held_body = 'CR at risk'), 'needs_staff', 'risk_ranks_top_no_notice: waits for staff');
select public.cr_review('s4', 1, 'CR risk two'), public.cr_review('s5', 1, 'CR risk three');
select public.checks_finish(id, version, 'reject', 'self_harm') from public.content_checks where held_body = 'CR risk two';
select public.checks_finish(id, version, 'reject', 'self-harm/intent') from public.content_checks where held_body = 'CR risk three';
select is((select string_agg(status || ':' || reason, ',') from public.content_checks where held_body like 'CR risk t%'), 'needs_staff:risk,needs_staff:risk',
  'risk_ranks_top_no_notice: however it is spelled');
select is(row(public.cr_notices(1), (select count(*)::int from public.moderation_actions))::text, (select row(notices, actions)::text from before),
  'risk_ranks_top_no_notice: still no notice and no removal');
set local role authenticated;
select public.cr_as(1);
select is((select string_agg(held_body || ':' || needs_support, ',' order by held_body) from public.content_checks where status = 'needs_staff'),
  'CR at risk:true,CR risk three:true,CR risk two:true,CR unsure one:false,CR unsure two:false', 'needs_support: the writer can read it');
select throws_ok($$select reason from public.content_checks$$, '42501', null, 'needs_support: but not the reason');
select public.cr_as(3);
select is((select count(needs_support)::int from public.content_checks where held_body like 'CR risk t%'), 0, 'needs_support: nobody else can');
reset role;
select public.cr_as(null);
delete from public.logs where id in (public.cr_id('s4'), public.cr_id('s5'));
select public.cr_as(4);
select is((select row(preview, top_reason, score, report_count)::text from public.mod_queue() limit 1),
  row('CR at risk', 'self_harm', 90, 0)::text, 'risk_ranks_top_no_notice: first in the queue');
select is(public.mod_open_count(), 3, 'staff_case: counted');
select is((select count(*)::int from public.mod_queue() where case_key like 'check:%' and target_kind = 'review' and username = 'cr_anna'), 3, 'staff_case: in the queue');
create temp table s as select held_body as t, id, version from public.content_checks where status = 'needs_staff';
select is((select row(c #>> '{current_content,text}', c #>> '{check,reason}', (c #>> '{check,version}')::int = s.version, c -> 'reports', c #>> '{target,kind}', c #>> '{author,open_cases}')::text
    from s, lateral public.mod_case('check:' || s.id) c where s.t = 'CR unsure one'),
  row('CR unsure one', 'spam', true, '[]'::jsonb, 'review', '2')::text, 'staff_case: the case');
select is((select row(c -> 'hidden', c -> 'hidden_parts', c -> 'open_parts')::text from s, lateral public.mod_case('check:' || s.id) c where s.t = 'CR unsure one'),
  row('true'::jsonb, '[]'::jsonb, '[]'::jsonb)::text, 'case_hidden: a waiting review');
select throws_ok($$select public.mod_case('check:0')$$, 'P0001', 'case_not_found', 'staff_case: no such case');
select throws_ok($$select public.mod_check_decide((select id from s where t = 'CR unsure one'), true, null, 99)$$, 'P0001', 'case_not_found',
  'staff_case: not if the text changed since staff opened it');
select throws_ok($$select public.mod_check_decide((select id from s where t = 'CR unsure one'), true, null, null)$$, 'P0001', 'case_not_found',
  'staff_case: the version can''t be left out');
select lives_ok($$select public.cr_dec((select id from s where t = 'CR unsure one'), true, null)$$, 'staff_case_approve: works');
select is(public.cr_text('s1'), 'CR unsure one', 'staff_case_approve: public');
select lives_ok($$select public.cr_dec((select id from s where t = 'CR unsure two'), false, 'spam')$$, 'staff_case_remove: works');
select is(public.cr_text('s2'), null, 'staff_case_remove: hidden');
select is(public.cr_last_notice(1) like '%community guidelines (spam)%', true, 'staff_case_remove: the author is told');
select is((select row(staff_id, action, automatic)::text from public.moderation_actions order by id desc limit 1),
  row(public.cr_uid(4), 'remove', false)::text, 'staff_case_remove: recorded under the moderator');
select is(public.mod_open_count(), 1, 'staff_case: both closed');
select throws_ok($$select public.cr_dec((select id from s where t = 'CR unsure two'), true, null)$$, 'P0001', 'case_not_found', 'staff_case: decided once');
select public.mod_undo((select id from public.mod_recent(1)));
select is(public.cr_text('s2'), 'CR unsure two', 'staff_case_remove: can be undone');
select public.cr_dec((select id from s where t = 'CR at risk'), true, null);
select is(public.cr_text('s3'), 'CR at risk', 'risk_ranks_top_no_notice: approved like any other');
select public.cr_as(1);
select throws_ok($$select public.mod_check_decide(1, true, null, 1)$$, '42501', null, 'staff_case: staff only');
select throws_ok($$select public.mod_checks_status()$$, '42501', null, 'staff_case: staff only, the status too');
select throws_ok($$select public.mod_case('check:' || (select id from s where t = 'CR at risk'))$$, '42501', null, 'case_hidden: staff only, even about your own');
select public.cr_as(null);

-- ---------------------------------------------------------------- risk_removal_is_kind
-- Removing the post of someone who may be at risk isn't about rules: a kind notice with the 988 line, which
-- also stays under their own words, and never a strike.
create function public.cr_kind_notice(p_what text) returns text language sql immutable as $$
  select 'We removed your ' || p_what || ', and we hope you''re okay. If you have any questions, email support@screenbuff.app. If someone is in danger right now, call or text 988 (Suicide & Crisis Lifeline) or call 911.' $$;
create function public.cr_m1() returns text language sql stable as $$ select name from public.titles where id = public.cr_id('m1') $$;
select public.cr_review('rk', 1, 'CR risk removed');
select public.cr_as(1);
insert into cr values ('rk_com', public.post_comment(public.cr_id('r1'), null, 'CR risk comment'));
select public.cr_as(null);
select public.checks_finish(id, version, 'staff', 'risk') from public.content_checks
  where log_id = public.cr_id('rk') or comment_id = public.cr_id('rk_com');
create temp table rk as select id, version, kind from public.content_checks where log_id = public.cr_id('rk') or comment_id = public.cr_id('rk_com');
create temp table rk0 as select public.cr_notices(1) as notices, (select count(*)::int from public.moderation_actions) as actions;
select public.cr_as(4);
select throws_ok(format('select public.cr_dec(%s, false, %L, %L)', (select id from rk where kind = 'review'), 'risk', strike), 'P0001', 'invalid_action',
  'risk_removal_is_kind: no strike: ' || strike) from unnest(array['warn', 'limit', 'suspend', 'ban']) as strike;
select throws_ok(format('select public.cr_dec(%s, false, %L, %L)', (select id from rk where kind = 'review'), reason, 'warn'), 'P0001', 'invalid_action',
  'risk_removal_is_kind: nor under another reason: ' || coalesce(reason, 'none')) from unnest(array['harassment', 'self_harm', null]) as reason;
select throws_ok($$select public.mod_act('review:1', true, 'warn', 'risk')$$, 'P0001', 'invalid_action', 'risk_removal_is_kind: nor through a report case');
select is(row(public.cr_notices(1), (select count(*)::int from public.moderation_actions), public.account_standing(public.cr_uid(1)))::text,
  (select row(notices, actions, 'ok')::text from rk0), 'risk_removal_is_kind: a refused strike does nothing');
select lives_ok($$select public.cr_dec((select id from rk where kind = 'review'), false, 'risk')$$, 'risk_removal_is_kind: Remove works');
select is(public.cr_last_notice(1), public.cr_kind_notice('review of ' || public.cr_m1()), 'risk_removal_is_kind: the notice');
select is(public.cr_last_notice(1) ~* 'guideline|broke|rule|self-harm|wrong', false, 'risk_removal_is_kind: nothing about rules');
-- Even if the screen sends another reason.
select public.cr_dec((select id from rk where kind = 'comment'), false, 'harassment');
select is(public.cr_last_notice(1), public.cr_kind_notice('comment'), 'risk_removal_is_kind: the check''s own reason counts');
select is((select string_agg(concat_ws(':', action, target_kind, reason, automatic, staff_id = public.cr_uid(4)), ',' order by id)
    from public.moderation_actions where check_id in (select id from rk)),
  'remove:review:self_harm:f:t,remove:comment:self_harm:f:t', 'risk_removal_is_kind: the record says who did what, and why');
select is((select count(*)::int from public.mod_queue() where case_key in (select 'check:' || id from rk)), 0, 'risk_removal_is_kind: the cases are closed');
select throws_ok($$select public.cr_dec((select id from rk where kind = 'review'), false, 'spam', 'warn')$$, 'P0001', 'case_not_found',
  'risk_removal_is_kind: no strike afterwards either');
set local role authenticated;
select public.cr_as(1);
select is((select string_agg(concat_ws(':', kind, status, needs_support), ',' order by kind) from public.content_checks where log_id = public.cr_id('rk') or comment_id = public.cr_id('rk_com')),
  'comment:rejected:t,review:rejected:t', 'risk_removal_is_kind: the 988 line stays');
update public.logs set review = 'CR calmer words' where id = public.cr_id('rk');
select is((select concat_ws(':', status, needs_support) from public.content_checks where log_id = public.cr_id('rk')), 'pending:f',
  'risk_removal_is_kind: new words start afresh');
reset role;
-- Any other removal doesn't turn it on.
select public.checks_finish(id, version, 'staff', 'spam') from public.content_checks where log_id = public.cr_id('rk');
select public.cr_as(4);
select public.cr_dec((select id from rk where kind = 'review'), false, 'spam');
select is((select needs_support from public.content_checks where log_id = public.cr_id('rk')), false, 'risk_removal_is_kind: only for someone at risk');
select is(public.mod_removal_notice('comment', r), 'Your comment was removed because it broke the community guidelines (' || public.mod_reason_label(r) || '). If you think we got this wrong, email support@screenbuff.app.',
  'risk_removal_is_kind: the usual notice for ' || r) from unnest(array['spoiler', 'harassment', 'spam', 'sexual', 'illegal', 'other']) as r;
select public.mod_undo((select max(id) from public.moderation_actions where check_id = (select id from rk where kind = 'comment')));
select is((select concat_ws(':', status, needs_support) from public.content_checks where id = (select id from rk where kind = 'comment')), 'approved:f',
  'risk_removal_is_kind: can be undone');
select public.cr_as(null);

-- Once removed it no longer lifts other cases about the same person: only an open one does.
select public.cr_review('rk3', 1, 'CR reported three');
select public.checks_finish(id, version, 'approve', null) from public.content_checks where log_id = public.cr_id('rk3');
update public.profiles set bio = 'CR risk bio' where id = public.cr_uid(1);
select public.checks_finish(id, version, 'staff', 'risk') from public.content_checks where kind = 'bio' and user_id = public.cr_uid(1);
select public.cr_as(3);
select public.report_content('profile', 'cr_anna', 'spam', null), public.report_content('review', public.cr_id('rk3')::text, 'harassment', null);
select public.cr_as(4);
create function public.cr_order() returns text language sql stable as $$
  select string_agg(split_part(case_key, ':', 1), ',' order by n) from public.mod_queue() with ordinality as q(case_key, k, u, un, s, c, t, p, o, cn, n)
  where split_part(case_key, ':', 1) in ('profile', 'review') $$;
select is(public.cr_order(), 'profile,review', 'risk_removal_is_kind: while it is open their reported profile comes first');
select public.cr_dec((public.cr_check('bio')).id, false, 'risk');
select is(public.cr_order(), 'review,profile', 'risk_removal_is_kind: afterwards it has its own place again');
select public.cr_as(null);
delete from public.logs where id = public.cr_id('rk3');
delete from public.content_checks where kind = 'bio' and user_id = public.cr_uid(1);
delete from public.reports;

-- Reported by people: the same kind notice, but staff keep the strikes, whose own words stay as they were.
select public.cr_review('rk1', 1, 'CR reported one'), public.cr_review('rk2', 1, 'CR reported two');
select public.checks_finish(id, version, 'approve', null) from public.content_checks where log_id in (public.cr_id('rk1'), public.cr_id('rk2'));
select public.cr_as(3);
select public.report_content('review', public.cr_id(k)::text, 'self_harm', null) from unnest(array['rk1', 'rk2']) as k;
select public.cr_as(4);
select public.mod_act('review:' || public.cr_id('rk1'), true, null, 'self_harm');
select is(public.cr_last_notice(1), public.cr_kind_notice('review of ' || public.cr_m1()), 'risk_report: the same kind notice');
select public.mod_act('review:' || public.cr_id('rk2'), true, 'warn', 'self_harm');
select is(public.cr_last_notice(1), public.cr_kind_notice('review of ' || public.cr_m1()) || ' Please keep it friendly. Another break may limit your account.',
  'risk_report: a warning still works');
select is((select string_agg(action || ':' || reason, ',' order by id) from (select * from public.moderation_actions order by id desc limit 2) a),
  'remove:self_harm,warn:self_harm', 'risk_report: recorded');
select public.mod_undo((select max(id) from public.moderation_actions));
select public.cr_as(null);
delete from public.logs where id in (public.cr_id('rk'), public.cr_id('rk1'), public.cr_id('rk2'));
delete from public.comments where id = public.cr_id('rk_com');
delete from public.reports;

-- Reported for something else while the post's own check says its writer may be at risk: the check counts, so
-- the notice is the kind one. Staff keep the strikes, like in any reported case.
select public.cr_review('rk4', 1, 'CR reported four'), public.cr_review('rk5', 1, 'CR reported five'), public.cr_review('rk6', 1, 'CR reported six');
select public.cr_as(1);
insert into cr values ('rk_com2', public.post_comment(public.cr_id('r1'), null, 'CR reported comment'));
select public.cr_as(null);
update public.profiles set display_name = 'CR reported name', bio = 'CR reported bio' where id = public.cr_uid(1);
create temp table ro as select id, kind, version, log_id from public.content_checks
  where log_id in (public.cr_id('rk4'), public.cr_id('rk5'), public.cr_id('rk6')) or comment_id = public.cr_id('rk_com2')
     or (user_id = public.cr_uid(1) and kind in ('display_name', 'bio'));
select public.checks_finish(id, version, 'approve', null) from ro;
select public.cr_as(3);
select public.report_content('review', public.cr_id(k)::text, 'spam', null) from unnest(array['rk4', 'rk5', 'rk6']) as k;
select public.report_content('comment', public.cr_id('rk_com2')::text, 'spam', null), public.report_content('profile', 'cr_anna', 'spam', null);
select public.cr_as(null);
-- Read again later: at risk, except rk6 (another reason) and the name (nothing wrong).
update public.content_checks set status = 'needs_staff', reason = case when log_id = public.cr_id('rk6') then 'harassment' else 'risk' end
  where id in (select id from ro where kind <> 'display_name');
select public.cr_as(4);
create temp table ro_keys as
  select 'review:' || public.cr_id('rk4') as k, true as risk union all select 'review:' || public.cr_id('rk6'), false
  union all select 'comment:' || public.cr_id('rk_com2'), true union all select 'profile:' || public.cr_uid(1), true;
select is((public.mod_case(k) ->> 'at_risk')::boolean, risk, 'risk_other_report: the report says so: ' || split_part(k, ':', 1) || ' ' || risk) from ro_keys;
select public.mod_act('review:' || public.cr_id('rk4'), true, null, 'spam');
select is(public.cr_last_notice(1), public.cr_kind_notice('review of ' || public.cr_m1()), 'risk_other_report: a review gets the kind notice');
select is((select action || ':' || reason from public.moderation_actions order by id desc limit 1), 'remove:self_harm', 'risk_other_report: recorded as what it was');
select public.mod_act('comment:' || public.cr_id('rk_com2'), true, null, 'spam');
select is(public.cr_last_notice(1), public.cr_kind_notice('comment'), 'risk_other_report: a comment too');
select public.mod_act('review:' || public.cr_id('rk5'), true, 'warn', 'spam');
select is(public.cr_last_notice(1), public.cr_kind_notice('review of ' || public.cr_m1()) || ' Please keep it friendly. Another break may limit your account.',
  'risk_other_report: a strike is still possible');
select public.mod_undo((select max(id) from public.moderation_actions));
select public.mod_act('review:' || public.cr_id('rk6'), true, null, 'spam');
select is(public.cr_last_notice(1), public.mod_removal_notice('review of ' || public.cr_m1(), 'spam'), 'risk_other_report: the usual notice when the check says something else');
select public.mod_act('profile:' || public.cr_uid(1), true, null, 'spam');
select is(public.cr_last_notice(1), public.cr_kind_notice('profile name and bio'), 'risk_other_report: a profile whose bio says so');
select public.mod_undo((select max(id) from public.moderation_actions));
select public.cr_as(null);
delete from public.logs where id in (public.cr_id('rk4'), public.cr_id('rk5'), public.cr_id('rk6'));
delete from public.comments where id = public.cr_id('rk_com2');
update public.profiles set display_name = null, bio = null where id = public.cr_uid(1);
delete from public.reports;

-- ---------------------------------------------------------------- case_hidden
-- Everything of ann's is reported while it is public. Then a check opens on it, first without hiding it.
select public.cr_review('ch', 1, 'CR case review');
select public.cr_as(1);
insert into cr values ('ch_list', public.create_list('CR case list', null, false, false));
insert into cr values ('ch_com', public.post_comment(public.cr_id('r1'), null, 'CR case comment'));
insert into cr values ('ch_idea', public.suggest_idea('CR case idea', null));
select public.cr_as(null);
update public.profiles set display_name = 'CR case name', bio = 'CR case bio' where id = public.cr_uid(1);
create temp table ch as select id, target_key, kind from public.content_checks
  where log_id = public.cr_id('ch') or list_id = public.cr_id('ch_list') or comment_id = public.cr_id('ch_com') or idea_id = public.cr_id('ch_idea')
     or (user_id = public.cr_uid(1) and kind in ('display_name', 'bio'));
grant select on ch to authenticated;
select is((select count(*)::int from ch), 6, 'case_hidden: six checks');
select public.checks_finish(k.id, k.version, 'approve', null) from public.content_checks k join ch using (id);
select public.cr_as(3);
select public.report_content(split_part(k, ':', 1), split_part(k, ':', 2), 'spam', null)
  from (select distinct case when kind in ('display_name', 'bio') then 'profile:cr_anna' else target_key end as k from ch) x;
select public.cr_as(4);
create function public.cr_hidden() returns text language sql stable as $$
  select string_agg(split_part(k, ':', 1) || '=' || (public.mod_case(k) ->> 'hidden'), ',' order by k)
  from (select distinct case when kind in ('display_name', 'bio') then 'profile:' || public.cr_uid(1) else target_key end as k from ch) x $$;
create function public.cr_parts() returns text language sql stable as $$
  select concat_ws(' ', c -> 'hidden_parts', c -> 'open_parts') from public.mod_case('profile:' || public.cr_uid(1)) c $$;
select is(public.cr_hidden(), 'comment=false,idea=false,list=false,profile=false,review=false', 'case_hidden: nothing when all is approved');
select is(public.cr_parts(), '[] []', 'case_hidden: no parts either');
update public.content_checks set status = 'needs_staff' where id in (select id from ch);
select is(public.cr_hidden(), 'comment=false,idea=false,list=false,profile=false,review=false', 'case_hidden: a check on something public does not make it hidden');
select is(public.cr_parts(), '[] ["bio", "display_name"]', 'case_hidden: the open checks on a public profile');
select is((select string_agg(distinct public.mod_case('check:' || id) ->> 'hidden', ',') from ch), 'false', 'case_hidden: the check''s own case says public too');
select public.cr_as(1);
update public.logs set review = 'CR case review two' where id = public.cr_id('ch');
select public.update_list(public.cr_id('ch_list'), 'CR case list two', null, false, false);
update public.profiles set bio = 'CR case bio two' where id = public.cr_uid(1);
select public.cr_as(null);
update public.comments set held_at = now() where id = public.cr_id('ch_com');
update public.ideas set held_at = now() where id = public.cr_id('ch_idea');
select public.cr_as(4);
select is((select string_agg(k.status, ',' order by k.status) from public.content_checks k join ch using (id) where k.kind in ('review', 'list', 'bio')), 'pending,pending,pending',
  'case_hidden: new words wait for the quick check');
select is(public.cr_hidden(), 'comment=true,idea=true,list=true,profile=true,review=true', 'case_hidden: hidden, whatever the check is waiting for');
select is(public.cr_parts(), '["bio"] ["display_name"]', 'case_hidden: which part of the profile');
update public.content_checks set status = 'needs_claude' where id in (select id from ch) and kind = 'review';
select is(public.mod_case('review:' || public.cr_id('ch')) ->> 'hidden', 'true', 'case_hidden: and while Claude has it');
update public.content_checks set status = 'needs_staff' where id in (select id from ch);
select is((select string_agg(kind || '=' || (public.mod_case('check:' || id) ->> 'hidden'), ',' order by kind) from ch),
  'bio=true,comment=true,display_name=false,idea=true,list=true,review=true', 'case_hidden: the same in the checks'' own cases');
select is(public.mod_case('check:' || (select id from ch where kind = 'bio')) -> 'hidden_parts', '["bio"]'::jsonb, 'case_hidden: a bio''s own case names it');
select public.cr_as(null);
delete from public.reports where target_user_id = public.cr_uid(1) and target_kind in ('comment', 'idea', 'list', 'profile') or log_id = public.cr_id('ch');
delete from public.logs where id = public.cr_id('ch');
delete from public.lists where id = public.cr_id('ch_list');
delete from public.comments where id = public.cr_id('ch_com');
delete from public.ideas where id = public.cr_id('ch_idea');
delete from public.content_checks where id in (select id from ch);

-- ---------------------------------------------------------------- dismissing_restores_auto_reject
-- Reported while it was public, then refused by the checks. Staff dismiss the report: the words are fine.
select public.cr_as(3);
select public.report_content('review', public.cr_id('s1')::text, 'spam', null), public.report_content('review', public.cr_id('s2')::text, 'spam', null);
select public.cr_as(null);
update public.content_checks set status = 'pending' where log_id in (public.cr_id('s1'), public.cr_id('s2'));
select public.checks_finish(id, version, 'reject', 'spam') from public.content_checks where log_id in (public.cr_id('s1'), public.cr_id('s2'));
select public.cr_as(4);
select is(public.mod_case('review:' || public.cr_id('s1')) #>> '{check,status}', 'rejected', 'dismissing_restores_auto_reject: the case says the checks refused it');
select is(public.mod_case('review:' || public.cr_id('s1')) ->> 'hidden', 'true', 'dismissing_restores_auto_reject: and that it is hidden');
select public.mod_dismiss('review:' || public.cr_id('s1'));
select is(public.cr_text('s1'), 'CR unsure one', 'dismissing_restores_auto_reject: public again');
select is((select count(*)::int from public.moderation_actions where check_id = public.cr_cid('s1') and automatic and undone_at is null), 0,
  'dismissing_restores_auto_reject: the automatic removal is undone');
select is((select status from public.content_checks where log_id = public.cr_id('s1')), 'approved', 'dismissing_restores_auto_reject: and approved');
select is(public.cr_last_notice(1), 'We looked again and put things back. Sorry about that.', 'dismissing_restores_auto_reject: the author is told');

-- ---------------------------------------------------------------- strikes
select is((select row(check_id, preview)::text from public.mod_recent(50) where automatic and undone_at is null and check_id = public.cr_cid('s2')),
  row(public.cr_cid('s2'), 'CR unsure two')::text, 'strikes: Recent actions leads to the refused check');
select is((select row(c #>> '{check,status}', c ->> 'suggested_action')::text from public.mod_case('check:' || public.cr_cid('s2')) c),
  row('rejected', 'warn')::text, 'strikes: which can be opened');
select throws_ok($$select public.cr_dec(public.cr_cid('s2'), false, 'spam')$$, 'P0001', 'case_not_found', 'strikes: already removed, so only a strike is left to add');
select throws_ok($$select public.cr_dec(public.cr_cid('s2'), true, null, 'warn')$$, 'P0001', 'invalid_action', 'strikes: not when approving');
select throws_ok($$select public.cr_dec(public.cr_cid('s2'), false, null, 'shout')$$, 'P0001', 'invalid_action', 'strikes: only the known ones');
select lives_ok($$select public.cr_dec(public.cr_cid('s2'), false, null, 'warn')$$, 'strikes: confirming an automatic removal');
select is(public.cr_last_notice(1), 'Please keep it friendly. Another break may limit your account.', 'strikes: the author is told about the strike only');
select is((select row(staff_id, action, target_kind, reason, automatic)::text from public.moderation_actions order by id desc limit 1),
  row(public.cr_uid(4), 'warn', 'review', 'spam', false)::text, 'strikes: recorded under the moderator');
select is((select string_agg(status, ',') from public.reports where log_id = public.cr_id('s2')), 'actioned', 'strikes: settles the reports');
select throws_ok($$select public.cr_dec(public.cr_cid('s2'), false, null, 'warn')$$, 'P0001', 'case_not_found', 'strikes: not twice for one text');
select is((select row(count(*), count(check_id))::text from public.mod_recent(50) where automatic and undone_at is null and preview = 'CR unsure two'),
  row(1, 0)::text, 'strikes: so Recent actions no longer offers one');
select public.cr_as(null);
select public.cr_review('k1', 1, 'CR strike me'), public.cr_review('k2', 1, 'CR ban me');
select public.checks_finish(id, version, 'staff', 'harassment') from public.content_checks where log_id in (public.cr_id('k1'), public.cr_id('k2'));
select public.cr_as(4);
select is(public.mod_case('check:' || public.cr_cid('k1')) ->> 'suggested_action', 'limit', 'strikes: the next step on the ladder');
select public.cr_dec(public.cr_cid('k1'), false, 'harassment', 'limit');
select is(public.account_standing(public.cr_uid(1)), 'limited', 'strikes: removing with a limit');
select is(public.cr_last_notice(1) like 'Your review of % was removed%Your account is limited until %', true, 'strikes: one notice for both');
select public.mod_undo((select max(id) from public.moderation_actions where action = 'limit'));
select is(public.account_standing(public.cr_uid(1)), 'ok', 'strikes: undo lifts it');
select is(public.cr_text('k1'), null, 'strikes: and leaves the removal');
select public.cr_dec(public.cr_cid('k2'), false, 'harassment', 'ban');
select is((select banned_until > now() from auth.users where id = public.cr_uid(1)), true, 'strikes: a ban stops sign-in');
select public.mod_undo((select max(id) from public.moderation_actions where action = 'ban'));
select is((select row(public.account_standing(id), banned_until)::text from auth.users where id = public.cr_uid(1)), row('ok', null::timestamptz)::text, 'strikes: undo gives it back');
select public.cr_as(null);
delete from public.logs where id in (public.cr_id('k1'), public.cr_id('k2'));
delete from public.account_standings where user_id = public.cr_uid(1);

-- ---------------------------------------------------------------- backfill_stays_visible
select is(public.checks_backfill(0), 0, 'backfill: none asked for, none queued');
select cmp_ok(public.checks_backfill(1000), '>', 0, 'backfill: queues what exists');
select is(public.checks_backfill(1000), 0, 'backfill: once');
select is((select string_agg(kind || ':' || priority || ':' || status || ':' || coalesce(held_body, '-'), ', ' order by kind, id) from public.content_checks where user_id = public.cr_uid(3)),
  'bio:2:pending:-, review:2:pending:-, review:2:pending:-, username:2:pending:-', 'backfill: at the lowest priority');
select is((select count(*)::int from public.content_checks where user_id = public.cr_uid(4)), 0, 'backfill: not staff');
select is((select status from public.content_checks where log_id = public.cr_id('r1')), 'approved', 'backfill: not what was checked before');
select is(public.cr_text('old'), 'CR old review', 'backfill_stays_visible: while it waits');
delete from public.content_checks where priority = 2 and user_id <> public.cr_uid(3);
select is((select string_agg(body, ',' order by body collate "C") from public.checks_claim(50, 60)), 'CR old bio,CR old review,CR old review two,cr_cat',
  'backfill: the live text is what gets read');
select public.checks_finish(id, version, 'staff', 'harassment') from public.content_checks where log_id in (public.cr_id('old'), public.cr_id('old2'));
select is(public.cr_text('old'), 'CR old review', 'backfill_stays_visible: and while staff decide');
select public.cr_as(4);
select is((select count(*)::int from public.mod_queue() where preview like 'CR old review%'), 2, 'backfill: in the queue');

-- A decision on the check settles reports about the same words, and the other way round.
select public.cr_as(1);
select public.report_content('review', public.cr_id('old')::text, 'harassment', null), public.report_content('review', public.cr_id('old2')::text, 'harassment', null);
select public.cr_as(4);
select is(jsonb_array_length(public.mod_case('check:' || (select id from public.content_checks where log_id = public.cr_id('old'))) -> 'reports'), 1,
  'reports: shown with the check');
select public.cr_dec((select id from public.content_checks where log_id = public.cr_id('old')), false, 'harassment');
select is(public.cr_text('old'), null, 'backfill: removing hides it');
select is((select held_body from public.content_checks where log_id = public.cr_id('old')), 'CR old review', 'backfill: and puts the words aside');
select is((select string_agg(status, ',') from public.reports where log_id = public.cr_id('old')), 'actioned', 'reports: removing settles them');
select public.mod_dismiss('review:' || public.cr_id('old2'));
select is((select status from public.content_checks where log_id = public.cr_id('old2')), 'approved', 'reports: dismissing one approves the same words');
select is(public.mod_open_count(), 0, 'reports: nothing left open');
select public.mod_undo((select max(id) from public.moderation_actions where action = 'remove'));
select is(public.cr_text('old'), 'CR old review', 'backfill: undo shows it again');

-- Approving settles reports about those words; a dismissal of old words leaves newer ones waiting.
select public.cr_as(1);
select public.report_content('review', public.cr_id('old')::text, 'spam', null), public.report_content('review', public.cr_id('old2')::text, 'spam', null);
select public.cr_as(3);
update public.logs set review = 'CR quite new' where id = public.cr_id('old2');
select public.cr_as(null);
update public.content_checks set status = 'needs_staff' where log_id in (public.cr_id('old'), public.cr_id('old2'));
select public.cr_as(4);
select public.cr_dec((select id from public.content_checks where log_id = public.cr_id('old')), true, null);
select is((select string_agg(status, ',' order by id) from public.reports where log_id = public.cr_id('old')), 'actioned,dismissed', 'reports: approving settles them');
select public.mod_dismiss('review:' || public.cr_id('old2'));
select is((select row(status, held_body)::text from public.content_checks where log_id = public.cr_id('old2')), row('needs_staff', 'CR quite new')::text,
  'reports: dismissing one about older words leaves the newer ones in the queue');
select public.cr_as(null);
delete from public.content_checks where user_id = public.cr_uid(3);

-- ---------------------------------------------------------------- outage_shows_established_only, slow_import_is_not_an_outage
select public.cr_review('o1', 1, 'CR outage'), public.cr_review('o2', 1, 'CR just now'), public.cr_review('o4', 1, 'CR imported');
select public.cr_review('o3', 5, 'CR from a new account');
update public.content_checks set updated_at = now() - interval '61 minutes' where held_body in ('CR outage', 'CR from a new account', 'CR imported');
update public.content_checks set priority = 1 where held_body = 'CR imported';
update public.check_settings set last_free_ok_at = null;
select public.checks_free_ok();
select is((select last_free_ok_at from public.check_settings), now(), 'checks_free_ok: stamped');
-- This test can't switch on the API's own rule (no update without a WHERE, even inside a function), so it
-- checks the function's text.
select matches((select p.prosrc from pg_proc p where p.oid = 'public.checks_free_ok()'::regprocedure), 'where s\.id', 'checks_free_ok: works through the API');
select is(public.checks_release_overdue(), 0, 'slow_import_is_not_an_outage: the free check works, so nothing is shown early');
select public.cr_as(4);
select is((public.mod_checks_status() ->> 'delayed')::boolean, true, 'mod_checks_status: a new post has waited over an hour');
select is((public.mod_checks_status() ->> 'waiting')::int, 4, 'mod_checks_status: how many wait');
select public.cr_as(null);
update public.check_settings set last_free_ok_at = now() - interval '61 minutes';
select is(public.checks_release_overdue(), 1, 'outage_shows_established_only: one post');
select is((select string_agg(coalesce(public.cr_text(k), '-'), ',' order by k) from unnest(array['o1', 'o2', 'o3', 'o4']) k), 'CR outage,-,-,-',
  'outage_shows_established_only: not the newer one, the new account''s or the import');
select is((select row(status, shown_early, held_body)::text from public.content_checks where log_id = public.cr_id('o1')), row('pending', true, null::text)::text,
  'outage_shows_established_only: it keeps its place in the queue');
select is(public.checks_release_overdue(), 0, 'outage_shows_established_only: once');
select public.cr_as(4);
select is((public.mod_checks_status() ->> 'delayed')::boolean, true, 'outage: Moderation still says checks are late once posts are shown early');
select public.cr_as(null);
select is((select count(*)::int from public.checks_claim(50, 60) where body = 'CR outage'), 1, 'shown_early: checked when the service is back');
select public.checks_finish(id, version, 'staff', 'spam') from public.content_checks where log_id = public.cr_id('o1');
select is(public.cr_text('o1'), null, 'shown_early: not sure hides it');
select is((select row(held_body, shown_early)::text from public.content_checks where log_id = public.cr_id('o1')), row('CR outage', false)::text,
  'shown_early: the words are put aside');
update public.check_settings set last_free_ok_at = null;
update public.content_checks set status = 'pending', updated_at = now() - interval '2 hours' where log_id = public.cr_id('o1');
select is(public.checks_release_overdue(), 1, 'outage: also when the free check has never worked');
select public.checks_finish(id, version, 'reject', 'spam') from public.content_checks where log_id = public.cr_id('o1');
select is(public.cr_text('o1'), null, 'shown_early: rejected hides it');
delete from public.logs where id in (public.cr_id('o1'), public.cr_id('o2'), public.cr_id('o3'), public.cr_id('o4'));

-- ---------------------------------------------------------------- notification_sent_once_after_edits
select public.cr_review('n', 1, 'CR to talk about');
select public.cr_fin('review', 'approve');
create temp table n0 as select public.cr_n(1, 'comment') as n;
select public.cr_as(2);
insert into cr values ('nc', public.post_comment(public.cr_id('n'), null, 'CR hello'));
select public.cr_as(null);
update public.content_checks set updated_at = now() - interval '2 hours' where comment_id = public.cr_id('nc');
select is(public.checks_release_overdue(), 1, 'notification_sent_once: shown early');
select is(public.cr_n(1, 'comment') - (select n from n0), 1, 'notification_sent_once: sent then');
select public.cr_fin('comment', 'staff', 'spam', 2);
select isnt((select held_at from public.comments where id = public.cr_id('nc')), null, 'shown_early: a comment is hidden again');
select public.cr_as(2);
update public.comments set body = 'CR hello again' where id = public.cr_id('nc');
select public.cr_as(null);
select public.cr_fin('comment', 'approve', null, 2);
select is((select held_at from public.comments where id = public.cr_id('nc')), null, 'notification_sent_once: visible after the edit');
select is(public.cr_n(1, 'comment') - (select n from n0), 1, 'notification_sent_once_after_edits');

-- ---------------------------------------------------------------- Claude's caps
select is(public.claude_reserve('unclear'), false, 'claude_off_by_default');
select is((select count(*)::int from public.claude_usage), 0, 'claude_off_by_default: nothing is counted');
update public.check_settings set claude_enabled = true, claude_daily_limit = 12;
select is((select string_agg(public.claude_reserve('spoiler')::text, ',') from generate_series(1, 4)), 'true,true,false,false',
  'last_calls_kept_for_unclear: others stop early');
select is(public.claude_reserve(null), false, 'last_calls_kept_for_unclear: an unnamed purpose too');
select is((select string_agg(public.claude_reserve('unclear')::text, ',') from generate_series(1, 12)),
  repeat('true,', 10) || 'false,false', 'last_calls_kept_for_unclear: the last 10');
select is((select calls from public.claude_usage), 12, 'claude_calls_counted: one for each yes');
update public.claude_usage set day = day - 1;
select is(public.claude_reserve('unclear'), true, 'caps: a new day');
delete from public.claude_usage;
insert into public.claude_usage (day, calls) values
  (date_trunc('month', now() at time zone 'utc')::date, 5), (date_trunc('month', now() at time zone 'utc')::date - 1, 900);
update public.check_settings set claude_daily_limit = 50, claude_monthly_limit = 6;
select is((select string_agg(public.claude_reserve('unclear')::text, ',') from generate_series(1, 2)), 'true,false', 'monthly_cap_stops');
delete from public.claude_usage;
update public.check_settings set claude_monthly_limit = 10;
select is((select string_agg(public.claude_reserve('spoiler')::text, ',') from generate_series(1, 9)), repeat('true,', 8) || 'false',
  'monthly_cap_keeps_a_share_for_unclear: a fifth, as each day (10 of 50)');
select is((select string_agg(public.claude_reserve('unclear')::text, ',') from generate_series(1, 3)), 'true,true,false',
  'monthly_cap_keeps_a_share_for_unclear: which they can use');
update public.claude_usage set calls = 6;
select public.cr_as(4);
select is((select string_agg(k, ',' order by k) from jsonb_object_keys(public.mod_checks_status()) k),
  'claude_daily_limit,claude_enabled,claude_month,claude_monthly_limit,claude_today,delayed,waiting', 'mod_checks_status: what it says');
select is((public.mod_checks_status() ->> 'claude_month')::int, 6, 'mod_checks_status: this month, not last');
select public.cr_as(null);
update public.check_settings set enabled = false, claude_monthly_limit = 1000;
select is(public.claude_reserve('unclear'), false, 'caps: nothing when the whole system is off');
update public.check_settings set enabled = true, claude_enabled = false;

-- ---------------------------------------------------------------- top5_note_rules
delete from public.content_checks;
insert into public.account_standings (user_id, limited_until) values (public.cr_uid(1), now() + interval '1 day');
select public.cr_as(1);
select lives_ok($$select public.cr_top5('ep1', 'CR pick one', 'ep2', null)$$, 'top5_note_rules: a limited account keeps its notes');
select lives_ok($$select public.cr_top5('ep1', null, 'ep2', null)$$, 'top5_note_rules: and can save without any');
select throws_ok($$select public.cr_top5('ep1', 'CR other', 'ep2', null)$$, 'P0001', 'account_limited', 'top5_note_rules: but not write one');
update public.account_standings set suspended_until = now() + interval '1 day' where user_id = public.cr_uid(1);
select throws_ok($$select public.cr_top5('ep1', 'CR other', 'ep2', null)$$, 'P0001', 'account_suspended', 'top5_note_rules: nor when suspended');
delete from public.account_standings where user_id = public.cr_uid(1);
select lives_ok($$select public.cr_top5('ep1', 'CR see www.example.com', 'ep2', null)$$, 'top5_note_rules: links are fine from an established account');
update public.profiles set created_at = now() where id = public.cr_uid(1);
select lives_ok($$select public.cr_top5('ep1', 'CR see www.example.com', 'ep2', 'CR two')$$, 'top5_note_rules: a waiting note saved again is not new');
select throws_ok($$select public.cr_top5('ep1', 'CR see www.example.org', 'ep2', null)$$, 'P0001', 'links_not_allowed_yet',
  'top5_note_rules: no new links from a new account');
update public.profiles set created_at = now() - interval '10 days' where id = public.cr_uid(1);
select public.cr_as(null);

-- ---------------------------------------------------------------- release_all_held
delete from public.content_checks;
select public.cr_review('h1', 1, 'CR held'), public.cr_review('h2', 1, 'CR for claude'), public.cr_review('h3', 1, 'CR for staff'), public.cr_review('h4', 1, 'CR refused');
select public.cr_as(2);
insert into cr values ('hc', public.post_comment(public.cr_id('r1'), null, 'CR held comment'));
select public.cr_as(null);
select public.checks_finish(id, version, 'claude', null) from public.content_checks where held_body = 'CR for claude';
select public.checks_finish(id, version, 'staff', null) from public.content_checks where held_body = 'CR for staff';
select public.checks_finish(id, version, 'reject', 'spam') from public.content_checks where held_body = 'CR refused';
select throws_ok($$select public.checks_release_all_held(100)$$, 'P0001', 'checks_still_on', 'release_all_held: only after switching off');
update public.check_settings set enabled = false;
select is(public.checks_backfill(10), 0, 'backfill: not while checks are off');
select is((select count(*)::int from public.checks_claim(50, 60)), 0, 'switched_off: nothing is handed out');
select is((select count(*)::int from public.content_checks where public.checks_finish(id, version, 'reject', 'spam')), 0, 'switched_off: a late answer does nothing');
select is(public.checks_release_overdue(), 0, 'switched_off: nor is anything shown early');
select is(public.checks_release_all_held(2), 2, 'release_all_held: a few at a time');
select is(public.checks_release_all_held(100), 1, 'release_all_held: then the rest');
select is((select string_agg(coalesce(public.cr_text(k), '-'), ',' order by k) from unnest(array['h1', 'h2', 'h3', 'h4']) k), 'CR held,CR for claude,-,-',
  'release_all_held: staff cases and refused text stay hidden');
select is((select held_at from public.comments where id = public.cr_id('hc')), null, 'release_all_held: comments too');
select is((select string_agg(status, ',' order by status) from public.content_checks), 'needs_staff,rejected',
  'release_all_held: what it let through can be checked when checks are on again');
select is(public.checks_release_all_held(100), 0, 'release_all_held: until nothing is left');

-- ---------------------------------------------------------------- clients_cannot_call
set local role authenticated;
select public.cr_as(1);
select throws_ok($$select * from public.checks_claim(1, 60)$$, '42501', null, 'clients_cannot_call: claim');
select throws_ok($$select public.checks_finish(1, 1, 'approve', null)$$, '42501', null, 'clients_cannot_call: finish');
select throws_ok($$select * from public.claude_usage$$, '42501', null, 'clients_cannot_call: usage');
reset role;
select is((select string_agg(f, ', ') from unnest(array[
    'checks_claim(int,int)', 'checks_finish(bigint,int,text,text,boolean)', 'checks_free_ok()', 'checks_release_overdue()', 'checks_release_all_held(int)',
    'checks_backfill(int)']) f
  where has_function_privilege('anon', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute')
     or not has_function_privilege('service_role', 'public.' || f, 'execute')), null, 'clients_cannot_call: only the service');
select is((select string_agg(r, ', ') from unnest(array['anon', 'authenticated', 'service_role']) r
  where has_function_privilege(r, 'public.claude_reserve(text)', 'execute')), null, 'claude_reserve: nobody can take a call without writing it down');
select is((select count(*)::int from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('check_body', 'check_context', 'check_report_reason', 'report_text', 'mod_removal_notice', 'check_lock', 'check_write',
                      'check_show', 'check_hide', 'check_approve', 'check_reject', 'check_to_staff', 'mod_strike', 'check_hidden', 'check_has_strike')
    and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')), 15,
  'clients_cannot_call: nor the inner steps');
select is((select string_agg(f, ', ') from unnest(array['mod_check_decide(bigint,boolean,text,int,text)', 'mod_checks_status()', 'mod_recent(int)']) f
  where has_function_privilege('anon', 'public.' || f, 'execute') or not has_function_privilege('authenticated', 'public.' || f, 'execute')), null,
  'clients_cannot_call: staff functions need a sign-in');

select lives_ok('set constraints all immediate', 'every check still points at something real');
select * from finish();
rollback;
