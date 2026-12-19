-- Supporters: the private billing records, the public supporter flag, early access, More stats and
-- the staff totals.
begin;
select plan(84);

-- People: sup (becomes a supporter), pat (never one), oth (rates a title so "you vs everyone" has
-- something to compare). Everything the tests count is made here, except the seeded supporter.
create function public.sp_user(p_id uuid, p_name text) returns void
language plpgsql as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test', '{}', '{}', now(), now());
  update public.profiles set username = p_name where id = p_id;
end;
$$;

create function public.sp_as(p_user uuid) returns void
language sql
as $$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
grant execute on function public.sp_as(uuid) to authenticated;

select public.sp_user('a9000000-0000-0000-0000-000000000001', 'sp_sup');
select public.sp_user('a9000000-0000-0000-0000-000000000002', 'sp_pat');
select public.sp_user('a9000000-0000-0000-0000-000000000003', 'sp_oth');
select public.sp_user('a9000000-0000-0000-0000-000000000004', 'sp_new');

-- Titles: a 1994 French/Belgian film, a 2003 American film, a 2011 American show.
insert into public.titles (media_type, tmdb_id, name, slug, release_date, original_language) values
  ('movie', 900000120, 'SP Ninety Four', 'sp-ninety-four', '1994-05-01', 'fr'),
  ('movie', 900000121, 'SP Oh Three', 'sp-oh-three', '2003-06-01', 'en'),
  ('tv', 900000122, 'SP Show Eleven', 'sp-show-eleven', '2011-09-01', 'en');
insert into public.title_extras (title_id, origin_countries, fingerprint_text)
select id, case tmdb_id when 900000120 then '{FR,BE}'::text[] else '{US}'::text[] end, 'x'
from public.titles where tmdb_id between 900000120 and 900000122;

create temp table ids as
  select (select id from public.titles where tmdb_id = 900000120 and media_type = 'movie') as t94,
         (select id from public.titles where tmdb_id = 900000121 and media_type = 'movie') as t03,
         (select id from public.titles where tmdb_id = 900000122 and media_type = 'tv') as t11;
grant select on ids to authenticated;

-- sup's logs: 2025-03-03 and 2026-01-05 are Mondays, 2026-01-07 a Wednesday, 2026-01-10 a Saturday.
-- The second log of SP Ninety Four is a rewatch (an earlier log of it exists), though not marked.
insert into public.logs (user_id, title_id, kind, watched_on, rating) values
  ('a9000000-0000-0000-0000-000000000001', (select t94 from ids), 'movie', '2025-03-03', 4),
  ('a9000000-0000-0000-0000-000000000001', (select t94 from ids), 'movie', '2026-01-05', 5),
  ('a9000000-0000-0000-0000-000000000001', (select t03 from ids), 'movie', '2026-01-07', 3),
  ('a9000000-0000-0000-0000-000000000001', (select t11 from ids), 'show', '2026-01-10', 4.5);

-- ---------------------------------------------------------------- service_only
select ok(not has_function_privilege('authenticated', 'public.billing_customer_for(uuid)', 'execute'), 'service_only: billing_customer_for locked');
select ok(not has_function_privilege('authenticated', 'public.billing_set_customer(uuid, text)', 'execute'), 'service_only: billing_set_customer locked');
select ok(not has_function_privilege('authenticated', 'public.billing_user_for_customer(text)', 'execute'), 'service_only: billing_user_for_customer locked');
select ok(not has_function_privilege('authenticated',
  'public.billing_apply_subscription(text, text, text, text, timestamptz, boolean, timestamptz)', 'execute'),
  'service_only: billing_apply_subscription locked');
select ok(not has_function_privilege('anon',
  'public.billing_apply_subscription(text, text, text, text, timestamptz, boolean, timestamptz)', 'execute'),
  'service_only: billing_apply_subscription locked for anon');
select ok(has_function_privilege('service_role',
  'public.billing_apply_subscription(text, text, text, text, timestamptz, boolean, timestamptz)', 'execute'),
  'service_only: the service role may apply subscriptions');

-- ---------------------------------------------------------------- customers (service role)
set local role service_role;
select lives_ok($$select public.billing_set_customer('a9000000-0000-0000-0000-000000000001', 'cus_sp_1')$$,
  'customers: the service role saves a customer id');
