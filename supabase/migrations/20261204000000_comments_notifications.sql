-- Comments (on reviews and lists), list likes, @mentions, notifications and per-kind on/off settings.
-- Notifications are written only by the triggers below, through one helper that skips
-- notifying yourself and kinds you've turned off. Nobody writes notification rows directly.

-- ---------------------------------------------------------------- the privacy rule, for any viewer

-- Same rule as can_see_user(), but for a viewer other than the caller (used to check that someone
-- you @mention can actually see what you're pointing them at). Internal only.
create function public.can_user_see_user(p_viewer uuid, p_owner uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.id = p_viewer
           or not p.is_private
           or exists (
             select 1 from public.follows f
             where f.follower_id = p_viewer
               and f.followee_id = p.id
               and f.status = 'accepted'
           )
    from public.profiles p
    where p.id = p_owner
  ), false)
$$;

revoke execute on function public.can_user_see_user(uuid, uuid) from public, anon, authenticated;

-- can_see_user() now calls the helper with the caller, so there's still exactly one rule.
create or replace function public.can_see_user(p_owner uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_user_see_user((select auth.uid()), p_owner)
$$;

revoke execute on function public.can_see_user(uuid) from public;
grant execute on function public.can_see_user(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- tables

create table public.comments (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.profiles (id) on delete cascade,
  log_id bigint null references public.logs (id) on delete cascade,
  list_id bigint null references public.lists (id) on delete cascade,
  body text not null constraint comments_body_length check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  constraint comments_one_target check (num_nonnulls(log_id, list_id) = 1)
);

create table public.list_likes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  list_id bigint not null references public.lists (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, list_id)
);

create table public.notifications (
  id bigint generated always as identity primary key,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in (
    'follow', 'follow_request', 'follow_accepted', 'review_like', 'list_like', 'comment', 'mention', 'list_invite'
  )),
  log_id bigint null references public.logs (id) on delete cascade,
  list_id bigint null references public.lists (id) on delete cascade,
  comment_id bigint null references public.comments (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz null,
  constraint notifications_not_self check (recipient_id <> actor_id)
);

-- A missing row means the kind is on.
create table public.notification_settings (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in (
    'follow', 'follow_request', 'follow_accepted', 'review_like', 'list_like', 'comment', 'mention', 'list_invite'
  )),
  enabled boolean not null,
  primary key (user_id, kind)
);

-- ---------------------------------------------------------------- indexes

create index comments_log_idx on public.comments (log_id, created_at) where log_id is not null;
create index comments_list_idx on public.comments (list_id, created_at) where list_id is not null;
create index comments_author_idx on public.comments (author_id);
create index list_likes_list_idx on public.list_likes (list_id);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
-- So deleting an account, log, list or comment can find its notifications quickly.
create index notifications_actor_idx on public.notifications (actor_id);
create index notifications_log_idx on public.notifications (log_id) where log_id is not null;
create index notifications_list_idx on public.notifications (list_id) where list_id is not null;
create index notifications_comment_idx on public.notifications (comment_id) where comment_id is not null;

-- ---------------------------------------------------------------- helpers

-- The one place notifications are written. Skips notifying yourself and kinds the recipient has
-- turned off. Returns whether a row was written. Internal only.
create function public.create_notification(
  p_recipient uuid,
  p_actor uuid,
  p_kind text,
  p_log_id bigint default null,
  p_list_id bigint default null,
  p_comment_id bigint default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient is null or p_actor is null or p_recipient = p_actor then
    return false;
  end if;
  if exists (
    select 1 from public.notification_settings s
    where s.user_id = p_recipient and s.kind = p_kind and not s.enabled
  ) then
    return false;
  end if;
  insert into public.notifications (recipient_id, actor_id, kind, log_id, list_id, comment_id)
  values (p_recipient, p_actor, p_kind, p_log_id, p_list_id, p_comment_id);
  return true;
end;
$$;

revoke execute on function public.create_notification(uuid, uuid, text, bigint, bigint, bigint)
  from public, anon, authenticated;

-- True when the caller wrote the comment or owns the review or list it's on. False for a missing
-- comment. Security definer so the comments delete policy can call it without recursing.
create function public.can_delete_comment(p_comment_id bigint) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.comments c
    where c.id = p_comment_id
      and (
        c.author_id = (select auth.uid())
        or exists (select 1 from public.logs l where l.id = c.log_id and l.user_id = (select auth.uid()))
        or exists (select 1 from public.lists li where li.id = c.list_id and li.owner_id = (select auth.uid()))
      )
  )
