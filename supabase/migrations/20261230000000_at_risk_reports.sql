-- A reported post whose own check says that its writer may be at risk, whatever it was reported for:
-- removing it sends the kind notice with the crisis line, and the case tells staff.
--
-- Backward-compatible: mod_case gains a field, and nothing is renamed or dropped. The functions re-created
-- here are their latest definitions with only this added.

-- Whether an open check says so about what a case is about. For a profile: about its name or bio. The same
-- rule as mod_queue's, which puts these cases first. Internal.
create function public.case_at_risk(p_kind text, p_key text, p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.content_checks k
    where k.needs_support and k.status = 'needs_staff'
      and (k.target_key = p_kind || ':' || p_key or (p_kind = 'profile' and k.user_id = p_user and k.kind in ('display_name', 'bio')))
  )
$$;
revoke execute on function public.case_at_risk(text, text, uuid) from public, anon, authenticated;

-- Same as 20261220000001_checks_results.sql, plus: a removal counts as one for someone at risk when the
-- post's check says so. The strikes stay, as for reported self-harm, with the reason staff picked.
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
  v_strike_notice text;
  v_parts text[] := '{}';
  v_reserved int := 0;
  v_check public.content_checks;
  v_remove_reason text := p_reason;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if p_strike is not null and (p_strike not in ('warn', 'limit', 'suspend', 'ban') or p_reason = 'risk') then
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
    -- Before the removal, because that settles the check.
    if public.case_at_risk(v_kind, v_key, v_user) then
      v_remove_reason := 'self_harm';
    end if;
    if v_kind = 'review' then
      select jsonb_build_object('review', coalesce(l.review, public.held_text('review', l.user_id, l.id)), 'contains_spoilers', l.contains_spoilers)
               || case when l.review is null then jsonb_build_object('held', true) else '{}'::jsonb end,
             'review of ' || t.name
        into v_snap, v_what
      from public.logs l join public.titles t on t.id = l.title_id
      where l.id = v_num and (l.review is not null or public.held_text('review', l.user_id, l.id) is not null)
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
      select jsonb_build_object('username', p.username::text, 'display_name', p.display_name, 'bio', p.bio)
               || jsonb_strip_nulls(jsonb_build_object(
                 'held_display_name', public.held_text('display_name', p.id), 'held_bio', public.held_text('bio', p.id))),
             'profile name and bio'
        into v_snap, v_what
      from public.profiles p
      where p.id = v_user and (p.username is not null or p.display_name is not null or p.bio is not null
                               or public.held_text('display_name', p.id) is not null or public.held_text('bio', p.id) is not null)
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
              v_snap, v_remove_reason)
      returning id into v_id;
      v_first := coalesce(v_first, v_id);
      v_parts := v_parts || public.mod_removal_notice(v_what, v_remove_reason);
    end if;
  end if;

  -- Strike.
  if p_strike is not null then
    select s.action_id, s.notice into v_id, v_strike_notice
    from public.mod_strike(me, v_user, p_strike, v_kind, p_reason) s;
    v_first := coalesce(v_first, v_id);
    if v_strike_notice is not null then
      v_parts := v_parts || v_strike_notice;
    end if;
  end if;

  if not coalesce(p_remove, false) and p_strike is null then
    -- The automatic removal first, then the post: the same order as mod_undo.
    perform 1 from public.moderation_actions m
      where m.id = (select public.check_auto_removal(k) from public.content_checks k where k.target_key = v_kind || ':' || v_key)
      for update;
    v_check := public.check_lock(
      (select k.id from public.content_checks k
       where k.target_key = v_kind || ':' || v_key and k.status in ('needs_staff', 'rejected')));
    if v_check.id is not null and exists (
      select 1 from public.reports r
      where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
        and public.report_text(v_kind, r.snapshot) = public.check_body(v_check)
    ) then
      if v_check.status = 'needs_staff' then
        perform public.check_approve(v_check);
      elsif public.check_auto_removal(v_check) is not null then
        perform public.mod_undo(public.check_auto_removal(v_check));
      end if;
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

