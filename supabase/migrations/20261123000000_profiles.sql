-- Profiles, usernames, account deletion.

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------- tables

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username extensions.citext unique null
    constraint profiles_username_format check (username::text ~ '^[a-z0-9_]{3,20}$'),
  display_name text null constraint profiles_display_name_length check (char_length(display_name) <= 50),
  bio text null constraint profiles_bio_length check (char_length(bio) <= 300),
  avatar_url text null,
  is_private boolean not null default false,
  country_code char(2) not null default 'US',
  is_founding_member boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reserved_usernames (
  name extensions.citext primary key
);

insert into public.reserved_usernames (name) values
  ('admin'), ('administrator'), ('api'), ('app'), ('help'), ('support'), ('settings'),
  ('login'), ('logout'), ('signup'), ('signin'), ('about'), ('terms'), ('privacy'),
  ('search'), ('explore'), ('home'), ('feed'), ('lists'), ('list'), ('films'), ('film'),
  ('movies'), ('movie'), ('shows'), ('show'), ('tv'), ('people'), ('person'), ('user'),
  ('users'), ('me'), ('moderator'), ('mod'), ('staff'), ('official'), ('screenbuff'),
  ('null'), ('undefined');

-- ---------------------------------------------------------------- triggers

create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- RLS + privileges

alter table public.profiles enable row level security;
alter table public.reserved_usernames enable row level security;

create policy profiles_select_all on public.profiles
  for select to anon, authenticated using (true);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No insert/delete policies: only the trigger and RPCs create/remove profiles.
-- Column-level privileges: username (and is_founding_member) can never be changed by a plain UPDATE.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (display_name, bio, avatar_url, is_private, country_code) on public.profiles to authenticated;

revoke all on public.reserved_usernames from anon, authenticated;

-- ---------------------------------------------------------------- RPCs

create function public.claim_username(desired text) returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  clean text := lower(desired);
  result public.profiles;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if clean is null or clean !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'username_invalid';
  end if;
  if exists (select 1 from public.reserved_usernames r where lower(r.name::text) = clean) then
    raise exception 'username_reserved';
  end if;

  begin
    update public.profiles
      set username = clean::extensions.citext
      where id = uid
      returning * into result;
  exception when unique_violation then
    raise exception 'username_taken';
  end;

  return result;
end;
$$;

create function public.delete_my_account() returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.claim_username(text) from public, anon;
grant execute on function public.claim_username(text) to authenticated;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Trigger functions are never called directly.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- rls_auto_enable() exists only on the hosted project; guard so local resets work.
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end;
$$;