$$;

revoke execute on function public.can_delete_comment(bigint) from public, anon;
grant execute on function public.can_delete_comment(bigint) to authenticated;

-- ---------------------------------------------------------------- list likes (mirrors review_likes)

-- 42501 for a hidden or missing list (no existence oracle), then cannot_like_own_list.
create function public.list_likes_before_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select li.owner_id into v_owner
  from public.lists li
  where li.id = new.list_id;
  if v_owner is null or not public.can_see_user(v_owner) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_owner = new.user_id then
    raise exception 'cannot_like_own_list';
  end if;
  return new;
end;
$$;

revoke execute on function public.list_likes_before_insert() from public, anon, authenticated;

create trigger list_likes_before_insert
  before insert on public.list_likes
  for each row execute function public.list_likes_before_insert();

-- Counts every like (private likers included) but only for lists the caller can see.
create function public.list_like_count(p_list_id bigint) returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.list_likes ll
  where ll.list_id = p_list_id
    and exists (
      select 1 from public.lists li
      where li.id = p_list_id and public.can_see_user(li.owner_id)
    )
$$;

revoke execute on function public.list_like_count(bigint) from public;
grant execute on function public.list_like_count(bigint) to anon, authenticated;

-- ---------------------------------------------------------------- notification triggers

-- New follow: 'follow' (public account) or 'follow_request' (private account), to the followee.
create function public.follows_notify_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_notification(
    new.followee_id, new.follower_id,
    case when new.status = 'accepted' then 'follow' else 'follow_request' end);
  return null;
end;
$$;

revoke execute on function public.follows_notify_insert() from public, anon, authenticated;

create trigger follows_notify_insert
  after insert on public.follows
  for each row execute function public.follows_notify_insert();

-- Request approved (or the account went public): 'follow_accepted', to the follower.
create function public.follows_notify_accepted() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_notification(new.follower_id, new.followee_id, 'follow_accepted');
  return null;
end;
$$;

revoke execute on function public.follows_notify_accepted() from public, anon, authenticated;

create trigger follows_notify_accepted
  after update of status on public.follows
  for each row
  when (old.status = 'pending' and new.status = 'accepted')
  execute function public.follows_notify_accepted();

create function public.review_likes_notify() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_notification(
    (select l.user_id from public.logs l where l.id = new.log_id), new.user_id, 'review_like', new.log_id);
  return null;
end;
$$;

revoke execute on function public.review_likes_notify() from public, anon, authenticated;

create trigger review_likes_notify
  after insert on public.review_likes
  for each row execute function public.review_likes_notify();

create function public.list_likes_notify() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_notification(
    (select li.owner_id from public.lists li where li.id = new.list_id), new.user_id, 'list_like', null, new.list_id);
  return null;
end;
$$;

revoke execute on function public.list_likes_notify() from public, anon, authenticated;

create trigger list_likes_notify
  after insert on public.list_likes
  for each row execute function public.list_likes_notify();

-- 'comment' to the owner of the review or list, then 'mention' for each distinct @username.
-- A mention is skipped for unknown names, the author, anyone who can't see the review or list, and
-- anyone who can't see the author (they couldn't read the comment). The owner, who already got
-- 'comment' for this comment, isn't sent a 'mention' as well.
create function public.comments_notify() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_owner_notified boolean;
  v_mentioned uuid;
