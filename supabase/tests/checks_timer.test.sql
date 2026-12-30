begin;
select no_plan();

-- The timer that wakes the automatic checks (20261231000000_checks_timer.sql). Requests are only queued
-- here: they are sent after a commit, and this test never commits.
create function public.ct_queue() returns text language sql as $$
  select string_agg(concat_ws(' ', method, url, headers ->> 'x-cron-secret'), ',' order by id) from net.http_request_queue $$;

select is((select string_agg(jobname || ' ' || schedule || ' ' || command || ' ' || active, ',' order by jobname) from cron.job),
  'checks-wake */10 * * * * select public.checks_wake() true,timer-history 20 9 * * * select public.timer_history_trim() true',
  'timer: every ten minutes, and its history is trimmed once a day');

delete from vault.secrets where name in ('checks_url', 'checks_cron_secret');
delete from net.http_request_queue;
select is(public.checks_wake(), null, 'not set up: does nothing');
select is(public.ct_queue(), null, 'not set up: calls nobody');

select throws_ok($$select public.set_checks_timer('', 'secret')$$, 'P0001', 'invalid_timer', 'set_checks_timer: needs an address');
select throws_ok($$select public.set_checks_timer('https://example.test/checks', null)$$, 'P0001', 'invalid_timer', 'set_checks_timer: needs the secret');
select lives_ok($$select public.set_checks_timer('https://example.test/checks', 'one')$$, 'set_checks_timer: saves both');
select isnt(public.checks_wake(), null, 'set up: asks');
select is(public.ct_queue(), 'POST https://example.test/checks one', 'set up: the function, with the secret');

delete from net.http_request_queue;
select public.set_checks_timer('https://example.test/new', 'two');
select is((select count(*)::int from vault.secrets where name in ('checks_url', 'checks_cron_secret')), 2, 'saved again: replaced, not added');
select public.checks_wake();
select is(public.ct_queue(), 'POST https://example.test/new two', 'saved again: the new ones are used');
select is((select count(*)::int from vault.secrets where secret in ('one', 'two')), 0, 'the secret is stored encrypted');

insert into cron.job_run_details (jobid, runid, command, status, end_time) values
  (1, 900000001, 'old', 'succeeded', now() - interval '8 days'), (1, 900000002, 'recent', 'succeeded', now() - interval '6 days');
select public.timer_history_trim();
select is((select string_agg(command, ',') from cron.job_run_details where runid in (900000001, 900000002)), 'recent', 'history: kept for a week');

select is(has_function_privilege(r, f, 'execute'), false, 'private: ' || r || ' ' || f)
from unnest(array['anon', 'authenticated']) as r,
  unnest(array['public.checks_wake()', 'public.set_checks_timer(text, text)', 'public.timer_history_trim()']) as f;
select is(has_schema_privilege(r, s, 'usage'), false, 'private: ' || r || ' ' || s)
from unnest(array['anon', 'authenticated']) as r, unnest(array['cron', 'vault']) as s;

select * from finish();
rollback;
