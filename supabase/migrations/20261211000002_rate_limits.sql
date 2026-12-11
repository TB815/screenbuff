-- Anti-spam: daily limits (comments 100, follows 200, lists 20) and the new-account rules (10
-- comments a day, no links). Reports are already capped in 20261211000001_moderation.sql.

create index comments_author_created_idx on public.comments (author_id, created_at);
create index follows_follower_created_idx on public.follows (follower_id, created_at);
-- lists (owner_id, created_at desc) already exists as lists_owner_created_idx (20261205000000).

-- True for http://, https://, www., or a word ending in a common link ending (site.com, bit.ly/x).
-- "Mr. Robot", "Se7en" and "9.5/10" are not links.
create function public.contains_link(p_text text) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_text ~* '(https?://|\mwww\.)'
    or p_text ~* '[[:alnum:]-]\.(com|net|org|io|co|app|xyz|ly|gg|tv|me|link|club|shop)\M',
    false);
$$;

-- A profile under 3 days old, or with fewer than 3 logs. Internal.
create function public.is_new_account(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.created_at > now() - interval '3 days' from public.profiles p where p.id = p_user),
    true)
    or (select count(*) from public.logs l where l.user_id = p_user) < 3;
$$;

revoke execute on function public.contains_link(text) from public, anon, authenticated;
revoke execute on function public.is_new_account(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- review text

-- Same as 20261211000001_moderation.sql, plus: new accounts can't put links in review text, except
-- inside apply_import_item (below), which sets a transaction-local flag.
create or replace function public.logs_moderation_rules() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.review is not null
     and (tg_op = 'INSERT' or new.review is distinct from old.review)
     and not public.is_staff()
     and public.account_standing(new.user_id) = 'limited' then
    raise exception 'account_limited';
  end if;
  if new.review is not null
     and (tg_op = 'INSERT' or new.review is distinct from old.review)
     and not public.is_staff()
     and coalesce(pg_catalog.current_setting('screenbuff.importing', true), '') <> 'on'
     and public.contains_link(new.review)
     and public.is_new_account(new.user_id) then
    raise exception 'links_not_allowed_yet';
  end if;
  if tg_op = 'UPDATE' and old.review is null and new.review is not null and not public.is_staff() then
    delete from public.log_review_removals rr where rr.log_id = new.id;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- bio

-- Same as 20261211000001_moderation.sql, plus: new accounts can't put a link in their bio.
create or replace function public.profiles_moderation_rules() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.display_name is distinct from old.display_name or new.bio is distinct from old.bio)
     and not public.is_staff()
     and public.account_standing(new.id) = 'limited' then
    raise exception 'account_limited';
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

-- Same as 20261211000001_moderation.sql, plus: 20 new lists a day, and no links in the
-- description for new accounts.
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
  if public.account_standing(uid) = 'limited' then
    raise exception 'account_limited';
  end if;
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

-- Same as 20261211000001_moderation.sql, plus: no links in the description for new accounts.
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
  if public.account_standing((select auth.uid())) = 'limited' then
    raise exception 'account_limited';
  end if;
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

-- Same as 20261211000000_blocks_mutes.sql, plus: 200 follows a day.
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

-- Same as 20261211000001_moderation.sql, plus: 100 comments a day (10 for new accounts), and no
-- links in comments from new accounts.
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
  if public.account_standing(uid) = 'limited' then
    raise exception 'account_limited';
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

-- ---------------------------------------------------------------- imports

-- An import carries over reviews the person already wrote elsewhere, so it skips the new-account
-- link rule. Only the import path sets the flag: apply_import_item is service-role only, the flag
-- lasts for the one transaction, and the API exposes no way to run set_config. logs.source can't
-- be used for this (a client can set it). The daily limits don't apply to imports (they live in
-- post_comment, follow_user and the list functions; imports insert rows directly), but
-- account_limited is still checked by the log trigger above.
alter function public.apply_import_item(bigint, bigint) rename to apply_import_item_inner;
revoke execute on function public.apply_import_item_inner(bigint, bigint) from public, anon, authenticated, service_role;

create function public.apply_import_item(p_item bigint, p_title bigint) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result text;
begin
  perform pg_catalog.set_config('screenbuff.importing', 'on', true);
  v_result := public.apply_import_item_inner(p_item, p_title);
  perform pg_catalog.set_config('screenbuff.importing', 'off', true);
  return v_result;
end;
$$;

revoke execute on function public.apply_import_item(bigint, bigint) from public, anon, authenticated;
grant execute on function public.apply_import_item(bigint, bigint) to service_role;
