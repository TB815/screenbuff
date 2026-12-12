-- Edit profile and change username (docs/superpowers/specs/2026-12-12-profile-editing-design.md).
--
-- A username can change once every 30 days. The name left behind is held for its owner for
-- 30 days: nobody else can take it, the owner may switch back to it, and /u/<old name> forwards
-- to the current one. The first username (at sign-up, or after a moderator removed the profile)
-- never waits and never starts the 30 days.
--
-- Backward-compatible: one new nullable column, one new table, and claim_username keeps its
-- signature, so the website running before this deploy still works.

alter table public.profiles add column username_changed_at timestamptz null;

-- Old names held for their owner. Internal only: no grants; read through the functions below.
create table public.username_holds (
  name extensions.citext primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  held_until timestamptz not null
);

create index username_holds_user_idx on public.username_holds (user_id);

alter table public.username_holds enable row level security;
revoke all on public.username_holds from anon, authenticated;

-- People can't set the date themselves (only claim_username does).
-- The existing column grant list on profiles doesn't include it, so nothing to revoke.

create or replace function public.claim_username(desired text) returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  clean text := lower(desired);
  current_name text;
  changed_at timestamptz;
  holder uuid;
  is_change boolean;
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

  -- Claims on the same name take turns. Without this, someone claiming a name at the moment its
  -- owner switches away from it could read "no hold" before the owner's hold is saved, then take
  -- the name once the owner commits. Both names are locked, in a fixed order, so two people
  -- swapping names wait for each other instead of deadlocking.
  select p.username::text into current_name from public.profiles p where p.id = uid;
  perform pg_advisory_xact_lock(hashtextextended('username:' || n, 0))
    from unnest(array_remove(array[clean, current_name], null)) as n
    order by n;

  delete from public.username_holds h where h.held_until <= now();

  select p.username::text, p.username_changed_at into current_name, changed_at
    from public.profiles p where p.id = uid
    for update;

  if current_name = clean then
    select * into result from public.profiles p where p.id = uid;
    return result;
  end if;

  select h.user_id into holder from public.username_holds h
    where h.name operator(extensions.=) clean::extensions.citext;

  is_change := current_name is not null;

  if is_change then
    perform public.assert_can_post(uid);
    -- Switching back to your own held name is always allowed.
    if holder is distinct from uid
       and changed_at is not null
       and changed_at > now() - interval '30 days' then
      raise exception 'username_cooldown';
    end if;
  end if;

  if holder is not null and holder <> uid then
    raise exception 'username_taken';
  end if;

  begin
    update public.profiles
      set username = clean::extensions.citext,
          username_changed_at = case when is_change then now() else username_changed_at end
      where id = uid
      returning * into result;
  exception when unique_violation then
    raise exception 'username_taken';
  end;

  if is_change then
    delete from public.username_holds h
      where h.name operator(extensions.=) clean::extensions.citext;
    insert into public.username_holds (name, user_id, held_until)
      values (current_name::extensions.citext, uid, now() + interval '30 days')
      on conflict (name) do update
        set user_id = excluded.user_id, held_until = excluded.held_until;
  end if;

  return result;
end;
$$;

-- The current username behind a held old name, so /u/<old> can forward; null when there is none,
-- the hold has run out, or the person isn't available (suspended, banned, blocked, gone).
create function public.username_redirect(p_name text) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.username::text
  from public.username_holds h
  join public.profiles p on p.id = h.user_id
  where h.name operator(extensions.=) p_name::extensions.citext
    and h.held_until > now()
    and p.username is not null
    and not public.person_unavailable(p.id)
$$;

revoke execute on function public.username_redirect(text) from public;
grant execute on function public.username_redirect(text) to anon, authenticated;
