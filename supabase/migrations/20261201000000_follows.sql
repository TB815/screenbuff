-- Follows and follow requests, and the one privacy rule: can_see_user().
-- Every piece 2 "is the owner private?" check is replaced here with can_see_user(), so an approved
-- follower of a private account sees the same things the public sees of a public account.

-- ---------------------------------------------------------------- tables

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('accepted', 'pending')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz null,
  primary key (follower_id, followee_id),
  constraint follows_not_self check (follower_id <> followee_id)
);

-- ---------------------------------------------------------------- indexes

create index follows_followee_idx on public.follows (followee_id, status);

-- ---------------------------------------------------------------- the privacy rule

-- True when the caller may see p_owner's things: it's the caller, or the owner is public, or the
-- caller has an accepted follow of the owner. False for a missing profile.
-- Security definer so it reads profiles and follows directly (no RLS, so no policy recursion when
-- policies call it). auth.uid() still reads the caller's JWT claim.
create function public.can_see_user(p_owner uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.id = (select auth.uid())
           or not p.is_private
           or exists (
             select 1 from public.follows f
             where f.follower_id = (select auth.uid())
               and f.followee_id = p.id
               and f.status = 'accepted'
           )
    from public.profiles p
    where p.id = p_owner
  ), false)
$$;

revoke execute on function public.can_see_user(uuid) from public;
grant execute on function public.can_see_user(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- triggers

-- Going public accepts every waiting request (there's nothing left to approve).
create function public.profiles_accept_pending_on_public() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.follows
    set status = 'accepted', accepted_at = now()
    where followee_id = new.id and status = 'pending';
  return new;
end;
$$;

create trigger profiles_accept_pending_on_public
  after update of is_private on public.profiles
  for each row
  when (old.is_private and not new.is_private)
  execute function public.profiles_accept_pending_on_public();

revoke execute on function public.profiles_accept_pending_on_public() from public, anon, authenticated;

-- ---------------------------------------------------------------- RLS + privileges

alter table public.follows enable row level security;

-- Your own rows (either side, pending included); otherwise accepted follows between two people
-- you can see, so public follower lists are public and pending requests stay between the two.
create policy follows_select_visible on public.follows
  for select to anon, authenticated
  using (
    follower_id = (select auth.uid())
    or followee_id = (select auth.uid())
    or (
      status = 'accepted'
      and public.can_see_user(followee_id)
      and public.can_see_user(follower_id)
    )
  );

-- No write policies or grants: follows change only through the functions below.
revoke all on public.follows from anon, authenticated;
grant select on public.follows to anon, authenticated;

-- ---------------------------------------------------------------- RPCs

-- Follow someone. Public accounts: accepted at once. Private accounts: a pending request.
-- Following again returns the current status.
create function public.follow_user(p_username text) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_target uuid;
  v_private boolean;
  v_status text;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  -- Share-lock the profile so a concurrent "go public" can't miss the request we're about to add.
  select p.id, p.is_private into v_target, v_private
  from public.profiles p
  where p.username operator(extensions.=) p_username::extensions.citext and p.username is not null
  for share;
  if v_target is null then
    raise exception 'user_not_found';
  end if;
  if v_target = uid then
    raise exception 'cannot_follow_self';
  end if;

  insert into public.follows (follower_id, followee_id, status, accepted_at)
  values (
    uid, v_target,
    case when v_private then 'pending' else 'accepted' end,
    case when v_private then null else now() end
  )
  on conflict (follower_id, followee_id) do nothing;

  select f.status into v_status
  from public.follows f
  where f.follower_id = uid and f.followee_id = v_target;
  return v_status;
end;
$$;

-- Unfollow, or cancel a pending request. Does nothing if you weren't following.
create function public.unfollow_user(p_username text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_target uuid;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  select p.id into v_target
  from public.profiles p
  where p.username operator(extensions.=) p_username::extensions.citext and p.username is not null;
  if v_target is null then
    raise exception 'user_not_found';
  end if;

  delete from public.follows f where f.follower_id = uid and f.followee_id = v_target;
end;
$$;

-- Approve (p_accept = true) or decline (false) a pending request from p_username.
create function public.answer_follow_request(p_username text, p_accept boolean) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_requester uuid;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  select p.id into v_requester
  from public.profiles p
  where p.username operator(extensions.=) p_username::extensions.citext and p.username is not null;
  if v_requester is null then
    raise exception 'user_not_found';
  end if;

  if p_accept then
    update public.follows f
      set status = 'accepted', accepted_at = now()
      where f.follower_id = v_requester and f.followee_id = uid and f.status = 'pending';
  else
    delete from public.follows f
      where f.follower_id = v_requester and f.followee_id = uid and f.status = 'pending';
  end if;
  if not found then
    raise exception 'request_not_found';
  end if;
end;
$$;

-- Stop someone following you (also clears a pending request from them).
create function public.remove_follower(p_username text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_follower uuid;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  select p.id into v_follower
  from public.profiles p
  where p.username operator(extensions.=) p_username::extensions.citext and p.username is not null;
  if v_follower is null then
    raise exception 'user_not_found';
  end if;

  delete from public.follows f where f.follower_id = v_follower and f.followee_id = uid;
end;
$$;

-- Accepted followers and following. Zeros when you can't see the person, so private counts stay hidden.
create function public.follow_counts(p_user uuid)
returns table (followers int, following int)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case when public.can_see_user(p_user)
      then (select count(*)::int from public.follows f where f.followee_id = p_user and f.status = 'accepted')
      else 0 end,
    case when public.can_see_user(p_user)
      then (select count(*)::int from public.follows f where f.follower_id = p_user and f.status = 'accepted')
      else 0 end
$$;

revoke execute on function public.follow_user(text) from public, anon;
revoke execute on function public.unfollow_user(text) from public, anon;
revoke execute on function public.answer_follow_request(text, boolean) from public, anon;
revoke execute on function public.remove_follower(text) from public, anon;
revoke execute on function public.follow_counts(uuid) from public, anon;
grant execute on function public.follow_user(text) to authenticated;
grant execute on function public.unfollow_user(text) to authenticated;
grant execute on function public.answer_follow_request(text, boolean) to authenticated;
grant execute on function public.remove_follower(text) to authenticated;
grant execute on function public.follow_counts(uuid) to authenticated;

-- ---------------------------------------------------------------- piece 2 checks, now can_see_user

-- logs (was: own, or owner not private)
drop policy if exists logs_select_visible on public.logs;
create policy logs_select_visible on public.logs
  for select to anon, authenticated
  using (public.can_see_user(user_id));

-- review_likes: your own likes; or likes by people you can see, on logs you can see
-- (the logs subquery runs under the logs select policy).
drop policy if exists review_likes_select_visible on public.review_likes;
create policy review_likes_select_visible on public.review_likes
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or (
      public.can_see_user(review_likes.user_id)
      and exists (select 1 from public.logs l where l.id = review_likes.log_id)
    )
  );

-- Top 5 picks follow the parent log's owner.
drop policy if exists top5_picks_select_visible on public.top5_picks;
create policy top5_picks_select_visible on public.top5_picks
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.logs l
      where l.id = top5_picks.log_id and public.can_see_user(l.user_id)
    )
  );

drop policy if exists favorites_select_visible on public.favorites;
create policy favorites_select_visible on public.favorites
  for select to anon, authenticated
  using (public.can_see_user(user_id));

-- Same behaviour as piece 2 (42501 for a hidden or missing log, so it isn't an existence oracle;
-- then cannot_like_own_review; then not_a_review), with the new visibility rule.
create or replace function public.review_likes_before_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_review text;
begin
  select l.user_id, l.review into v_owner, v_review
  from public.logs l
  where l.id = new.log_id;
  if v_owner is null or not public.can_see_user(v_owner) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_owner = new.user_id then
    raise exception 'cannot_like_own_review';
  end if;
  if v_review is null then
    raise exception 'not_a_review';
  end if;
  return new;
end;
$$;

revoke execute on function public.review_likes_before_insert() from public, anon, authenticated;

-- Counts every like (private likers included) but only for logs the caller can see.
create or replace function public.review_like_count(p_log_id bigint) returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.review_likes rl
  where rl.log_id = p_log_id
    and exists (
      select 1 from public.logs l
      where l.id = p_log_id and public.can_see_user(l.user_id)
    )
$$;

revoke execute on function public.review_like_count(bigint) from public;
grant execute on function public.review_like_count(bigint) to anon, authenticated;
