-- Safety tools, part 1: blocks, mutes, muted words, who can comment, hiding comments, and locked
-- profile pictures.
--  * A block goes inside can_user_see_user(), the one privacy rule, so every screen that already
--    respects private accounts respects blocks too. Blocks work both ways and are silent.
--  * Mutes and muted words are content filters for the muter (feed, title reviews, comments); they
--    don't change who can see what.

-- ---------------------------------------------------------------- tables

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

create table public.mutes (
  muter_id uuid not null references public.profiles (id) on delete cascade,
  muted_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (muter_id, muted_id),
  constraint mutes_not_self check (muter_id <> muted_id)
);
create index mutes_muted_idx on public.mutes (muted_id);

create table public.muted_words (
  user_id uuid not null references public.profiles (id) on delete cascade,
  phrase extensions.citext not null constraint muted_words_phrase_length
    check (char_length(btrim(phrase::text)) between 1 and 50),
  created_at timestamptz not null default now(),
  primary key (user_id, phrase)
);

alter table public.profiles
  add column comment_permission text not null default 'everyone'
  constraint profiles_comment_permission check (comment_permission in ('everyone', 'following'));
grant update (comment_permission) on public.profiles to authenticated;

alter table public.comments add column hidden_at timestamptz null;

-- ---------------------------------------------------------------- RLS + privileges

alter table public.blocks enable row level security;
alter table public.mutes enable row level security;
alter table public.muted_words enable row level security;

create policy blocks_select_own on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy mutes_select_own on public.mutes
  for select to authenticated using (muter_id = (select auth.uid()));
create policy muted_words_select_own on public.muted_words
  for select to authenticated using (user_id = (select auth.uid()));

-- Writes only through the functions below.
revoke all on public.blocks from anon, authenticated;
revoke all on public.mutes from anon, authenticated;
revoke all on public.muted_words from anon, authenticated;
grant select on public.blocks to authenticated;
grant select on public.mutes to authenticated;
grant select on public.muted_words to authenticated;

-- ---------------------------------------------------------------- locked profile pictures

-- Nothing in the app sets a picture yet, but a crafted request could store any web address that
-- everyone would then load. Clear them and stop writes until uploads (with screening) exist.
-- Drop profiles_avatar_url_locked when picture uploads come.
update public.profiles set avatar_url = null where avatar_url is not null;
revoke update (avatar_url) on public.profiles from authenticated;
alter table public.profiles
  add constraint profiles_avatar_url_locked check (avatar_url is null);

-- ---------------------------------------------------------------- helpers

-- True when either person has blocked the other. Internal only.
create function public.is_blocked_between(p_a uuid, p_b uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a)
  )
$$;

revoke execute on function public.is_blocked_between(uuid, uuid) from public, anon, authenticated;

-- True when the caller has muted p_user. Reveals nothing but the caller's own mutes.
create function public.is_muted_by_me(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.mutes m
    where m.muter_id = (select auth.uid()) and m.muted_id = p_user
  )
$$;

revoke execute on function public.is_muted_by_me(uuid) from public;
grant execute on function public.is_muted_by_me(uuid) to anon, authenticated;

-- True when p_user has no profile or is blocked either way with the caller: "this person isn't
-- there" as far as the caller can tell. Used to leave people out of search.
create function public.person_unavailable(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles p where p.id = p_user)
      or public.is_blocked_between((select auth.uid()), p_user)
$$;

revoke execute on function public.person_unavailable(uuid) from public;
grant execute on function public.person_unavailable(uuid) to anon, authenticated;

-- True when a block between the comment's author and the owner of what it's on should hide it
-- from everyone but the author. Takes a comment id so it can't be used to ask about arbitrary pairs.
create function public.comment_block_hidden(p_comment_id bigint) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select public.is_blocked_between(
      c.author_id,
      coalesce(
        (select l.user_id from public.logs l where l.id = c.log_id),
        (select li.owner_id from public.lists li where li.id = c.list_id)
      ))
    from public.comments c
    where c.id = p_comment_id
  ), false)