-- Same as 20261220000003_rating_holds.sql, plus: at_risk, for a reported case. (A check's own case says so
-- in its reason.)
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
  v_check public.content_checks;
  v_hidden_parts jsonb;
  v_open_parts jsonb;
  -- Which reports belong to the case.
  v_report_kind text := v_kind;
  v_report_key text := v_key;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_kind = 'ratings' then
    select jsonb_build_object(
      'target', jsonb_build_object('case_key', p_case_key, 'kind', 'ratings', 'id', v_key),
      'current_content', null, 'snapshot', null, 'reports', '[]'::jsonb, 'author', null, 'suggested_action', null,
      'ratings', jsonb_build_object(
        'title_name', t.name,
        'year', extract(year from t.release_date)::int,
        'window_start', h.window_start,
        'window_end', h.window_end,
        'stats', h.stats,
        'left_out', (
          select count(distinct l.user_id)::int
          from public.rating_hold_logs hl join public.logs l on l.id = hl.log_id
          where hl.hold_id = h.id and l.rating is not null
        )
      )
    ) into v_current
    from public.rating_holds h join public.titles t on t.id = h.title_id
    where h.id = case when v_key ~ '^[0-9]{1,18}$' then v_key::bigint end and h.status = 'open';
    if v_current is null then
      raise exception 'case_not_found';
    end if;
    return v_current;
  end if;
  if v_kind = 'check' then
    select k.* into v_check from public.content_checks k
    where k.id = case when v_key ~ '^[0-9]{1,18}$' then v_key::bigint end
      and (k.status = 'needs_staff' or public.check_auto_removal(k) is not null);
    v_user := v_check.user_id;
    v_report_kind := split_part(v_check.target_key, ':', 1);
    v_report_key := split_part(v_check.target_key, ':', 2);
  else
    select r.target_user_id into v_user
    from public.reports r
    where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
    order by r.created_at
    limit 1;
    select k.* into v_check from public.content_checks k where k.target_key = p_case_key;
  end if;
  if v_user is null then
    raise exception 'case_not_found';
  end if;
  if v_kind <> 'profile' and v_key ~ '^[0-9]{1,18}$' then
    v_num := v_key::bigint;
  end if;

  v_current := case v_kind
    when 'review' then (
      select jsonb_build_object('review', coalesce(l.review, public.held_text('review', l.user_id, l.id)), 'rating', l.rating, 'contains_spoilers', l.contains_spoilers,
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
      select jsonb_build_object('username', p.username::text, 'display_name', coalesce(p.display_name, public.held_text('display_name', p.id)),
                                'bio', coalesce(p.bio, public.held_text('bio', p.id)))
      from public.profiles p where p.id = v_user)
    when 'check' then jsonb_build_object('text', public.check_body(v_check)) || public.check_context(v_check)
  end;

  select coalesce(jsonb_agg(x.kind order by x.kind) filter (where x.hidden), '[]'),
         coalesce(jsonb_agg(x.kind order by x.kind) filter (where not x.hidden and x.status in ('pending', 'needs_claude', 'needs_staff')), '[]')
    into v_hidden_parts, v_open_parts
  from (
    select k.kind, k.status, public.check_hidden(k) as hidden
    from public.content_checks k
    where k.user_id = v_user and k.kind in ('display_name', 'bio') and (v_kind = 'profile' or k.id = v_check.id)
  ) x;

  select count(*)::int into v_strikes
  from public.moderation_actions m
  where m.target_user_id = v_user
    and m.action in ('warn', 'limit', 'suspend', 'ban')
    and m.undone_at is null
    and m.created_at > now() - interval '12 months';

  return jsonb_build_object(
    'target', jsonb_build_object('case_key', p_case_key, 'kind', coalesce(v_check.kind, v_kind), 'id', v_key),
    'current_content', v_current,
    'snapshot', case when v_kind = 'check' then v_current else (
      select r.snapshot from public.reports r
      where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
      order by r.created_at, r.id
      limit 1
    ) end,
    'check', case when v_check.id is not null then
      jsonb_build_object('id', v_check.id, 'version', v_check.version, 'status', v_check.status, 'reason', v_check.reason) end,
    'hidden', case when v_kind = 'profile' then v_hidden_parts <> '[]' else v_check.id is not null and public.check_hidden(v_check) end,
    'at_risk', v_kind <> 'check' and public.case_at_risk(v_kind, v_key, v_user),
    'hidden_parts', v_hidden_parts,
    'open_parts', v_open_parts,
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
        'reason', r.reason, 'note', r.note, 'reporter_username', rp.username::text, 'created_at', r.created_at
      ) order by r.created_at, r.id)
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      where r.status = 'open' and r.target_kind = v_report_kind and r.snapshot ->> 'id' = v_report_key
    ), '[]'::jsonb),
    'triage', (
      select jsonb_build_object('note', ct.note, 'severity', ct.severity)
      from public.case_triage ct
      where ct.case_key = p_case_key and ct.text_hash = (
        select public.text_hash(public.case_text(r.target_kind, r.snapshot)) from public.reports r
        where r.status = 'open' and r.target_kind = v_kind and r.snapshot ->> 'id' = v_key
        order by r.created_at desc, r.id desc
        limit 1)
    ),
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
        ) + (
          select count(*)::int from public.content_checks k
          where k.status = 'needs_staff' and k.user_id = p.id and 'check:' || k.id <> p_case_key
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
