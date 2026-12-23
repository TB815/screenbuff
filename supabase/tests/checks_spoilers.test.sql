begin;
select no_plan();

-- Spoiler blurring and report sorting (20261220000002_checks_spoilers_triage.sql). Claude is never
-- called here: the tests answer the way the checking service would.
-- People: ann writes, bob and cat report, sam is staff. Movie 900000001, show 900000002.
create function public.sp_uid(p_n int) returns uuid language sql immutable
as $$ select ('c7000000-0000-0000-0000-00000000000' || p_n)::uuid $$;
grant execute on function public.sp_uid(int) to authenticated, anon;
create function public.sp_user(p_n int, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (public.sp_uid(p_n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name, created_at = now() - interval '10 days' where id = public.sp_uid(p_n);
end;
$$;
create function public.sp_as(p_n int) returns void
language sql
as $$ select set_config('request.jwt.claims',
        case when p_n is null then '' else json_build_object('sub', public.sp_uid(p_n), 'role', 'authenticated')::text end, true) $$;
grant execute on function public.sp_as(int) to authenticated, anon;

select public.sp_user(1, 'sp_ann'), public.sp_user(2, 'sp_bob'), public.sp_user(3, 'sp_cat'), public.sp_user(4, 'sp_sam');
insert into public.staff (user_id) values (public.sp_uid(4));
insert into public.follows (follower_id, followee_id, status, accepted_at) values (public.sp_uid(2), public.sp_uid(1), 'accepted', now());

create temp table sp (k text primary key, id bigint);
grant select, insert on sp to authenticated, anon;
insert into sp
select 'm1', id from public.titles where tmdb_id = 900000001 and media_type = 'movie'
union all select 'show', id from public.titles where tmdb_id = 900000002 and media_type = 'tv';
create function public.sp_id(p_k text) returns bigint language sql stable as $$ select id from pg_temp.sp where k = p_k $$;
grant execute on function public.sp_id(text) to authenticated, anon;
update public.titles set release_date = current_date - 30 where id = public.sp_id('m1');
insert into public.logs (user_id, title_id, kind, rating)
  select public.sp_uid(u), public.sp_id('m1'), 'movie', 3 from generate_series(1, 3) u, generate_series(1, 3);

-- A review by ann, its log id kept under p_k.
create function public.sp_review(p_k text, p_text text, p_title text default 'm1', p_marked boolean default false) returns void
language plpgsql as $$
declare
  v_id bigint;
begin
  perform public.sp_as(1);
  insert into public.logs (user_id, title_id, kind, rating, review, contains_spoilers)
    values (public.sp_uid(1), public.sp_id(p_title), case p_title when 'show' then 'show' else 'movie' end, 4, p_text, p_marked)
    returning id into v_id;
  insert into pg_temp.sp values (p_k, v_id);
  perform public.sp_as(null);
end;
$$;
-- Ann saves the review again, as the log form does.
create function public.sp_edit(p_k text, p_text text, p_marked boolean default false) returns void
language plpgsql as $$
begin
  perform public.sp_as(1);
  update public.logs set review = p_text, contains_spoilers = p_marked, rating = 4 where id = public.sp_id(p_k);
  perform public.sp_as(null);
end;
$$;
create function public.sp_check(p_k text) returns public.content_checks language sql stable as $$
  select c.* from public.content_checks c where c.log_id = public.sp_id(p_k) and c.kind = 'review' $$;
create function public.sp_ask(p_k text, p_purpose text default 'spoiler') returns jsonb language sql as $$
  select public.checks_ask_claude((c).id, (c).version, p_purpose) from (select public.sp_check(p_k) as c) x $$;
create function public.sp_fin(p_k text, p_outcome text, p_reason text default null, p_spoiler boolean default null) returns boolean language sql as $$
  select public.checks_finish((c).id, (c).version, p_outcome, p_reason, p_spoiler) from (select public.sp_check(p_k) as c) x $$;
create function public.sp_state(p_k text) returns text language sql stable as $$
  select concat_ws('/', coalesce(review, '-'), spoiler_auto, contains_spoilers) from public.logs where id = public.sp_id(p_k) $$;
create function public.sp_calls() returns int language sql stable as $$ select coalesce(sum(calls), 0)::int from public.claude_usage $$;

-- Room for all of ann's reviews below. The limits for one person have their own tests at the end.
update public.check_settings set enabled = true, claude_enabled = true, claude_daily_limit = 1000, last_free_ok_at = now(),
  claude_person_unclear = 1000, claude_person_spoiler = 1000, claude_person_triage = 1000;

-- ---------------------------------------------------------------- auto_blur_shows_author_button
select public.sp_review('r', 'SP he was dead');
update public.logs set updated_at = now() - interval '1 hour' where id = public.sp_id('r');
create temp table before as select l.updated_at, (select count(*) from public.log_revisions) as revisions from public.logs l where l.id = public.sp_id('r');
select is(public.sp_ask('r') ->> 'ask', 'true', 'spoiler: may be asked once');
select is(public.sp_calls(), 1, 'spoiler: counted');
select is((select concat_ws('/', purpose, answer is null) from public.claude_asked where target_key = 'review:' || public.sp_id('r')), 'spoiler/t',
  'spoiler: written down before the call goes out');
select is(public.sp_ask('r'), '{"ask": false, "why": "used", "answer": null}'::jsonb, 'spoiler: never asked twice about the same words');
select is(public.sp_calls(), 1, 'spoiler: and nothing more is counted');
select is(public.sp_state('r'), '-/f/f', 'spoiler: still hidden while Claude reads it');
select ok(public.sp_fin('r', 'approve', null, true), 'spoiler: answered');
select is(public.sp_state('r'), 'SP he was dead/t/f', 'auto_blur_shows_author_button: shown and blurred together, the author''s own mark untouched');
select is((select l.updated_at from public.logs l where id = public.sp_id('r')), (select updated_at from before), 'service changes: not an edit');
select is((select count(*) from public.log_revisions), (select revisions from before), 'service changes: no revision');
set local role authenticated;
select public.sp_as(2);
select is((select contains_spoilers from public.title_reviews(public.sp_id('m1')) where log_id = public.sp_id('r')), true, 'title page: blurred');
select is((select contains_spoilers from public.feed() where log_id = public.sp_id('r')), true, 'feed: blurred');
select public.sp_as(1);
select throws_ok(format('update public.logs set spoiler_auto = false where id = %s', public.sp_id('r')), '42501', null, 'clients: can''t change our mark');
select throws_ok(format('insert into public.logs (user_id, title_id, kind, spoiler_auto) values (%L, %s, ''movie'', false)', public.sp_uid(1), public.sp_id('m1')), '42501', null, 'clients: can''t set it on a new log');
select throws_ok('select * from public.claude_asked', '42501', null, 'clients: can''t read what was asked');
select is((public.export_my_data() -> 'logs')::text like '%spoiler_auto%', false, 'export: the author''s own choice only');
reset role;

-- ---------------------------------------------------------------- only_owner_clears, clear_unblurs_and_sticks
set local role authenticated;
select public.sp_as(2);
select throws_ok(format('select public.clear_auto_spoiler(%s)', public.sp_id('r')), '42501', null, 'only_owner_clears: not someone else');
select public.sp_as(4);
select throws_ok(format('select public.clear_auto_spoiler(%s)', public.sp_id('r')), '42501', null, 'only_owner_clears: not staff');
set local role anon;
select public.sp_as(null);
select throws_ok(format('select public.clear_auto_spoiler(%s)', public.sp_id('r')), '42501', null, 'only_owner_clears: not a visitor');
set local role authenticated;
select public.sp_as(1);
select lives_ok(format('select public.clear_auto_spoiler(%s)', public.sp_id('r')), 'clear: by its author');
select lives_ok(format('select public.clear_auto_spoiler(%s)', public.sp_id('r')), 'clear: twice is fine');
reset role;
select is(public.sp_state('r'), 'SP he was dead/f/f', 'clear_unblurs_and_sticks: not blurred any more');
select is((select l.updated_at from public.logs l where id = public.sp_id('r')), (select updated_at from before), 'clear: not an edit');
select is((select count(*) from public.log_revisions), (select revisions from before), 'clear: no revision');
select public.sp_edit('r', 'SP other words');
select is(public.sp_state('r'), '-/f/f', 'edit: waits');

-- ---------------------------------------------------------------- edited_text_checked_again
select is(public.sp_ask('r') ->> 'ask', 'true', 'edited_text_checked_again');
select public.sp_fin('r', 'approve', null, true);
select is(public.sp_state('r'), 'SP other words/t/f', 'edited_text_checked_again: and blurred');
select public.sp_edit('r', 'SP he was dead');
select is(public.sp_ask('r'), '{"ask": false, "why": "used", "answer": {"cleared": true, "spoiler": false}}'::jsonb, 'clear_unblurs_and_sticks: an edit back isn''t asked about');
select public.sp_fin('r', 'approve');
select is(public.sp_state('r'), 'SP he was dead/f/f', 'clear_unblurs_and_sticks: nor blurred');
select public.sp_edit('r', 'SP other words');
select is(public.sp_ask('r') ->> 'why', 'used', 'edit back: a blurred text isn''t asked about again either');
select public.sp_fin('r', 'approve');
select is(public.sp_state('r'), 'SP other words/t/f', 'edit back: and is blurred from the first moment');
select public.sp_edit('r', 'SP other words');
select is(public.sp_state('r'), 'SP other words/t/f', 'saving the same words keeps the blur');

-- The author's own mark.
select public.sp_edit('r', 'SP other words', true);
select is(public.sp_state('r'), 'SP other words/t/t', 'own mark: theirs is stored beside ours');
select public.sp_edit('r', 'SP other words', false);
select is(public.sp_state('r'), 'SP other words/f/f', 'own mark: taking it off shows the review');
select public.sp_edit('r', 'SP elsewhere');
select public.sp_edit('r', 'SP other words');
select public.sp_fin('r', 'approve');
select is(public.sp_state('r'), 'SP other words/f/f', 'own mark: and that is remembered');
select public.sp_review('own', 'SP marked by its author', 'm1', true);
select is(public.sp_ask('own') ->> 'why', 'skip', 'already marked: not asked');
select public.sp_edit('own', 'SP marked by its author', false);
select is(public.sp_ask('own') ->> 'ask', 'true', 'own mark: taken off when we never blurred it, so it is read like any other');

-- Restored by staff: as it was.
select public.sp_review('rm', 'SP removed later');
select public.sp_ask('rm'), public.sp_fin('rm', 'approve', null, true);
select public.sp_as(2);
select public.report_content('review', public.sp_id('rm')::text, 'spoiler', null);
select public.sp_as(4);
select public.mod_act('review:' || public.sp_id('rm'), true, null, 'spoiler');
select is(public.sp_state('rm'), '-/f/f', 'removed: gone');
select public.mod_undo((select max(id) from public.moderation_actions where action = 'remove'));
select public.sp_as(null);
do $$ begin
  if (public.sp_check('rm')).status = 'pending' then perform public.sp_fin('rm', 'approve'); end if;
end $$;
select is(public.sp_state('rm'), 'SP removed later/t/f', 'restored: blurred as before');

-- ---------------------------------------------------------------- who is asked about: old_title_skipped, airing_show_checked
select public.sp_review('t', 'SP which title');
create function public.sp_why() returns text language plpgsql as $$
declare v jsonb;
begin
  delete from public.claude_asked where target_key = 'review:' || public.sp_id('t');
  v := public.sp_ask('t');
  return coalesce(v ->> 'why', 'ask');
end $$;
update public.titles set release_date = current_date - 730 where id = public.sp_id('m1');
select is(public.sp_why(), 'ask', 'recent title: up to 730 days');
update public.titles set release_date = current_date - 731 where id = public.sp_id('m1');
create temp table n0 as select public.sp_calls() as n;
select is(public.sp_why(), 'skip', 'old_title_skipped');
update public.titles set release_date = null where id = public.sp_id('m1');
select is(public.sp_why(), 'skip', 'old_title_skipped: no date known');
select is(public.sp_calls(), (select n from n0), 'old_title_skipped: nothing counted');
select ok(public.sp_fin('t', 'approve'), 'old_title_skipped: shown');
select is(public.sp_state('t'), 'SP which title/f/f', 'old_title_skipped: unblurred');
update public.titles set release_date = current_date - 30 where id = public.sp_id('m1');
delete from public.logs where id = public.sp_id('t');
delete from sp where k = 't';
select public.sp_review('t', 'SP about a show', 'show');
create function public.sp_show(p_status text, p_first int, p_last int) returns text language plpgsql as $$
begin
  update public.titles set status = p_status, release_date = current_date - p_first, last_air_date = current_date - p_last where id = public.sp_id('show');
  return public.sp_why();
end $$;
select is(public.sp_show('Returning Series', 6000, 1000), 'ask', 'airing_show_checked');
select is(public.sp_show('In Production', 6000, null), 'ask', 'airing_show_checked: more on the way');
select is(public.sp_show('Ended', 6000, 100), 'ask', 'airing_show_checked: ended recently');
select is(public.sp_show('Ended', 6000, 1000), 'skip', 'old_title_skipped: a show that ended long ago');
select is(public.sp_show('Returning Series', null, null), 'skip', 'old_title_skipped: a show with no dates');
select public.sp_show('Returning Series', 100, 10);

-- Imports, older posts, posts already on show, other kinds and staff-bound texts are never asked about.
update public.content_checks set priority = 1 where log_id = public.sp_id('t');
select is(public.sp_why(), 'skip', 'imports: skipped');
update public.content_checks set priority = 2 where log_id = public.sp_id('t');
select is(public.sp_why(), 'skip', 'older posts: skipped');
update public.content_checks set priority = 0, held_body = null, shown_early = true where log_id = public.sp_id('t');
select set_config('screenbuff.releasing', 'on', true);
update public.logs set review = 'SP about a show' where id = public.sp_id('t');
select set_config('screenbuff.releasing', 'off', true);
select is(public.sp_why(), 'skip', 'already on show: never blurred afterwards');
delete from public.logs where id = public.sp_id('t');
delete from sp where k = 't';
select public.sp_review('t', 'SP a comment');
select public.sp_as(1);
update public.profiles set bio = 'SP bio' where id = public.sp_uid(1);
select public.sp_as(null);
select is((select public.checks_ask_claude(id, version, 'spoiler') ->> 'why' from public.content_checks where user_id = public.sp_uid(1) and kind = 'bio'), 'skip', 'only reviews');
select is((select public.checks_ask_claude(id, version - 1, 'spoiler') ->> 'why' from public.content_checks where log_id = public.sp_id('t')), 'stale', 'changed text: not asked');
select throws_ok(format('select public.checks_ask_claude(%s, 1, ''triage'')', (public.sp_check('t')).id), 'P0001', 'invalid_purpose', 'purpose: only these two');

-- ---------------------------------------------------------------- spoiler_check_down_shows_review
update public.check_settings set claude_enabled = false;
select is(public.sp_why(), 'limit', 'spoiler_check_down_shows_review: Claude off');
update public.check_settings set claude_enabled = true, claude_daily_limit = 10;
select is(public.sp_why(), 'limit', 'spoiler_check_down_shows_review: the last ten are for unclear posts');
select is((select count(*)::int from public.claude_asked where target_key = 'review:' || public.sp_id('t')), 0, 'limit: not written down, so it isn''t used up');
update public.check_settings set claude_daily_limit = 1000;
select is(public.sp_why(), 'ask', 'then Claude is asked');
select ok(public.sp_fin('t', 'approve'), 'spoiler_check_down_shows_review: no answer');
select is(public.sp_state('t'), 'SP a comment/f/f', 'spoiler_check_down_shows_review: shown, unblurred');
select public.sp_review('never', 'SP never asked');
select public.sp_fin('never', 'approve', null, true);
select is(public.sp_state('never'), 'SP never asked/f/f', 'an answer nobody asked for blurs nothing');
select public.sp_review('hid', 'SP not approved');
select public.sp_ask('hid'), public.sp_fin('hid', 'reject', 'spam', true);
select is(public.sp_state('hid'), '-/f/f', 'only an approval shows anything');

-- ---------------------------------------------------------------- the first question, once per text too
select public.sp_review('u', 'SP unclear');
select is(public.sp_ask('u', 'unclear') ->> 'why', 'stale', 'unclear: only when it waits for Claude');
select public.sp_fin('u', 'claude', 'spam');
select is(public.sp_ask('u', 'unclear') ->> 'ask', 'true', 'unclear: asked');
select is(public.sp_ask('u', 'unclear') ->> 'why', 'used', 'unclear: once');
select public.sp_fin('u', 'reject', 'spam');
select public.sp_edit('u', 'SP clear');
select public.sp_edit('u', 'SP unclear');
select public.sp_fin('u', 'claude', 'spam');
select is(public.sp_ask('u', 'unclear') -> 'answer', '{"reason": "spam", "outcome": "reject"}'::jsonb, 'unclear: an edit back gets the first answer again');
select public.sp_review('c', 'SP crashed');
select public.sp_fin('c', 'claude', 'spam');
select public.sp_ask('c', 'unclear');
select public.sp_edit('c', 'SP crashed no more');
select public.sp_edit('c', 'SP crashed');
select public.sp_fin('c', 'claude', 'spam');
select is(public.sp_ask('c', 'unclear'), '{"ask": false, "why": "used", "answer": null}'::jsonb, 'unclear: a call that got no answer isn''t made again');

-- With everything off, nothing new happens.
update public.check_settings set enabled = false, claude_enabled = false;
select is(public.sp_ask('c', 'unclear') ->> 'why', 'stale', 'off: nobody is asked');
select public.sp_edit('r', 'SP he was dead');
select public.sp_edit('rm', 'SP plain');
select public.sp_edit('rm', 'SP removed later');
select is(public.sp_state('rm'), 'SP removed later/f/f', 'off: nothing is blurred any more');
update public.check_settings set enabled = true, claude_enabled = true;

-- ---------------------------------------------------------------- triage
delete from public.reports;
delete from public.claude_asked where purpose = 'triage';
create function public.sp_report(p_by int, p_kind text, p_id text, p_reason text, p_note text default null) returns void language plpgsql as $$
begin
  perform public.sp_as(p_by);
  perform public.report_content(p_kind, p_id, p_reason, p_note);
  perform public.sp_as(null);
end $$;
create function public.sp_queue(p_key text) returns text language plpgsql as $$
declare v text;
begin
  perform public.sp_as(4);
  select concat_ws('/', score, coalesce(claude_note, '-')) into v from public.mod_queue() where case_key = p_key;
  perform public.sp_as(null);
  return v;
end $$;
update public.logs set review = 'SP reported words' where id = public.sp_id('never');
select public.sp_fin('never', 'approve');
create temp table k as select 'review:' || public.sp_id('never') as key;
grant select on k to authenticated, anon;
select public.sp_report(2, 'review', public.sp_id('never')::text, 'harassment', 'SP note by @sp_bob');
create temp table n1 as select public.sp_calls() as n;
create temp table next1 as select public.checks_triage_next() as j;
select is((select j - 'hash' from next1), jsonb_build_object('case_key', (select key from k), 'kind', 'review', 'text', 'SP reported words',
    'title_name', (select name from public.titles where id = public.sp_id('m1')), 'year', extract(year from current_date - 30)::int, 'type', 'movie',
    'reasons', jsonb_build_array('harassment'), 'reports', 1),
  'triage: the text, its kind, the title, the reasons and how many reports; no comments, names or ids');
select is(public.sp_calls(), (select n + 1 from n1), 'triage: counted');
select is(public.checks_triage_next(), null, 'triage: one call for a case');
select public.sp_report(3, 'review', public.sp_id('never')::text, 'spam', 'SP me too');
select is(public.checks_triage_next(), null, 'triage: more reports don''t mean more calls');
select is(public.sp_calls(), (select n + 1 from n1), 'triage: nothing more is counted');
select is(public.sp_queue((select key from k)), '65/-', 'triage: until it is answered, the queue is as before');

-- ---------------------------------------------------------------- triage_capped_boost, triage_never_closes
create function public.sp_save(p_severity int, p_note text default 'SP looks serious') returns boolean language sql as $$
  update public.claude_asked set answer = null where purpose = 'triage' and target_key = (select key from pg_temp.k);
  select public.checks_triage_save(j ->> 'case_key', j ->> 'hash', p_severity, p_note) from pg_temp.next1;
$$;
select ok(public.sp_save(50), 'triage: saved');
select is(public.sp_queue((select key from k)), '80/SP looks serious', 'triage_capped_boost: half of it');
select public.sp_save(100);
select is(public.sp_queue((select key from k)), '95/SP looks serious', 'triage_capped_boost: at most 30');
select public.sp_save(999999);
select is(public.sp_queue((select key from k)), '95/SP looks serious', 'triage_capped_boost: an extreme one is cut down');
select public.sp_save(-50);
select is(public.sp_queue((select key from k)), '65/SP looks serious', 'triage_capped_boost: never takes anything away');
select is(public.sp_save(null), false, 'triage: no number, no change');
select is((select public.checks_triage_save('review:1', 'x', 50, 'x')), false, 'triage: only what was asked about');
select public.sp_save(100, repeat('n', 900));
select is((select char_length(note) from public.case_triage), 300, 'triage: a short note');
select public.sp_save(100);
select is((select public.checks_triage_save(j ->> 'case_key', j ->> 'hash', 1, 'again') from next1), false, 'triage: one answer');
select is((select string_agg(distinct status, ',') from public.reports), 'open', 'triage_never_closes: the reports stay open');
select is(public.sp_state('never'), 'SP reported words/f/f', 'triage_never_closes: nothing is hidden');
select public.sp_as(4);
select is(public.mod_open_count(), (select count(*)::int from public.mod_queue()), 'triage_never_closes: still counted');
select is(public.mod_case((select key from k)) -> 'triage', '{"note": "SP looks serious", "severity": 100}'::jsonb, 'triage: shown on the case');
select public.sp_as(null);

-- Changed words: judged again, once. The old note doesn't count for them.
select public.sp_edit('never', 'SP changed words');
select public.sp_fin('never', 'approve');
delete from public.reports where reporter_id = public.sp_uid(3);
select is(public.checks_triage_next(), null, 'triage: an edit nobody reported means no call');
insert into public.reports (reporter_id, target_kind, log_id, target_user_id, reason, note, snapshot)
  select public.sp_uid(3), target_kind, log_id, target_user_id, 'spam', repeat('z', 500), snapshot || '{"review": "SP changed words"}' from public.reports;
update public.reports set created_at = created_at + interval '1 second' where reporter_id = public.sp_uid(3);
select is(public.sp_queue((select key from k)), '65/-', 'triage: a note about older words doesn''t count');
create temp table next2 as select public.checks_triage_next() as j;
select is((select j ->> 'text' from next2), 'SP changed words', 'triage: new words are judged again');
select is((select j -> 'reports' from next2), '2'::jsonb, 'triage: how many reports');
select is((select j::text ~ 'zzz|SP note' from next2), false, 'triage: what reporters wrote isn''t sent');
select public.checks_triage_save(j ->> 'case_key', j ->> 'hash', 20, 'SP about the new words') from next2;
select is(public.sp_queue((select key from k)), '71/SP about the new words', 'triage: the new words get their own note');
update public.reports set created_at = created_at - interval '2 seconds' where reporter_id = public.sp_uid(3);
select is(public.sp_queue((select key from k)), '95/SP looks serious', 'triage: words changed back find their earlier note');
select public.sp_as(4);
select is(public.mod_case((select key from k)) -> 'triage' ->> 'note', 'SP looks serious', 'triage: on the case too');
select public.sp_as(null);
select is(public.checks_triage_next(), null, 'triage: and are not judged again');
update public.reports set created_at = created_at + interval '2 seconds' where reporter_id = public.sp_uid(3);
select is(public.checks_triage_next(), null, 'triage: once');

-- A profile: the name and bio, never the username. Nothing to read: no call.
select public.sp_as(1);
update public.profiles set display_name = null, bio = null where id = public.sp_uid(1);
select public.sp_report(2, 'profile', 'sp_ann', 'other');
select is(public.checks_triage_next(), null, 'triage: a profile with no words isn''t sent');
insert into public.reports (reporter_id, target_kind, target_user_id, reason, snapshot)
  select public.sp_uid(3), 'profile', public.sp_uid(1), 'other', snapshot || '{"display_name": "SP name", "bio": "SP bio"}' from public.reports where target_kind = 'profile';
update public.reports set created_at = created_at + interval '1 second' where reporter_id = public.sp_uid(3) and target_kind = 'profile';
create temp table next3 as select public.checks_triage_next() as j;
select is((select j ->> 'text' from next3), E'SP name\nSP bio', 'triage: a profile''s name and bio');
select is((select j::text like '%sp_ann%' from next3), false, 'triage: not the username');

-- Off, or out of allowance: no call, and it isn't used up.
delete from public.claude_asked where purpose = 'triage';
update public.check_settings set claude_daily_limit = 10;
select is(public.checks_triage_next(), null, 'triage: the last ten are for unclear posts');
update public.check_settings set claude_daily_limit = 1000, claude_enabled = false;
select is(public.checks_triage_next(), null, 'triage: Claude off');
update public.check_settings set enabled = false, claude_enabled = true;
select is(public.checks_triage_next(), null, 'triage: checks off');
select is((select count(*)::int from public.claude_asked where purpose = 'triage'), 0, 'triage: nothing written down');
update public.check_settings set enabled = true;
select isnt(public.checks_triage_next(), null, 'triage: later it is asked');

-- ---------------------------------------------------------------- at_risk_first
delete from public.reports;
delete from public.case_triage;
delete from public.content_checks;
create function public.sp_by(p_k text, p_user int, p_text text) returns void language plpgsql as $$
declare v_id bigint;
begin
  perform public.sp_as(p_user);
  insert into public.logs (user_id, title_id, kind, rating, review) values (public.sp_uid(p_user), public.sp_id('m1'), 'movie', 4, p_text) returning id into v_id;
  insert into pg_temp.sp values (p_k, v_id);
  perform public.sp_as(null);
end $$;
create function public.sp_order() returns text language plpgsql as $$
declare v text;
begin
  perform public.sp_as(4);
  select string_agg(coalesce(s.k, q.case_key), ',' order by q.ordinality) into v
  from public.mod_queue() with ordinality q
  left join public.content_checks c on q.case_key = 'check:' || c.id
  left join pg_temp.sp s on s.id = coalesce(c.log_id, nullif(split_part(q.case_key, ':', 2), '')::bigint) and s.k like 'q%';
  perform public.sp_as(null);
  return v;
end $$;
select public.sp_by('q_ill', 1, 'SP illegal'), public.sp_by('q_risk', 1, 'SP risk'), public.sp_by('q_support', 1, 'SP support'), public.sp_by('q_check', 1, 'SP check');
select public.sp_fin('q_ill', 'approve'), public.sp_fin('q_risk', 'approve'), public.sp_fin('q_support', 'approve'), public.sp_fin('q_check', 'staff', 'risk');
select public.sp_report(2, 'review', public.sp_id('q_ill')::text, 'illegal');
select public.sp_report(3, 'review', public.sp_id('q_ill')::text, 'illegal');
insert into public.case_triage (case_key, user_id, text_hash, note, severity)
  values ('review:' || public.sp_id('q_ill'), public.sp_uid(1), public.text_hash('SP illegal'), 'SP top', 100);
select public.sp_report(2, 'review', public.sp_id('q_risk')::text, 'self_harm');
select is(public.sp_queue('review:' || public.sp_id('q_ill')), '135/SP top', 'at_risk_first: the highest other case, with the whole boost');
select is(public.sp_order(), 'q_check,q_risk,q_ill', 'at_risk_first: a report and a check about someone at risk both come before it');
select public.sp_report(3, 'review', public.sp_id('q_risk')::text, 'illegal');
select is(public.sp_order(), 'q_risk,q_check,q_ill', 'at_risk_first: also when another report gives a heavier reason');
-- Reported for something light, while its check says its author may be at risk.
select public.sp_report(2, 'review', public.sp_id('q_support')::text, 'other');
update public.content_checks set status = 'needs_staff', reason = 'risk' where log_id = public.sp_id('q_support');
select is(public.sp_order(), 'q_risk,q_support,q_check,q_support,q_ill', 'at_risk_first: a reported post whose check says so too');
-- A profile, by the check of its bio.
delete from public.reports;
delete from public.content_checks where log_id in (public.sp_id('q_support'), public.sp_id('q_check'));
select public.sp_report(2, 'review', public.sp_id('q_ill')::text, 'illegal');
select public.sp_as(1);
update public.profiles set bio = 'SP sad bio' where id = public.sp_uid(1);
select public.sp_report(2, 'profile', 'sp_ann', 'other');
select public.checks_finish(id, version, 'staff', 'risk') from public.content_checks where user_id = public.sp_uid(1) and kind = 'bio';
select public.sp_as(4);
select is((select max(ordinality) from public.mod_queue() with ordinality q where case_key like 'check:%' or case_key like 'profile:%'), 2::bigint, 'at_risk_first: a profile whose bio says so');
select public.sp_as(null);

-- ---------------------------------------------------------------- person_limit: one person can't use up everyone's calls
delete from public.reports;
delete from public.content_checks;
delete from public.claude_asked;
delete from public.claude_usage;
update public.check_settings set claude_person_unclear = 5, claude_person_spoiler = 3, claude_person_triage = 3, claude_monthly_limit = 1000;
create function public.sp_try(p_user int, p_text text, p_purpose text) returns text language plpgsql as $$
declare v text;
begin
  delete from pg_temp.sp where k = 'try';
  perform public.sp_by('try', p_user, p_text);
  if p_purpose = 'unclear' then perform public.sp_fin('try', 'claude', 'spam'); end if;
  v := public.sp_ask('try', p_purpose)::text;
  -- Posted, asked about, and deleted again.
  delete from public.logs where id = public.sp_id('try');
  return coalesce(v::jsonb ->> 'why', 'ask');
end $$;
select is((select string_agg(public.sp_try(1, 'SP s' || n, 'spoiler'), ',') from generate_series(1, 5) n), 'ask,ask,ask,skip,skip',
  'person_limit: three spoiler checks a day; deleting and posting again doesn''t help');
select is(public.sp_calls(), 3, 'person_limit: nothing more is counted');
select is(public.sp_try(2, 'SP bob', 'spoiler'), 'ask', 'person_limit: someone else goes on');
select public.sp_by('ed', 1, 'SP edited 0');
select public.sp_edit('ed', 'SP edited ' || n), public.sp_ask('ed') from generate_series(1, 10) n;
select is(public.sp_ask('ed'), '{"ask": false, "why": "skip", "answer": null}'::jsonb, 'person_limit: nor does editing');
select public.sp_fin('ed', 'approve');
select is(public.sp_state('ed'), 'SP edited 10/f/f', 'person_limit: the review is shown, unblurred');
select is((select string_agg(public.sp_try(1, 'SP u' || n, 'unclear'), ',') from generate_series(1, 7) n), 'ask,ask,ask,ask,ask,skip,skip',
  'person_limit: five unclear posts a day, counted apart');
select is(public.sp_try(2, 'SP bob too', 'unclear'), 'ask', 'person_limit: someone else''s unclear post goes on');
update public.claude_asked set asked_at = now() - interval '24 hours' where user_id = public.sp_uid(1);
select is(public.sp_try(1, 'SP next day', 'spoiler') || public.sp_try(1, 'SP next day too', 'unclear'), 'askask', 'person_limit: over the last 24 hours');

-- Reports about ann's posts, and one about bob's that came last.
select public.sp_by('t' || n, 1, 'SP triage ' || n) from generate_series(1, 5) n;
select public.sp_by('tb', 2, 'SP triage bob');
select public.sp_fin(k, 'approve') from sp where k ~ '^t[1-5b]$';
select public.sp_report(3, 'review', public.sp_id('t' || n)::text, 'spam') from generate_series(1, 5) n;
select public.sp_report(3, 'review', public.sp_id('tb')::text, 'spam');
create temp table got (n int, words text);
do $$ begin for i in 1..5 loop insert into got values (i, public.checks_triage_next() ->> 'text'); end loop; end $$;
select is((select string_agg(coalesce(words, '-'), ',' order by n) from got), 'SP triage 1,SP triage 2,SP triage 3,SP triage bob,-',
  'person_limit: three cases about one author, then the next author''s, and none twice');
update public.claude_asked set asked_at = now() - interval '24 hours' where user_id = public.sp_uid(1);
select is(public.checks_triage_next() ->> 'text', 'SP triage 4', 'person_limit: the rest come up the next day');
delete from auth.users where id = public.sp_uid(1);
select is((select count(*)::int from public.claude_asked where user_id = public.sp_uid(1)), 0, 'person_limit: gone with the account');

-- ---------------------------------------------------------------- the service can still ask, but only this way
select public.sp_by('svc', 2, 'SP service');
select public.sp_by('svct', 2, 'SP service triage');
select public.sp_fin('svct', 'approve');
select public.sp_report(3, 'review', public.sp_id('svct')::text, 'spam');
create temp table svc as select id, version from public.content_checks where log_id = public.sp_id('svc');
grant select on svc to service_role;
set local role service_role;
select is((select public.checks_ask_claude(id, version, 'spoiler') ->> 'ask' from svc), 'true', 'service: asks through the function that writes it down');
select isnt(public.checks_triage_next(), null, 'service: also about reports');
select throws_ok($$select public.claude_reserve('unclear')$$, '42501', null, 'service: can''t take a call directly');
reset role;

-- ---------------------------------------------------------------- who may call what
select is((select string_agg(f, ', ') from unnest(array[
    'checks_ask_claude(bigint,int,text)', 'checks_finish(bigint,int,text,text,boolean)', 'checks_triage_next()', 'checks_triage_save(text,text,int,text)']) f
  where has_function_privilege('anon', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute')
     or not has_function_privilege('service_role', 'public.' || f, 'execute')), null, 'clients_cannot_call: only the service');
select is((select string_agg(f, ', ') from unnest(array[
    'text_hash(text)', 'case_text(text,jsonb)', 'spoiler_cleared(bigint,text)', 'claude_person_ok(uuid,text)', 'spoiler_worth_asking(public.content_checks)',
    'logs_text_spoiler()', 'logs_spoiler_choice()']) f
  where has_function_privilege('anon', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute')), null, 'internal functions: nobody');
select is(has_function_privilege('anon', 'public.clear_auto_spoiler(bigint)', 'execute'), false, 'clear: not for visitors');
select is((select bool_or(has_table_privilege(r, 'public.' || t, 'select')) from unnest(array['anon', 'authenticated']) r, unnest(array['claude_asked', 'case_triage']) t), false, 'tables: closed');
set local role authenticated;
select public.sp_as(2);
select throws_ok('select * from public.mod_queue()', '42501', null, 'queue: staff only');
reset role;

select * from finish();
rollback;