begin
  if new.log_id is not null then
    select l.user_id into v_owner from public.logs l where l.id = new.log_id;
  else
    select li.owner_id into v_owner from public.lists li where li.id = new.list_id;
  end if;

  v_owner_notified := public.create_notification(
    v_owner, new.author_id, 'comment', new.log_id, new.list_id, new.id);

  -- The first 10 distinct names in the comment (in the order they appear); the rest are ignored.
  -- A name must end at a non-name character, so @ plus 21+ name characters mentions nobody.
  for v_mentioned in
    select p.id
    from (
      select lower(r.m[2]) as uname, min(r.n) as first_at
      from regexp_matches(new.body, '(^|[^a-z0-9_])@([a-z0-9_]{3,20})(?![a-z0-9_])', 'gi')
        with ordinality as r (m, n)
      group by lower(r.m[2])
      order by first_at
      limit 10
    ) u
    join public.profiles p on p.username operator(extensions.=) u.uname::extensions.citext
  loop
    continue when v_mentioned = new.author_id;
    continue when v_mentioned = v_owner and v_owner_notified;
    continue when not public.can_user_see_user(v_mentioned, v_owner);
    continue when not public.can_user_see_user(v_mentioned, new.author_id);
    perform public.create_notification(
      v_mentioned, new.author_id, 'mention', new.log_id, new.list_id, new.id);
  end loop;
  return null;
end;
$$;

revoke execute on function public.comments_notify() from public, anon, authenticated;

create trigger comments_notify
  after insert on public.comments
  for each row execute function public.comments_notify();

create function public.list_collaborators_notify() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_notification(
    new.user_id, (select li.owner_id from public.lists li where li.id = new.list_id), 'list_invite', null, new.list_id);
  return null;
end;
$$;

revoke execute on function public.list_collaborators_notify() from public, anon, authenticated;

create trigger list_collaborators_notify
  after insert on public.list_collaborators
  for each row
  when (new.status = 'invited')
  execute function public.list_collaborators_notify();

-- ---------------------------------------------------------------- RLS + privileges

alter table public.comments enable row level security;
alter table public.list_likes enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_settings enable row level security;

-- Visible when you can see the review or list and the person who wrote the comment.
-- The owner of the review or list always sees the comments on it, private commenters included.
create policy comments_select_visible on public.comments
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.logs l
      where l.id = comments.log_id
        and public.can_see_user(l.user_id)
        and (l.user_id = (select auth.uid()) or public.can_see_user(comments.author_id))
    )
    or exists (
      select 1 from public.lists li
      where li.id = comments.list_id
        and public.can_see_user(li.owner_id)
        and (li.owner_id = (select auth.uid()) or public.can_see_user(comments.author_id))
    )
  );

-- The author, or the owner of the review or list. (delete_comment does the same.)
create policy comments_delete_own_or_target on public.comments
  for delete to authenticated
  using (public.can_delete_comment(id));

-- Your own likes; all likes on your own list (private likers included); otherwise likes by
-- people you can see, on lists you can see.
create policy list_likes_select_visible on public.list_likes
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.lists li
      where li.id = list_likes.list_id and li.owner_id = (select auth.uid())
    )
    or (
      public.can_see_user(list_likes.user_id)
      and exists (
        select 1 from public.lists li
        where li.id = list_likes.list_id and public.can_see_user(li.owner_id)
      )
    )
  );

-- review_likes (from follows.sql), same change: the owner of a review sees every like on it.
drop policy if exists review_likes_select_visible on public.review_likes;
create policy review_likes_select_visible on public.review_likes
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.logs l
      where l.id = review_likes.log_id and l.user_id = (select auth.uid())
    )
    or (
      public.can_see_user(review_likes.user_id)
      and exists (select 1 from public.logs l where l.id = review_likes.log_id)
    )
  );

