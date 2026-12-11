-- Safety tools, part 2: reports, staff, the moderation queue, actions, strikes and notices.
--  * Suspensions go inside can_user_see_user(), the one privacy rule (and person_unavailable(), so
--    a suspension looks exactly like a block).
--  * Removals are content filters: a removed comment or list is seen only by its author; a removed
--    review loses its text (moved into the action's snapshot), so no query can leak it.
--  * Only staff moderate. staff, reports and moderation_actions have no policies at all, so nobody
--    else reads a row of them, reporters included. Every mod_* function checks is_staff() first.

-- ---------------------------------------------------------------- tables

-- Tyler's account is made staff with one SQL line (docs/runbook.md). No screen can do it.
create table public.staff (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid null references public.profiles (id) on delete set null,
  target_kind text not null constraint reports_target_kind check (target_kind in ('review', 'comment', 'list', 'profile')),
  log_id bigint null references public.logs (id) on delete set null,
  comment_id bigint null references public.comments (id) on delete set null,
  list_id bigint null references public.lists (id) on delete set null,
  target_user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null constraint reports_reason check (
    reason in ('spoiler', 'harassment', 'spam', 'sexual', 'self_harm', 'illegal', 'other')
  ),
  note text null constraint reports_note_length check (char_length(note) <= 500),
  -- The content as it was when reported. snapshot->>'id' is the target's id (the user id for a
  -- profile) and stays put when the content is deleted, so a case keeps its key.
  snapshot jsonb not null,
  status text not null default 'open' constraint reports_status check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz null
);

-- One open report per person per thing. Keyed on the snapshot's id rather than the foreign keys,
-- which turn null when the content is deleted (that would make two old reports collide).
create unique index reports_one_open_per_reporter on public.reports
  (reporter_id, target_kind, (snapshot ->> 'id'), target_user_id)
  where status = 'open';
create index reports_open_idx on public.reports (target_kind, (snapshot ->> 'id')) where status = 'open';
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index reports_target_user_idx on public.reports (target_user_id);
create index reports_log_idx on public.reports (log_id) where log_id is not null;
create index reports_comment_idx on public.reports (comment_id) where comment_id is not null;
create index reports_list_idx on public.reports (list_id) where list_id is not null;

create table public.moderation_actions (
  id bigint generated always as identity primary key,
  staff_id uuid null references public.profiles (id) on delete set null,
  target_user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null constraint moderation_actions_action check (
    action in ('dismiss', 'remove', 'warn', 'limit', 'suspend', 'ban', 'undo')
  ),
  target_kind text null,
  log_id bigint null,
  comment_id bigint null,
  list_id bigint null,
  snapshot jsonb null,
  reason text null,
  ends_at timestamptz null,
  undone_at timestamptz null,
  created_at timestamptz not null default now()
);
create index moderation_actions_target_idx on public.moderation_actions (target_user_id, created_at desc);
create index moderation_actions_created_idx on public.moderation_actions (created_at desc);
create index moderation_actions_staff_idx on public.moderation_actions (staff_id);

create table public.account_notices (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now(),
  seen_at timestamptz null
);
create index account_notices_user_idx on public.account_notices (user_id, created_at desc);

alter table public.comments add column removed_at timestamptz null;
alter table public.lists add column removed_at timestamptz null;

-- Limits and suspensions live in their own table, not on profiles (which everyone can read): a
-- readable suspension date would tell a blocked person "they aren't suspended, so they blocked
-- me", and would show everyone's moderation history. 'infinity' in suspended_until is a ban.
-- No grants: read only through account_standing() and my_standing().
create table public.account_standings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  limited_until timestamptz null,
  suspended_until timestamptz null
);

-- "A moderator removed this review's text", kept apart from logs for the same reason: logs are
-- readable, and the marker must not be. No grants.
create table public.log_review_removals (
  log_id bigint primary key references public.logs (id) on delete cascade,
  removed_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- RLS + privileges

alter table public.staff enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.account_notices enable row level security;
alter table public.account_standings enable row level security;
alter table public.log_review_removals enable row level security;

-- No policies on staff, reports or moderation_actions: a select reads as empty for everyone but
-- the functions below. account_standings and log_review_removals have no policies and no grants.
create policy account_notices_select_own on public.account_notices
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.staff, public.reports, public.moderation_actions, public.account_notices from anon, authenticated;
grant select on public.staff, public.reports, public.moderation_actions to authenticated;
grant select on public.account_notices to authenticated;
revoke all on public.account_standings, public.log_review_removals from anon, authenticated;

-- ---------------------------------------------------------------- helpers

create function public.is_staff() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()))
$$;

revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- 'ok' | 'limited' | 'suspended' (a ban is a suspension that ends at 'infinity'). Internal only.
create function public.account_standing(p_user uuid) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when s.suspended_until > now() then 'suspended'
      when s.limited_until > now() then 'limited'
      else 'ok'
    end
    from public.account_standings s
    where s.user_id = p_user
  ), 'ok')
$$;

revoke execute on function public.account_standing(uuid) from public, anon, authenticated;

-- The caller's own standing, for the app (e.g. "limited until ..."). Never anyone else's.
create function public.my_standing()
returns table (standing text, limited_until timestamptz, suspended_until timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select public.account_standing((select auth.uid())),
         case when s.limited_until > now() then s.limited_until end,
         case when s.suspended_until > now() then s.suspended_until end
  from (select 1) one
  left join public.account_standings s on s.user_id = (select auth.uid())
  where (select auth.uid()) is not null
$$;

revoke execute on function public.my_standing() from public, anon;
grant execute on function public.my_standing() to authenticated;

-- Queue weights (decision 7).
create function public.report_reason_weight(p_reason text) returns int
language sql
immutable
set search_path = ''
as $$
  select case p_reason
    when 'illegal' then 100
    when 'self_harm' then 90
    when 'sexual' then 60
    when 'harassment' then 60
    when 'spam' then 30
    when 'spoiler' then 20
    else 10
  end
$$;

-- The reason as it reads in a notice: "...the community guidelines (harassment)."
create function public.mod_reason_label(p_reason text) returns text
language sql
immutable
set search_path = ''
as $$
  select case p_reason
    when 'spoiler' then 'spoilers without a warning'
    when 'harassment' then 'harassment'
    when 'spam' then 'spam'
    when 'sexual' then 'sexual or graphic content'
    when 'self_harm' then 'self-harm'
    when 'illegal' then 'illegal content'
    when 'other' then 'other'
    else coalesce(nullif(btrim(p_reason), ''), 'other')
  end
$$;

-- A date as it reads in a notice ("December 17, 2026"), in US Eastern time.
create function public.mod_date(p_at timestamptz) returns text
language sql
stable
set search_path = ''
as $$
  select to_char(p_at at time zone 'America/New_York', 'FMMonth FMDD, YYYY')
$$;

revoke execute on function public.report_reason_weight(text) from public, anon, authenticated;
revoke execute on function public.mod_reason_label(text) from public, anon, authenticated;
revoke execute on function public.mod_date(timestamptz) from public, anon, authenticated;

-- Keeps sign-in (auth.users.banned_until) in step with account_standings.suspended_until. A ban
-- is stored in auth as year 9999 rather than 'infinity', which Supabase Auth may not read back.
-- Internal only.
create function public.mod_sync_sign_in(p_user uuid) returns void
language sql
security definer
set search_path = ''
as $$
  update auth.users u
    set banned_until = (
      select case
        when s.suspended_until = 'infinity'::timestamptz then '9999-12-31 23:59:59+00'::timestamptz
        when s.suspended_until > now() then s.suspended_until
      end
      from public.account_standings s
      where s.user_id = p_user
    )
  where u.id = p_user
$$;

revoke execute on function public.mod_sync_sign_in(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- the privacy rule: suspensions

-- Same as 20261211000000_blocks_mutes.sql, plus: nobody but the owner sees a suspended (or
-- banned) person. It ends by itself when suspended_until passes.
create or replace function public.can_user_see_user(p_viewer uuid, p_owner uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.id = p_viewer
           or (
             not exists (
               select 1 from public.account_standings s
               where s.user_id = p.id and s.suspended_until > now()
             )
             and not public.is_blocked_between(p_viewer, p.id)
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

-- Same as before, plus: a suspended person isn't there either, so a block and a suspension look
-- the same.
create or replace function public.person_unavailable(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles p where p.id = p_user)
      or public.is_blocked_between((select auth.uid()), p_user)
      or (
        p_user is distinct from (select auth.uid())
        and public.account_standing(p_user) = 'suspended'
      )
$$;

-- Same as before, but "unavailable" now also covers a suspended person (via person_unavailable).
create or replace function public.profile_relationship(p_username text) returns text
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
      when public.person_unavailable(p.id) then 'unavailable'
      else 'ok'
    end
    from public.profiles p
    where p.username operator(extensions.=) p_username::extensions.citext and p.username is not null
  ), 'unavailable')
$$;

-- ---------------------------------------------------------------- removals: comments

-- Same as 20261211000000_blocks_mutes.sql, plus removals:
--  * a removed comment only to its author;
--  * a comment on a removed list (or a review whose text was removed) only to that list's or
--    review's owner, like the list itself;
--  * a suspended author's comment to nobody but them (the owner no longer sees it either).
create or replace function public.comment_visible_to_me(p_comment_id bigint) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select
      (c.removed_at is null or c.author_id = (select auth.uid()))
      and (not x.target_removed or x.owner_id = (select auth.uid()))
      and (c.hidden_at is null or c.author_id = (select auth.uid()) or x.owner_id = (select auth.uid()))
      and not exists (
        select 1 from public.mutes m
        where m.muter_id = (select auth.uid()) and m.muted_id = c.author_id
      )
      and (
        case when public.is_blocked_between(c.author_id, x.owner_id)
          then c.author_id = (select auth.uid())
          else public.can_user_see_user((select auth.uid()), x.owner_id)
               and (
                 public.can_user_see_user((select auth.uid()), c.author_id)
                 or (x.owner_id = (select auth.uid()) and public.account_standing(c.author_id) <> 'suspended')
               )
        end
      )
    from public.comments c
    cross join lateral (
      select
        coalesce(
          (select l.user_id from public.logs l where l.id = c.log_id),
          (select li.owner_id from public.lists li where li.id = c.list_id)
        ) as owner_id,
        case when c.log_id is not null
          then exists (select 1 from public.log_review_removals rr where rr.log_id = c.log_id)
          else coalesce((select li.removed_at is not null from public.lists li where li.id = c.list_id), false)
        end as target_removed
    ) x
    where c.id = p_comment_id
  ), false)
