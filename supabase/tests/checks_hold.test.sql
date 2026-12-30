begin;
select no_plan();

-- New text is held until it is checked (20261220000000_checks_hold.sql).
-- People: ann writes things, bob is her friend (they follow each other), cat is a stranger, sam is
-- staff. Letting text through is a later migration's job: here the table owner does it by hand.
-- Fixtures from supabase/seed.sql: movies 900000001 and 900000003, show 900000002.
create function public.ch_user(p_id uuid, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = p_id;
end;
$$;

-- Become someone (null = signed out). The role is switched separately.
create function public.ch_as(p_user uuid) returns void
language sql
as $$ select set_config('request.jwt.claims',
        case when p_user is null then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true) $$;
grant execute on function public.ch_as(uuid) to authenticated, anon;

select public.ch_user('c5000000-0000-0000-0000-000000000001', 'ch_ann');
select public.ch_user('c5000000-0000-0000-0000-000000000002', 'ch_bob');
select public.ch_user('c5000000-0000-0000-0000-000000000003', 'ch_cat');
select public.ch_user('c5000000-0000-0000-0000-000000000004', 'ch_sam');
update public.profiles set created_at = now() - interval '10 days' where username::text like 'ch\_%';
insert into public.staff (user_id) values ('c5000000-0000-0000-0000-000000000004');
insert into public.follows (follower_id, followee_id, status, accepted_at) values
  ('c5000000-0000-0000-0000-000000000001', 'c5000000-0000-0000-0000-000000000002', 'accepted', now()),
  ('c5000000-0000-0000-0000-000000000002', 'c5000000-0000-0000-0000-000000000001', 'accepted', now());

-- Ids of things, filled in as they're made.
create temp table ch (k text primary key, id bigint);
grant select, insert on ch to authenticated, anon;
insert into ch
select 'm1', id from public.titles where tmdb_id = 900000001 and media_type = 'movie'
union all select 'm3', id from public.titles where tmdb_id = 900000003 and media_type = 'movie'
union all select 'show', id from public.titles where tmdb_id = 900000002 and media_type = 'tv';
create function public.ch_id(p_k text) returns bigint language sql stable as $$ select id from pg_temp.ch where k = p_k $$;
grant execute on function public.ch_id(text) to authenticated, anon;

-- Ann, Bob and Cat each have 3 rating-only logs, so they are not new accounts.
insert into public.logs (user_id, title_id, kind, rating)
select p.id, public.ch_id('m3'), 'movie', 3
from public.profiles p, generate_series(1, 3)
where p.username::text in ('ch_ann', 'ch_bob', 'ch_cat');

-- How many notifications of a kind someone has, as the table owner sees them.
create function public.ch_n(p_recipient uuid, p_kind text) returns int
language sql stable security definer as $$
  select count(*)::int from public.notifications n where n.recipient_id = p_recipient and n.kind = p_kind
$$;
grant execute on function public.ch_n(uuid, text) to authenticated, anon;

-- ---------------------------------------------------------------- off_changes_nothing
select is((select row(enabled, claude_enabled, claude_daily_limit, claude_monthly_limit, outage_minutes)::text from public.check_settings),
  row(false, false, 50, 1000, 60)::text, 'off_changes_nothing: everything starts switched off, with low limits');
select is((select row(claude_person_unclear, claude_person_spoiler, claude_person_triage)::text from public.check_settings),
  row(5, 3, 3)::text, 'person_limit: and low limits for one person');
select throws_ok($$insert into public.check_settings default values$$, '23505', null, 'off_changes_nothing: there is one settings row');

-- A check on a thing, as the table owner sees it.
create function public.ch_check(p_kind text, p_id bigint) returns public.content_checks
language sql stable security definer as $$
  select c.* from public.content_checks c
  where c.kind = p_kind and p_id in (c.log_id, c.comment_id, c.list_id, c.idea_id)
$$;

set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000001');
with x as (insert into public.logs (user_id, title_id, kind, rating, review)
  values (auth.uid(), public.ch_id('m1'), 'movie', 4, 'Off review') returning id)
insert into ch select 'off_log', id from x;
insert into ch values ('off_list', public.create_list('Off list', null, false, true));
select public.add_to_list(public.ch_id('off_list'), public.ch_id('m1'), 'Off note');
insert into ch values ('off_idea', public.suggest_idea('CH off idea', null));
update public.profiles set display_name = 'Off name', bio = 'Off bio' where id = auth.uid();
select public.ch_as('c5000000-0000-0000-0000-000000000002');
insert into ch values ('off_comment', public.post_comment(public.ch_id('off_log'), null, 'Off comment @ch_cat'));
select public.ch_as('c5000000-0000-0000-0000-000000000003');
select is((select review from public.logs where id = public.ch_id('off_log')), 'Off review', 'off_changes_nothing: review public');
select is((select name from public.lists where id = public.ch_id('off_list')), 'Off list', 'off_changes_nothing: list public');
select is((select note from public.list_entries where list_id = public.ch_id('off_list')), 'Off note', 'off_changes_nothing: note public');
select is((select display_name || '/' || bio from public.profiles where username::text = 'ch_ann'), 'Off name/Off bio', 'off_changes_nothing: profile public');
select is((select body from public.comments where id = public.ch_id('off_comment')), 'Off comment @ch_cat', 'off_changes_nothing: comment public');
select isnt(public.get_idea(public.ch_id('off_idea')), null, 'off_changes_nothing: idea public');
reset role;
select is(public.ch_n('c5000000-0000-0000-0000-000000000001', 'comment'), 1, 'off_changes_nothing: the owner is notified');
select is(public.ch_n('c5000000-0000-0000-0000-000000000003', 'mention'), 1, 'off_changes_nothing: the mention is sent');
select is((select count(*)::int from public.content_checks), 0, 'off_changes_nothing: nothing is queued');
select ok((select notified_at is not null from public.comments where id = public.ch_id('off_comment')),
  'off_changes_nothing: the comment is marked as notified');

-- When a notification went out would hint that something was held, so nobody can read it. Every other column
-- stays readable, by the names the apps use.
select is((select string_agg(t || '.' || r, ',' order by t, r) from unnest(array['comments', 'list_collaborators']) t, unnest(array['anon', 'authenticated']) r
  where has_column_privilege(r, 'public.' || t, 'notified_at', 'select')), null, 'notified_at_private: no client can read it');
select is((select string_agg(c.table_name || '.' || c.column_name || '/' || r, ',') from information_schema.columns c, unnest(array['anon', 'authenticated']) r
  where c.table_schema = 'public' and c.table_name in ('comments', 'list_collaborators') and c.column_name <> 'notified_at'
    and not has_column_privilege(r, 'public.' || c.table_name, c.column_name, 'select')), null, 'notified_at_private: everything else as before');

update public.check_settings set enabled = true;

-- ---------------------------------------------------------------- review_held_hidden_author_sees
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000001');
with x as (insert into public.logs (user_id, title_id, kind, rating, review)
  values (auth.uid(), public.ch_id('m1'), 'movie', 4.5, '  CH held review  ') returning id)
insert into ch select 'log', id from x;
select is((select row(kind, held_body, status)::text from public.content_checks where log_id = public.ch_id('log')),
  row('review', 'CH held review', 'pending')::text, 'review_held_hidden_author_sees: the author reads their held text');
select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is((select row(review, rating)::text from public.logs where id = public.ch_id('log')), row(null::text, 4.5)::text,
  'review_held_hidden_author_sees: blank to a friend');
select is((select count(*)::int from public.content_checks), 0, 'review_held_hidden_author_sees: a friend can''t read the check');
select public.ch_as(null);
set local role anon;
select is((select row(review, rating)::text from public.logs where id = public.ch_id('log')), row(null::text, 4.5)::text,
  'review_held_hidden_author_sees: blank when signed out');
select throws_ok($$select held_body from public.content_checks$$, '42501', null, 'review_held_hidden_author_sees: no access when signed out');
select is((select average from public.title_rating_summary(public.ch_id('m1'))), 4.50, 'rating_stays_visible: the rating still counts');
reset role;
select is((public.ch_check('review', public.ch_id('log'))).priority, 0, 'review_held_hidden_author_sees: priority 0');

-- ---------------------------------------------------------------- title_reviews, feed, held_review_cannot_be_liked
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.title_reviews(public.ch_id('m1')) r where r.log_id = public.ch_id('log')), 0,
  'title_reviews: no held review');