select is(public.billing_customer_for('a9000000-0000-0000-0000-000000000001'), 'cus_sp_1', 'customers: customer for a user');
select is(public.billing_customer_for('a9000000-0000-0000-0000-000000000002'), null, 'customers: none for a user without one');
select is(public.billing_user_for_customer('cus_sp_1'), 'a9000000-0000-0000-0000-000000000001'::uuid, 'customers: user for a customer');

-- ---------------------------------------------------------------- apply_sets_flag
select is(public.billing_apply_subscription('sub_sp_1', 'cus_sp_1', 'active', 'price_sp', now() + interval '30 days', false,
  '2026-12-01 00:00:00+00'), true, 'apply_sets_flag: active makes a supporter');
select is((select supporter from public.profiles where id = 'a9000000-0000-0000-0000-000000000001'), true,
  'apply_sets_flag: the profile flag is set');
select is(public.billing_apply_subscription('sub_sp_1', 'cus_sp_1', 'canceled', 'price_sp', now() + interval '30 days', false,
  '2026-12-01 00:01:00+00'), false, 'apply_sets_flag: canceled is not a supporter');
select is((select supporter from public.profiles where id = 'a9000000-0000-0000-0000-000000000001'), false,
  'apply_sets_flag: the profile flag is cleared');
select is(public.billing_apply_subscription('sub_sp_1', 'cus_sp_1', 'past_due', 'price_sp', now() + interval '3 days', false,
  '2026-12-01 00:02:00+00'), true, 'apply_sets_flag: past_due with a future period end is still a supporter');
select is(public.billing_apply_subscription('sub_sp_1', 'cus_sp_1', 'active', 'price_sp', now() - interval '1 day', false,
  '2026-12-01 00:03:00+00'), false, 'apply_sets_flag: active with a period end in the past is not');
select is(public.billing_apply_subscription('sub_sp_1', 'cus_sp_1', 'trialing', 'price_sp', now() + interval '7 days', false,
  '2026-12-01 00:03:30+00'), true, 'apply_sets_flag: trialing counts');

-- ---------------------------------------------------------------- older_event_ignored
select is(public.billing_apply_subscription('sub_sp_1', 'cus_sp_1', 'active', 'price_sp', now() + interval '30 days', true,
  '2026-12-01 00:04:00+00'), true, 'older_event_ignored: a newer event applies');
select is(public.billing_apply_subscription('sub_sp_1', 'cus_sp_1', 'canceled', 'price_sp', now() + interval '30 days', false,
  '2026-12-01 00:03:45+00'), true, 'older_event_ignored: an older event returns the current flag');
select is((select status || ':' || cancel_at_period_end from public.billing_subscriptions where stripe_subscription_id = 'sub_sp_1'),
  'active:true', 'older_event_ignored: the stored row is unchanged');
select is((select supporter from public.profiles where id = 'a9000000-0000-0000-0000-000000000001'), true,
  'older_event_ignored: still a supporter');

-- ---------------------------------------------------------------- unknown_customer_raises
select throws_ok($$select public.billing_apply_subscription('sub_sp_x', 'cus_nobody', 'active', 'price_sp',
  now() + interval '30 days', false, now())$$, 'P0001', 'unknown_customer', 'unknown_customer_raises');
select is((select count(*)::int from public.billing_subscriptions where stripe_subscription_id = 'sub_sp_x'), 0,
  'unknown_customer_raises: nothing stored');

-- ---------------------------------------------------------------- first_events_in_order
-- A new subscription's first two events arrive out of order: the newer (active) is saved first, then
-- the older (incomplete) comes in. The database must keep the newer one.
select public.billing_set_customer('a9000000-0000-0000-0000-000000000004', 'cus_sp_4');
select public.billing_apply_subscription('sub_sp_4', 'cus_sp_4', 'active', 'price_sp', now() + interval '30 days', false,
  '2026-12-02 10:00:00+00');
select is(public.billing_apply_subscription('sub_sp_4', 'cus_sp_4', 'incomplete', 'price_sp', now() + interval '30 days', false,
  '2026-12-02 09:59:59+00'), true, 'first_events_in_order: the older event returns the current flag');