$$;

-- ---------------------------------------------------------------- removals: lists

-- A removed list is seen only by its owner. list_entries, list_likes, list_collaborators, feed and
-- search read lists through this policy, so they follow it.
alter policy lists_select_visible on public.lists
  using (
    public.can_see_user(owner_id)
    and (removed_at is null or owner_id = (select auth.uid()))
  );

-- Same as 20261206000000_list_privacy.sql, plus: nothing for a removed list unless it's yours.
create or replace function public.list_entry_adders(p_list_id bigint)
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
    and (l.removed_at is null or l.owner_id = (select auth.uid()))
    and (l.owner_id = (select auth.uid()) or public.can_see_user(e.added_by))
$$;

-- Same as 20261204000000_comments_notifications.sql, plus: a removed list counts as hidden.
create or replace function public.list_like_count(p_list_id bigint) returns int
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
      where li.id = p_list_id
        and public.can_see_user(li.owner_id)
        and (li.removed_at is null or li.owner_id = (select auth.uid()))
    )
$$;

create or replace function public.list_likes_before_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_removed timestamptz;
begin
  select li.owner_id, li.removed_at into v_owner, v_removed
  from public.lists li
  where li.id = new.list_id;
  if v_owner is null or not public.can_see_user(v_owner)
     or (v_removed is not null and v_owner is distinct from (select auth.uid())) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_owner = new.user_id then
    raise exception 'cannot_like_own_list';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- limited accounts

-- A limited account can't write review text. Staff (undoing a removal) are exempt. Writing a new
-- review after one was removed starts fresh.
create function public.logs_moderation_rules() returns trigger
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
  if tg_op = 'UPDATE' and old.review is null and new.review is not null and not public.is_staff() then
    delete from public.log_review_removals rr where rr.log_id = new.id;
  end if;
  return new;
end;
$$;

revoke execute on function public.logs_moderation_rules() from public, anon, authenticated;

-- Runs after logs_before_write (names sort), so blank reviews are already null.
create trigger logs_moderation_rules
  before insert or update on public.logs
  for each row execute function public.logs_moderation_rules();

-- A limited account can't change its display name or bio.
create function public.profiles_moderation_rules() returns trigger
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
  return new;
end;
$$;

revoke execute on function public.profiles_moderation_rules() from public, anon, authenticated;

create trigger profiles_moderation_rules
  before update on public.profiles
  for each row execute function public.profiles_moderation_rules();

-- Same as 20261203000000_lists.sql, plus: account_limited.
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
  insert into public.lists (owner_id, name, description, is_ranked, is_collaborative)
  values (uid, btrim(p_name), nullif(btrim(p_description), ''),
          coalesce(p_ranked, false), coalesce(p_collaborative, false))
  returning id into v_id;
  return v_id;
end;
$$;

-- Same as 20261203000000_lists.sql, plus: account_limited.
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

-- Same as 20261211000000_blocks_mutes.sql, plus: account_limited, and a removed list is hidden
-- (a review whose text was removed is already not_a_review).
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

  insert into public.comments (author_id, log_id, list_id, body)
  values (uid, p_log_id, p_list_id, btrim(p_body, E' \t\r\n'))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- reporting

-- Report a review, comment or list (p_id is its id as text) or a profile (p_id is the username).
-- 42501 for anything the caller can't see (missing and hidden look the same). Reporting the same
-- open thing again quietly does nothing; more than 20 reports in 24 hours is refused.
create function public.report_content(p_kind text, p_id text, p_reason text, p_note text) returns void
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