select is((select row(kind, review)::text from public.feed() where log_id = public.ch_id('log')), row('logged', null::text)::text,
  'feed: a held review shows as a plain log');
select throws_ok($$insert into public.review_likes (user_id, log_id) values (auth.uid(), public.ch_id('log'))$$, 'P0001', 'not_a_review',
  'held_review_cannot_be_liked');
select throws_ok($$select public.post_comment(public.ch_id('log'), null, 'hi')$$, 'P0001', 'not_a_review',
  'held_review_cannot_be_liked: or commented on');
select throws_ok($$select public.report_content('review', public.ch_id('log')::text, 'spam', null)$$, '42501', null,
  'held_review_cannot_be_liked: or reported');

-- ---------------------------------------------------------------- unrelated_edit_keeps_held
select public.ch_as('c5000000-0000-0000-0000-000000000001');
update public.logs set rating = 3, liked = true where id = public.ch_id('log');
select is((select held_body from public.content_checks where log_id = public.ch_id('log')), 'CH held review',
  'unrelated_edit_keeps_held: a new rating');
update public.profiles set bio = 'CH held bio' where id = auth.uid();
update public.profiles set display_name = 'CH held name' where id = auth.uid();
update public.profiles set is_private = false where id = auth.uid();
select is((select string_agg(kind || '=' || held_body, ', ' order by kind) from public.content_checks where kind in ('bio', 'display_name')),
  'bio=CH held bio, display_name=CH held name', 'unrelated_edit_keeps_held: a new name leaves the held bio alone');

-- ---------------------------------------------------------------- same_text_not_requeued
update public.logs set review = 'CH held review ' where id = public.ch_id('log');
reset role;
select is((select row(version, held_body)::text from public.ch_check('review', public.ch_id('log'))), row(1, 'CH held review')::text,
  'same_text_not_requeued: the held text again');
set local role authenticated;
update public.logs set review = 'Off review' where id = public.ch_id('off_log');
select is((select review from public.logs where id = public.ch_id('off_log')), 'Off review',
  'same_text_not_requeued: the public text again stays public');
select is((select count(*)::int from public.content_checks where log_id = public.ch_id('off_log')), 0,
  'same_text_not_requeued: and is not queued');

-- ---------------------------------------------------------------- edited text starts again
update public.logs set review = 'CH held review two' where id = public.ch_id('log');
reset role;
select is((select row(version, held_body, status)::text from public.ch_check('review', public.ch_id('log'))),
  row(2, 'CH held review two', 'pending')::text, 'edited_held_text: new version, new text');
select is((select count(*)::int from public.log_revisions where log_id = public.ch_id('log') and review like 'CH held%'), 0,
  'edited_held_text: waiting words that were replaced are not kept');
update public.content_checks set status = 'needs_staff', attempts = 4, lease_until = now(), reason = 'spam', shown_early = true
  where log_id = public.ch_id('log');
set local role authenticated;
update public.logs set review = 'CH held review three' where id = public.ch_id('log');
reset role;
select is((select row(version, status, attempts, lease_until, reason, shown_early)::text from public.ch_check('review', public.ch_id('log'))),
  row(3, 'pending', 0, null::timestamptz, null::text, false)::text, 'edited_held_text: an earlier result is forgotten');

set local role authenticated;
update public.logs set review = 'Off review edited' where id = public.ch_id('off_log');
select is((select review from public.logs where id = public.ch_id('off_log')), null, 'edited_public_text: hidden again');
reset role;
select is((select count(*)::int from public.log_revisions where log_id = public.ch_id('off_log') and review = 'Off review'), 1,
  'edited_public_text: the old version is in the history');