select is((select status || ':' || event_at::text from public.billing_subscriptions where stripe_subscription_id = 'sub_sp_4'),
  'active:' || ('2026-12-02 10:00:00+00'::timestamptz)::text, 'first_events_in_order: the row keeps the newer event');
select is((select supporter from public.profiles where id = 'a9000000-0000-0000-0000-000000000004'), true,
  'first_events_in_order: still a supporter');

-- ---------------------------------------------------------------- same_second
-- Stripe's event times are whole seconds, so two events can tie. Whichever arrives first, "incomplete"
-- loses to anything else and an ended subscription stays ended.
create function pg_temp.tie(p_sub text, p_first text, p_second text) returns text
language plpgsql as $$
begin
  perform public.billing_apply_subscription(p_sub, 'cus_sp_4', p_first, 'price_sp', now() + interval '30 days', false, '2026-12-03 10:00:00+00');
  perform public.billing_apply_subscription(p_sub, 'cus_sp_4', p_second, 'price_sp', now() + interval '30 days', false, '2026-12-03 10:00:00+00');
  return (select s.status from public.billing_subscriptions s where s.stripe_subscription_id = p_sub);
end;
$$;
select is(pg_temp.tie('sub_tie_1', 'incomplete', 'active'), 'active', 'same_second: incomplete then active');
select is(pg_temp.tie('sub_tie_2', 'active', 'incomplete'), 'active', 'same_second: active then incomplete');
select is(pg_temp.tie('sub_tie_3', 'active', 'canceled'), 'canceled', 'same_second: active then canceled');
select is(pg_temp.tie('sub_tie_4', 'canceled', 'active'), 'canceled', 'same_second: canceled then active');
select is(pg_temp.tie('sub_tie_5', 'incomplete_expired', 'active'), 'incomplete_expired',
  'same_second: incomplete_expired stays ended');
select is(pg_temp.tie('sub_tie_6', 'active', 'past_due'), 'past_due', 'same_second: otherwise the later arrival is kept');
select public.billing_apply_subscription('sub_tie_4', 'cus_sp_4', 'active', 'price_sp', now() + interval '30 days', false,
  '2026-12-03 10:00:01+00');
select is((select status from public.billing_subscriptions where stripe_subscription_id = 'sub_tie_4'), 'active',
  'same_second: a newer event still always wins');
reset role;

-- ---------------------------------------------------------------- service_only: tables
set local role authenticated;
select public.sp_as('a9000000-0000-0000-0000-000000000001');
select throws_ok($$select count(*) from public.billing_customers$$, '42501', null,
  'service_only: billing_customers not readable, even by its owner');
select throws_ok($$select count(*) from public.billing_subscriptions$$, '42501', null,
  'service_only: billing_subscriptions not readable, even by its owner');
select throws_ok($$select public.billing_apply_subscription('sub_sp_2', 'cus_sp_1', 'active', 'p', now() + interval '1 day', false, now())$$,
  '42501', null, 'service_only: authenticated cannot apply a subscription');
set local role anon;
select throws_ok($$select count(*) from public.billing_customers$$, '42501', null, 'service_only: anon cannot read billing_customers');
reset role;

-- ---------------------------------------------------------------- has_billing_account
set local role authenticated;
select public.sp_as('a9000000-0000-0000-0000-000000000001');
select is(public.has_billing_account(), true, 'has_billing_account: true with a billing account');
select public.sp_as('a9000000-0000-0000-0000-000000000002');
select is(public.has_billing_account(), false, 'has_billing_account: false without one, whoever else has one');
select set_config('request.jwt.claims', '', true);
select is(public.has_billing_account(), false, 'has_billing_account: false when nobody is signed in');
set local role anon;
select throws_ok($$select public.has_billing_account()$$, '42501', null, 'has_billing_account: refused for anon');
reset role;
select ok(not has_function_privilege('public', 'public.has_billing_account()', 'execute'), 'has_billing_account: not open to public');
select function_returns('public', 'has_billing_account', '{}'::name[], 'boolean', 'has_billing_account: takes nothing, says only yes or no');

-- ---------------------------------------------------------------- no_self_promotion
set local role authenticated;
select public.sp_as('a9000000-0000-0000-0000-000000000002');
select throws_ok($$update public.profiles set supporter = true where id = 'a9000000-0000-0000-0000-000000000002'$$,
  '42501', null, 'no_self_promotion: a person cannot set supporter on their own row');
