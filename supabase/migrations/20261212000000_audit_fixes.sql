-- Fixes from the December 2026 code and security audit:
--  1. A suspended (or banned) person can't post, follow, report or notify anyone, even with a
--     sign-in that is still valid. Before, only 'limited' was checked, and a ban only stops new
--     sign-ins, so a token issued before the ban kept working for up to an hour.
--  2. contains_link no longer mistakes a missing space after a full stop ("Loved it.Me and my
--     wife") for a link.
--  3. A review a moderator removed can't be written back on the same log (it used to "start
--     fresh"). Undo (staff) still puts it back. An import quietly leaves it out.
-- (Profile pictures were already locked in 20261211000000_blocks_mutes.sql.)

-- ---------------------------------------------------------------- helper

-- Raises account_suspended or account_limited for someone who may not post right now. Internal.
create function public.assert_can_post(p_user uuid) returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_standing text := public.account_standing(p_user);
begin
  if v_standing = 'suspended' then
    raise exception 'account_suspended';
  elsif v_standing = 'limited' then
    raise exception 'account_limited';
  end if;
end;
$$;

revoke execute on function public.assert_can_post(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- links

-- Same as 20261211000002_rate_limits.sql, except a link ending must be all lower case or all upper
-- case: "site.com" and "SITE.COM" are links, "it.Me" and "film.Co-star" are not.
create or replace function public.contains_link(p_text text) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_text ~* '(https?://|\mwww\.)'
    or p_text ~ '[[:alnum:]-]\.(com|net|org|io|co|app|xyz|ly|gg|tv|me|link|club|shop)\M'
    or p_text ~ '[[:alnum:]-]\.(COM|NET|ORG|IO|CO|APP|XYZ|LY|GG|TV|ME|LINK|CLUB|SHOP)\M',
    false);
$$;

-- ---------------------------------------------------------------- review text

-- Same as 20261211000002_rate_limits.sql, plus: suspended accounts are stopped too, and review text
-- can't come back on a log whose review a moderator removed.
create or replace function public.logs_moderation_rules() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_importing boolean := coalesce(pg_catalog.current_setting('screenbuff.importing', true), '') = 'on';
begin
  if tg_op = 'UPDATE' and old.review is null and new.review is not null and not public.is_staff()
     and exists (select 1 from public.log_review_removals rr where rr.log_id = new.id) then
    if v_importing then
      new.review := null;
    else
      raise exception 'review_removed';
    end if;
  end if;
  if new.review is not null
     and (tg_op = 'INSERT' or new.review is distinct from old.review)
     and not public.is_staff() then
    perform public.assert_can_post(new.user_id);
  end if;
  if new.review is not null
     and (tg_op = 'INSERT' or new.review is distinct from old.review)
     and not public.is_staff()
     and not v_importing
     and public.contains_link(new.review)
     and public.is_new_account(new.user_id) then
    raise exception 'links_not_allowed_yet';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- profile

-- Same as 20261211000002_rate_limits.sql, plus: suspended accounts are stopped too.
create or replace function public.profiles_moderation_rules() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.display_name is distinct from old.display_name or new.bio is distinct from old.bio)
     and not public.is_staff() then
    perform public.assert_can_post(new.id);
  end if;
  if new.bio is distinct from old.bio
     and not public.is_staff()
     and public.contains_link(new.bio)
     and public.is_new_account(new.id) then
    raise exception 'links_not_allowed_yet';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- lists

