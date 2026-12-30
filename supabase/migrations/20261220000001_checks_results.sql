-- Automatic safety checks, part 2: what happens with the results
-- (docs/superpowers/specs/2026-12-19-automatic-checks-design.md).
--  * The checking service (service role) takes text with checks_claim and answers with checks_finish:
--    let it through, hide it, pass it on to Claude, pass it on to staff, or try again later.
--  * An answer counts only for the exact text it is about (the check's id and version).
--  * Hiding text is recorded as an automatic removal. It is never a strike, and staff can undo it.
--  * Text nobody is sure about, or that may come from someone at risk, becomes a case in the
--    moderation queue ('check:<id>').
--  * Claude is called only after claude_reserve() says yes. It counts every call before it is made and
--    stops at the daily and monthly limits. Claude is off unless check_settings says otherwise.
--  * Claude may only be asked about a check handed out as 'needs_claude', and each version of a text is
--    handed out that way once. If that one try fails, a person decides.
--
-- Lock order everywhere: the post's own row, then its check row (the same as when a person edits).
--
-- Backward-compatible: one new table, three new columns, and mod_recent returns three more. The functions
-- re-created here are their latest definitions with only the check rules added.

-- ---------------------------------------------------------------- tables

-- How many times Claude was called, per day (UTC). Read and written only by the functions below.
create table public.claude_usage (
  day date primary key,
  calls int not null default 0 constraint claude_usage_calls check (calls >= 0)
);
alter table public.claude_usage enable row level security;
revoke all on public.claude_usage from anon, authenticated;

-- automatic: the checks did this, not a person (staff_id alone can't say: it also turns null when a
-- moderator's account is deleted). check_id: the check this action settled. Like log_id here it has no
-- foreign key, so the record outlives the post. The text itself is never copied into these actions:
-- it stays in the check, only while it is hidden.
alter table public.moderation_actions add column automatic boolean not null default false;
alter table public.moderation_actions add column check_id bigint null;

-- For the writer's own screen: show the crisis line, while staff decide and after they removed it. A yes or
-- no only, so the reason itself stays private.
alter table public.content_checks add column needs_support boolean not null
  generated always as (status in ('needs_staff', 'rejected') and reason is not distinct from 'risk') stored;
grant select (needs_support) on public.content_checks to authenticated;

create index content_checks_staff_idx on public.content_checks (id) where status = 'needs_staff';

-- ---------------------------------------------------------------- helpers (all internal)

-- The text a check is about: the waiting words, or the live ones when nothing was put aside (comments,
-- lists, ideas and usernames; posts shown early; posts from before the checks).
create function public.check_body(p_check public.content_checks) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_check.held_body, case p_check.kind
    when 'review' then (select l.review from public.logs l where l.id = p_check.log_id)
    when 'comment' then (select m.body from public.comments m where m.id = p_check.comment_id)
    when 'list' then (select concat_ws(E'\n', li.name, li.description) from public.lists li where li.id = p_check.list_id)
    when 'list_note' then (
      select e.note from public.list_entries e where e.list_id = p_check.list_id and e.title_id = p_check.title_id)
    when 'top5_note' then (
      select k.note from public.top5_picks k where k.log_id = p_check.log_id and k.episode_id = p_check.episode_id)
    when 'idea' then (select concat_ws(E'\n', i.title, i.body) from public.ideas i where i.id = p_check.idea_id)
    when 'display_name' then (select p.display_name from public.profiles p where p.id = p_check.user_id)
    when 'bio' then (select p.bio from public.profiles p where p.id = p_check.user_id)
    when 'username' then (select p.username::text from public.profiles p where p.id = p_check.user_id)
  end)
$$;

-- Whether others can't see the text: the words are put aside, or the comment, list or idea is held. An
-- open check alone doesn't say so, because older posts stay public while someone looks at them.
create function public.check_hidden(p_check public.content_checks) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_check.held_body is not null or coalesce(case p_check.kind
    when 'comment' then (select m.held_at is not null from public.comments m where m.id = p_check.comment_id)
    when 'list' then (select li.held_at is not null from public.lists li where li.id = p_check.list_id)
    when 'idea' then (select i.held_at is not null from public.ideas i where i.id = p_check.idea_id)
  end, false)
$$;

-- What the text is about, for whoever judges it: the title's name, year and type, and the text a
-- comment answers (left out while that is hidden itself). Never who wrote anything.
create function public.check_context(p_check public.content_checks) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'title_name', t.name,
    'year', extract(year from t.release_date)::int,
    'type', t.media_type,
    'replying_to', coalesce(
      l.review,
      (select li.name from public.lists li
       where p_check.kind = 'comment' and li.id = m.list_id and li.held_at is null and li.removed_at is null)
    )
  ))
  from (select 1) one
  left join public.comments m on p_check.kind = 'comment' and m.id = p_check.comment_id
  left join public.logs l on l.id = m.log_id
  left join public.titles t on t.id = coalesce(
    p_check.title_id, l.title_id, (select o.title_id from public.logs o where o.id = p_check.log_id))
$$;

-- A check's reason as one of the report reasons, so it ranks and reads the same way. 'risk' is
-- "Someone may be at risk"; self-harm in any spelling ("self_harm", "self-harm/intent") is the same.
create function public.check_report_reason(p_reason text) returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_reason ~* '^\s*(risk|self[-_ ]?harm)' then 'self_harm'
    when p_reason in ('spoiler', 'harassment', 'spam', 'sexual', 'illegal') then p_reason
    else 'other'
  end
$$;

-- The words in a report's snapshot, in the same form as check_body().
create function public.report_text(p_kind text, p_snapshot jsonb) returns text
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'review' then p_snapshot ->> 'review'
    when 'comment' then p_snapshot ->> 'body'
    when 'list' then concat_ws(E'\n', p_snapshot ->> 'name', p_snapshot ->> 'description')
    when 'idea' then concat_ws(E'\n', p_snapshot ->> 'title', p_snapshot ->> 'body')
  end
$$;