select throws_ok($$update public.profiles set early_access = true where id = 'a9000000-0000-0000-0000-000000000002'$$,
  '42501', null, 'no_self_promotion: nor early_access');
select is((select supporter from public.profiles where id = 'a9000000-0000-0000-0000-000000000001'), true,
  'no_self_promotion: the supporter flag is public');

-- ---------------------------------------------------------------- early_access_supporters_only
select throws_ok($$select public.set_early_access(true)$$, 'P0001', 'supporters_only',
  'early_access_supporters_only: a non-supporter cannot turn it on');
select lives_ok($$select public.set_early_access(false)$$, 'early_access_supporters_only: turning it off is always fine');
select public.sp_as('a9000000-0000-0000-0000-000000000001');
select lives_ok($$select public.set_early_access(true)$$, 'early_access_supporters_only: a supporter turns it on');
select is((select early_access from public.profiles where id = 'a9000000-0000-0000-0000-000000000001'), true,
  'early_access_supporters_only: saved');

-- ---------------------------------------------------------------- stats_supporters_only
select public.sp_as('a9000000-0000-0000-0000-000000000002');
select throws_ok($$select public.supporter_stats()$$, 'P0001', 'supporters_only', 'stats_supporters_only: refused for a non-supporter');
select throws_ok($$select public.supporter_stats(2026)$$, 'P0001', 'supporters_only', 'stats_supporters_only: and for a year');

-- ---------------------------------------------------------------- stats_shape
select public.sp_as('a9000000-0000-0000-0000-000000000001');
select set_config('sp.all', public.supporter_stats()::text, true);
select set_config('sp.y26', public.supporter_stats(2026)::text, true);
reset role;

select is((select array_agg(k order by k) from jsonb_object_keys(current_setting('sp.all')::jsonb) k),
  array['countries','decades','languages','rewatches','vsEveryone','weekdays','years'], 'stats_shape: the documented keys');
select is(current_setting('sp.all')::jsonb -> 'decades',
  '[{"decade":1990,"count":1},{"decade":2000,"count":1},{"decade":2010,"count":1}]'::jsonb, 'stats_shape: decades');
select is(current_setting('sp.all')::jsonb -> 'years',
  '[{"year":2025,"films":1,"shows":0},{"year":2026,"films":2,"shows":1}]'::jsonb, 'stats_shape: years');
select is(current_setting('sp.all')::jsonb -> 'weekdays', '[2,0,1,0,0,1,0]'::jsonb, 'stats_shape: weekdays, Monday first');
select is(current_setting('sp.all')::jsonb -> 'countries',
  '[{"code":"US","count":2},{"code":"BE","count":1},{"code":"FR","count":1}]'::jsonb, 'stats_shape: countries');
select is(current_setting('sp.all')::jsonb -> 'languages',
  '[{"code":"en","count":2},{"code":"fr","count":1}]'::jsonb, 'stats_shape: languages');
select is(current_setting('sp.all')::jsonb -> 'rewatches',
  jsonb_build_object('count', 1, 'titles', jsonb_build_array(
    jsonb_build_object('title_id', (select t94 from ids), 'name', 'SP Ninety Four', 'count', 1))),
  'stats_shape: rewatches');
select is(current_setting('sp.all')::jsonb -> 'vsEveryone', '{"mine":null,"everyone":null,"titles":0}'::jsonb,
  'stats_shape: vsEveryone is empty when nobody else rated the same titles');
select is(current_setting('sp.y26')::jsonb -> 'years', '[{"year":2026,"films":2,"shows":1}]'::jsonb,
  'stats_shape: a year limits the logs used');
