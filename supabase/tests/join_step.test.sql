begin;
select no_plan();

-- The join step and the legal pages (20261231000002_join_step.sql).
create function public.js_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_user is null then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true)
$$;
-- A month and year of birth, as the screen sends them: this many years and months ago.
create function public.js_join(p_years int, p_months int default 0, p_terms boolean default true, p_checks boolean default true)
returns text language sql as $$
  select public.join_agree(extract(month from d)::int, extract(year from d)::int, p_terms, p_checks)
  from (select date_trunc('month', now() at time zone 'Pacific/Honolulu') - make_interval(years => p_years, months => p_months) as d) x
$$;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select ('a0000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated',
       'authenticated', 'js' || n || '@example.test', now(), now()
from generate_series(1, 6) n;
insert into public.titles (id, tmdb_id, media_type, name, slug) overriding system value
values (990001, 990001, 'movie', 'Join film', 'join-film');

-- ---------------------------------------------------------------- switched off: nothing changes
select is((select required from public.join_settings), false, 'off to begin with');
select public.js_as('a0000000-0000-0000-0000-000000000001');
set local role authenticated;
select is(public.needs_to_agree(), false, 'off: nobody has to agree');
select lives_ok($$select public.claim_username('js_old')$$, 'off: a username works');
select lives_ok($$insert into public.logs (user_id, title_id, kind, rating, review) values ('a0000000-0000-0000-0000-000000000001', 990001, 'movie', 4, 'Old words')$$, 'off: a review works');
select throws_ok($$select public.js_join(30)$$, 'P0001', 'join_not_open', 'off: there is nothing to agree to');
select throws_ok($$select public.legal_publish('terms', 'T', 'Words')$$, '42501', null, 'publishing is not for people');
select throws_ok($$select public.legal_set_join(true)$$, '42501', null, 'nor is the switch');
select throws_ok($$insert into public.legal_pages (slug, version, title, body) values ('terms', 1, 'T', 'Words')$$, '42501', null, 'nor is writing a page');
select throws_ok($$select * from public.join_agreements$$, '42501', null, 'agreements are not readable');
reset role;
select public.js_as('a0000000-0000-0000-0000-000000000002');
select public.claim_username('js_older');
select public.js_as(null);

-- ---------------------------------------------------------------- pages
select throws_ok($$select public.legal_set_join(true)$$, 'P0001', 'legal_pages_missing', 'the switch needs the pages first');
select throws_ok($$select public.legal_publish('terms', 'Terms', 'Run by [[name]]')$$, 'P0001', 'legal_page_unfinished', 'blanks are refused');
select throws_ok($$select public.legal_publish('terms', 'Terms', '**DRAFT, not published.** Words')$$, 'P0001', 'legal_page_unfinished', 'drafts are refused');
select throws_ok($$select public.legal_publish('terms', 'Terms', '  ')$$, 'P0001', 'legal_page_unfinished', 'empty pages are refused');
select throws_ok($$select public.legal_publish('other', 'Other', 'Words')$$, '23514', null, 'only the pages we know');
select is(public.legal_publish('terms', 'Terms of Service', 'First'), 1, 'publish: version 1');
select throws_ok($$select public.legal_set_join(true)$$, 'P0001', 'legal_pages_missing', 'the privacy policy is needed too');
select is(public.legal_publish('privacy', 'Privacy Policy', 'Private'), 1, 'publish: each page counts by itself');
set local role anon;
select is((select body from public.legal_pages where slug = 'terms'), 'First', 'anyone can read them');
reset role;

-- ---------------------------------------------------------------- switched on
select lives_ok($$select public.legal_set_join(true)$$, 'the switch goes on');
select public.js_as('a0000000-0000-0000-0000-000000000001');
set local role authenticated;
select is(public.needs_to_agree(), true, 'on: an existing account has to agree');
select throws_ok($$insert into public.logs (user_id, title_id, kind, rating) values ('a0000000-0000-0000-0000-000000000001', 990001, 'movie', 4)$$, 'P0001', 'agreement_required', 'on: no logging before that');
select throws_ok($$update public.profiles set bio = 'New bio' where id = 'a0000000-0000-0000-0000-000000000001'$$, 'P0001', 'agreement_required', 'on: no new bio');
select throws_ok($$update public.logs set review = 'New words' where user_id = 'a0000000-0000-0000-0000-000000000001'$$, 'P0001', 'agreement_required', 'on: no new review');
select public.js_as('a0000000-0000-0000-0000-000000000003');
select throws_ok($$select public.claim_username('js_new')$$, 'P0001', 'agreement_required', 'on: no first username');
reset role;
select throws_ok($$insert into public.import_jobs (user_id, source) values ('a0000000-0000-0000-0000-000000000003', 'letterboxd')$$, 'P0001', 'agreement_required', 'on: no import');

-- ---------------------------------------------------------------- answers
set local role authenticated;
select throws_ok($$select public.join_agree(13, 1990, true, true)$$, 'P0001', 'birth_date_invalid', 'a month that is not one');
select throws_ok($$select public.join_agree(null, 1990, true, true)$$, 'P0001', 'birth_date_invalid', 'no month');
select throws_ok($$select public.join_agree(1, 1850, true, true)$$, 'P0001', 'birth_date_invalid', 'too long ago');
select throws_ok($$select public.js_join(0, -1)$$, 'P0001', 'birth_date_invalid', 'in the future');
select throws_ok($$select public.js_join(30, 0, false, true)$$, 'P0001', 'agreement_required', 'both boxes: terms');
select throws_ok($$select public.js_join(30, 0, true, false)$$, 'P0001', 'agreement_required', 'both boxes: checks');
select throws_ok($$select public.js_join(30, 0, null, true)$$, 'P0001', 'agreement_required', 'both boxes: not answered');
select is(public.js_join(13, 1), 'joined', '13 last month: welcome');
select is(public.needs_to_agree(), false, 'then nothing more to agree to');
select is(public.js_join(13, 1), 'joined', 'twice does no harm');
select lives_ok($$select public.claim_username('js_new')$$, 'and a username works');
select lives_ok($$insert into public.logs (user_id, title_id, kind, rating, review) values ('a0000000-0000-0000-0000-000000000003', 990001, 'movie', 4, 'New words')$$, 'and so does a review');
reset role;
select is((select terms_version || ' ' || privacy_version from public.join_agreements where user_id = 'a0000000-0000-0000-0000-000000000003'), '1 1', 'saved: which versions');
select is((select count(*)::int from information_schema.columns where table_schema = 'public' and table_name in ('join_agreements', 'profiles') and column_name ~ 'birth|age_|year'), 0, 'no birth date is kept anywhere');

-- ---------------------------------------------------------------- the checks only get words from people who agreed
update public.check_settings set enabled = true;
select public.checks_backfill(1000);
select is((select count(*)::int from public.content_checks where user_id = 'a0000000-0000-0000-0000-000000000001'), 0, 'older words wait until their writer agrees');
select ok((select count(*) > 0 from public.content_checks where user_id = 'a0000000-0000-0000-0000-000000000003'), 'words of someone who agreed are checked');
select public.enqueue_check('username', 'a0000000-0000-0000-0000-000000000001');
create temp table js_claimed as select * from public.checks_claim(1000, 60);
select ok(not exists (select 1 from js_claimed where body = 'js_old'), 'and nothing already queued is handed out');
select ok(exists (select 1 from js_claimed where body = 'js_new'), 'unless they agreed');
update public.check_settings set claude_enabled = true;
select is(public.claude_person_ok('a0000000-0000-0000-0000-000000000001', 'triage'), false, 'nor sent to Claude when reported');
select is(public.claude_person_ok('a0000000-0000-0000-0000-000000000003', 'triage'), true, 'unless they agreed (Claude)');
update public.check_settings set enabled = false, claude_enabled = false;

-- ---------------------------------------------------------------- too young
insert into public.ideas (author_id, title, body) values ('a0000000-0000-0000-0000-000000000002', 'A young idea', '');
insert into public.ideas (author_id, title, body, merged_into) select 'a0000000-0000-0000-0000-000000000003', 'Merged idea', '', id from public.ideas where title = 'A young idea';
insert into public.billing_customers (user_id, stripe_customer_id) values ('a0000000-0000-0000-0000-000000000002', 'cus_js');
insert into public.billing_subscriptions (stripe_subscription_id, user_id, status, event_at) values ('sub_js', 'a0000000-0000-0000-0000-000000000002', 'active', now());
select public.js_as('a0000000-0000-0000-0000-000000000002');
set local role authenticated;
select is(public.js_join(12), 'membership', 'a membership has to end first');
reset role;
select ok(exists (select 1 from auth.users where id = 'a0000000-0000-0000-0000-000000000002'), 'so the account is still there');
select is((select count(*)::int from public.join_agreements where user_id = 'a0000000-0000-0000-0000-000000000002'), 0, 'but has not agreed');
update public.billing_subscriptions set status = 'canceled' where stripe_subscription_id = 'sub_js';
set local role authenticated;
select is(public.js_join(12, 0, false, false), 'too_young', 'too young, whatever the boxes say');
reset role;
select ok(not exists (select 1 from auth.users where id = 'a0000000-0000-0000-0000-000000000002'), 'the account and its email are gone');
select ok(not exists (select 1 from public.ideas where title = 'A young idea'), 'and so are its ideas');
select ok((select merged_into is null and removed_at is not null from public.ideas where title = 'Merged idea'), 'what was merged into one stays off the board');
select public.js_as('a0000000-0000-0000-0000-000000000004');
set local role authenticated;
-- (On the last day of a month it is over: everyone born in it has had their birthday.)
select is(public.js_join(13), case when extract(day from (now() at time zone 'Pacific/Honolulu') + interval '1 day') = 1 then 'joined' else 'too_young' end, '13 this month: only once the month is over');
reset role;
select public.js_as(null);
set local role authenticated;
select throws_ok($$select public.js_join(30)$$, 'P0001', 'not_authenticated', 'signed out: no');
reset role;

-- ---------------------------------------------------------------- new versions
select is(public.legal_publish('terms', 'Terms of Service', 'Second'), 2, 'publish: version 2, the first is kept');
select is((select count(*)::int from public.legal_pages where slug = 'terms'), 2, 'both are there');
select public.js_as('a0000000-0000-0000-0000-000000000003');
select is(public.needs_to_agree(), false, 'a new version alone asks nobody again');
select public.legal_set_join(true, true);
select is(public.needs_to_agree(), true, 'asking again does');
select is(public.may_send_text('a0000000-0000-0000-0000-000000000003'), true, 'they agreed to the checks before, so those go on');
select is(public.js_join(30), 'joined', 'agreeing again');
select is(public.needs_to_agree(), false, 'and that is that');
select public.legal_set_join(false);
select public.js_as('a0000000-0000-0000-0000-000000000005');
select is(public.needs_to_agree(), false, 'switched off again');

select * from finish();
rollback;