-- The notice about a removal, the same whoever removed it. To someone who may be at risk it is a kind one,
-- with the crisis line and nothing about rules.
-- The address must match SUPPORT_EMAIL (packages/config, next to APP_NAME), and the crisis line
-- CRISIS_LINE_COPY (packages/db/src/safety.ts): change them together.
create function public.mod_removal_notice(p_what text, p_reason text) returns text
language sql
immutable
set search_path = ''
as $$
  select case when public.check_report_reason(p_reason) = 'self_harm' then format(
    'We removed your %s, and we hope you''re okay. If you have any questions, email %s. If someone is in danger right now, call or text 988 (Suicide & Crisis Lifeline) or call 911.',
    p_what, 'support@screenbuff.app')
  else format(
    'Your %s was removed because it broke the community guidelines (%s). If you think we got this wrong, email %s.',
    p_what, public.mod_reason_label(p_reason), 'support@screenbuff.app')
  end
$$;

-- Locks the post a check is about, then the check, and returns the check as it is now (all null if it
-- is gone). A comment on a list locks the list first, because letting the list through touches its
-- comments.
create function public.check_lock(p_id bigint) returns public.content_checks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check public.content_checks;
begin
  select k.* into v_check from public.content_checks k where k.id = p_id;
  if not found then
    return null;
  end if;
  case v_check.kind
    when 'review', 'top5_note' then
      perform 1 from public.logs l where l.id = v_check.log_id for no key update;
    when 'comment' then
      perform 1 from public.lists li
        where li.id = (select m.list_id from public.comments m where m.id = v_check.comment_id)
        for share;
      perform 1 from public.comments m where m.id = v_check.comment_id for no key update;
    when 'list', 'list_note' then
      perform 1 from public.lists li where li.id = v_check.list_id for no key update;
    when 'idea' then
      perform 1 from public.ideas i where i.id = v_check.idea_id for no key update;
    else
      perform 1 from public.profiles p where p.id = v_check.user_id for no key update;
  end case;
  -- Read again: the text may have changed while this waited.
  select k.* into v_check from public.content_checks k where k.id = p_id for update;
  if not found then
    return null;
  end if;
  return v_check;
end;
$$;

-- Writes the public column of a review, note, name or bio without it counting as typing.
create function public.check_write(p_check public.content_checks, p_text text) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.set_config('screenbuff.releasing', 'on', true);
  case p_check.kind
    when 'review' then
      update public.logs l set review = p_text where l.id = p_check.log_id;
    when 'list_note' then
      update public.list_entries e set note = p_text where e.list_id = p_check.list_id and e.title_id = p_check.title_id;
    when 'top5_note' then
      -- By episode: the rank may have changed since.
      update public.top5_picks k set note = p_text where k.log_id = p_check.log_id and k.episode_id = p_check.episode_id;
    when 'display_name' then
      update public.profiles p set display_name = p_text where p.id = p_check.user_id;
    when 'bio' then
      update public.profiles p set bio = p_text where p.id = p_check.user_id;
  end case;
  perform pg_catalog.set_config('screenbuff.releasing', 'off', true);
end;
$$;

-- Makes the text public, if it isn't. Waiting notifications go out by themselves, once. The check
-- keeps its copy of the words: the caller clears it.
create function public.check_show(p_check public.content_checks) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  case p_check.kind
    when 'comment' then
      update public.comments m set held_at = null where m.id = p_check.comment_id and m.held_at is not null;
    when 'list' then
      update public.lists li set held_at = null where li.id = p_check.list_id and li.held_at is not null;
    when 'idea' then
      update public.ideas i set held_at = null where i.id = p_check.idea_id and i.held_at is not null;
    else
      if p_check.held_body is not null then
        perform public.check_write(p_check, p_check.held_body);
      end if;
  end case;
end;
$$;

-- Hides the text, if it is public: posts shown early, and posts from before the checks. (A username
-- can't be hidden.)
create function public.check_hide(p_check public.content_checks) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text;
begin
  case p_check.kind
    when 'comment' then
      update public.comments m set held_at = now() where m.id = p_check.comment_id and m.held_at is null;
    when 'list' then
      update public.lists li set held_at = now() where li.id = p_check.list_id and li.held_at is null;
    when 'idea' then
      update public.ideas i set held_at = now() where i.id = p_check.idea_id and i.held_at is null;
    when 'username' then
      null;
    else
      v_text := public.check_body(p_check);
      if p_check.held_body is null and v_text is not null then
        update public.content_checks k set held_body = v_text where k.id = p_check.id;
        perform public.check_write(p_check, null);
      end if;
  end case;
  update public.content_checks k set shown_early = false where k.id = p_check.id;
end;
$$;

-- The automatic removal of exactly these words, while it still stands; null if there is none.
create function public.check_auto_removal(p_check public.content_checks) returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select a.id from public.moderation_actions a
  where p_check.status = 'rejected' and a.check_id = p_check.id and a.target_user_id = p_check.user_id
    and a.automatic and a.action = 'remove' and a.undone_at is null
    and (a.snapshot ->> 'version')::int = p_check.version
  order by a.id desc
  limit 1
$$;

-- Whether staff gave a strike for exactly these words, and it still stands.
create function public.check_has_strike(p_check public.content_checks) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.moderation_actions a
    where a.check_id = p_check.id and a.target_user_id = p_check.user_id and a.undone_at is null
      and a.action in ('warn', 'limit', 'suspend', 'ban') and (a.snapshot ->> 'version')::int = p_check.version
  )
$$;