-- Same as 20261211000002_rate_limits.sql, plus: suspended accounts are stopped too.
create or replace function public.create_list(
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
  perform public.assert_can_post(uid);
  if public.contains_link(p_description) and public.is_new_account(uid) then
    raise exception 'links_not_allowed_yet';
  end if;
  if (select count(*) from public.lists li
      where li.owner_id = uid and li.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'daily_limit_reached';
  end if;
  insert into public.lists (owner_id, name, description, is_ranked, is_collaborative)
  values (uid, btrim(p_name), nullif(btrim(p_description), ''),
          coalesce(p_ranked, false), coalesce(p_collaborative, false))
  returning id into v_id;
  return v_id;
end;
$$;

-- Same as 20261211000002_rate_limits.sql, plus: suspended accounts are stopped too.
create or replace function public.update_list(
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
  perform public.assert_can_post((select auth.uid()));
  if public.contains_link(p_description) and public.is_new_account((select auth.uid())) then
    raise exception 'links_not_allowed_yet';
  end if;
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

-- ---------------------------------------------------------------- follows

-- Same as 20261211000002_rate_limits.sql, plus: a suspended account can't follow anyone. (A
-- limited one still can: limits cover writing, not following.)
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
  if public.account_standing(uid) = 'suspended' then
    raise exception 'account_suspended';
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
  if (select count(*) from public.follows f
      where f.follower_id = uid and f.created_at > now() - interval '24 hours') >= 200 then
    raise exception 'daily_limit_reached';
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

-- ---------------------------------------------------------------- comments

-- Same as 20261211000002_rate_limits.sql, plus: suspended accounts are stopped too.
create or replace function public.post_comment(p_log_id bigint, p_list_id bigint, p_body text) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_owner uuid;
  v_review text;
  v_removed timestamptz;
  v_id bigint;
  v_new boolean;
  v_limit int;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  perform public.assert_can_post(uid);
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
    select li.owner_id, li.removed_at into v_owner, v_removed from public.lists li where li.id = p_list_id;
    if v_owner is null or not public.can_see_user(v_owner)
       or (v_removed is not null and v_owner <> uid) then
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

  v_new := public.is_new_account(uid);
  v_limit := 100;
  if v_new then
    v_limit := 10;
  end if;
  if v_new and public.contains_link(p_body) then
    raise exception 'links_not_allowed_yet';
  end if;
  if (select count(*) from public.comments c
      where c.author_id = uid and c.created_at > now() - interval '24 hours')
     >= v_limit then
    raise exception 'daily_limit_reached';
  end if;

  insert into public.comments (author_id, log_id, list_id, body)
  values (uid, p_log_id, p_list_id, btrim(p_body, E' \t\r\n'))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- notifications

-- Same as 20261211000000_blocks_mutes.sql, plus: a suspended person's likes, follows, comments and
-- invites notify nobody.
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
  if public.account_standing(p_actor) = 'suspended' then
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

-- ---------------------------------------------------------------- reports

-- Same as 20261211000001_moderation.sql, plus: a suspended account can't send reports. (A limited
-- one still can.)
create or replace function public.report_content(p_kind text, p_id text, p_reason text, p_note text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\r\n'), '');
  v_num bigint;
  v_owner uuid;
  v_log bigint;
  v_comment bigint;
  v_list bigint;
  v_snapshot jsonb;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if public.account_standing(uid) = 'suspended' then
    raise exception 'account_suspended';
  end if;
  if p_reason is null or p_reason not in ('spoiler', 'harassment', 'spam', 'sexual', 'self_harm', 'illegal', 'other') then
    raise exception 'invalid_reason';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'note_too_long';
  end if;

  if p_kind in ('review', 'comment', 'list') then
    if p_id is null or p_id !~ '^[0-9]{1,18}$' then
      raise exception 'insufficient_privilege' using errcode = '42501';
    end if;
    v_num := p_id::bigint;
  end if;

  if p_kind = 'review' then
    select l.user_id, l.id,
           jsonb_build_object('id', l.id::text, 'review', l.review, 'rating', l.rating,
                              'contains_spoilers', l.contains_spoilers, 'title_id', l.title_id, 'title_name', t.name)
      into v_owner, v_log, v_snapshot
    from public.logs l
    join public.titles t on t.id = l.title_id
    where l.id = v_num and l.review is not null and public.can_see_user(l.user_id);
  elsif p_kind = 'comment' then
    select c.author_id, c.id,
           jsonb_build_object('id', c.id::text, 'body', c.body, 'log_id', c.log_id, 'list_id', c.list_id)
      into v_owner, v_comment, v_snapshot
    from public.comments c
    where c.id = v_num and c.removed_at is null and public.comment_visible_to_me(c.id);
  elsif p_kind = 'list' then
    select li.owner_id, li.id,
           jsonb_build_object('id', li.id::text, 'name', li.name, 'description', li.description)
      into v_owner, v_list, v_snapshot
    from public.lists li
    where li.id = v_num and li.removed_at is null and public.can_see_user(li.owner_id);
  elsif p_kind = 'profile' then
    select p.id,
           jsonb_build_object('id', p.id::text, 'username', p.username::text,
                              'display_name', p.display_name, 'bio', p.bio)
      into v_owner, v_snapshot
    from public.profiles p
    where p.username operator(extensions.=) p_id::extensions.citext
      and p.username is not null
      and not public.person_unavailable(p.id);
  end if;

  if v_owner is null then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_owner = uid then
    raise exception 'cannot_report_own';
  end if;

  -- One reporter's reports run one at a time, so the daily cap can't be raced.
  perform pg_advisory_xact_lock(hashtextextended('report_content:' || uid::text, 0));

  if exists (
    select 1 from public.reports r
    where r.reporter_id = uid and r.status = 'open' and r.target_kind = p_kind
      and r.snapshot ->> 'id' = v_snapshot ->> 'id' and r.target_user_id = v_owner
  ) then
    return;
  end if;
  if (select count(*) from public.reports r
      where r.reporter_id = uid and r.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'report_limit_reached';
  end if;

  insert into public.reports (reporter_id, target_kind, log_id, comment_id, list_id, target_user_id, reason, note, snapshot)
  values (uid, p_kind, v_log, v_comment, v_list, v_owner, p_reason, v_note, v_snapshot)
  on conflict do nothing;
end;
$$;