$$;

revoke execute on function public.comment_block_hidden(bigint) from public;
grant execute on function public.comment_block_hidden(bigint) to anon, authenticated;

-- ---------------------------------------------------------------- the privacy rule: blocks

-- Same as before, plus: nobody sees a person they've blocked or who has blocked them. The owner
-- always sees themself.
create or replace function public.can_user_see_user(p_viewer uuid, p_owner uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.id = p_viewer
           or (
             not public.is_blocked_between(p_viewer, p.id)
             and (
               not p.is_private
               or exists (
                 select 1 from public.follows f
                 where f.follower_id = p_viewer
                   and f.followee_id = p.id
                   and f.status = 'accepted'
               )
             )
           )
    from public.profiles p
    where p.id = p_owner
  ), false)
$$;

-- ---------------------------------------------------------------- block / mute functions

create function public.block_user(p_username text) returns void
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
  if v_target = uid then
    raise exception 'cannot_block_self';
  end if;

  insert into public.blocks (blocker_id, blocked_id) values (uid, v_target)
  on conflict (blocker_id, blocked_id) do nothing;

  -- Follows (and pending requests) end both ways; so do the notifications between you.
  delete from public.follows f
    where (f.follower_id = uid and f.followee_id = v_target)
       or (f.follower_id = v_target and f.followee_id = uid);
  delete from public.notifications n
    where (n.recipient_id = uid and n.actor_id = v_target)
       or (n.recipient_id = v_target and n.actor_id = uid);
end;
$$;

create function public.unblock_user(p_username text) returns void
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
  delete from public.blocks b where b.blocker_id = uid and b.blocked_id = v_target;
end;
$$;

create function public.mute_user(p_username text) returns void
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
  if v_target = uid then
    raise exception 'cannot_mute_self';
  end if;
  insert into public.mutes (muter_id, muted_id) values (uid, v_target)
  on conflict (muter_id, muted_id) do nothing;
end;
$$;

create function public.unmute_user(p_username text) returns void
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
  delete from public.mutes m where m.muter_id = uid and m.muted_id = v_target;
end;
$$;

