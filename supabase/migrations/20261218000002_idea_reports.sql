-- Ideas in the moderation queue (docs/superpowers/specs/2026-12-17-supporters-and-ideas-design.md).
--
-- An idea on the feature board can be reported like a comment. Staff see it in the queue with its
-- title and details; removing it takes it off the board (ideas.removed_at), strikes against the
-- author work as for any post, and undo puts it back. Team ideas, and ideas whose author's account
-- is gone, can't be reported (there is nobody to strike); staff remove those from the board directly.
--
-- Backward-compatible: one more target kind and two new columns. report_content, mod_queue,
-- mod_case, mod_act and mod_undo are re-created from their latest definitions with only the 'idea'
-- branches added.

-- ---------------------------------------------------------------- tables

alter table public.reports drop constraint reports_target_kind;
alter table public.reports add constraint reports_target_kind
  check (target_kind in ('review', 'comment', 'list', 'profile', 'idea'));
alter table public.reports add column idea_id bigint null references public.ideas (id) on delete cascade;
create index reports_idea_idx on public.reports (idea_id) where idea_id is not null;

-- Like log_id, comment_id and list_id here: no foreign key, so the record outlives the idea.
alter table public.moderation_actions add column idea_id bigint null;

-- ---------------------------------------------------------------- reporting

-- Same as 20261212000000_audit_fixes.sql, plus: ideas ('idea', p_id is its id). Raises cannot_report
-- for a team idea or one whose author's account is gone.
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
  v_idea bigint;
  v_team boolean;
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

  if p_kind in ('review', 'comment', 'list', 'idea') then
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
  elsif p_kind = 'idea' then
    select i.author_id, i.id, i.is_team or i.author_id is null,
           jsonb_build_object('id', i.id::text, 'title', i.title, 'body', i.body)
      into v_owner, v_idea, v_team, v_snapshot
    from public.ideas i
    where i.id = v_num and public.idea_visible(i, uid);
    -- A team idea, or one whose author's account is gone, has nobody to answer for it: staff take
    -- those off the board directly.
    if v_team then
      raise exception 'cannot_report';
    end if;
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

  insert into public.reports (reporter_id, target_kind, log_id, comment_id, list_id, idea_id, target_user_id, reason, note, snapshot)
  values (uid, p_kind, v_log, v_comment, v_list, v_idea, v_owner, p_reason, v_note, v_snapshot)
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------- staff

-- Same as 20261211000001_moderation.sql, plus: an idea's preview is its title and details.
create or replace function public.mod_queue()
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
      case when c.kind = 'idea' then concat_ws(' · ', c.snap ->> 'title', c.snap ->> 'body') end,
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

-- Same as 20261211000001_moderation.sql, plus: an idea's current title, details, status and removed flag.
create or replace function public.mod_case(p_case_key text) returns jsonb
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
    when 'idea' then (
      select jsonb_build_object('title', i.title, 'body', i.body, 'status', i.status, 'removed', i.removed_at is not null)
      from public.ideas i where i.id = v_num)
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

-- Same as 20261211000001_moderation.sql, plus: removing an idea sets ideas.removed_at (it leaves the
-- board) and the action records idea_id.
create or replace function public.mod_act(p_case_key text, p_remove boolean, p_strike text, p_reason text) returns bigint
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
    elsif v_kind = 'idea' then
      select jsonb_build_object('title', i.title, 'body', i.body), format('idea "%s"', i.title)
        into v_snap, v_what
      from public.ideas i where i.id = v_num and i.removed_at is null
      for update;
      if v_snap is not null then
        update public.ideas set removed_at = now(), updated_at = now() where id = v_num;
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
      insert into public.moderation_actions (staff_id, target_user_id, action, target_kind, log_id, comment_id, list_id, idea_id, snapshot, reason)
      values (me, v_user, 'remove', v_kind,
              case when v_kind = 'review' then v_num end,
              case when v_kind = 'comment' then v_num end,
              case when v_kind = 'list' then v_num end,
              case when v_kind = 'idea' then v_num end,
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

-- Same as 20261211000001_moderation.sql, plus: undoing an idea's removal puts it back on the board.
create or replace function public.mod_undo(p_action_id bigint) returns void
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
    elsif a.target_kind = 'idea' then
      update public.ideas i set removed_at = null, updated_at = now() where i.id = a.idea_id;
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

  insert into public.moderation_actions (staff_id, target_user_id, action, target_kind, log_id, comment_id, list_id, idea_id, snapshot)
  values (me, a.target_user_id, 'undo', a.target_kind, a.log_id, a.comment_id, a.list_id, a.idea_id,
          jsonb_build_object('undid', a.id, 'action', a.action));

  insert into public.account_notices (user_id, message)
  values (a.target_user_id, 'We looked again and put things back. Sorry about that.');
end;
$$;

-- Grants as before (create or replace keeps them; stated again for clarity).
revoke execute on function public.report_content(text, text, text, text) from public, anon;
revoke execute on function public.mod_queue() from public, anon;
revoke execute on function public.mod_case(text) from public, anon;
revoke execute on function public.mod_act(text, boolean, text, text) from public, anon;
revoke execute on function public.mod_undo(bigint) from public, anon;
grant execute on function public.report_content(text, text, text, text) to authenticated;
grant execute on function public.mod_queue() to authenticated;
grant execute on function public.mod_case(text) to authenticated;
grant execute on function public.mod_act(text, boolean, text, text) to authenticated;
grant execute on function public.mod_undo(bigint) to authenticated;
