-- Lists: ranked or plain, solo or collaborative (shared with friends).
-- Lists follow the owner's privacy (can_see_user). All writes go through the functions below, so
-- the rules (500-title cap, gapless positions, who may edit) live in one place.
-- "Friends" means both people follow each other and both follows are accepted.

-- ---------------------------------------------------------------- tables

create table public.lists (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null constraint lists_name_length check (char_length(btrim(name)) between 1 and 100),
  description text null constraint lists_description_length check (char_length(description) <= 1000),
  is_ranked boolean not null default false,
  is_collaborative boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.list_entries (
  list_id bigint not null references public.lists (id) on delete cascade,
  title_id bigint not null references public.titles (id) on delete restrict,
  position int not null constraint list_entries_position_positive check (position >= 1),
  note text null constraint list_entries_note_length check (char_length(note) <= 280),
  -- Who added it. Kept (as null) when that person deletes their account, so shared lists survive.
  added_by uuid null references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (list_id, title_id),
  -- Deferred so a reorder or a removal can renumber in one statement without tripping over itself.
  constraint list_entries_position_unique unique (list_id, position) deferrable initially deferred
);

create table public.list_collaborators (
  list_id bigint not null references public.lists (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('invited', 'accepted')),
  invited_at timestamptz not null default now(),
  primary key (list_id, user_id)
);

-- ---------------------------------------------------------------- indexes

create index lists_owner_idx on public.lists (owner_id, updated_at desc);
create index list_entries_title_idx on public.list_entries (title_id);
create index list_entries_added_by_idx on public.list_entries (added_by);
create index list_collaborators_user_idx on public.list_collaborators (user_id);

-- ---------------------------------------------------------------- helpers

-- True when a and b follow each other and both follows are accepted. Internal only.
create function public.are_friends(p_a uuid, p_b uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.follows f
    where f.follower_id = p_a and f.followee_id = p_b and f.status = 'accepted'
  ) and exists (
    select 1 from public.follows f
    where f.follower_id = p_b and f.followee_id = p_a and f.status = 'accepted'
  )
$$;

revoke execute on function public.are_friends(uuid, uuid) from public, anon, authenticated;

-- True when the caller may change the list's entries: the owner always; an accepted collaborator
-- only while the list is collaborative and they're still the owner's friend (checked every call,
-- so an unfollow takes edit rights away at once). False for a missing list.
create function public.can_edit_list(p_list_id bigint) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select l.owner_id = (select auth.uid())
           or (
             l.is_collaborative
             and exists (
               select 1 from public.list_collaborators c
               where c.list_id = l.id and c.user_id = (select auth.uid()) and c.status = 'accepted'
             )
             and public.are_friends(l.owner_id, (select auth.uid()))
           )
    from public.lists l
    where l.id = p_list_id
  ), false)
$$;

revoke execute on function public.can_edit_list(bigint) from public, anon;
grant execute on function public.can_edit_list(bigint) to authenticated;

-- ---------------------------------------------------------------- RLS + privileges

alter table public.lists enable row level security;
alter table public.list_entries enable row level security;
alter table public.list_collaborators enable row level security;

create policy lists_select_visible on public.lists
  for select to anon, authenticated
  using (public.can_see_user(owner_id));

create policy list_entries_select_visible on public.list_entries
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = list_entries.list_id and public.can_see_user(l.owner_id)
    )
  );

-- The owner and the collaborator see the row (invites included); once accepted, anyone who can
-- see the list sees who is on it.
create policy list_collaborators_select_visible on public.list_collaborators
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.lists l
      where l.id = list_collaborators.list_id
        and (
          l.owner_id = (select auth.uid())
          or (list_collaborators.status = 'accepted' and public.can_see_user(l.owner_id))
        )
    )
  );

-- No write policies or grants: lists change only through the functions below.
revoke all on public.lists from anon, authenticated;
revoke all on public.list_entries from anon, authenticated;
revoke all on public.list_collaborators from anon, authenticated;
grant select on public.lists to anon, authenticated;
grant select on public.list_entries to anon, authenticated;
grant select on public.list_collaborators to anon, authenticated;

-- ---------------------------------------------------------------- RPCs: the list itself