-- ---------------------------------------------------------------- releasing
-- The account was limited after the text was typed. The rules about typing ran back then, so they
-- don't get in the way of letting it through.
insert into public.account_standings (user_id, limited_until) values ('c5000000-0000-0000-0000-000000000001', now() + interval '1 day');
select public.ch_as(null);
select set_config('screenbuff.releasing', 'on', true);
update public.logs set review = 'CH held review three' where id = public.ch_id('log');
update public.profiles set bio = 'CH held bio' where id = 'c5000000-0000-0000-0000-000000000001';
select set_config('screenbuff.releasing', 'off', true);
delete from public.account_standings where user_id = 'c5000000-0000-0000-0000-000000000001';
select is((select review from public.logs where id = public.ch_id('log')), 'CH held review three', 'releasing: the review is public');
select is((select bio from public.profiles where username::text = 'ch_ann'), 'CH held bio', 'releasing: the bio is public');
select is((public.ch_check('review', public.ch_id('log'))).version, 3, 'releasing: nothing is queued again');
select is((select count(*)::int from public.log_revisions where log_id = public.ch_id('log') and review is null and rating = 3), 0,
  'releasing: letting text through is not an edit');

-- ---------------------------------------------------------------- typed_rules
select public.ch_user('c5000000-0000-0000-0000-000000000005', 'ch_new');
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000005');
select throws_ok($$insert into public.logs (user_id, title_id, kind, review) values (auth.uid(), public.ch_id('m1'), 'movie', 'see www.spam.com')$$,
  'P0001', 'links_not_allowed_yet', 'typed_rules: no links from a new account');
reset role;
insert into public.account_standings (user_id, limited_until) values ('c5000000-0000-0000-0000-000000000005', now() + interval '1 day');
set local role authenticated;
select throws_ok($$insert into public.logs (user_id, title_id, kind, review) values (auth.uid(), public.ch_id('m1'), 'movie', 'hello')$$,
  'P0001', 'account_limited', 'typed_rules: no review from a limited account');
select throws_ok($$update public.profiles set display_name = 'x' where id = auth.uid()$$, 'P0001', 'account_limited',
  'typed_rules: nor a display name');

-- ---------------------------------------------------------------- clearing_text_drops_check
select public.ch_as('c5000000-0000-0000-0000-000000000001');
update public.logs set review = '   ' where id = public.ch_id('off_log');
select is((select count(*)::int from public.content_checks where log_id = public.ch_id('off_log')), 0, 'clearing_text_drops_check: review');
update public.profiles set display_name = null where id = auth.uid();
select is((select count(*)::int from public.content_checks where kind = 'display_name'), 0, 'clearing_text_drops_check: display name');

-- ---------------------------------------------------------------- length_limits
-- The column only ever sees the blank, so the limit has to be applied before the text is put aside.
-- Same error as with checks off.
select lives_ok($$update public.logs set review = repeat('r', 20000) where id = public.ch_id('off_log')$$, 'length_limits: review at the limit');
select throws_ok($$update public.logs set review = repeat('r', 20001) where id = public.ch_id('off_log')$$, '23514',
  'new row for relation "logs" violates check constraint "logs_review_length"', 'length_limits: review one over');
select lives_ok($$update public.profiles set display_name = repeat('d', 50) where id = auth.uid()$$, 'length_limits: display name at the limit');
select throws_ok($$update public.profiles set display_name = repeat('d', 51) where id = auth.uid()$$, '23514',
  'new row for relation "profiles" violates check constraint "profiles_display_name_length"', 'length_limits: display name one over');
select lives_ok($$update public.profiles set bio = repeat('b', 300) where id = auth.uid()$$, 'length_limits: bio at the limit');
select throws_ok($$update public.profiles set bio = repeat('b', 301) where id = auth.uid()$$, '23514',
  'new row for relation "profiles" violates check constraint "profiles_bio_length"', 'length_limits: bio one over');
select lives_ok($$select public.set_list_note(public.ch_id('off_list'), public.ch_id('m1'), repeat('n', 280))$$, 'length_limits: list note at the limit');
select throws_ok($$select public.set_list_note(public.ch_id('off_list'), public.ch_id('m1'), repeat('n', 281))$$, '23514',
  'new row for relation "list_entries" violates check constraint "list_entries_note_length"', 'length_limits: list note one over');
select throws_ok($$select public.add_to_list(public.ch_id('off_list'), public.ch_id('m3'), repeat('n', 281))$$, '23514',
  null, 'length_limits: list note one over, on a new title');
reset role;
do $$
declare
  v_constraint text;
begin
  update public.profiles set bio = repeat('b', 301) where id = 'c5000000-0000-0000-0000-000000000001';
exception when check_violation then
  get stacked diagnostics v_constraint = constraint_name;
  perform set_config('ch.constraint', v_constraint, true);
end;
$$;
select is(current_setting('ch.constraint', true), 'profiles_bio_length', 'length_limits: the error names the same constraint');
select throws_ok($$update public.content_checks set held_body = repeat('b', 301) where kind = 'bio'$$, '23514', null,
  'length_limits: the queue itself refuses over-long text');
set local role authenticated;
update public.logs set review = null where id = public.ch_id('off_log');
update public.profiles set display_name = null, bio = null where id = auth.uid();

-- ---------------------------------------------------------------- display name, bio, username
update public.profiles set display_name = 'CH Secretname', bio = 'CH Secretbio' where id = auth.uid();
select public.ch_as('c5000000-0000-0000-0000-000000000003');
select is((select row(display_name, bio)::text from public.profiles where username::text = 'ch_ann'), row(null::text, null::text)::text,
  'display_name_and_bio_held: blank to others');
select is((select count(*)::int from public.search_people_lists('Secretname')), 0, 'search_people_lists: a held display name isn''t found');
select public.ch_as('c5000000-0000-0000-0000-000000000001');
select is((select string_agg(held_body, ', ' order by kind) from public.content_checks where kind in ('bio', 'display_name')),
  'CH Secretbio, CH Secretname', 'display_name_and_bio_held: the author reads both');
select public.claim_username('ch_anna');
select is((select username::text from public.profiles where id = auth.uid()), 'ch_anna', 'username_queued: the new name works at once');
select is((select row(held_body, status)::text from public.content_checks where kind = 'username'), row(null::text, 'pending')::text,
  'username_queued: and is checked');

