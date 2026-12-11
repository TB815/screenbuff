begin;
select plan(21);

-- Two fixed test users (inserted as the postgres superuser; the trigger creates profiles)
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ta@example.test', '{}', '{}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tb@example.test', '{}', '{}', now(), now());

select ok(
  exists (select 1 from public.profiles where id = 'aaaaaaaa-0000-0000-0000-00000000000a' and username is null),
  'profile_created_on_signup'
);

-- Constraint rejects mixed case even when claim_username is bypassed (postgres role)
select throws_ok(
  $$update public.profiles set username = 'MixedCase' where id = 'bbbbbbbb-0000-0000-0000-00000000000b'$$,
  '23514', null,
  'profiles_username_check_rejects_mixed_case'
);

-- A mixed-case reserved row must still block its lowercase form
insert into public.reserved_usernames (name) values ('Staff2');

-- Act as user A
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';

select is(
  (public.claim_username('TylerB')).username::text,
  'tylerb',
  'claim_username_lowercases'
);

-- Act as user B
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';

select throws_ok(
  $$select public.claim_username('TYLERB')$$,
  'P0001', 'username_taken',
  'profiles_username_case_insensitive'
);

select throws_ok(
  $$select public.claim_username('staff2')$$,
  'P0001', 'username_reserved',
  'claim_username_reserved_check_case_insensitive'
);

select throws_ok(
  $$update public.profiles set is_founding_member = true where id = 'bbbbbbbb-0000-0000-0000-00000000000b'$$,
  '42501', null,
  'profiles_founding_member_update_denied'
);

-- avatar_url is locked (see blocks_mutes.sql): no length of web address can be stored for now
select throws_ok(
  $$update public.profiles set avatar_url = 'https://x.example/' || repeat('a', 2049 - 18) where id = 'bbbbbbbb-0000-0000-0000-00000000000b'$$,
  '42501', null,
  'profiles_avatar_url_rejects_2049_chars'
);
select throws_ok(
  $$update public.profiles set avatar_url = 'https://x.example/' || repeat('a', 2048 - 18) where id = 'bbbbbbbb-0000-0000-0000-00000000000b'$$,
  '42501', null,
  'profiles_avatar_url_locked_even_when_short'
);

select throws_ok(
  $$select public.claim_username('Admin')$$,
  'P0001', 'username_reserved',
  'claim_username_rejects_reserved'
);

select throws_ok($$select public.claim_username('ab')$$, 'P0001', 'username_invalid',
  'claim_username_rejects_invalid: too short');
select throws_ok($$select public.claim_username('has space')$$, 'P0001', 'username_invalid',
  'claim_username_rejects_invalid: space');
select throws_ok($$select public.claim_username('emoji😀')$$, 'P0001', 'username_invalid',
  'claim_username_rejects_invalid: emoji');
select throws_ok($$select public.claim_username('abcdefghijklmnopqrstu')$$, 'P0001', 'username_invalid',
  'claim_username_rejects_invalid: 21 characters');

-- Column privilege: username can't be changed by plain UPDATE
select throws_ok(
  $$update public.profiles set username = 'sneaky' where id = 'bbbbbbbb-0000-0000-0000-00000000000b'$$,
  '42501', null,
  'profiles_username_update_denied'
);

-- User B tries to update user A's profile: 0 rows affected
with upd as (
  update public.profiles set bio = 'x' where id = 'aaaaaaaa-0000-0000-0000-00000000000a' returning 1
)
select is((select count(*) from upd), 0::bigint, 'profiles_rls_update_others_denied');

-- Anon can read a private profile
reset role;
update public.profiles set is_private = true where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
set local role anon;
select throws_ok($$select public.claim_username('anonuser')$$, '42501', null,
  'anon_cannot_execute_claim_username');
select throws_ok($$select public.delete_my_account()$$, '42501', null,
  'anon_cannot_execute_delete_my_account');
select throws_ok($$update public.profiles set bio = 'x'$$, '42501', null,
  'anon_cannot_update_profiles');
select is(
  (select count(*) from public.profiles where id = 'aaaaaaaa-0000-0000-0000-00000000000a' and is_private = true),
  1::bigint,
  'profiles_public_read'
);

-- Account deletion (as A), then B can reuse the name
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.delete_my_account();
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((public.claim_username('tylerb')).username::text, 'tylerb',
  'delete_my_account_removes_everything: B can claim A''s old username');
reset role;
select ok(
  not exists (select 1 from auth.users where id = 'aaaaaaaa-0000-0000-0000-00000000000a')
  and not exists (select 1 from public.profiles where id = 'aaaaaaaa-0000-0000-0000-00000000000a'),
  'delete_my_account_removes_everything'
);

select * from finish();
rollback;