revoke execute on function public.report_content(text, text, text, text) from public, anon;
grant execute on function public.report_content(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- notices

-- Your notices from the last 30 days, unseen first.
create function public.my_notices() returns setof public.account_notices
language sql
stable
security definer
set search_path = ''
as $$
  select n.*
  from public.account_notices n
  where n.user_id = (select auth.uid())
    and n.created_at > now() - interval '30 days'
  order by (n.seen_at is null) desc, n.created_at desc, n.id desc
$$;

create function public.mark_notices_seen() returns void
language sql
security definer
set search_path = ''
as $$
  update public.account_notices n
    set seen_at = now()
    where n.user_id = (select auth.uid()) and n.seen_at is null
$$;

revoke execute on function public.my_notices() from public, anon;
revoke execute on function public.mark_notices_seen() from public, anon;
grant execute on function public.my_notices() to authenticated;
grant execute on function public.mark_notices_seen() to authenticated;

-- ---------------------------------------------------------------- staff: the queue

-- A case is every open report on one thing, keyed '<kind>:<id>' ('profile:<user id>').
-- Score (decision 7): the weightiest reason plus 5 for each extra reporter. Older cases first on a tie.
create function public.mod_queue()
returns table (
  case_key text,
  target_kind text,
  target_user_id uuid,
  username text,
  score int,
  report_count int,
  top_reason text,
  preview text,
  oldest_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
  with cases as (
    select
      r.target_kind || ':' || (r.snapshot ->> 'id') as k,
      min(r.target_kind) as kind,
      (array_agg(r.target_user_id))[1] as owner,
      count(*)::int as n,
      max(public.report_reason_weight(r.reason)) as top_weight,
      (array_agg(r.reason order by public.report_reason_weight(r.reason) desc, r.created_at))[1] as top,
      (array_agg(r.snapshot order by r.created_at, r.id))[1] as snap,
      min(r.created_at) as oldest
    from public.reports r
    where r.status = 'open'
    group by 1
  )
  select
    c.k, c.kind, c.owner, p.username::text,
    (c.top_weight + 5 * (c.n - 1))::int, c.n, c.top,
    left(coalesce(
      c.snap ->> 'review', c.snap ->> 'body', c.snap ->> 'name',
      nullif(concat_ws(' · ', c.snap ->> 'display_name', c.snap ->> 'bio'), ''),
      c.snap ->> 'username'
    ), 200),
    c.oldest
  from cases c
  left join public.profiles p on p.id = c.owner
  order by (c.top_weight + 5 * (c.n - 1)) desc, c.oldest asc, c.k;
end;
$$;

create function public.mod_open_count() returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return (
    select count(distinct r.target_kind || ':' || (r.snapshot ->> 'id'))::int
    from public.reports r
    where r.status = 'open'
  );
end;
$$;

-- Everything staff need to decide one case. suggested_action is the next step on the strike
-- ladder (decision 8), counting warn/limit/suspend/ban actions from the last 12 months not undone.
create function public.mod_case(p_case_key text) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text := split_part(coalesce(p_case_key, ''), ':', 1);
  v_key text := substr(coalesce(p_case_key, ''), char_length(split_part(coalesce(p_case_key, ''), ':', 1)) + 2);
  v_num bigint;
  v_user uuid;
  v_strikes int;
  v_current jsonb;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  select r.target_user_id into v_user
  from public.reports r
  where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
  order by r.created_at
  limit 1;
  if v_user is null then
    raise exception 'case_not_found';
  end if;
  if v_kind <> 'profile' and v_key ~ '^[0-9]{1,18}$' then
    v_num := v_key::bigint;
  end if;

  v_current := case v_kind
    when 'review' then (
      select jsonb_build_object('review', l.review, 'rating', l.rating, 'contains_spoilers', l.contains_spoilers,
                                'title_name', t.name,
                                'removed', exists (select 1 from public.log_review_removals rr where rr.log_id = l.id))
      from public.logs l join public.titles t on t.id = l.title_id where l.id = v_num)
    when 'comment' then (
      select jsonb_build_object('body', c.body, 'log_id', c.log_id, 'list_id', c.list_id, 'removed', c.removed_at is not null)
      from public.comments c where c.id = v_num)
    when 'list' then (
      select jsonb_build_object('name', li.name, 'description', li.description, 'removed', li.removed_at is not null)
      from public.lists li where li.id = v_num)
    when 'profile' then (
      select jsonb_build_object('username', p.username::text, 'display_name', p.display_name, 'bio', p.bio)
      from public.profiles p where p.id = v_user)
  end;

  select count(*)::int into v_strikes
  from public.moderation_actions m
  where m.target_user_id = v_user
    and m.action in ('warn', 'limit', 'suspend', 'ban')
    and m.undone_at is null
    and m.created_at > now() - interval '12 months';

  return jsonb_build_object(
    'target', jsonb_build_object('case_key', p_case_key, 'kind', v_kind, 'id', v_key),
    'current_content', v_current,
    'snapshot', (
      select r.snapshot from public.reports r
      where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
      order by r.created_at, r.id
      limit 1
    ),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
        'reason', r.reason, 'note', r.note, 'reporter_username', rp.username::text, 'created_at', r.created_at
      ) order by r.created_at, r.id)
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
    ), '[]'::jsonb),
    'author', (
      select jsonb_build_object(
        'username', p.username::text,
        'joined_at', p.created_at,
        'strikes_12mo', v_strikes,
        'standing', public.account_standing(p.id),
        'open_cases', (
          select count(distinct r.target_kind || ':' || (r.snapshot ->> 'id'))::int
          from public.reports r
          where r.status = 'open' and r.target_user_id = p.id
            and r.target_kind || ':' || (r.snapshot ->> 'id') <> p_case_key
        )
      )
      from public.profiles p where p.id = v_user
    ),
    'suggested_action', case
      when v_strikes = 0 then 'warn'
      when v_strikes = 1 then 'limit'
      when v_strikes = 2 then 'suspend'
      else 'ban'
    end
  );