-- ---------------------------------------------------------------- list_held, list_note_held, held_list_invite
insert into ch values ('list', public.create_list('CH Secretlist', 'CH desc', false, true));
select public.add_to_list(public.ch_id('list'), public.ch_id('m1'), 'CH held note');
select is((select name from public.lists where id = public.ch_id('list')), 'CH Secretlist', 'list_held: the owner sees it');
select is((select row(held_body, status)::text from public.content_checks where kind = 'list' and list_id = public.ch_id('list')),
  row(null::text, 'pending')::text, 'list_held: one check, the text stays in the list');
select is((select note from public.list_entries where list_id = public.ch_id('list')), null, 'list_note_held: the column is blank');
select is((select held_body from public.content_checks where kind = 'list_note' and list_id = public.ch_id('list') and title_id = public.ch_id('m1')),
  'CH held note', 'list_note_held: the writer reads it');
select lives_ok($$select public.invite_collaborator(public.ch_id('list'), 'ch_bob')$$, 'held_list_invite: the owner can invite');
insert into ch values ('own_comment', public.post_comment(null, public.ch_id('list'), 'CH note to self @ch_bob'));

select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.lists where id = public.ch_id('list')), 0, 'list_held: not shown to a friend');
select is((select count(*)::int from public.list_entries where list_id = public.ch_id('list')), 0, 'list_held: nor its titles');
select is((select count(*)::int from public.list_collaborators where list_id = public.ch_id('list')), 0, 'held_list_invite: not visible yet');
select is(public.ch_n('c5000000-0000-0000-0000-000000000002', 'list_invite'), 0, 'held_list_invite: nobody is told yet');
select throws_ok($$select public.answer_list_invite(public.ch_id('list'), true)$$, 'P0001', 'invite_not_found',
  'held_list_invite: can''t be answered yet');
select is((select count(*)::int from public.feed() where list_id = public.ch_id('list')), 0, 'feed: no held list');
select is((select count(*)::int from public.search_people_lists('Secretlist')), 0, 'search_people_lists: no held list');
select is((select count(*)::int from public.list_entry_adders(public.ch_id('list'))), 0, 'list_held: no adders');
select throws_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), public.ch_id('list'))$$, '42501', null,
  'list_held: can''t be liked');
select throws_ok($$select public.post_comment(null, public.ch_id('list'), 'hi')$$, '42501', null, 'list_held: can''t be commented on');
select throws_ok($$select public.report_content('list', public.ch_id('list')::text, 'spam', null)$$, '42501', null, 'list_held: can''t be reported');
select is(public.can_edit_list(public.ch_id('list')), false, 'list_held: can''t be edited');
reset role;

-- The comment passes first, but its list is still held: the mention waits for the list.
update public.comments set held_at = null where id = public.ch_id('own_comment');
select is(public.ch_n('c5000000-0000-0000-0000-000000000002', 'mention'), 0, 'held_list_invite: a mention on a held list waits too');
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.comments where id = public.ch_id('own_comment')), 0, 'list_held: its comments are hidden');
reset role;
update public.lists set held_at = null where id = public.ch_id('list');
select is(public.ch_n('c5000000-0000-0000-0000-000000000002', 'list_invite'), 1, 'held_list_invite: sent when the list passes');
select is(public.ch_n('c5000000-0000-0000-0000-000000000002', 'mention'), 1, 'held_list_invite: and so is the mention');
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is((select name from public.lists where id = public.ch_id('list')), 'CH Secretlist', 'list_held: visible once it passes');
select lives_ok($$select public.answer_list_invite(public.ch_id('list'), true)$$, 'held_list_invite: and can be answered');
select lives_ok($$insert into public.list_likes (user_id, list_id) values (auth.uid(), public.ch_id('list'))$$, 'list_held: and liked');

-- A collaborator rewrites the note: the held text is theirs to read, not the first writer's.
select public.set_list_note(public.ch_id('list'), public.ch_id('m1'), 'CH bob note');
select is((select held_body from public.content_checks where kind = 'list_note' and list_id = public.ch_id('list')), 'CH bob note',
  'list_note_held: belongs to whoever wrote it');
select public.ch_as('c5000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.content_checks where kind = 'list_note' and list_id = public.ch_id('list')), 0,
  'list_note_held: and to nobody else');

-- Saving the list with the same words holds nothing; a new name hides it, from the collaborator too.
select public.update_list(public.ch_id('list'), 'CH Secretlist', 'CH desc', true, true);
select is((select held_at from public.lists where id = public.ch_id('list')), null, 'same_text_not_requeued: a list saved with the same words');
select public.update_list(public.ch_id('list'), 'CH Secretlist 2', 'CH desc', true, true);
select isnt((select held_at from public.lists where id = public.ch_id('list')), null, 'list_held: a new name is held');
select is(public.list_like_count(public.ch_id('list')), 1, 'list_held: the owner still sees the likes');
select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.lists where id = public.ch_id('list')), 0, 'list_held: hidden from its collaborator');
select is((select count(*)::int from public.list_collaborators where list_id = public.ch_id('list')), 0, 'list_held: with their place on it');
select is(public.list_like_count(public.ch_id('list')), 0, 'list_held: no like count');
select throws_ok($$select public.add_to_list(public.ch_id('list'), public.ch_id('m3'), null)$$, '42501', null, 'list_held: nothing can be added');
select is(public.export_my_data()::text like '%CH Secretlist 2%', false, 'list_held: not named in a collaborator''s download');
reset role;
update public.lists set held_at = null where id = public.ch_id('list');
select is(public.ch_n('c5000000-0000-0000-0000-000000000002', 'list_invite'), 1, 'held_list_invite: sent once only');
select is(public.ch_n('c5000000-0000-0000-0000-000000000002', 'mention'), 1, 'held_list_invite: the mention too');

-- Taking a title off the list takes its held note along, so it can't come back later.
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000001');
select public.remove_from_list(public.ch_id('list'), public.ch_id('m1'));
reset role;
select is((select count(*)::int from public.content_checks where kind = 'list_note' and list_id = public.ch_id('list')), 0,
  'list_note_held: gone with the title');

-- ---------------------------------------------------------------- top5_note_held
insert into ch select 'e' || e.episode_number, e.id from public.episodes e
  where e.title_id = public.ch_id('show') and e.season_number = 1 and e.episode_number <= 3;