create function public.create_list(
  p_name text,
  p_description text default null,
  p_ranked boolean default false,
  p_collaborative boolean default false
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_id bigint;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  insert into public.lists (owner_id, name, description, is_ranked, is_collaborative)
  values (uid, btrim(p_name), nullif(btrim(p_description), ''),
          coalesce(p_ranked, false), coalesce(p_collaborative, false))
  returning id into v_id;
  return v_id;
end;
$$;

-- Owner only. Turning collaboration off keeps the collaborator rows, but they can't edit
-- (can_edit_list checks is_collaborative).
create function public.update_list(
  p_list_id bigint,
  p_name text,
  p_description text,
  p_ranked boolean,
  p_collaborative boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.lists l
    set name = btrim(p_name),
        description = nullif(btrim(p_description), ''),
        is_ranked = coalesce(p_ranked, false),
        is_collaborative = coalesce(p_collaborative, false),
        updated_at = now()
    where l.id = p_list_id and l.owner_id = (select auth.uid());
  if not found then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
end;
$$;

create function public.delete_list(p_list_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.lists l
    where l.id = p_list_id and l.owner_id = (select auth.uid());
  if not found then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------- RPCs: entries

-- Locks the list row and checks edit rights. Every entry change starts here, so concurrent
-- changes to one list run one at a time (no duplicate positions, no 501st title).
create function public.lock_list_for_edit(p_list_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.lists l where l.id = p_list_id for update;
  if not public.can_edit_list(p_list_id) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.lock_list_for_edit(bigint) from public, anon, authenticated;

-- Appends at the end.
create function public.add_to_list(p_list_id bigint, p_title_id bigint, p_note text default null) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  perform public.lock_list_for_edit(p_list_id);

  if exists (select 1 from public.list_entries e where e.list_id = p_list_id and e.title_id = p_title_id) then
    raise exception 'list_duplicate';
  end if;
  select count(*) into v_count from public.list_entries e where e.list_id = p_list_id;
  if v_count >= 500 then
    raise exception 'list_full';
  end if;

  insert into public.list_entries (list_id, title_id, position, note, added_by)
  values (p_list_id, p_title_id, v_count + 1, nullif(btrim(p_note), ''), auth.uid());
  update public.lists l set updated_at = now() where l.id = p_list_id;
end;
$$;

-- Removes a title and closes the gap, so positions stay 1..n.
create function public.remove_from_list(p_list_id bigint, p_title_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_position int;
begin
  perform public.lock_list_for_edit(p_list_id);

  delete from public.list_entries e
    where e.list_id = p_list_id and e.title_id = p_title_id
    returning e.position into v_position;
  if v_position is null then
    raise exception 'not_in_list';
  end if;
  update public.list_entries e
    set position = e.position - 1
    where e.list_id = p_list_id and e.position > v_position;
  update public.lists l set updated_at = now() where l.id = p_list_id;
end;
$$;

create function public.set_list_note(p_list_id bigint, p_title_id bigint, p_note text) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lock_list_for_edit(p_list_id);

  update public.list_entries e
    set note = nullif(btrim(p_note), '')
    where e.list_id = p_list_id and e.title_id = p_title_id;
  if not found then
    raise exception 'not_in_list';
  end if;
  update public.lists l set updated_at = now() where l.id = p_list_id;
end;
$$;

-- p_title_ids is the whole list in its new order: exactly the current titles, each once.
create function public.reorder_list(p_list_id bigint, p_title_ids bigint[]) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lock_list_for_edit(p_list_id);

  if p_title_ids is null
     or array_position(p_title_ids, null) is not null
     or cardinality(p_title_ids) <> (select count(*) from public.list_entries e where e.list_id = p_list_id)
     or (select count(distinct t) from unnest(p_title_ids) as t) <> cardinality(p_title_ids)
     or exists (
       select 1 from unnest(p_title_ids) as t
       where not exists (select 1 from public.list_entries e where e.list_id = p_list_id and e.title_id = t)
     ) then
    raise exception 'list_reorder_mismatch';
  end if;

  update public.list_entries e
    set position = n.ord
    from unnest(p_title_ids) with ordinality as n (title_id, ord)
    where e.list_id = p_list_id and e.title_id = n.title_id and e.position <> n.ord;
  update public.lists l set updated_at = now() where l.id = p_list_id;
end;
$$;

-- ---------------------------------------------------------------- RPCs: collaborators

-- Owner only. The invitee must be a friend and the list must be collaborative.
-- Inviting someone already invited or on the list changes nothing.
create function public.invite_collaborator(p_list_id bigint, p_username text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_collaborative boolean;
  v_target uuid;
begin
  select l.is_collaborative into v_collaborative
  from public.lists l
  where l.id = p_list_id and l.owner_id = uid;
  if v_collaborative is null then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if not v_collaborative then
    raise exception 'list_not_collaborative';
  end if;

  select p.id into v_target
  from public.profiles p
  where p.username operator(extensions.=) p_username::extensions.citext and p.username is not null;
  if v_target is null then
    raise exception 'user_not_found';
  end if;
  if v_target = uid then
    raise exception 'cannot_invite_self';
  end if;
  if not public.are_friends(uid, v_target) then
    raise exception 'not_a_friend';
  end if;

  insert into public.list_collaborators (list_id, user_id, status)
  values (p_list_id, v_target, 'invited')
  on conflict (list_id, user_id) do nothing;
  update public.lists l set updated_at = now() where l.id = p_list_id;
end;
$$;

-- Accept (true) or decline (false) your invite to a list.
create function public.answer_list_invite(p_list_id bigint, p_accept boolean) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_accept then
    update public.list_collaborators c
      set status = 'accepted'
      where c.list_id = p_list_id and c.user_id = uid and c.status = 'invited';
  else
    delete from public.list_collaborators c
      where c.list_id = p_list_id and c.user_id = uid and c.status = 'invited';
  end if;
  if not found then
    raise exception 'invite_not_found';
  end if;
  update public.lists l set updated_at = now() where l.id = p_list_id;
end;
$$;

-- Leave a list you collaborate on (or drop an invite). Does nothing if you weren't on it.
create function public.leave_list(p_list_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  delete from public.list_collaborators c where c.list_id = p_list_id and c.user_id = uid;
  if found then
    update public.lists l set updated_at = now() where l.id = p_list_id;
  end if;
end;
$$;

-- Owner only. Takes someone off the list (or withdraws their invite). Does nothing if they weren't on it.
create function public.remove_collaborator(p_list_id bigint, p_username text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target uuid;
begin
  if not exists (select 1 from public.lists l where l.id = p_list_id and l.owner_id = (select auth.uid())) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  select p.id into v_target
  from public.profiles p
  where p.username operator(extensions.=) p_username::extensions.citext and p.username is not null;
  if v_target is null then
    raise exception 'user_not_found';
  end if;

  delete from public.list_collaborators c where c.list_id = p_list_id and c.user_id = v_target;
  if found then
    update public.lists l set updated_at = now() where l.id = p_list_id;
  end if;
end;
$$;

revoke execute on function public.create_list(text, text, boolean, boolean) from public, anon;
revoke execute on function public.update_list(bigint, text, text, boolean, boolean) from public, anon;
revoke execute on function public.delete_list(bigint) from public, anon;
revoke execute on function public.add_to_list(bigint, bigint, text) from public, anon;
revoke execute on function public.remove_from_list(bigint, bigint) from public, anon;
revoke execute on function public.set_list_note(bigint, bigint, text) from public, anon;
revoke execute on function public.reorder_list(bigint, bigint[]) from public, anon;
revoke execute on function public.invite_collaborator(bigint, text) from public, anon;
revoke execute on function public.answer_list_invite(bigint, boolean) from public, anon;
revoke execute on function public.leave_list(bigint) from public, anon;
revoke execute on function public.remove_collaborator(bigint, text) from public, anon;
grant execute on function public.create_list(text, text, boolean, boolean) to authenticated;
grant execute on function public.update_list(bigint, text, text, boolean, boolean) to authenticated;
grant execute on function public.delete_list(bigint) to authenticated;
grant execute on function public.add_to_list(bigint, bigint, text) to authenticated;
grant execute on function public.remove_from_list(bigint, bigint) to authenticated;
grant execute on function public.set_list_note(bigint, bigint, text) to authenticated;
grant execute on function public.reorder_list(bigint, bigint[]) to authenticated;
grant execute on function public.invite_collaborator(bigint, text) to authenticated;
grant execute on function public.answer_list_invite(bigint, boolean) to authenticated;
grant execute on function public.leave_list(bigint) to authenticated;
grant execute on function public.remove_collaborator(bigint, text) to authenticated;