-- Adds a strike: warn, limit (7 days), suspend (14 days) or ban. Returns the action's id and the
-- sentence for the author's notice, null for a suspension or ban. p_check_id and p_version: the check it
-- was given for, if any. Callers check is_staff() and the kind of strike first.
create function public.mod_strike(
  p_staff uuid,
  p_user uuid,
  p_strike text,
  p_kind text,
  p_reason text,
  p_check_id bigint default null,
  p_version int default null,
  out action_id bigint,
  out notice text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_until timestamptz;
begin
  v_until := case p_strike
    when 'limit' then now() + interval '7 days'
    when 'suspend' then now() + interval '14 days'
    when 'ban' then 'infinity'::timestamptz
  end;
  insert into public.moderation_actions (staff_id, target_user_id, action, target_kind, reason, ends_at, check_id, snapshot)
  values (p_staff, p_user, p_strike, p_kind, p_reason, v_until, p_check_id,
          case when p_check_id is not null then jsonb_build_object('version', p_version) end)
  returning id into action_id;

  if p_strike = 'warn' then
    notice := 'Please keep it friendly. Another break may limit your account.';
  elsif p_strike = 'limit' then
    insert into public.account_standings as s (user_id, limited_until) values (p_user, v_until)
    on conflict (user_id) do update
      set limited_until = greatest(coalesce(s.limited_until, excluded.limited_until), excluded.limited_until)
    returning s.limited_until into v_until;
    notice := format(
      'Your account is limited until %s: you can still log and rate, but not write reviews, comments or lists.',
      public.mod_date(v_until));
  else
    -- Suspend or ban: no notice in the app (they can't sign in); sign-in says why.
    insert into public.account_standings as s (user_id, suspended_until) values (p_user, v_until)
    on conflict (user_id) do update
      set suspended_until = greatest(coalesce(s.suspended_until, excluded.suspended_until), excluded.suspended_until);
    perform public.mod_sync_sign_in(p_user);
  end if;
end;
$$;

-- The three ways a check ends. Each expects a check from check_lock().

create function public.check_approve(p_check public.content_checks) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_show(p_check);
  update public.content_checks k
    set status = 'approved', held_body = null, shown_early = false, reason = null, lease_until = null
    where k.id = p_check.id;
end;
$$;

-- Waits for a person. A post shown early is hidden again; one from before the checks stays up until
-- someone decides. Someone at risk is always stored as 'risk', however the reason was spelled.
create function public.check_to_staff(p_check public.content_checks, p_reason text) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_check.shown_early then
    perform public.check_hide(p_check);
  end if;
  update public.content_checks k
    set status = 'needs_staff', lease_until = null,
        reason = case when public.check_report_reason(p_reason) = 'self_harm' then 'risk' else p_reason end
    where k.id = p_check.id;
end;
$$;

-- Hides the text, records the removal (and staff's strike, if any) and tells the author. p_staff is null
-- when the checks decided by themselves. The post isn't marked as removed (that would delete the check,
-- and the hidden words with it): its author can change it, and the new text is checked afresh. A
-- username is taken away and reserved instead, as mod_act does, and its check goes with it. The check of
-- someone at risk keeps the reason 'risk', so the crisis line stays under their own words.
create function public.check_reject(p_check public.content_checks, p_reason text, p_staff uuid, p_strike text default null) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := public.check_report_reason(p_reason);
  v_what text;
  v_name text;
  v_reserved int;
  v_strike_notice text;
  v_snap jsonb := jsonb_build_object('version', p_check.version);
begin
  v_what := case p_check.kind
    when 'review' then (
      select 'review of ' || t.name from public.logs l join public.titles t on t.id = l.title_id where l.id = p_check.log_id)
    when 'list' then (select format('list "%s"', li.name) from public.lists li where li.id = p_check.list_id)
    when 'idea' then (select format('idea "%s"', i.title) from public.ideas i where i.id = p_check.idea_id)
    when 'list_note' then (select 'note on ' || t.name from public.titles t where t.id = p_check.title_id)
    when 'top5_note' then (
      select 'Top 5 note for ' || t.name from public.logs l join public.titles t on t.id = l.title_id where l.id = p_check.log_id)
    when 'display_name' then 'display name'
    else p_check.kind
  end;

  if p_check.kind = 'username' then
    select p.username::text into v_name from public.profiles p where p.id = p_check.user_id;
    insert into public.reserved_usernames (name) values (v_name::extensions.citext) on conflict do nothing;
    get diagnostics v_reserved = row_count;
    v_snap := v_snap || jsonb_build_object('username', v_name, 'reserved_added', v_reserved > 0);
    update public.profiles p set username = null where p.id = p_check.user_id;
  else
    perform public.check_hide(p_check);
    update public.content_checks k
      set status = 'rejected', reason = case when v_reason = 'self_harm' then 'risk' else v_reason end, lease_until = null
      where k.id = p_check.id;
  end if;

  insert into public.moderation_actions
    (staff_id, target_user_id, action, target_kind, log_id, comment_id, list_id, idea_id, snapshot, reason, automatic, check_id)
  values (p_staff, p_check.user_id, 'remove', p_check.kind, p_check.log_id, p_check.comment_id, p_check.list_id, p_check.idea_id,
          v_snap, v_reason, p_staff is null, p_check.id);
  if p_strike is not null then
    select s.notice into v_strike_notice
    from public.mod_strike(p_staff, p_check.user_id, p_strike, p_check.kind, v_reason, p_check.id, p_check.version) s;
  end if;
  insert into public.account_notices (user_id, message)
  values (p_check.user_id, concat_ws(' ', public.mod_removal_notice(v_what, v_reason), v_strike_notice));
end;
$$;

-- ---------------------------------------------------------------- the checking service

-- A waiting check the service has had enough tries at, which then goes to staff: five that crashed or
-- failed on this text, or twenty in which the free check put it off while working for others.
create function public.check_tries_used(p_check public.content_checks) returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_check.attempts >= 5 or p_check.busy_retries >= 20
$$;

-- Hands out up to p_limit waiting checks: most important first, then those never handed out, then those
-- that have waited longest since their last try, then oldest. So texts that keep coming back can't hold
-- up the rest, also after an outage, when everything has been handed out before. Nobody else gets the
-- same ones for p_lease_seconds.
-- A hand-out that is never answered means the service crashed on it:
--   pending       handed out again, up to five times (the free check costs nothing), then staff
--   needs_claude  straight to staff, because Claude may already have been asked
-- Hands out nothing while checks are off.
create function public.checks_claim(p_limit int, p_lease_seconds int)
returns table (
  id bigint,
  version int,
  kind text,
  body text,
  context jsonb,
  new_account boolean,
  has_link boolean,
  repeated boolean,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id bigint;
  v_check public.content_checks;
  v_ids bigint[];
begin
  if not coalesce((select s.enabled from public.check_settings s), false) then
    return;
  end if;

  -- One caller at a time is enough for this part; the others skip it.
  if pg_try_advisory_xact_lock(hashtextextended('checks_claim:crashed', 0)) then
    for v_id in
      select k.id from public.content_checks k
      where k.lease_until <= now()
        and (k.status = 'needs_claude' or (k.status = 'pending' and public.check_tries_used(k)))
      order by k.id
      limit 20
    loop
      v_check := public.check_lock(v_id);
      if v_check.lease_until <= now()
         and (v_check.status = 'needs_claude' or (v_check.status = 'pending' and public.check_tries_used(v_check))) then
        perform public.check_to_staff(v_check, coalesce(v_check.reason, 'failed'));
      end if;
    end loop;
  end if;

  with picked as (
    select k.id from public.content_checks k
    where (k.status = 'pending' and not public.check_tries_used(k) and (k.lease_until is null or k.lease_until <= now()))
       or (k.status = 'needs_claude' and k.lease_until is null)
    -- lease_until stays set after a retry; new text clears it.
    order by k.priority, k.lease_until nulls first, k.created_at, k.id
    limit greatest(coalesce(p_limit, 0), 0)
    for update skip locked
  ), taken as (
    update public.content_checks k
      set lease_until = now() + make_interval(secs => greatest(coalesce(p_lease_seconds, 60), 1)),
          attempts = k.attempts + 1
      from picked where k.id = picked.id
      returning k.id
  )
  select array_agg(taken.id) into v_ids from taken;

  -- Nothing left to read (the text was cleared just as the backfill queued it).
  delete from public.content_checks k
    where k.id = any (v_ids) and coalesce(btrim(public.check_body(k), E' \t\r\n'), '') = '';

  return query
  select k.id, k.version, k.kind, b.body, public.check_context(k),
         public.is_new_account(k.user_id), public.contains_link(b.body),
         -- The same words by the same person on three or more things in 24 hours. Imports and posts
         -- from before the checks don't count. (updated_at is when the text last changed.)
         k.priority = 0 and (
           select count(*) from public.content_checks o
           where o.user_id = k.user_id and o.priority = 0 and o.updated_at > now() - interval '24 hours'
             and lower(btrim(public.check_body(o), E' \t\r\n')) = lower(btrim(b.body, E' \t\r\n'))
         ) >= 3,
         k.status
  from public.content_checks k
  cross join lateral (select public.check_body(k) as body) b
  where k.id = any (v_ids)
  order by k.priority, k.created_at, k.id;
end;
$$;

-- Answers one check. Returns false, and does nothing, when the text has changed since it was handed
-- out, the check is already answered or checks are off, so calling it again is always safe.
--   approve  show the text to everyone who could normally see it
--   reject   hide it, record an automatic removal, tell the author
--   claude   the free check isn't sure: wait for Claude. Only for a pending check, so a slow worker
--            can't send the same text to Claude again.
--   staff    wait for a person
--   retry    the free check is down for everyone: try again in a minute. Counts nothing. For a check that
--            waits for Claude, this and the next two mean staff, because Claude may already have been
--            asked.
--   busy     the free check works, but put this text off (too many requests, say): like retry, but
--            counted in busy_retries
--   failed   the free check works, but not on this text: like retry, but it uses up the attempt
-- After enough busy or failed answers (check_tries_used) checks_claim passes the text to staff.
create function public.checks_finish(p_id bigint, p_version int, p_outcome text, p_reason text) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check public.content_checks;
  v_outcome text := p_outcome;
begin
  if p_outcome is null or p_outcome not in ('approve', 'reject', 'claude', 'staff', 'retry', 'busy', 'failed') then
    raise exception 'invalid_outcome';
  end if;
  -- Someone at risk is never treated as breaking a rule: no removal, no notice, only a person.
  if v_outcome = 'reject' and public.check_report_reason(p_reason) = 'self_harm' then
    v_outcome := 'staff';
  end if;

  v_check := public.check_lock(p_id);
  if v_check.id is null or v_check.version is distinct from p_version
     or v_check.status not in ('pending', 'needs_claude')
     or (v_outcome = 'claude' and v_check.status <> 'pending')
     or not coalesce((select s.enabled from public.check_settings s), false) then
    return false;
  end if;

  case v_outcome
    when 'approve' then
      perform public.check_approve(v_check);
    when 'reject' then
      perform public.check_reject(v_check, p_reason, null);
    when 'staff' then
      perform public.check_to_staff(v_check, p_reason);
    when 'claude' then
      update public.content_checks k
        set status = 'needs_claude', reason = p_reason, lease_until = null, attempts = 0
        where k.id = v_check.id;
    when 'retry', 'busy', 'failed' then
      if v_check.status = 'needs_claude' then
        perform public.check_to_staff(v_check, coalesce(p_reason, v_check.reason, 'failed'));
      else
        update public.content_checks k
          set lease_until = now() + interval '1 minute',
              attempts = case when v_outcome = 'failed' then k.attempts else greatest(k.attempts - 1, 0) end,
              busy_retries = k.busy_retries + (case when v_outcome = 'busy' then 1 else 0 end)
          where k.id = v_check.id;
      end if;
  end case;
  return true;
end;
$$;

-- The free check answered. While this keeps being called, a long queue is just a long queue.
create function public.checks_free_ok() returns void
language sql
security definer
set search_path = ''
as $$
  -- The API refuses an update with no WHERE, even inside a function.
  update public.check_settings s set last_free_ok_at = now() where s.id
$$;

-- The free check has been down for outage_minutes (or has never worked): posts that have waited that
-- long are shown, if they are new posts by accounts that aren't new. They stay in the queue and are
-- checked when the service is back. Returns how many; at most 200 at a time.
create function public.checks_release_overdue() returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before timestamptz;
  v_last_ok timestamptz;
  v_id bigint;
  v_check public.content_checks;
  v_count int := 0;
begin
  select now() - make_interval(mins => s.outage_minutes), s.last_free_ok_at into v_before, v_last_ok
  from public.check_settings s
  where s.enabled;
  if not found or v_last_ok >= v_before then
    return 0;
  end if;
  for v_id in
    select k.id from public.content_checks k
    where k.status = 'pending' and k.priority = 0 and not k.shown_early and k.kind <> 'username'
      and k.updated_at < v_before and not public.is_new_account(k.user_id)
    order by k.id
    limit 200
  loop
    v_check := public.check_lock(v_id);
    -- Still the same after waiting for the locks?
    continue when v_check.id is null or v_check.status <> 'pending' or v_check.shown_early or v_check.updated_at >= v_before;
    perform public.check_show(v_check);
    update public.content_checks k set held_body = null, shown_early = true where k.id = v_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- For switching the checks off: set check_settings.enabled to false, then call this until it returns 0.
-- Each call shows up to p_limit of the posts still waiting, and forgets their checks, so they count as
-- never checked if the checks come back on. Text that was refused or waits for staff stays hidden.
-- Returns how many.
create function public.checks_release_all_held(p_limit int) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_check public.content_checks;
  v_count int := 0;
begin
  if (select s.enabled from public.check_settings s) then
    raise exception 'checks_still_on';
  end if;
  for v_id in
    select k.id from public.content_checks k where k.status in ('pending', 'needs_claude') order by k.id
    limit greatest(coalesce(p_limit, 0), 0)
  loop
    v_check := public.check_lock(v_id);
    continue when v_check.id is null or v_check.status not in ('pending', 'needs_claude');
    perform public.check_show(v_check);
    delete from public.content_checks k where k.id = v_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Queues text that was already public when the checks began, up to p_limit at a time, at the lowest
-- priority and without hiding it. Call it until it returns 0. Skips staff, and anything already
-- checked, removed or held.
create function public.checks_backfill(p_limit int) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if not coalesce((select s.enabled from public.check_settings s), false) then
    return 0;
  end if;
  insert into public.content_checks (kind, user_id, log_id, comment_id, list_id, title_id, idea_id, episode_id, priority)
  select x.kind, x.user_id, x.log_id, x.comment_id, x.list_id, x.title_id, x.idea_id, x.episode_id, 2
  from (
    select 'review' as kind, l.user_id, l.id as log_id, null::bigint as comment_id, null::bigint as list_id,
           null::bigint as title_id, null::bigint as idea_id, null::bigint as episode_id
      from public.logs l where l.review is not null
    union all
    select 'top5_note', l.user_id, l.id, null, null, null, null, k.episode_id
      from public.top5_picks k join public.logs l on l.id = k.log_id where k.note is not null
    union all
    select 'comment', m.author_id, null, m.id, null, null, null, null
      from public.comments m where m.removed_at is null and m.held_at is null
    union all
    select 'list', li.owner_id, null, null, li.id, null, null, null
      from public.lists li where li.removed_at is null and li.held_at is null
    union all
    -- Who wrote an old note isn't recorded; whoever added the title is the closest.
    select 'list_note', e.added_by, null, null, e.list_id, e.title_id, null, null
      from public.list_entries e where e.note is not null
    union all
    select 'idea', i.author_id, null, null, null, null, i.id, null
      from public.ideas i where i.removed_at is null and i.held_at is null and i.merged_into is null
    union all
    select v.kind, p.id, null, null, null, null, null, null
      from public.profiles p
      cross join lateral (values ('display_name', p.display_name), ('bio', p.bio), ('username', p.username::text)) as v (kind, words)
      where v.words is not null
  ) x
  where x.user_id is not null
    and not exists (select 1 from public.staff st where st.user_id = x.user_id)
    and not exists (
      select 1 from public.content_checks k
      where k.target_key = public.check_target_key(
        x.kind, x.user_id, x.log_id, x.comment_id, x.list_id, x.title_id, x.idea_id, x.episode_id)
    )
  limit greatest(coalesce(p_limit, 0), 0)
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- May Claude be called once, now? Yes also counts the call. Internal: the service asks through functions
-- that also write down what the call is about (checks_ask_claude, checks_triage_next).
-- Purposes: 'unclear', 'spoiler', 'triage'. The last 10 calls of a day are kept for unclear posts, and the
-- same share of the month's (10 of 50 a day: the last 200 of 1,000).
create function public.claude_reserve(p_purpose text) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.check_settings;
  v_today date;
  v_day_calls int;
  v_month_calls int;
  v_kept int := case when p_purpose = 'unclear' then 0 else 10 end;
begin
  -- The lock makes callers take turns, so two of them can't both take the last call.
  select s.* into v_settings from public.check_settings s for update;
  if not found or not v_settings.enabled or not v_settings.claude_enabled then
    return false;
  end if;
  v_today := (clock_timestamp() at time zone 'utc')::date;
  select coalesce(sum(u.calls) filter (where u.day = v_today), 0), coalesce(sum(u.calls), 0)
    into v_day_calls, v_month_calls
  from public.claude_usage u
  where u.day >= date_trunc('month', v_today)::date;
  if v_day_calls >= v_settings.claude_daily_limit - v_kept
     or v_month_calls >= v_settings.claude_monthly_limit
          - ceil(v_settings.claude_monthly_limit * v_kept / greatest(v_settings.claude_daily_limit, 1)::numeric) then
    return false;
  end if;
  insert into public.claude_usage as u (day, calls) values (v_today, 1)
  on conflict (day) do update set calls = u.calls + 1;
  return true;
end;
$$;

-- ---------------------------------------------------------------- saving text

-- Same as 20261220000000_checks_hold.sql, plus: words that were refused, or that wait for staff, stay
-- hidden when the same words are saved again, even with the checks switched off.
create or replace function public.hold_text(
  p_kind text,
  p_user uuid,
  p_old text,
  p_new text,
  p_log_id bigint default null,
  p_list_id bigint default null,
  p_title_id bigint default null,
  p_episode_id bigint default null
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table text;
  v_constraint text;
begin
  -- Checked text on its way back to its column.
  if coalesce(pg_catalog.current_setting('screenbuff.releasing', true), '') = 'on' then
    return p_new;
  end if;
  -- The same words as before, already public.
  if p_new = p_old then
    return p_new;
  end if;
  -- Refused, or waiting for staff, and saved again unchanged (a form sends the whole post).
  if exists (
    select 1 from public.content_checks k
    where k.target_key = public.check_target_key(p_kind, p_user, p_log_id,
            p_list_id => p_list_id, p_title_id => p_title_id, p_episode_id => p_episode_id)
      and k.user_id = p_user and k.status in ('needs_staff', 'rejected') and k.held_body = p_new
  ) then
    return null;
  end if;
  -- The text was taken away, or doesn't need a check: nothing is left to check.
  if p_new is null or btrim(p_new, E' \t\r\n') = '' or not public.text_needs_check(p_user) then
    perform public.drop_check(p_kind, p_user, p_log_id,
      p_list_id => p_list_id, p_title_id => p_title_id, p_episode_id => p_episode_id);
    return p_new;
  end if;
  -- The column's own length limit only sees the blank left behind, so it is applied here, with the
  -- same error.
  if char_length(p_new) > public.held_text_limit(p_kind) then
    select t.tab, t.con into v_table, v_constraint
    from (values
      ('review', 'logs', 'logs_review_length'),
      ('list_note', 'list_entries', 'list_entries_note_length'),
      ('top5_note', 'top5_picks', 'top5_picks_note_check'),
      ('display_name', 'profiles', 'profiles_display_name_length'),
      ('bio', 'profiles', 'profiles_bio_length')
    ) as t (kind, tab, con)
    where t.kind = p_kind;
    raise exception using
      errcode = '23514',
      message = format('new row for relation "%s" violates check constraint "%s"', v_table, v_constraint),
      schema = 'public', table = v_table, constraint = v_constraint;
  end if;
  -- The same words that are already waiting keep their place.
  if public.held_text(p_kind, p_user, p_log_id, p_list_id, p_title_id, p_episode_id) is distinct from p_new then
    perform public.enqueue_check(p_kind, p_user, p_new, p_log_id,
      p_list_id => p_list_id, p_title_id => p_title_id, p_episode_id => p_episode_id);
  end if;
  return null;
end;
$$;

-- Same as 20261220000000_checks_hold.sql, plus: a new or changed note follows the rules a review does
-- (not from a limited or suspended account, no links from a new one). Notes that stay the same, public
-- or waiting, and saves without notes are always fine.
create or replace function public.save_top5(p_title_id bigint, p_picks jsonb) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_log_id bigint;
  v_elem jsonb;
  v_ids bigint[] := '{}';
  v_notes text[] := '{}';
  v_note text;
  v_id bigint;
  v_n int;
  v_old jsonb;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_picks is null or jsonb_typeof(p_picks) is distinct from 'array' then
    raise exception 'top5_invalid';
  end if;

  -- Lock the caller's show log so two saves can't interleave.
  select l.id into v_log_id
  from public.logs l
  where l.user_id = uid and l.title_id = p_title_id and l.kind = 'show'
  for update;
  if v_log_id is null then
    raise exception 'top5_needs_review';
  end if;

  v_n := jsonb_array_length(p_picks);
  if v_n > 5 then
    raise exception 'top5_too_many';
  end if;

  for v_elem in select * from jsonb_array_elements(p_picks) loop
    if jsonb_typeof(v_elem) is distinct from 'object'
       or (v_elem ->> 'episode_id') is null
       or (v_elem ->> 'episode_id') !~ '^[0-9]{1,18}$'
       or jsonb_typeof(v_elem -> 'episode_id') is distinct from 'number'
       or jsonb_typeof(coalesce(v_elem -> 'note', 'null'::jsonb)) not in ('null', 'string') then
      raise exception 'top5_invalid';
    end if;
    v_id := (v_elem ->> 'episode_id')::bigint;
    v_note := nullif(btrim(v_elem ->> 'note', E' \t\r\n'), '');
    if char_length(v_note) > 140 then
      raise exception 'top5_note_too_long';
    end if;
    if v_id = any (v_ids) then
      raise exception 'top5_duplicate';
    end if;
    v_ids := v_ids || v_id;
    v_notes := v_notes || v_note;
  end loop;

  -- Every episode must belong to this show.
  if (
    select count(*) from public.episodes e where e.id = any (v_ids) and e.title_id = p_title_id
  ) <> v_n then
    raise exception 'top5_wrong_show';
  end if;

  -- The public notes before this save, by episode.
  select coalesce(jsonb_object_agg(k.episode_id, k.note), '{}') into v_old
  from public.top5_picks k where k.log_id = v_log_id;

  if not public.is_staff() then
    for i in 1..v_n loop
      continue when v_notes[i] is null
        or v_notes[i] = coalesce(v_old ->> v_ids[i]::text, public.held_text('top5_note', uid, v_log_id, p_episode_id => v_ids[i]));
      perform public.assert_can_post(uid);
      if public.contains_link(v_notes[i]) and public.is_new_account(uid) then
        raise exception 'links_not_allowed_yet';
      end if;
    end loop;
  end if;

  -- Picks that are gone take their waiting notes with them.
  delete from public.content_checks c
    where c.kind = 'top5_note' and c.log_id = v_log_id and c.episode_id <> all (v_ids);

  delete from public.top5_picks where log_id = v_log_id;
  insert into public.top5_picks (log_id, rank, episode_id, note)
  select v_log_id, i::smallint, v_ids[i],
         public.hold_text('top5_note', uid, v_old ->> v_ids[i]::text, v_notes[i], v_log_id, p_episode_id => v_ids[i])
  from generate_series(1, v_n) as i;
end;
$$;

-- ---------------------------------------------------------------- staff: deciding a check

-- Approve or remove a 'check:<id>' case. p_version is the version mod_case showed, so text that changed
-- in the meantime isn't decided unread (case_not_found). Removing hides the text, tells the author and
-- can be undone. It is a strike only if staff say so: p_strike is warn, limit, suspend or ban.
-- Text the checks removed by themselves can be given a strike the same way, once; it is already hidden
-- and its author already told, so only the strike is added.
-- Open reports on the same review, comment, list or idea are settled too: by a removal all of them, by
-- an approval those about these same words. Reports on a whole profile are left for staff, because they
-- cover more than the one name or bio.
-- Someone who may be at risk is never treated as breaking a rule: whatever p_reason says, a check with the
-- reason 'risk' can be approved or removed, but never with a strike (invalid_action).
create function public.mod_check_decide(
  p_id bigint,
  p_approve boolean,
  p_reason text,
  p_version int,
  p_strike text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_check public.content_checks;
  v_text text;
  v_notice text;
  v_reason text := p_reason;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if p_approve is null or (p_strike is not null and (p_approve or p_strike not in ('warn', 'limit', 'suspend', 'ban'))) then
    raise exception 'invalid_action';
  end if;
  -- Reports first, then the post: the same order as mod_act.
  perform 1 from public.reports r
  where r.status = 'open'
    and r.target_kind || ':' || (r.snapshot ->> 'id') = (select k.target_key from public.content_checks k where k.id = p_id)
  for update;
  v_check := public.check_lock(p_id);
  if v_check.id is null or v_check.version is distinct from p_version then
    raise exception 'case_not_found';
  end if;
  if v_check.status <> 'needs_staff' and (
    p_strike is null or public.check_auto_removal(v_check) is null or public.check_has_strike(v_check)
  ) then
    raise exception 'case_not_found';
  end if;
  if 'self_harm' in (public.check_report_reason(p_reason), public.check_report_reason(v_check.reason)) then
    if p_strike is not null then
      raise exception 'invalid_action';
    end if;
    v_reason := 'risk';
  end if;

  v_text := public.check_body(v_check);
  if v_check.status = 'rejected' then
    select s.notice into v_notice
    from public.mod_strike(me, v_check.user_id, p_strike, v_check.kind,
                           public.check_report_reason(coalesce(v_reason, v_check.reason)), v_check.id, v_check.version) s;
    if v_notice is not null then
      insert into public.account_notices (user_id, message) values (v_check.user_id, v_notice);
    end if;
  elsif p_approve then
    perform public.check_approve(v_check);
    insert into public.moderation_actions
      (staff_id, target_user_id, action, target_kind, log_id, comment_id, list_id, idea_id, reason, check_id)
    values (me, v_check.user_id, 'dismiss', v_check.kind, v_check.log_id, v_check.comment_id, v_check.list_id, v_check.idea_id,
            p_reason, v_check.id);
  else
    perform public.check_reject(v_check, v_reason, me, p_strike);
  end if;

  update public.reports r
    set status = case when p_approve then 'dismissed' else 'actioned' end, resolved_at = now()
    where r.status = 'open' and r.target_kind || ':' || (r.snapshot ->> 'id') = v_check.target_key
      and (not p_approve or public.report_text(r.target_kind, r.snapshot) = v_text);
end;
$$;

-- How the checks are doing, for the Moderation screen. waiting: everything not answered yet. delayed: a
-- new post (not an import or an old one) has waited longer than outage_minutes.
create function public.mod_checks_status() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  if not public.is_staff() then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'waiting', (select count(*)::int from public.content_checks k where k.status in ('pending', 'needs_claude')),
      'delayed', exists (
        select 1 from public.content_checks k
        where k.status in ('pending', 'needs_claude') and k.priority = 0
          and k.updated_at < now() - make_interval(mins => s.outage_minutes)
      ),
      'claude_enabled', s.claude_enabled,
      'claude_today', coalesce((select u.calls from public.claude_usage u where u.day = v_today), 0),
      'claude_month', coalesce((select sum(u.calls)::int from public.claude_usage u where u.day >= date_trunc('month', v_today)::date), 0),
      'claude_daily_limit', s.claude_daily_limit,
      'claude_monthly_limit', s.claude_monthly_limit
    )
    from public.check_settings s
  );
end;
$$;

-- ---------------------------------------------------------------- staff: the queue and its cases

-- Same as 20261218000002_idea_reports.sql, plus: a case for each check that waits for staff. Its kind is
-- the kind of text, it has no reports, and 'risk' ranks and reads as "Someone may be at risk".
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
  union all
  select
    'check:' || k.id, k.kind, k.user_id, p.username::text,
    public.report_reason_weight(public.check_report_reason(k.reason)), 0, public.check_report_reason(k.reason),
    left(public.check_body(k), 200),
    k.updated_at
  from public.content_checks k
  left join public.profiles p on p.id = k.user_id
  where k.status = 'needs_staff'
  -- Score, then the oldest, then the key.
  order by 5 desc, 9 asc, 1;
end;
$$;

-- Same as 20261211000001_moderation.sql, plus: checks that wait for staff.
create or replace function public.mod_open_count() returns int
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
  ) + (
    select count(*)::int from public.content_checks k where k.status = 'needs_staff'
  );
end;
$$;

-- Same as 20261220000000_checks_hold.sql, plus: 'check:<id>' cases, for checks that wait for staff and
-- for what the checks removed by themselves. The text and what it is about are in current_content and
-- snapshot, and any open reports on the same post in reports. For every case, check is how the post's
-- own check stands (null if it has none). hidden: whether a check keeps it from everyone but its author.
-- A profile has a check for each part, so hidden_parts names the hidden ones (display_name, bio) and
-- open_parts those that are still public while their check is open.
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

-- Same as 20261220000000_checks_hold.sql, plus: dismissing a report also settles the post's check, if it is
-- about the words that were reported (newer words keep their own case). One that waits for staff is
-- approved; words the checks removed by themselves are put back, as mod_undo does. Removing the post
-- already settles its check. The removal notice and the strikes come from mod_removal_notice() and
-- mod_strike(), shared with the checks. Reported self-harm ('self_harm') gets the kind notice too, but can
-- carry a strike, because encouraging it breaks the rules; the checks' own reason 'risk' never can.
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
              v_snap, p_reason)
      returning id into v_id;
      v_first := coalesce(v_first, v_id);
      v_parts := v_parts || public.mod_removal_notice(v_what, p_reason);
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

-- Same as 20261211000001_moderation.sql, plus: whether the checks did it by themselves, and the hidden
-- text (its first 200 characters) while undoing would still bring it back. check_id is set while staff can
-- add a strike to what the checks removed, by opening it as a case ('check:<id>'): once. New columns in the result mean it has to be
-- dropped first.
drop function public.mod_recent(int);
create function public.mod_recent(p_limit int default 50)
returns table (
  id bigint,
  action text,
  username text,
  target_kind text,
  reason text,
  created_at timestamptz,
  undone_at timestamptz,
  automatic boolean,
  preview text,
  check_id bigint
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
         m.created_at, m.undone_at, m.automatic,
         left(case when m.target_kind = 'username' then m.snapshot ->> 'username' else public.check_body(k) end, 200),
         case when m.automatic and m.undone_at is null and not public.check_has_strike(k) then k.id end
  from public.moderation_actions m
  left join public.content_checks k
    on k.id = m.check_id and m.action = 'remove' and k.status = 'rejected' and k.version = (m.snapshot ->> 'version')::int
  left join public.profiles p on p.id = m.target_user_id
  order by m.created_at desc, m.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Same as 20261220000000_checks_hold.sql, plus: undoing what a check removed approves that exact text. If
-- the author has changed or deleted it since, there is nothing to put back (nothing_to_undo). A username
-- goes back the way it does for a removed profile, but if its owner has picked another by now, they
-- aren't told that something was put back.
create or replace function public.mod_undo(p_action_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  a public.moderation_actions;
  v_old text;
  v_check public.content_checks;
  v_checks_on boolean := coalesce((select s.enabled from public.check_settings s), false);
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
    if a.check_id is not null and a.target_kind <> 'username' then
      v_check := public.check_lock(a.check_id);
      if v_check.id is null or v_check.status <> 'rejected' or v_check.version <> (a.snapshot ->> 'version')::int then
        raise exception 'nothing_to_undo';
      end if;
      perform public.check_approve(v_check);
    elsif a.target_kind = 'review' and v_checks_on and coalesce((a.snapshot ->> 'held')::boolean, false) then
      perform public.enqueue_check('review', l.user_id, a.snapshot ->> 'review', l.id)
        from public.logs l where l.id = a.log_id and l.review is null;
      delete from public.log_review_removals rr where rr.log_id = a.log_id;
    elsif a.target_kind = 'review' then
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
    elsif a.target_kind in ('profile', 'username') then
      v_old := a.snapshot ->> 'username';
      if coalesce((a.snapshot ->> 'reserved_added')::boolean, false) then
        delete from public.reserved_usernames r where r.name operator(extensions.=) v_old::extensions.citext;
      end if;
      update public.profiles p
        set username = case
              when p.username is null and v_old is not null
                   and not exists (
                     select 1 from public.profiles o
                     where o.username operator(extensions.=) v_old::extensions.citext and o.id <> p.id
                   )
                then v_old::extensions.citext
              else p.username
            end
        where p.id = a.target_user_id;
      -- One column at a time, and only where there is something to put back and nothing newer.
      update public.profiles p
        set display_name = coalesce(a.snapshot ->> 'display_name', case when not v_checks_on then a.snapshot ->> 'held_display_name' end)
        where p.id = a.target_user_id and p.display_name is null
          and public.held_text('display_name', p.id) is null;
      update public.profiles p
        set bio = coalesce(a.snapshot ->> 'bio', case when not v_checks_on then a.snapshot ->> 'held_bio' end)
        where p.id = a.target_user_id and p.bio is null
          and public.held_text('bio', p.id) is null;
      if v_checks_on then
        perform public.enqueue_check(h.kind, p.id, h.body)
          from public.profiles p
          cross join lateral (values
            ('display_name', p.display_name, a.snapshot ->> 'held_display_name'),
            ('bio', p.bio, a.snapshot ->> 'held_bio')
          ) as h (kind, shown, body)
          where p.id = a.target_user_id and h.shown is null and h.body is not null
            and public.held_text(h.kind, p.id) is null;
      end if;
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

  if a.action = 'remove' and a.target_kind = 'username' and not exists (
    select 1 from public.profiles p where p.id = a.target_user_id and p.username::text = v_old
  ) then
    return;
  end if;
  insert into public.account_notices (user_id, message)
  values (a.target_user_id, 'We looked again and put things back. Sorry about that.');
end;
$$;

-- ---------------------------------------------------------------- privileges

-- Only the functions above use these. (Re-created functions keep their grants.)
revoke execute on function
  public.check_body(public.content_checks),
  public.check_context(public.content_checks),
  public.check_report_reason(text),
  public.report_text(text, jsonb),
  public.mod_removal_notice(text, text),
  public.check_lock(bigint),
  public.check_write(public.content_checks, text),
  public.check_show(public.content_checks),
  public.check_hide(public.content_checks),
  public.check_approve(public.content_checks),
  public.check_to_staff(public.content_checks, text),
  public.check_tries_used(public.content_checks),
  public.check_reject(public.content_checks, text, uuid, text),
  public.check_auto_removal(public.content_checks),
  public.check_hidden(public.content_checks),
  public.check_has_strike(public.content_checks),
  public.mod_strike(uuid, uuid, text, text, text, bigint, int)
  from public, anon, authenticated;

-- Only the checking service.
revoke execute on function
  public.checks_claim(int, int),
  public.checks_finish(bigint, int, text, text),
  public.checks_free_ok(),
  public.checks_release_overdue(),
  public.checks_release_all_held(int),
  public.checks_backfill(int)
  from public, anon, authenticated;
grant execute on function
  public.checks_claim(int, int),
  public.checks_finish(bigint, int, text, text),
  public.checks_free_ok(),
  public.checks_release_overdue(),
  public.checks_release_all_held(int),
  public.checks_backfill(int)
  to service_role;
-- Not even the service: only through the functions that write down what a call was about.
revoke execute on function public.claude_reserve(text) from public, anon, authenticated, service_role;

-- Staff: signed-in people can call these, and each one checks is_staff() first.
revoke execute on function
  public.mod_check_decide(bigint, boolean, text, int, text), public.mod_checks_status(), public.mod_recent(int)
  from public, anon;
grant execute on function
  public.mod_check_decide(bigint, boolean, text, int, text), public.mod_checks_status(), public.mod_recent(int)
  to authenticated;