-- Picks to save, from pairs of episode key and note.
create function public.ch_picks(variadic p text[]) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('episode_id', public.ch_id(p[i]), 'note', p[i + 1]) order by i), '[]')
  from generate_series(1, cardinality(p), 2) as i
$$;
grant execute on function public.ch_picks(text[]) to authenticated;
-- The public picks in order, as "episode=note".
create function public.ch_top5() returns text language sql stable as $$
  select string_agg(c.k || '=' || coalesce(k.note, '-'), ', ' order by k.rank)
  from public.top5_picks k join pg_temp.ch c on c.id = k.episode_id and c.k in ('e1', 'e2', 'e3')
  where k.log_id = public.ch_id('show_log')
$$;
grant execute on function public.ch_top5() to authenticated, anon;

update public.check_settings set enabled = false;
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000001');
with x as (insert into public.logs (user_id, title_id, kind, rating) values (auth.uid(), public.ch_id('show'), 'show', 4) returning id)
insert into ch select 'show_log', id from x;
select public.save_top5(public.ch_id('show'), public.ch_picks('e1', 'CH one', 'e2', null));
select is(public.ch_top5(), 'e1=CH one, e2=-', 'top5_note_held: off changes nothing');
reset role;
select is((select count(*)::int from public.content_checks where kind = 'top5_note'), 0, 'top5_note_held: off queues nothing');
update public.check_settings set enabled = true;

set local role authenticated;
select public.save_top5(public.ch_id('show'), public.ch_picks('e2', 'CH two', 'e1', 'CH one'));
select is(public.ch_top5(), 'e2=-, e1=CH one', 'top5_note_held: a new note is blank, and a reorder keeps the public one');
select is((select row(kind, held_body, status)::text from public.content_checks where log_id = public.ch_id('show_log') and episode_id = public.ch_id('e2')),
  row('top5_note', 'CH two', 'pending')::text, 'top5_note_held: its writer reads it');
select is((select jsonb_path_query_array(public.export_my_data(), '$.top5[*].episodes[*].note')), '["CH two", "CH one"]'::jsonb,
  'export_includes_held: Top 5 note');
select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is(public.ch_top5(), 'e2=-, e1=CH one', 'top5_note_held: blank to others');
select is((select count(*)::int from public.content_checks where kind = 'top5_note'), 0, 'top5_note_held: who can''t read the check');
select public.ch_as('c5000000-0000-0000-0000-000000000001');
select public.save_top5(public.ch_id('show'), public.ch_picks('e1', 'CH one', 'e3', null, 'e2', 'CH two'));
select is(public.ch_top5(), 'e1=CH one, e3=-, e2=-', 'top5_note_held: still so after another reorder');
reset role;
select is((select string_agg(episode_id || ':' || version || ':' || held_body, ', ') from public.content_checks where kind = 'top5_note'),
  public.ch_id('e2') || ':1:CH two', 'top5_note_held: a reorder keeps the waiting note and its version');
set local role authenticated;
select throws_ok($$select public.save_top5(public.ch_id('show'), public.ch_picks('e1', repeat('x', 141)))$$, 'P0001', 'top5_note_too_long',
  'top5_note_held: one over the limit');
select lives_ok($$select public.save_top5(public.ch_id('show'), public.ch_picks('e1', repeat('x', 140), 'e2', 'CH two'))$$, 'top5_note_held: at the limit');
select is(public.ch_top5(), 'e1=-, e2=-', 'top5_note_held: a changed note is blank again');
select public.save_top5(public.ch_id('show'), public.ch_picks('e1', null));
select is((select count(*)::int from public.content_checks where kind = 'top5_note'), 0, 'top5_note_held: gone with its pick, or when cleared');
select public.save_top5(public.ch_id('show'), public.ch_picks('e1', 'CH three'));
select is((select count(*)::int from public.content_checks where kind = 'top5_note'), 1, 'top5_note_held: one waiting again');
delete from public.logs where id = public.ch_id('show_log');
select is((select count(*)::int from public.content_checks where kind = 'top5_note'), 0, 'top5_note_held: gone with the log');
reset role;

-- ---------------------------------------------------------------- comment_held, held_comment_notifies_nobody
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000002');
insert into ch values ('comment', public.post_comment(public.ch_id('log'), null, 'CH held comment @ch_cat'));
select is((select body from public.comments where id = public.ch_id('comment')), 'CH held comment @ch_cat', 'comment_held: its author sees it');
select is((select row(kind, held_body, status)::text from public.content_checks where comment_id = public.ch_id('comment')),
  row('comment', null::text, 'pending')::text, 'comment_held: queued');