-- Up to 100 words, each 1-50 characters (the table check). Adding one you already have, in any
-- case, changes nothing.
create function public.add_muted_word(p_phrase text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_phrase text := btrim(coalesce(p_phrase, ''));
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if exists (select 1 from public.muted_words w where w.user_id = uid and w.phrase operator(extensions.=) v_phrase::extensions.citext) then
    return;
  end if;
  if (select count(*) from public.muted_words w where w.user_id = uid) >= 100 then
    raise exception 'too_many_muted_words';
  end if;
  insert into public.muted_words (user_id, phrase) values (uid, v_phrase::extensions.citext);
end;
$$;

create function public.remove_muted_word(p_phrase text) returns void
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
  delete from public.muted_words w
    where w.user_id = uid and w.phrase operator(extensions.=) btrim(coalesce(p_phrase, ''))::extensions.citext;
end;
$$;

create function public.my_blocks()
returns table (username text, display_name text, avatar_url text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.username::text, p.display_name, p.avatar_url, b.created_at
  from public.blocks b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = (select auth.uid())
  order by b.created_at desc
$$;

create function public.my_mutes()
returns table (username text, display_name text, avatar_url text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.username::text, p.display_name, p.avatar_url, m.created_at
  from public.mutes m
  join public.profiles p on p.id = m.muted_id
  where m.muter_id = (select auth.uid())
  order by m.created_at desc
$$;

-- 'self' | 'blocked_by_me' | 'unavailable' | 'ok'. "They blocked you" and "no such user" look the
-- same ('unavailable'), so a block can't be told apart from other reasons.
create function public.profile_relationship(p_username text) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when p.id = (select auth.uid()) then 'self'
      when exists (select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = p.id)
        then 'blocked_by_me'
      when public.is_blocked_between((select auth.uid()), p.id) then 'unavailable'
      else 'ok'
    end
    from public.profiles p
    where p.username operator(extensions.=) p_username::extensions.citext and p.username is not null
  ), 'unavailable')
$$;

-- Hide (or show again) a comment on your own review or list. 42501 for anyone else.
create function public.hide_comment(p_comment_id bigint, p_hidden boolean) returns void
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
  update public.comments c
    set hidden_at = case when coalesce(p_hidden, true) then now() else null end
    where c.id = p_comment_id
      and (
        exists (select 1 from public.logs l where l.id = c.log_id and l.user_id = uid)
        or exists (select 1 from public.lists li where li.id = c.list_id and li.owner_id = uid)
      );
  if not found then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.block_user(text) from public, anon;
revoke execute on function public.unblock_user(text) from public, anon;
revoke execute on function public.mute_user(text) from public, anon;
revoke execute on function public.unmute_user(text) from public, anon;
revoke execute on function public.add_muted_word(text) from public, anon;
revoke execute on function public.remove_muted_word(text) from public, anon;
revoke execute on function public.my_blocks() from public, anon;
revoke execute on function public.my_mutes() from public, anon;
revoke execute on function public.profile_relationship(text) from public;
revoke execute on function public.hide_comment(bigint, boolean) from public, anon;
grant execute on function public.block_user(text) to authenticated;
grant execute on function public.unblock_user(text) to authenticated;
grant execute on function public.mute_user(text) to authenticated;
grant execute on function public.unmute_user(text) to authenticated;
grant execute on function public.add_muted_word(text) to authenticated;
grant execute on function public.remove_muted_word(text) to authenticated;
grant execute on function public.my_blocks() to authenticated;
grant execute on function public.my_mutes() to authenticated;
grant execute on function public.profile_relationship(text) to anon, authenticated;
grant execute on function public.hide_comment(bigint, boolean) to authenticated;

-- ---------------------------------------------------------------- follow_user

-- Same as 20261201000000_follows.sql, plus: a block either way looks like a missing person.
create or replace function public.follow_user(p_username text) returns text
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
  if public.is_blocked_between(uid, v_target) then
    raise exception 'user_not_found';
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

-- ---------------------------------------------------------------- notifications

-- Same as before, plus: nothing is sent to someone who has blocked or muted the actor, or when
-- either has blocked the other.
create or replace function public.create_notification(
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
  if public.is_blocked_between(p_recipient, p_actor)
     or exists (select 1 from public.mutes m where m.muter_id = p_recipient and m.muted_id = p_actor) then
    return false;
  end if;
  insert into public.notifications (recipient_id, actor_id, kind, log_id, list_id, comment_id)
  values (p_recipient, p_actor, p_kind, p_log_id, p_list_id, p_comment_id);
  return true;
end;
$$;

-- ---------------------------------------------------------------- comments

-- Same as 20261204000000_comments_notifications.sql, plus the owner's "who can comment" choice.
-- Visibility (blocks included) is still checked first, so a hidden target stays 42501.
create or replace function public.post_comment(p_log_id bigint, p_list_id bigint, p_body text) returns bigint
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

  if v_owner <> uid
     and exists (select 1 from public.profiles p where p.id = v_owner and p.comment_permission = 'following')
     and not exists (
       select 1 from public.follows f
       where f.follower_id = v_owner and f.followee_id = uid and f.status = 'accepted'
     ) then
    raise exception 'comments_limited';
  end if;

  insert into public.comments (author_id, log_id, list_id, body)
  values (uid, p_log_id, p_list_id, btrim(p_body, E' \t\r\n'))
  returning id into v_id;
  return v_id;
end;
$$;

-- Visible when you can see the review or list and the person who wrote the comment (as before), and:
--  * a hidden comment only to its author and the owner of the review or list;
--  * a comment whose author and the owner have blocked each other only to its author;
--  * never a comment by someone you've muted.
drop policy comments_select_visible on public.comments;
create policy comments_select_visible on public.comments
  for select to anon, authenticated
  using (
    (
      comments.hidden_at is null
      or comments.author_id = (select auth.uid())
      or exists (select 1 from public.logs l where l.id = comments.log_id and l.user_id = (select auth.uid()))
      or exists (select 1 from public.lists li where li.id = comments.list_id and li.owner_id = (select auth.uid()))
    )
    and not public.is_muted_by_me(comments.author_id)
    and (
      (
        not public.comment_block_hidden(comments.id)
        and (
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
        )
      )
      or (comments.author_id = (select auth.uid()) and public.comment_block_hidden(comments.id))
    )
  );

-- ---------------------------------------------------------------- feed (mutes)

-- Same as in 20261210000002_import_apply.sql, plus: people you've muted are left out.
create or replace function public.feed(
  p_before_at timestamptz default null,
  p_before_key text default null,
  p_limit int default 20
)
returns table (
  kind text,
  at timestamptz,
  key text,
  actor_id uuid,
  username text,
  display_name text,
  avatar_url text,
  title_id bigint,
  media_type text,
  tmdb_id int,
  title_name text,
  poster_path text,
  rating numeric,
  review text,
  contains_spoilers boolean,
  log_id bigint,
  list_id bigint,
  list_name text,
  list_count int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with followees as (
    select f.followee_id as id
    from public.follows f
    where f.follower_id = (select auth.uid())
      and f.status = 'accepted'
      and f.followee_id <> (select auth.uid())
      and not public.is_muted_by_me(f.followee_id)
  ),
  items as (
    -- Each branch takes only its newest page-worth past the cursor; the outer query merges them.
    (
      select x.* from (
        select
          case when l.review is null then 'logged' else 'reviewed' end as kind,
          l.created_at as at,
          case when l.review is null then 'logged:' else 'reviewed:' end || l.id as key,
          l.user_id as actor_id, l.title_id, l.rating, l.review, l.contains_spoilers,
          l.id as log_id, null::bigint as list_id, null::text as list_name, null::int as list_count
        from public.logs l
        join followees fo on fo.id = l.user_id
        where l.source = 'app' and l.kind in ('movie', 'show')
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
    union all
    (
      select x.* from (
        select
          'ranked'::text as kind,
          max(tp.created_at) as at,
          'ranked:' || l.id as key,
          l.user_id as actor_id, l.title_id, l.rating, null::text as review, null::boolean as contains_spoilers,
          l.id as log_id, null::bigint as list_id, null::text as list_name, null::int as list_count
        from public.logs l
        join followees fo on fo.id = l.user_id
        join public.top5_picks tp on tp.log_id = l.id
        group by l.id
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
    union all
    (
      select x.* from (
        select
          'listed'::text as kind,
          li.created_at as at,
          'listed:' || li.id as key,
          li.owner_id as actor_id, null::bigint as title_id, null::numeric as rating, null::text as review,
          null::boolean as contains_spoilers, null::bigint as log_id, li.id as list_id, li.name as list_name,
          (select count(*)::int from public.list_entries e where e.list_id = li.id) as list_count
        from public.lists li
        join followees fo on fo.id = li.owner_id
        where li.source = 'app'
      ) x
      where p_before_at is null
         or (x.at, x.key collate "C") < (p_before_at, coalesce(p_before_key, '') collate "C")
      order by x.at desc, x.key collate "C" desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    )
  )
  select
    i.kind, i.at, i.key, i.actor_id,
    pr.username::text, pr.display_name, pr.avatar_url,
    i.title_id, t.media_type, t.tmdb_id, t.name, t.poster_path,
    i.rating, i.review, i.contains_spoilers,
    i.log_id, i.list_id, i.list_name, i.list_count
  from items i
  join public.profiles pr on pr.id = i.actor_id
  left join public.titles t on t.id = i.title_id
  order by i.at desc, i.key collate "C" desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

-- ---------------------------------------------------------------- title_reviews (mutes)

-- Same as in 20261130000000_credit_source.sql, plus: reviews by people you've muted are left out.
create or replace function public.title_reviews(p_title_id bigint, p_limit int default 20, p_offset int default 0)
returns table (
  log_id bigint,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  rating numeric,
  review text,
  contains_spoilers boolean,
  is_rewatch boolean,
  watched_on date,
  source text,
  like_count int,
  liked_by_me boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select q.id, q.user_id, q.username, q.display_name, q.avatar_url, q.rating, q.review,
         q.contains_spoilers, q.is_rewatch, q.watched_on, q.source, q.like_count, q.liked_by_me
  from (
    select
      l.id, l.user_id, p.username::text as username, p.display_name, p.avatar_url, l.rating, l.review,
      l.contains_spoilers, l.is_rewatch, l.watched_on, l.source, l.created_at,
      public.review_like_count(l.id) as like_count,
      exists (
        select 1 from public.review_likes rl
        where rl.log_id = l.id and rl.user_id = (select auth.uid())
      ) as liked_by_me
    from public.logs l
    join public.profiles p on p.id = l.user_id
    where l.title_id = p_title_id
      and l.kind in ('movie', 'show')
      and l.review is not null
      and not public.is_muted_by_me(l.user_id)
  ) q
  order by q.like_count desc, q.created_at desc, q.id desc
  limit least(greatest(coalesce(p_limit, 20), 0), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- ---------------------------------------------------------------- search (blocks)

-- Same as in 20261205000000_feed_search.sql, plus: people who blocked you (or whom you blocked)
-- are left out, and so are their lists.
create or replace function public.search_people_lists(q text, max_results int default 10)
returns table (
  kind text,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  list_id bigint,
  list_name text,
  owner_username text,
  list_count int,
  score real
)
language sql
stable
security invoker
set search_path = ''
set pg_trgm.similarity_threshold = 0.3
set pg_trgm.word_similarity_threshold = 0.5
as $$
  with params as (
    select
      public.immutable_unaccent(lower(trim(coalesce(q, '')))) as needle
  ),
  people as (
    select
      pr.id, pr.username::text as username, pr.display_name, pr.avatar_url,
      public.immutable_unaccent(lower(coalesce(pr.username::text, '') || ' ' || coalesce(pr.display_name, ''))) as search_text
    from public.profiles pr
    where pr.username is not null
      and not public.person_unavailable(pr.id)
  ),
  hits as (
    select
      'person'::text as kind, pe.id as user_id, pe.username, pe.display_name, pe.avatar_url,
      null::bigint as list_id, null::text as list_name, null::text as owner_username, null::int as list_count,
      greatest(
        extensions.similarity(pe.search_text, p.needle),
        extensions.word_similarity(p.needle, pe.search_text)
      )::real as score
    from people pe, params p
    where char_length(p.needle) >= 2
      and (
        pe.search_text operator(extensions.%) p.needle
        or p.needle operator(extensions.<%) pe.search_text
        or pe.search_text ilike '%' || replace(replace(replace(p.needle, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      )
    union all
    select
      'list'::text, li.owner_id, null::text, null::text, null::text,
      li.id, li.name, o.username::text,
      (select count(*)::int from public.list_entries e where e.list_id = li.id),
      greatest(
        extensions.similarity(li.search_text, p.needle),
        extensions.word_similarity(p.needle, li.search_text)
      )::real
    from public.lists li
    join public.profiles o on o.id = li.owner_id
    cross join params p
    where char_length(p.needle) >= 2
      and o.username is not null
      and not public.person_unavailable(li.owner_id)
      and (
        li.search_text operator(extensions.%) p.needle
        or p.needle operator(extensions.<%) li.search_text
        or li.search_text ilike '%' || replace(replace(replace(p.needle, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      )
  )
  select h.kind, h.user_id, h.username, h.display_name, h.avatar_url,
         h.list_id, h.list_name, h.owner_username, h.list_count, h.score
  from hits h
  order by h.score desc, coalesce(h.username, h.list_name), h.list_id
  limit least(greatest(coalesce(max_results, 10), 0), 50)
$$;