end;
$$;

-- ---------------------------------------------------------------- staff: acting on a case

-- Optionally removes the thing, optionally adds a strike (warn, limit 7 days, suspend 14 days or
-- ban), resolves every open report in the case and writes one notice. Doing nothing is a dismiss.
-- One moderation_actions row per step; returns the first one's id.
create function public.mod_act(p_case_key text, p_remove boolean, p_strike text, p_reason text) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_kind text := split_part(coalesce(p_case_key, ''), ':', 1);
  v_key text := substr(coalesce(p_case_key, ''), char_length(split_part(coalesce(p_case_key, ''), ':', 1)) + 2);
  v_num bigint;
  v_user uuid;
  v_first bigint;
  v_id bigint;
  v_snap jsonb;
  v_what text;
  v_until timestamptz;
  v_parts text[] := '{}';
  v_reserved int := 0;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if p_strike is not null and p_strike not in ('warn', 'limit', 'suspend', 'ban') then
    raise exception 'invalid_action';
  end if;

  -- Lock the case's open reports, so two staff can't act on it at once.
  perform 1 from public.reports r
  where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
  for update;
  select r.target_user_id into v_user
  from public.reports r
  where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
  order by r.created_at
  limit 1;
  if v_user is null then
    raise exception 'case_not_found';
  end if;
  if v_kind <> 'profile' and v_key ~ '^[0-9]{1,18}$' then
    v_num := v_key::bigint;
  end if;

  -- Remove. Nothing happens if the thing is already gone (deleted, or removed before).
  if coalesce(p_remove, false) then
    if v_kind = 'review' then
      select jsonb_build_object('review', l.review, 'contains_spoilers', l.contains_spoilers), 'review of ' || t.name
        into v_snap, v_what
      from public.logs l join public.titles t on t.id = l.title_id
      where l.id = v_num and l.review is not null
      for update of l;
      if v_snap is not null then
        update public.logs set review = null where id = v_num;
        insert into public.log_review_removals (log_id) values (v_num)
        on conflict (log_id) do update set removed_at = now();
      end if;
    elsif v_kind = 'comment' then
      select jsonb_build_object('body', c.body), 'comment' into v_snap, v_what
      from public.comments c where c.id = v_num and c.removed_at is null
      for update;
      if v_snap is not null then
        update public.comments set removed_at = now() where id = v_num;
      end if;
    elsif v_kind = 'list' then
      select jsonb_build_object('name', li.name, 'description', li.description), format('list "%s"', li.name)
        into v_snap, v_what
      from public.lists li where li.id = v_num and li.removed_at is null
      for update;
      if v_snap is not null then
        update public.lists set removed_at = now() where id = v_num;
      end if;
    elsif v_kind = 'profile' then
      select jsonb_build_object('username', p.username::text, 'display_name', p.display_name, 'bio', p.bio),
             'profile name and bio'
        into v_snap, v_what
      from public.profiles p
      where p.id = v_user and (p.username is not null or p.display_name is not null or p.bio is not null)
      for update;
      if v_snap is not null then
        if v_snap ->> 'username' is not null then
          insert into public.reserved_usernames (name) values ((v_snap ->> 'username')::extensions.citext)
          on conflict do nothing;
          get diagnostics v_reserved = row_count;
        end if;
        v_snap := v_snap || jsonb_build_object('reserved_added', v_reserved > 0);
        update public.profiles set username = null, display_name = null, bio = null where id = v_user;
      end if;
    end if;

    if v_snap is not null then
      insert into public.moderation_actions (staff_id, target_user_id, action, target_kind, log_id, comment_id, list_id, snapshot, reason)
      values (me, v_user, 'remove', v_kind,
              case when v_kind = 'review' then v_num end,
              case when v_kind = 'comment' then v_num end,
              case when v_kind = 'list' then v_num end,
              v_snap, p_reason)
      returning id into v_id;
      v_first := coalesce(v_first, v_id);
      -- The address must match SUPPORT_EMAIL (packages/config, next to APP_NAME): change both together.
      v_parts := v_parts || format(
        'Your %s was removed because it broke the community guidelines (%s). If you think we got this wrong, email %s.',
        v_what, public.mod_reason_label(p_reason), 'support@screenbuff.app');
    end if;
  end if;

  -- Strike.
  if p_strike is not null then
    v_until := case p_strike
      when 'limit' then now() + interval '7 days'
      when 'suspend' then now() + interval '14 days'
      when 'ban' then 'infinity'::timestamptz
    end;
    insert into public.moderation_actions (staff_id, target_user_id, action, target_kind, reason, ends_at)
    values (me, v_user, p_strike, v_kind, p_reason, v_until)
    returning id into v_id;
    v_first := coalesce(v_first, v_id);

    if p_strike = 'warn' then
      v_parts := v_parts || 'Please keep it friendly. Another break may limit your account.'::text;
    elsif p_strike = 'limit' then
      insert into public.account_standings as s (user_id, limited_until) values (v_user, v_until)
      on conflict (user_id) do update
        set limited_until = greatest(coalesce(s.limited_until, excluded.limited_until), excluded.limited_until)
      returning s.limited_until into v_until;
      v_parts := v_parts || format(
        'Your account is limited until %s: you can still log and rate, but not write reviews, comments or lists.',
        public.mod_date(v_until));
    else
      -- Suspend or ban: no notice in the app (they can't sign in); sign-in says why.
      insert into public.account_standings as s (user_id, suspended_until) values (v_user, v_until)
      on conflict (user_id) do update
        set suspended_until = greatest(coalesce(s.suspended_until, excluded.suspended_until), excluded.suspended_until);
      perform public.mod_sync_sign_in(v_user);
    end if;
  end if;

  if v_first is null then
    insert into public.moderation_actions (staff_id, target_user_id, action, target_kind, reason)
    values (me, v_user, 'dismiss', v_kind, p_reason)
    returning id into v_first;
  end if;

  update public.reports r
    set status = case when v_snap is not null or p_strike is not null then 'actioned' else 'dismissed' end,
        resolved_at = now()
    where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key;

  if cardinality(v_parts) > 0 then
    insert into public.account_notices (user_id, message) values (v_user, array_to_string(v_parts, ' '));
  end if;

  return v_first;
end;
$$;

create function public.mod_dismiss(p_case_key text) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  perform public.mod_act(p_case_key, false, null, null);
end;
$$;

create function public.mod_recent(p_limit int default 50)
returns table (
  id bigint,
  action text,
  username text,
  target_kind text,
  reason text,
  created_at timestamptz,
  undone_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
  select m.id, m.action, coalesce(p.username::text, m.snapshot ->> 'username'), m.target_kind, m.reason,
         m.created_at, m.undone_at
  from public.moderation_actions m
  left join public.profiles p on p.id = m.target_user_id
  order by m.created_at desc, m.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Undo one action: put removed text and visibility back, lift a limit or suspension (sign-in too),
-- give back a removed username if nobody has it. Any other action still in force keeps its effect.
create function public.mod_undo(p_action_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  a public.moderation_actions;
  v_old text;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  select m.* into a from public.moderation_actions m where m.id = p_action_id for update;
  if not found or a.action in ('dismiss', 'undo') then
    raise exception 'nothing_to_undo';
  end if;
  if a.undone_at is not null then
    raise exception 'already_undone';
  end if;

  update public.moderation_actions m set undone_at = now() where m.id = a.id;

  if a.action = 'remove' then
    if a.target_kind = 'review' then
      update public.logs l
        set review = a.snapshot ->> 'review',
            contains_spoilers = coalesce((a.snapshot ->> 'contains_spoilers')::boolean, l.contains_spoilers)
        where l.id = a.log_id and l.review is null;
      delete from public.log_review_removals rr where rr.log_id = a.log_id;
    elsif a.target_kind = 'comment' then
      update public.comments c set removed_at = null where c.id = a.comment_id;
    elsif a.target_kind = 'list' then
      update public.lists li set removed_at = null where li.id = a.list_id;
    elsif a.target_kind = 'profile' then
      v_old := a.snapshot ->> 'username';
      if coalesce((a.snapshot ->> 'reserved_added')::boolean, false) then
        delete from public.reserved_usernames r where r.name operator(extensions.=) v_old::extensions.citext;
      end if;
      update public.profiles p
        set display_name = coalesce(p.display_name, a.snapshot ->> 'display_name'),
            bio = coalesce(p.bio, a.snapshot ->> 'bio'),
            username = case
              when p.username is null and v_old is not null
                   and not exists (
                     select 1 from public.profiles o
                     where o.username operator(extensions.=) v_old::extensions.citext and o.id <> p.id
                   )
                then v_old::extensions.citext
              else p.username
            end
        where p.id = a.target_user_id;
    end if;
  elsif a.action = 'limit' then
    update public.account_standings s
      set limited_until = (
        select max(m.ends_at) from public.moderation_actions m
        where m.target_user_id = s.user_id and m.action = 'limit' and m.undone_at is null and m.ends_at > now()
      )
      where s.user_id = a.target_user_id;
  elsif a.action in ('suspend', 'ban') then
    update public.account_standings s
      set suspended_until = (
        select max(m.ends_at) from public.moderation_actions m
        where m.target_user_id = s.user_id and m.action in ('suspend', 'ban') and m.undone_at is null and m.ends_at > now()
      )
      where s.user_id = a.target_user_id;
    perform public.mod_sync_sign_in(a.target_user_id);
  end if;

  insert into public.moderation_actions (staff_id, target_user_id, action, target_kind, log_id, comment_id, list_id, snapshot)
  values (me, a.target_user_id, 'undo', a.target_kind, a.log_id, a.comment_id, a.list_id,
          jsonb_build_object('undid', a.id, 'action', a.action));

  insert into public.account_notices (user_id, message)
  values (a.target_user_id, 'We looked again and put things back. Sorry about that.');
end;
$$;

revoke execute on function public.mod_queue() from public, anon;
revoke execute on function public.mod_open_count() from public, anon;
revoke execute on function public.mod_case(text) from public, anon;
revoke execute on function public.mod_act(text, boolean, text, text) from public, anon;
revoke execute on function public.mod_dismiss(text) from public, anon;
revoke execute on function public.mod_recent(int) from public, anon;
revoke execute on function public.mod_undo(bigint) from public, anon;
grant execute on function public.mod_queue() to authenticated;
grant execute on function public.mod_open_count() to authenticated;
grant execute on function public.mod_case(text) to authenticated;
grant execute on function public.mod_act(text, boolean, text, text) to authenticated;
grant execute on function public.mod_dismiss(text) to authenticated;
grant execute on function public.mod_recent(int) to authenticated;
grant execute on function public.mod_undo(bigint) to authenticated;

-- ---------------------------------------------------------------- export (removed lists)

-- Same as 20261210000001_export.sql, plus: a removed list is hidden like it is in the app. It is
-- left out of "lists" and "likes" unless it is mine, and a comment on it does not name it.
create or replace function public.export_my_data() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;

  return jsonb_build_object(
    'profile', (
      select jsonb_build_object(
        'username', p.username::text,
        'display_name', p.display_name,
        'bio', p.bio,
        'is_private', p.is_private,
        'joined', p.created_at
      )
      from public.profiles p where p.id = me
    ),

    -- Every log of mine: movies, whole shows and single seasons.
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', l.kind,
        'name', t.name,
        'year', extract(year from t.release_date)::int,
        'media', t.media_type,
        'tmdb_id', t.tmdb_id,
        'season_number', s.season_number,
        'watched_through_season', l.watched_through_season,
        'rating', l.rating,
        'review', l.review,
        'contains_spoilers', l.contains_spoilers,
        'is_rewatch', l.is_rewatch,
        'liked', l.liked,
        'watched_on', l.watched_on,
        'logged_at', l.created_at,
        'source', l.source
      ) order by l.watched_on, l.id)
      from public.logs l
      join public.titles t on t.id = l.title_id
      left join public.seasons s on s.id = l.season_id
      where l.user_id = me
    ), '[]'),

    -- Top 5 episodes: one entry per show I reviewed, with the ranked picks.
    'top5', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', t.name,
        'year', extract(year from t.release_date)::int,
        'tmdb_id', t.tmdb_id,
        'episodes', (
          select jsonb_agg(jsonb_build_object(
            'rank', k.rank,
            'season', e.season_number,
            'episode', e.episode_number,
            'episode_name', e.name,
            'note', k.note
          ) order by k.rank)
          from public.top5_picks k
          join public.episodes e on e.id = k.episode_id
          where k.log_id = l.id
        )
      ) order by t.name, l.id)
      from public.logs l
      join public.titles t on t.id = l.title_id
      where l.user_id = me
        and exists (select 1 from public.top5_picks k where k.log_id = l.id)
    ), '[]'),

    'favorites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'media', f.media_type,
        'position', f.position,
        'name', t.name,
        'year', extract(year from t.release_date)::int,
        'tmdb_id', t.tmdb_id
      ) order by f.media_type, f.position)
      from public.favorites f
      join public.titles t on t.id = f.title_id
      where f.user_id = me
    ), '[]'),

    'watchlist', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', t.name,
        'year', extract(year from t.release_date)::int,
        'media', t.media_type,
        'tmdb_id', t.tmdb_id,
        'added_on', w.added_at::date
      ) order by w.added_at, t.id)
      from public.watchlist w
      join public.titles t on t.id = w.title_id
      where w.user_id = me
    ), '[]'),

    -- Lists I own (every title on them, whoever added it; notes only where I wrote them) and the titles I added to other people's
    -- lists. A list of someone I can't see is left out, like it is in the app.
    'lists', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', l.name,
        'description', l.description,
        'is_ranked', l.is_ranked,
        'is_collaborative', l.is_collaborative,
        'owner', o.username::text,
        'is_mine', l.owner_id = me,
        'created_at', l.created_at,
        'entries', coalesce((
          select jsonb_agg(jsonb_build_object(
            'position', e.position,
            'name', t.name,
            'year', extract(year from t.release_date)::int,
            'media', t.media_type,
            'tmdb_id', t.tmdb_id,
            'note', case when e.added_by = me then e.note end,
            'added_at', e.added_at
          ) order by e.position)
          from public.list_entries e
          join public.titles t on t.id = e.title_id
          where e.list_id = l.id
            and (l.owner_id = me or e.added_by = me)
        ), '[]')
      ) order by (l.owner_id = me) desc, l.created_at, l.id)
      from public.lists l
      join public.profiles o on o.id = l.owner_id
      where (l.owner_id = me or (public.can_see_user(l.owner_id) and l.removed_at is null))
        and (
          l.owner_id = me
          or exists (select 1 from public.list_entries e where e.list_id = l.id and e.added_by = me)
        )
    ), '[]'),

    -- Comments I wrote. The target (title, list, owner) is named only when I can see its owner and
    -- it is not a removed list (unless the list is mine).
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'body', c.body,
        'created_at', c.created_at,
        'on', case when c.log_id is not null then 'review' else 'list' end,
        'title', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or l.removed_at is null or l.owner_id = me)) then t.name end,
        'list', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or l.removed_at is null or l.owner_id = me)) then l.name end,
        'owner', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or l.removed_at is null or l.owner_id = me))
                      then o.username::text end
      ) order by c.created_at, c.id)
      from public.comments c
      left join public.logs lg on lg.id = c.log_id
      left join public.titles t on t.id = lg.title_id
      left join public.lists l on l.id = c.list_id
      left join public.profiles o on o.id = coalesce(lg.user_id, l.owner_id)
      where c.author_id = me
    ), '[]'),

    -- Likes I gave, for things I can still see.
    'likes', jsonb_build_object(
      'reviews', coalesce((
        select jsonb_agg(jsonb_build_object(
          'title', t.name,
          'year', extract(year from t.release_date)::int,
          'owner', o.username::text,
          'liked_at', rl.created_at
        ) order by rl.created_at, rl.log_id)
        from public.review_likes rl
        join public.logs lg on lg.id = rl.log_id
        join public.titles t on t.id = lg.title_id
        join public.profiles o on o.id = lg.user_id
        where rl.user_id = me and public.can_see_user(lg.user_id)
      ), '[]'),
      'lists', coalesce((
        select jsonb_agg(jsonb_build_object(
          'list', l.name,
          'owner', o.username::text,
          'liked_at', ll.created_at
        ) order by ll.created_at, ll.list_id)
        from public.list_likes ll
        join public.lists l on l.id = ll.list_id
        join public.profiles o on o.id = l.owner_id
        where ll.user_id = me and public.can_see_user(l.owner_id) and (l.removed_at is null or l.owner_id = me)
      ), '[]')
    ),

    -- Follow edges I am part of (pending requests included), as usernames.
    'following', coalesce((
      select jsonb_agg(jsonb_build_object(
        'username', p.username::text,
        'status', f.status,
        'since', f.created_at
      ) order by p.username)
      from public.follows f
      join public.profiles p on p.id = f.followee_id
      where f.follower_id = me and p.username is not null
    ), '[]'),
    'followers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'username', p.username::text,
        'status', f.status,
        'since', f.created_at
      ) order by p.username)
      from public.follows f
      join public.profiles p on p.id = f.follower_id
      where f.followee_id = me and p.username is not null
    ), '[]'),

    'streaming_services', coalesce((
      select jsonb_agg(sp.name order by sp.name)
      from public.user_streaming_services us
      join public.streaming_providers sp on sp.id = us.provider_id
      where us.user_id = me
    ), '[]'),

    'notification_settings', coalesce((
      select jsonb_agg(jsonb_build_object('kind', ns.kind, 'enabled', ns.enabled) order by ns.kind)
      from public.notification_settings ns
      where ns.user_id = me
    ), '[]')
  );
end;
$$;