select public.ch_as('c5000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.comments where id = public.ch_id('comment')), 0, 'comment_held: not shown to the owner of the review');
select throws_ok($$select public.hide_comment(public.ch_id('comment'), true)$$, '42501', null, 'comment_held: who can''t hide it');
select throws_ok($$select public.delete_comment(public.ch_id('comment'))$$, '42501', null, 'comment_held: or delete it');
select throws_ok($$select public.report_content('comment', public.ch_id('comment')::text, 'spam', null)$$, '42501', null, 'comment_held: or report it');
select public.ch_as(null);
set local role anon;
select is((select count(*)::int from public.comments where id = public.ch_id('comment')), 0, 'comment_held: not shown when signed out');
reset role;
select is(public.ch_n('c5000000-0000-0000-0000-000000000001', 'comment'), 1, 'held_comment_notifies_nobody: not the owner');
select is(public.ch_n('c5000000-0000-0000-0000-000000000003', 'mention'), 1, 'held_comment_notifies_nobody: nor the person mentioned');
update public.comments set held_at = null where id = public.ch_id('comment');
select is(public.ch_n('c5000000-0000-0000-0000-000000000001', 'comment'), 2, 'held_comment_notifies_nobody: the owner is told when it passes');
select is(public.ch_n('c5000000-0000-0000-0000-000000000003', 'mention'), 2, 'held_comment_notifies_nobody: and the person mentioned');
select public.comment_send_notifications(public.ch_id('comment'));
update public.comments set held_at = now() where id = public.ch_id('comment');
update public.comments set held_at = null where id = public.ch_id('comment');
select is(public.ch_n('c5000000-0000-0000-0000-000000000001', 'comment'), 2, 'held_comment_notifies_nobody: never twice');

-- ---------------------------------------------------------------- idea_held, list_ideas, get_idea
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000001');
insert into ch values ('idea', public.suggest_idea('CH held idea', 'CH idea body'));
update public.logs set review = 'CH anon held' where id = public.ch_id('off_log');
select is(public.get_idea(public.ch_id('idea')) ->> 'title', 'CH held idea', 'get_idea: the author sees a held idea');
select is((select count(*)::int from public.list_ideas('new', 50) i where i.id = public.ch_id('idea')), 1, 'list_ideas: the author sees a held idea');
select is((select row(kind, status)::text from public.content_checks where idea_id = public.ch_id('idea')), row('idea', 'pending')::text,
  'idea_held: queued');
select is(public.get_idea(public.ch_id('idea')) -> 'held', 'true'::jsonb, 'get_idea: tells the author it is held');
select is((select i.held from public.list_ideas('new', 50) i where i.id = public.ch_id('idea')), true, 'list_ideas: tells the author it is held');
select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is(public.get_idea(public.ch_id('idea')), null, 'get_idea: nothing for others');
select is((select count(*)::int from public.list_ideas('new', 50) i where i.id = public.ch_id('idea')), 0, 'list_ideas: nothing for others');
select throws_ok($$select public.vote_idea(public.ch_id('idea'), true)$$, 'P0001', 'idea_not_found', 'idea_held: no votes');
select throws_ok($$select public.report_content('idea', public.ch_id('idea')::text, 'spam', null)$$, '42501', null, 'idea_held: no reports');
select public.ch_as(null);
set local role anon;
select is(public.get_idea(public.ch_id('idea')), null, 'get_idea: nothing when signed out');
select is((select count(*)::int from public.list_ideas('new', 50) i where i.id = public.ch_id('idea')), 0, 'list_ideas: nothing when signed out');

-- ---------------------------------------------------------------- anon_reads
-- The plain reads behind link previews, share cards and the sitemap.
select is((select row(review, rating)::text from public.logs where id = public.ch_id('off_log')), row(null::text, 4.0)::text,
  'anon_reads: a card gets the rating, not the held review');
select is((select row(display_name, bio)::text from public.profiles where username::text = 'ch_anna'), row(null::text, null::text)::text,
  'anon_reads: no held name or bio');
select is((select count(*)::int from public.sitemap_profiles(0, 50000) where username = 'ch_anna'), 1, 'anon_reads: the sitemap has the username only');
reset role;

-- Looked at by staff, but public (an older idea): nobody is told it is held, its author included.
update public.ideas set held_at = null where id = public.ch_id('idea');
update public.content_checks set status = 'needs_staff' where idea_id = public.ch_id('idea');
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000001');
select is((select row(public.get_idea(i.id) -> 'held', i.held)::text from public.list_ideas('new', 50) i where i.id = public.ch_id('idea')),
  row('false'::jsonb, false)::text, 'idea_held: a public idea that staff look at is not held');
select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is((select row(public.get_idea(i.id) -> 'held', i.held)::text from public.list_ideas('new', 50) i where i.id = public.ch_id('idea')),
  row('false'::jsonb, false)::text, 'idea_held: and others learn nothing');
select throws_ok($$select held_at from public.ideas$$, '42501', null, 'idea_held: nor from the table');
select public.ch_as(null);
set local role anon;
select is((select row(public.get_idea(i.id) -> 'held', i.held)::text from public.list_ideas('new', 50) i where i.id = public.ch_id('idea')),
  row('false'::jsonb, false)::text, 'idea_held: signed out neither');
select is(public.get_idea(public.ch_id('idea')) ->> 'title', 'CH held idea', 'get_idea: public once it passes');
reset role;
insert into public.account_standings (user_id, suspended_until) values ('c5000000-0000-0000-0000-000000000001', now() + interval '1 day');
set local role anon;
select is(public.get_idea(public.ch_id('idea')), null, 'get_idea: a suspended author''s idea is hidden when signed out');
reset role;
delete from public.account_standings where user_id = 'c5000000-0000-0000-0000-000000000001';

-- Someone who voted before the words changed doesn't get the new ones in their download.
insert into public.idea_votes (user_id, idea_id) values ('c5000000-0000-0000-0000-000000000003', public.ch_id('idea'));
update public.ideas set title = 'CH reworded idea' where id = public.ch_id('idea');
select isnt((select held_at from public.ideas where id = public.ch_id('idea')), null, 'idea_held: a changed title is held');
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000003');
select is(public.export_my_data()::text like '%CH reworded idea%', false, 'idea_held: not in a voter''s download');

-- ---------------------------------------------------------------- export_includes_held
select public.ch_as('c5000000-0000-0000-0000-000000000001');
update public.logs set review = 'CH export review' where id = public.ch_id('log');
select public.add_to_list(public.ch_id('list'), public.ch_id('m1'), 'CH export note');
select is((select count(*)::int from jsonb_array_elements(public.export_my_data() -> 'logs') l where l ->> 'review' = 'CH export review'), 1,
  'export_includes_held: review');
select is(public.export_my_data() -> 'profile' ->> 'display_name', 'CH Secretname', 'export_includes_held: display name');
select is(public.export_my_data() -> 'profile' ->> 'bio', 'CH Secretbio', 'export_includes_held: bio');
select is(public.export_my_data()::text like '%CH export note%', true, 'export_includes_held: list note');
select is(public.export_my_data()::text like '%CH reworded idea%', true, 'export_includes_held: idea');
select public.ch_as('c5000000-0000-0000-0000-000000000002');
select is(public.export_my_data()::text like '%CH export%', false, 'export_includes_held: nobody else''s');

-- ---------------------------------------------------------------- cannot_bypass
select throws_ok($$update public.comments set held_at = null$$, '42501', null, 'cannot_bypass: comments.held_at');
select throws_ok($$update public.lists set held_at = null$$, '42501', null, 'cannot_bypass: lists.held_at');
select throws_ok($$update public.ideas set held_at = null$$, '42501', null, 'cannot_bypass: ideas.held_at');
select throws_ok($$update public.content_checks set status = 'approved'$$, '42501', null, 'cannot_bypass: approve a check');
select throws_ok($$delete from public.content_checks$$, '42501', null, 'cannot_bypass: delete a check');
select throws_ok($$insert into public.content_checks (kind, user_id) values ('bio', auth.uid())$$, '42501', null, 'cannot_bypass: add a check');
select throws_ok($$select version, reason, priority from public.content_checks$$, '42501', null, 'cannot_bypass: see how a check is going');
select throws_ok($$select * from public.check_settings$$, '42501', null, 'cannot_bypass: read the settings');
select throws_ok($$update public.check_settings set enabled = false$$, '42501', null, 'cannot_bypass: change the settings');
reset role;
select is((
  select count(*)::int from unnest(array['enqueue_check', 'drop_check', 'hold_text', 'held_text', 'held_text_limit', 'text_needs_check', 'check_target_key',
    'comment_send_notifications', 'list_invite_send', 'logs_text_hold', 'list_entries_text_hold', 'profiles_text_hold',
    'profiles_username_check', 'profiles_delete_held_ideas', 'row_text_hold', 'removal_follow_check',
    'comments_released', 'lists_released']) as n
  join pg_proc p on p.proname = n and p.pronamespace = 'public'::regnamespace
  where not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')), 18,
  'cannot_bypass: none of the 18 inner functions can be called');

-- ---------------------------------------------------------------- staff_not_held
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000004');
with x as (insert into public.logs (user_id, title_id, kind, review)
  values (auth.uid(), public.ch_id('m1'), 'movie', 'CH staff review') returning id, review)
insert into ch select 'staff_log', id from x;
select is((select review from public.logs where id = public.ch_id('staff_log')), 'CH staff review', 'staff_not_held: review');
insert into ch values ('staff_list', public.create_list('CH staff list', null, false, false));
select is((select held_at from public.lists where id = public.ch_id('staff_list')), null, 'staff_not_held: list');
reset role;

-- ---------------------------------------------------------------- removing_held, undoing_held
insert into public.reports (reporter_id, target_kind, log_id, target_user_id, reason, snapshot) values
  ('c5000000-0000-0000-0000-000000000003', 'review', public.ch_id('log'), 'c5000000-0000-0000-0000-000000000001', 'spam',
   jsonb_build_object('id', public.ch_id('log')::text, 'review', 'CH held review three')),
  ('c5000000-0000-0000-0000-000000000003', 'review', public.ch_id('staff_log'), 'c5000000-0000-0000-0000-000000000004', 'spam',
   jsonb_build_object('id', public.ch_id('staff_log')::text, 'review', 'CH staff review'));
insert into public.reports (reporter_id, target_kind, comment_id, target_user_id, reason, snapshot) values
  ('c5000000-0000-0000-0000-000000000003', 'comment', public.ch_id('comment'), 'c5000000-0000-0000-0000-000000000002', 'spam',
   jsonb_build_object('id', public.ch_id('comment')::text, 'body', 'x'));
insert into public.reports (reporter_id, target_kind, target_user_id, reason, snapshot) values
  ('c5000000-0000-0000-0000-000000000003', 'profile', 'c5000000-0000-0000-0000-000000000001', 'spam',
   jsonb_build_object('id', 'c5000000-0000-0000-0000-000000000001', 'username', 'ch_anna'));
select public.ch_as(null);
update public.comments set body = 'CH reworded comment' where id = public.ch_id('comment');
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000004');
select is(public.mod_case('review:' || public.ch_id('log')) -> 'current_content' ->> 'review', 'CH export review',
  'removing_held: staff see what they would remove');
insert into ch values ('act_review', public.mod_act('review:' || public.ch_id('log'), true, null, 'spam'));
insert into ch values ('act_comment', public.mod_act('comment:' || public.ch_id('comment'), true, null, 'spam'));
insert into ch values ('act_profile', public.mod_act('profile:c5000000-0000-0000-0000-000000000001', true, null, 'spam'));
reset role;
select is((select count(*)::int from public.content_checks c
    where c.log_id = public.ch_id('log') or c.comment_id = public.ch_id('comment')
       or (c.user_id = 'c5000000-0000-0000-0000-000000000001' and c.kind in ('display_name', 'bio', 'username'))), 0,
  'removing_held: the held text is gone, so it can''t be let through');
select is((select snapshot ->> 'review' from public.moderation_actions where id = public.ch_id('act_review')), 'CH export review',
  'removing_held: kept for undo');
select is((select count(*)::int from public.log_review_removals where log_id = public.ch_id('log')), 1, 'removing_held: recorded as a removal');
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000001');
select throws_ok($$update public.logs set review = 'again' where id = public.ch_id('log')$$, 'P0001', 'review_removed',
  'removing_held: can''t be written back');
select public.ch_as('c5000000-0000-0000-0000-000000000004');
select public.mod_undo(public.ch_id('act_review'));
select public.mod_undo(public.ch_id('act_comment'));
select public.mod_undo(public.ch_id('act_profile'));
reset role;
select is((select review from public.logs where id = public.ch_id('log')), null, 'undoing_held: an undo doesn''t publish text nobody checked');
select is((select row(held_body, status)::text from public.ch_check('review', public.ch_id('log'))), row('CH export review', 'pending')::text,
  'undoing_held: it waits again');
select is((public.ch_check('comment', public.ch_id('comment'))).status, 'pending', 'undoing_held: so does the comment');
select is((select string_agg(held_body, ', ' order by kind) from public.content_checks
    where user_id = 'c5000000-0000-0000-0000-000000000001' and kind in ('bio', 'display_name')), 'CH Secretbio, CH Secretname',
  'undoing_held: and the name and bio');
select is((select username::text from public.profiles where id = 'c5000000-0000-0000-0000-000000000001'), 'ch_anna',
  'undoing_held: the username is back');

-- Public text: removed and put straight back, as before.
set local role authenticated;
insert into ch values ('act_public', public.mod_act('review:' || public.ch_id('staff_log'), true, null, 'spam'));
select is((select review from public.logs where id = public.ch_id('staff_log')), null, 'undoing_public: removed');
select public.mod_undo(public.ch_id('act_public'));
select is((select review from public.logs where id = public.ch_id('staff_log')), 'CH staff review', 'undoing_public: put straight back');

-- The ideas board's own remove and restore.
select public.staff_remove_idea(public.ch_id('idea'));
reset role;
select is((select count(*)::int from public.content_checks where idea_id = public.ch_id('idea')), 0, 'removing_held: an idea taken off the board');
set local role authenticated;
select public.staff_restore_idea(public.ch_id('idea'));
reset role;
select is((public.ch_check('idea', public.ch_id('idea'))).status, 'pending', 'undoing_held: and put back');

-- An undo of a removed profile leaves alone a name the person is waiting on.
insert into public.reports (reporter_id, target_kind, target_user_id, reason, snapshot) values
  ('c5000000-0000-0000-0000-000000000003', 'profile', 'c5000000-0000-0000-0000-000000000001', 'spam',
   jsonb_build_object('id', 'c5000000-0000-0000-0000-000000000001', 'username', 'ch_anna'));
set local role authenticated;
insert into ch values ('act_profile2', public.mod_act('profile:c5000000-0000-0000-0000-000000000001', true, null, 'spam'));
select public.ch_as('c5000000-0000-0000-0000-000000000001');
update public.profiles set display_name = 'CH Newname' where id = auth.uid();
select public.ch_as('c5000000-0000-0000-0000-000000000004');
select public.mod_undo(public.ch_id('act_profile2'));
reset role;
select is((select string_agg(held_body, ', ' order by kind) from public.content_checks
    where user_id = 'c5000000-0000-0000-0000-000000000001' and kind in ('bio', 'display_name')), 'CH Secretbio, CH Newname',
  'undoing_held: a newer waiting name wins');

-- ---------------------------------------------------------------- import_low_priority
select public.ch_as('c5000000-0000-0000-0000-000000000003');
insert into ch values ('job', public.start_import('letterboxd', '[
  {"ref":"ch:1","kind":"log","title":{"media":"tv","name":"Harbor Lights","year":2025},"watchedOn":"2026-01-02","dated":true,"rating":null,"review":"CH import www.mine.com","rewatch":false,"liked":false},
  {"ref":"ch:2","kind":"log","title":{"media":"tv","name":"Harbor Lights","year":2025},"watchedOn":"2026-01-03","dated":true,"rating":4,"review":"CH import other","rewatch":false,"liked":false},
  {"ref":"ch:3","kind":"list_entry","title":{"media":"movie","name":"The Long Intermission","year":2026},"listKey":"k","position":1,"note":"CH import note"}
 ]'::jsonb, '[{"key":"k","name":"CH import list","description":null}]'::jsonb));
select public.ch_as(null);
select public.claim_import_job(public.ch_id('job'), 60);
select is(public.apply_import_item((select id from public.import_items where ref = 'ch:1' and job_id = public.ch_id('job')), public.ch_id('show')),
  'applied', 'import_low_priority: a review');
select is(public.apply_import_item((select id from public.import_items where ref = 'ch:2' and job_id = public.ch_id('job')), public.ch_id('show')),
  'applied', 'import_low_priority: a second entry fills in the rating');
select is(public.apply_import_item((select id from public.import_items where ref = 'ch:3' and job_id = public.ch_id('job')), public.ch_id('m1')),
  'applied', 'import_low_priority: a list with a note');
select is((select string_agg(c.kind || ':' || c.priority || ':' || coalesce(c.held_body, '-'), ', ' order by c.kind collate "C") from public.content_checks c
    where c.user_id = 'c5000000-0000-0000-0000-000000000003'),
  'list:1:-, list_note:1:CH import note, review:1:CH import www.mine.com', 'import_low_priority: priority 1, and the waiting review isn''t replaced');
select is((select row(rating, review)::text from public.logs where user_id = 'c5000000-0000-0000-0000-000000000003' and kind = 'show'),
  row(4.0, null::text)::text, 'import_low_priority: the rating is in, the review still waits');

-- ---------------------------------------------------------------- switched_off_again
update public.check_settings set enabled = false;
set local role authenticated;
select public.ch_as('c5000000-0000-0000-0000-000000000003');
update public.logs set review = 'CH after the switch' where user_id = auth.uid() and kind = 'show';
select is((select review from public.logs where user_id = auth.uid() and kind = 'show'), 'CH after the switch',
  'switched_off_again: new text is public at once');
select is((select count(*)::int from public.content_checks where kind = 'review'), 0,
  'switched_off_again: the old held text can''t replace it');
reset role;

-- ---------------------------------------------------------------- deleted_author_ideas
-- Bob leaves with one public idea and one held idea. Cat's idea was merged into the held one.
insert into public.ideas (author_id, title) values ('c5000000-0000-0000-0000-000000000002', 'CH bob public');
update public.check_settings set enabled = true;
insert into public.ideas (author_id, title) values ('c5000000-0000-0000-0000-000000000002', 'CH bob held');
update public.check_settings set enabled = false;
insert into public.ideas (author_id, title, merged_into)
select 'c5000000-0000-0000-0000-000000000003', 'CH cat merged', i.id from public.ideas i where i.title = 'CH bob held';
delete from auth.users where id = 'c5000000-0000-0000-0000-000000000002';
select is((select count(*)::int from public.ideas where title = 'CH bob held'), 0, 'deleted_author_ideas: a held idea goes with the account');
select is((select row(author_id, held_at, removed_at)::text from public.ideas where title = 'CH bob public'),
  row(null::uuid, null::timestamptz, null::timestamptz)::text, 'deleted_author_ideas: a public one stays, without its author');
select is((select merged_into is null and removed_at is not null from public.ideas where title = 'CH cat merged'), true,
  'deleted_author_ideas: one merged into it stays off the board');

-- ---------------------------------------------------------------- targets_exist
-- Every check points at something real (the links are only tested at the end), and goes with it.
select lives_ok('set constraints all immediate', 'targets_exist');
delete from auth.users where id = 'c5000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.content_checks where user_id = 'c5000000-0000-0000-0000-000000000001'), 0, 'targets_exist: gone with the account');

select * from finish();
rollback;