create policy list_likes_insert_own on public.list_likes
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy list_likes_delete_own on public.list_likes
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (recipient_id = (select auth.uid()));

create policy notification_settings_select_own on public.notification_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Comments are added only through post_comment; notifications and settings change only through
-- the functions here.
revoke all on public.comments from anon, authenticated;
revoke all on public.list_likes from anon, authenticated;
revoke all on public.notifications from anon, authenticated;
revoke all on public.notification_settings from anon, authenticated;
grant select on public.comments to anon, authenticated;
grant delete on public.comments to authenticated;
grant select on public.list_likes to anon, authenticated;
grant insert (user_id, list_id) on public.list_likes to authenticated;
grant delete on public.list_likes to authenticated;
grant select on public.notifications to authenticated;
grant select on public.notification_settings to authenticated;

-- ---------------------------------------------------------------- RPCs

-- Comment on a review (p_log_id) or a list (p_list_id): exactly one of them.
-- 42501 for a hidden or missing target (checked before not_a_review, so it isn't an oracle).
create function public.post_comment(p_log_id bigint, p_list_id bigint, p_body text) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_owner uuid;
  v_review text;
  v_id bigint;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if num_nonnulls(p_log_id, p_list_id) <> 1 then
    raise exception 'comment_one_target';
  end if;

  if p_log_id is not null then
    select l.user_id, l.review into v_owner, v_review from public.logs l where l.id = p_log_id;
    if v_owner is null or not public.can_see_user(v_owner) then
      raise exception 'insufficient_privilege' using errcode = '42501';
    end if;
    if v_review is null then
      raise exception 'not_a_review';
    end if;
  else
    select li.owner_id into v_owner from public.lists li where li.id = p_list_id;
    if v_owner is null or not public.can_see_user(v_owner) then
      raise exception 'insufficient_privilege' using errcode = '42501';
    end if;
  end if;

  insert into public.comments (author_id, log_id, list_id, body)
  values (uid, p_log_id, p_list_id, btrim(p_body, E' \t\r\n'))
  returning id into v_id;
  return v_id;
end;
$$;

-- The author, or the owner of the review or list. 42501 for anyone else or a missing comment.
-- (A plain DELETE under the comments_delete_own_or_target policy does the same; owners can see
-- every comment on their own things, so both reach the same rows.)
create function public.delete_comment(p_comment_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.comments c
    where c.id = p_comment_id and public.can_delete_comment(c.id);
  if not found then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
end;
$$;

-- Marks your notifications up to p_before (null means now) as read.
create function public.mark_notifications_read(p_before timestamptz default now()) returns void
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
  update public.notifications n
    set read_at = now()
    where n.recipient_id = uid and n.read_at is null and n.created_at <= coalesce(p_before, now());
end;
$$;

create function public.unread_notification_count() returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.notifications n
  where n.recipient_id = (select auth.uid()) and n.read_at is null
$$;

-- Turn one kind of notification on or off for yourself.
create function public.set_notification_setting(p_kind text, p_enabled boolean) returns void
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
  insert into public.notification_settings (user_id, kind, enabled)
  values (uid, p_kind, coalesce(p_enabled, true))
  on conflict (user_id, kind) do update set enabled = excluded.enabled;
end;
$$;

revoke execute on function public.post_comment(bigint, bigint, text) from public, anon;
revoke execute on function public.delete_comment(bigint) from public, anon;
revoke execute on function public.mark_notifications_read(timestamptz) from public, anon;
revoke execute on function public.unread_notification_count() from public, anon;
revoke execute on function public.set_notification_setting(text, boolean) from public, anon;
grant execute on function public.post_comment(bigint, bigint, text) to authenticated;
grant execute on function public.delete_comment(bigint) to authenticated;
grant execute on function public.mark_notifications_read(timestamptz) to authenticated;
grant execute on function public.unread_notification_count() to authenticated;
grant execute on function public.set_notification_setting(text, boolean) to authenticated;
