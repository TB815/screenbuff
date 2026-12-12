-- Edit profile and change username: 30-day limit, old names held and forwarded.
begin;
select plan(17);

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pe-a@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pe-b@example.test', '{}', '{}', now(), now()),
  ('cccccccc-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pe-c@example.test', '{}', '{}', now(), now());

set local role authenticated;

-- ---------------------------------------------------------------- first claim and a change
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000e1","role":"authenticated"}';
select public.claim_username('pe_alpha');
select is((select username_changed_at from public.profiles where id = 'aaaaaaaa-0000-0000-0000-0000000000e1'),
  null, 'first_claim: does not start the 30 days');

select is((public.claim_username('pe_alpha2')).username::text, 'pe_alpha2', 'change: succeeds');

reset role;
select ok((select username_changed_at > now() - interval '1 minute' from public.profiles
           where id = 'aaaaaaaa-0000-0000-0000-0000000000e1'), 'change: records when');
select ok((select held_until between now() + interval '30 days' - interval '1 minute'
                                 and now() + interval '30 days' + interval '1 minute'
           from public.username_holds where name = 'pe_alpha'
             and user_id = 'aaaaaaaa-0000-0000-0000-0000000000e1'), 'change: old name held for 30 days');
set local role authenticated;

-- ---------------------------------------------------------------- others can't take a held name
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000e2","role":"authenticated"}';
select throws_ok($$select public.claim_username('pe_alpha')$$, 'P0001', 'username_taken',
  'held: another person cannot take it');

-- ---------------------------------------------------------------- cooldown and switching back
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-0000000000e1","role":"authenticated"}';
select throws_ok($$select public.claim_username('pe_alpha3')$$, 'P0001', 'username_cooldown',
  'cooldown: a second change within 30 days is refused');
select is((public.claim_username('pe_alpha')).username::text, 'pe_alpha', 'switch_back: allowed during the 30 days');
select is((public.claim_username('PE_ALPHA')).username::text, 'pe_alpha', 'same_name: no-op');

reset role;
select ok(not exists (select 1 from public.username_holds where name = 'pe_alpha'), 'switch_back: its hold is gone');
select ok(exists (select 1 from public.username_holds where name = 'pe_alpha2'
                  and user_id = 'aaaaaaaa-0000-0000-0000-0000000000e1'), 'switch_back: the name left behind is held');

-- ---------------------------------------------------------------- forwarding
-- A signed-out visitor: no sub claim, so nobody counts as "themselves".
set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
select is(public.username_redirect('PE_ALPHA2'), 'pe_alpha', 'redirect: old name forwards to the current one');
select is(public.username_redirect('nobody_here'), null, 'redirect: unknown name gives null');
select throws_ok($$select count(*) from public.username_holds$$, '42501', null, 'holds: anon cannot read');
reset role;

update public.account_standings set suspended_until = now() + interval '1 day'
  where user_id = 'aaaaaaaa-0000-0000-0000-0000000000e1';
insert into public.account_standings (user_id, suspended_until)
  select 'aaaaaaaa-0000-0000-0000-0000000000e1', now() + interval '1 day'
  where not exists (select 1 from public.account_standings where user_id = 'aaaaaaaa-0000-0000-0000-0000000000e1');
set local role anon;
select is(public.username_redirect('pe_alpha2'), null, 'redirect: never to a suspended account');
reset role;
delete from public.account_standings where user_id = 'aaaaaaaa-0000-0000-0000-0000000000e1';

-- ---------------------------------------------------------------- expired holds are freed
update public.username_holds set held_until = now() - interval '1 second' where name = 'pe_alpha2';
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-0000000000e2","role":"authenticated"}';
select is((public.claim_username('pe_alpha2')).username::text, 'pe_alpha2', 'expired: the name is free again');

-- ---------------------------------------------------------------- limited accounts can't change
reset role;
insert into public.account_standings (user_id, limited_until)
  values ('bbbbbbbb-0000-0000-0000-0000000000e2', now() + interval '7 days');
set local role authenticated;
select throws_ok($$select public.claim_username('pe_beta')$$, 'P0001', 'account_limited',
  'limited: cannot change username');

-- ---------------------------------------------------------------- removed profile: new name right away
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-0000000000e3","role":"authenticated"}';
select public.claim_username('pe_gamma');
reset role;
-- What a moderator's profile removal leaves behind: no username, and a recent change on record.
update public.profiles set username = null, username_changed_at = now() - interval '1 day'
  where id = 'cccccccc-0000-0000-0000-0000000000e3';
set local role authenticated;
select is((public.claim_username('pe_gamma2')).username::text, 'pe_gamma2',
  'removed_profile: picks a new name without waiting');

select * from finish();
rollback;