select is(current_setting('sp.y26')::jsonb -> 'weekdays', '[1,0,1,0,0,1,0]'::jsonb, 'stats_shape: weekdays for the year');
select is((current_setting('sp.y26')::jsonb #>> '{rewatches,count}')::int, 1,
  'stats_shape: a rewatch in the year counts even when the first watch was earlier');

-- Someone else rates SP Oh Three: sup gave it 3, they gave it 5.
insert into public.logs (user_id, title_id, kind, watched_on, rating)
values ('a9000000-0000-0000-0000-000000000003', (select t03 from ids), 'movie', '2026-02-01', 5);
set local role authenticated;
select public.sp_as('a9000000-0000-0000-0000-000000000001');
select set_config('sp.vs', (public.supporter_stats() -> 'vsEveryone')::text, true);
reset role;
select is((current_setting('sp.vs')::jsonb ->> 'mine')::numeric, 3.00, 'stats_shape: vsEveryone mine');
select is((current_setting('sp.vs')::jsonb ->> 'everyone')::numeric, 5.00, 'stats_shape: vsEveryone everyone');
select is((current_setting('sp.vs')::jsonb ->> 'titles')::int, 1, 'stats_shape: vsEveryone counts only titles others rated');

-- ---------------------------------------------------------------- stats_own_only
select is((select array_agg(pg_get_function_identity_arguments(p.oid)) from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'supporter_stats'),
  array['p_year integer'], 'stats_own_only: the only parameter is the year (no way to name another person)');
select ok(not has_function_privilege('anon', 'public.supporter_stats(integer)', 'execute'), 'stats_own_only: not for signed-out visitors');

-- ---------------------------------------------------------------- counts_staff_only
set local role authenticated;
select public.sp_as('a9000000-0000-0000-0000-000000000002');
select throws_ok($$select public.supporter_counts()$$, 'P0001', 'not_staff', 'counts_staff_only: refused for a non-staff person');
select public.sp_as('44444444-4444-4444-4444-444444444444');
select set_config('sp.counts', public.supporter_counts()::text, true);
reset role;
select is(current_setting('sp.counts')::jsonb,
  jsonb_build_object('supporters', (select count(*)::int from public.profiles where supporter), 'ideas_under_review',
    (select count(*)::int from public.ideas where status = 'under_review' and removed_at is null and merged_into is null)),
  'counts_staff_only: staff see the totals');
select ok(not has_function_privilege('anon', 'public.supporter_counts()', 'execute'), 'counts_staff_only: not for anon');

-- ---------------------------------------------------------------- export_includes_supporter
set local role authenticated;
select public.sp_as('a9000000-0000-0000-0000-000000000001');
select is(public.export_my_data() -> 'supporter', '{"supporter":true,"early_access":true}'::jsonb,
  'export_includes_supporter');
reset role;

-- ---------------------------------------------------------------- lapse_clears_early_access
set local role service_role;
select is(public.billing_apply_subscription('sub_sp_1', 'cus_sp_1', 'canceled', 'price_sp', now() + interval '30 days', false,
  '2026-12-01 00:05:00+00'), false, 'lapse: canceling ends supporter status');
reset role;
select is((select early_access from public.profiles where id = 'a9000000-0000-0000-0000-000000000001'), false,
  'lapse: early access turns off with it');

-- ---------------------------------------------------------------- delete_needs_no_membership
-- Deleting an account while Stripe could still charge it is refused; the app cancels first.
create function pg_temp.delete_result(p_status text) returns text
language plpgsql as $$
begin
  update public.billing_subscriptions set status = p_status where stripe_subscription_id = 'sub_sp_1';
  perform public.delete_my_account();
  return 'deleted';
exception when raise_exception then
  return sqlerrm;
end;
$$;
select public.sp_as('a9000000-0000-0000-0000-000000000001');
select is(pg_temp.delete_result(s), 'active_membership', 'delete_needs_no_membership: refused while ' || s)
from unnest(array['active', 'trialing', 'past_due', 'unpaid', 'paused', 'incomplete']) s;
select is(pg_temp.delete_result('canceled'), 'deleted', 'delete_needs_no_membership: allowed once canceled');
select is((select count(*)::int from auth.users where id = 'a9000000-0000-0000-0000-000000000001'), 0,
  'delete_needs_no_membership: the account is gone');
select public.sp_as('a9000000-0000-0000-0000-000000000002');
select lives_ok($$select public.delete_my_account()$$, 'delete_needs_no_membership: allowed with no membership');

-- ---------------------------------------------------------------- seed
select is((select supporter from public.profiles where username = 'seedsupporter'), true, 'seed: the seeded supporter is a supporter');

select * from finish();
rollback;
