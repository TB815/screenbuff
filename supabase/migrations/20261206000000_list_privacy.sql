-- Private people on shared lists.
-- A public account's list can have private collaborators. Until now anyone who could see the list
-- also saw who they were and which titles they had added. Now only people who can see a
-- collaborator (can_see_user), the list's owner and the collaborator themself do.

-- ---------------------------------------------------------------- who is on the list

-- The collaborator and the list's owner see the row (invites included). Anyone else sees it once
-- it's accepted, if they can see both the list and the collaborator.
alter policy list_collaborators_select_visible on public.list_collaborators
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.lists l
      where l.id = list_collaborators.list_id
        and (
          l.owner_id = (select auth.uid())
          or (
            list_collaborators.status = 'accepted'
            and public.can_see_user(l.owner_id)
            and public.can_see_user(list_collaborators.user_id)
          )
        )
    )
  );

-- ---------------------------------------------------------------- who added a title

-- Row security can't hide one column, so added_by is simply not readable: list_entry_adders below
-- is the only way to it. A column added to list_entries later needs its own grant.
revoke select on public.list_entries from anon, authenticated;
grant select (list_id, title_id, position, note, added_at) on public.list_entries to anon, authenticated;

-- Who added each title of a list, as far as the caller may know. No row for a title whose adder is
-- hidden (the same as one whose adder deleted their account), and none at all for a hidden list.
create function public.list_entry_adders(p_list_id bigint)
returns table (title_id bigint, username text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.title_id, p.username::text
  from public.lists l
  join public.list_entries e on e.list_id = l.id
  join public.profiles p on p.id = e.added_by
  where l.id = p_list_id
    and public.can_see_user(l.owner_id)
    and (l.owner_id = (select auth.uid()) or public.can_see_user(e.added_by))
$$;

revoke execute on function public.list_entry_adders(bigint) from public;
grant execute on function public.list_entry_adders(bigint) to anon, authenticated;

-- How many titles are on a list, read through the API as a column of lists ("entry_count").
-- The API's own embedded count reads whole rows, which the column grants above refuse. Runs as the
-- caller, so row security still applies.
create function public.entry_count(public.lists) returns int
language sql
stable
security invoker
set search_path = ''
as $$
  select count(e.title_id)::int from public.list_entries e where e.list_id = $1.id
$$;

revoke execute on function public.entry_count(public.lists) from public;
grant execute on function public.entry_count(public.lists) to anon, authenticated;
