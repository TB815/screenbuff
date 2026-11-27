-- Ending a friendship removes collaborators instead of pausing them.
-- Before this, an unfollow only paused edit rights (can_edit_list re-checks friendship), so a later
-- re-follow silently brought them back and the stale accepted row stayed on show. Now the
-- collaborator and invite rows between the two people go away, on lists owned by either of them.
-- (Turning is_collaborative off and on is a deliberate owner switch and still keeps the rows.)

create function public.follows_end_list_collaboration() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.list_collaborators c
  using public.lists l
  where l.id = c.list_id
    and (
      (l.owner_id = old.follower_id and c.user_id = old.followee_id)
      or (l.owner_id = old.followee_id and c.user_id = old.follower_id)
    );
  return null;
end;
$$;

revoke execute on function public.follows_end_list_collaboration() from public, anon, authenticated;

create trigger follows_end_list_collaboration_on_delete
  after delete on public.follows
  for each row
  execute function public.follows_end_list_collaboration();

-- Today nothing moves a follow from accepted back to pending, but if anything ever does, the
-- friendship has ended just the same.
create trigger follows_end_list_collaboration_on_unaccept
  after update of status on public.follows
  for each row
  when (old.status = 'accepted' and new.status is distinct from 'accepted')
  execute function public.follows_end_list_collaboration();

-- reorder_list: also reject a multi-dimensional array.
create or replace function public.reorder_list(p_list_id bigint, p_title_ids bigint[]) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lock_list_for_edit(p_list_id);

  if p_title_ids is null
     or array_ndims(p_title_ids) is distinct from 1 and cardinality(p_title_ids) > 0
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

revoke execute on function public.reorder_list(bigint, bigint[]) from public, anon;
grant execute on function public.reorder_list(bigint, bigint[]) to authenticated;
