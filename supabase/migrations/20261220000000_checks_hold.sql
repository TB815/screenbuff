-- Automatic safety checks, part 1: new text is held until it is checked
-- (docs/superpowers/specs/2026-12-19-automatic-checks-design.md).
--  * Everything is switched off until check_settings.enabled is true. Off = exactly as before.
--  * Reviews, list notes, Top 5 notes, display names and bios: the words a person types go into
--    content_checks and the public column stays blank, so nothing that reads the column can show them.
--  * Comments, lists and ideas: the row is marked held_at, and only its author sees it.
--  * Usernames are never held, because an account needs one. A new one is only queued for a check.
--  * A person can read the words of their own that are waiting, and nothing else in the queue.
-- The functions that do the checking and let text through come in the next migration.
--
-- Letting column text through: set the transaction-local flag screenbuff.releasing to 'on', write the
-- column, set it back to 'off'. Like screenbuff.importing, the API has no way to set it.
-- Letting a comment, list or idea through: set held_at to null. Waiting notifications then go out by
-- themselves, once.
--
-- Backward-compatible: new tables and columns. The functions re-created here are their latest
-- definitions with the held rule added. Five change a little more, and say so where they are:
-- idea_visible (always answers yes or no), comments_notify and list_collaborators_notify (the sending
-- moved to functions of its own), save_top5 (compares each note with the one it replaces) and
-- mod_undo (puts a name and bio back one at a time).

-- ---------------------------------------------------------------- tables

-- One row, read and changed only by the functions and the service role.
create table public.check_settings (
  id boolean primary key default true constraint check_settings_one_row check (id),
  enabled boolean not null default false,
  claude_enabled boolean not null default false,
  claude_daily_limit int not null default 50,
  claude_monthly_limit int not null default 1000,
  -- The most calls about one person's words in 24 hours, for each purpose.
  claude_person_unclear int not null default 5,
  claude_person_spoiler int not null default 3,
  claude_person_triage int not null default 3,
  outage_minutes int not null default 60,
  last_free_ok_at timestamptz null
);
insert into public.check_settings default values;

-- What a check is about, as one piece of text ("review:12"), so each thing has one check. Internal.
create function public.check_target_key(
  p_kind text,
  p_user uuid,
  p_log_id bigint default null,
  p_comment_id bigint default null,
  p_list_id bigint default null,
  p_title_id bigint default null,
  p_idea_id bigint default null,
  p_episode_id bigint default null
) returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_kind = 'review' then 'review:' || p_log_id::text
    when p_kind = 'comment' then 'comment:' || p_comment_id::text
    when p_kind = 'list' then 'list:' || p_list_id::text
    when p_kind = 'list_note' then 'list_note:' || p_list_id::text || ':' || p_title_id::text
    when p_kind = 'top5_note' then 'top5_note:' || p_log_id::text || ':' || p_episode_id::text
    when p_kind = 'idea' then 'idea:' || p_idea_id::text
    when p_kind in ('display_name', 'bio', 'username') then p_kind || ':' || p_user::text
  end
$$;

-- The longest text each kind may have: the same limits as the columns the text belongs to. Null for
-- kinds that keep their text in their own row. Internal.
create function public.held_text_limit(p_kind text) returns int
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'review' then 20000
    when 'list_note' then 280
    when 'top5_note' then 140
    when 'display_name' then 50
    when 'bio' then 300
  end
$$;

-- The links to logs, comments, lists, notes and ideas are tested at the end of the transaction,
-- because a check is written just before the row it points at.
create table public.content_checks (
  id bigint generated always as identity primary key,
  kind text not null constraint content_checks_kind check (
    kind in ('review', 'comment', 'list', 'list_note', 'top5_note', 'display_name', 'bio', 'username', 'idea')
  ),
  -- Who wrote the text.
  user_id uuid not null references public.profiles (id) on delete cascade,
  log_id bigint null references public.logs (id) on delete cascade deferrable initially deferred,
  comment_id bigint null references public.comments (id) on delete cascade deferrable initially deferred,
  list_id bigint null references public.lists (id) on delete cascade deferrable initially deferred,
  -- Only for a list note: which title on the list it is about.
  title_id bigint null,
  idea_id bigint null references public.ideas (id) on delete cascade deferrable initially deferred,
  -- Only for a Top 5 note: which of the log's picks it is about. Not linked to the pick itself, because
  -- every save deletes and re-adds the picks: save_top5 drops the checks of picks that are gone.
  episode_id bigint null,
  -- Goes up every time the text changes, so an answer about older text can't let newer text through.
  version int not null default 1,
  -- The waiting words of a review, list note, Top 5 note, display name or bio. Null for the other
  -- kinds, whose text stays in its own row.
  held_body text null constraint content_checks_held_body_length check (
    held_body is null or char_length(held_body) <= coalesce(public.held_text_limit(kind), -1)
  ),
  status text not null default 'pending' constraint content_checks_status check (
    status in ('pending', 'needs_claude', 'needs_staff', 'approved', 'rejected')
  ),
  -- 0 new, 1 import, 2 already public when checks began.
  priority int not null default 0 constraint content_checks_priority check (priority between 0 and 2),
  shown_early boolean not null default false,
  reason text null,
  lease_until timestamptz null,
  attempts int not null default 0,
  -- How often the free check put this text off while it was working for others (20261220000001).
  busy_retries int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Not null also means every kind must come with the thing it is about.
  target_key text not null generated always as (
    public.check_target_key(kind, user_id, log_id, comment_id, list_id, title_id, idea_id, episode_id)
  ) stored constraint content_checks_one_per_target unique,
  -- A title taken off a list takes its waiting note with it.
  constraint content_checks_list_note_fkey foreign key (list_id, title_id)
    references public.list_entries (list_id, title_id) on delete cascade deferrable initially deferred
);

create index content_checks_user_idx on public.content_checks (user_id);
create index content_checks_log_idx on public.content_checks (log_id) where log_id is not null;
create index content_checks_comment_idx on public.content_checks (comment_id) where comment_id is not null;
create index content_checks_list_idx on public.content_checks (list_id, title_id) where list_id is not null;
create index content_checks_idea_idx on public.content_checks (idea_id) where idea_id is not null;
create index content_checks_waiting_idx on public.content_checks (priority, created_at)
  where status in ('pending', 'needs_claude');

-- When the row was held; null = anyone who could normally see it can. Clients have no grant to write
-- any of these.
alter table public.comments add column held_at timestamptz null;
alter table public.lists add column held_at timestamptz null;
alter table public.ideas add column held_at timestamptz null;

-- When a comment's notifications (or a list invite) went out, so they go out once. Everything that
-- exists today has already been sent.
alter table public.comments add column notified_at timestamptz null;
update public.comments set notified_at = now();
alter table public.list_collaborators add column notified_at timestamptz null;
update public.list_collaborators set notified_at = now();
-- Not for clients: a late time would hint that something was held. So they get every other column by name
-- (never select=* on these two). A column added later needs its own grant.
revoke select on public.comments, public.list_collaborators from anon, authenticated;
grant select (id, author_id, log_id, list_id, body, created_at, hidden_at, removed_at, held_at) on public.comments to anon, authenticated;
grant select (list_id, user_id, status, invited_at) on public.list_collaborators to anon, authenticated;

-- ---------------------------------------------------------------- RLS + privileges

alter table public.check_settings enable row level security;
alter table public.content_checks enable row level security;

create policy content_checks_select_own on public.content_checks
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.check_settings, public.content_checks from anon, authenticated;
grant select (kind, log_id, comment_id, list_id, title_id, idea_id, episode_id, held_body, status)
  on public.content_checks to authenticated;

-- ---------------------------------------------------------------- helpers (all internal)

-- Does new text by this person have to wait? Not while checks are off, not for staff, and not for
-- text with nobody behind it (a team idea).
create function public.text_needs_check(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null
     and coalesce((select s.enabled from public.check_settings s), false)
     and not public.is_staff()
     and not exists (select 1 from public.staff st where st.user_id = p_user)
$$;

-- Puts text in the queue, or puts changed text back at the start: a higher version, and nothing left
-- of an earlier answer.
create function public.enqueue_check(
  p_kind text,
  p_user uuid,
  p_held text default null,
  p_log_id bigint default null,
  p_comment_id bigint default null,
  p_list_id bigint default null,
  p_title_id bigint default null,
  p_idea_id bigint default null,
  p_episode_id bigint default null
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.content_checks as c
    (kind, user_id, held_body, log_id, comment_id, list_id, title_id, idea_id, episode_id, priority)
  values (
    p_kind, p_user, p_held, p_log_id, p_comment_id, p_list_id, p_title_id, p_idea_id, p_episode_id,
    case when coalesce(pg_catalog.current_setting('screenbuff.importing', true), '') = 'on' then 1 else 0 end
  )
  on conflict (target_key) do update
    set user_id = excluded.user_id,
        held_body = excluded.held_body,
        version = c.version + 1,
        status = 'pending',
        priority = excluded.priority,
        shown_early = false,
        reason = null,
        lease_until = null,
        attempts = 0,
        busy_retries = 0,
        updated_at = now()
$$;

-- Forgets a check, and the held words with it.
create function public.drop_check(
  p_kind text,
  p_user uuid,
  p_log_id bigint default null,
  p_comment_id bigint default null,
  p_list_id bigint default null,
  p_title_id bigint default null,
  p_idea_id bigint default null,
  p_episode_id bigint default null
) returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.content_checks c
  where c.target_key = public.check_target_key(
    p_kind, p_user, p_log_id, p_comment_id, p_list_id, p_title_id, p_idea_id, p_episode_id)
$$;

-- The words of p_user that are waiting, or null.
create function public.held_text(
  p_kind text,
  p_user uuid,
  p_log_id bigint default null,
  p_list_id bigint default null,
  p_title_id bigint default null,
  p_episode_id bigint default null
) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select c.held_body
  from public.content_checks c
  where c.user_id = p_user
    and c.target_key = public.check_target_key(
      p_kind, p_user, p_log_id, null, p_list_id, p_title_id, null, p_episode_id)
$$;

-- Decides what the public column gets when someone writes p_new over p_old: the text itself, or null
-- while it waits in the queue.
create function public.hold_text(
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

-- ---------------------------------------------------------------- reviews

-- Triggers on one table run in name order: this comes after logs_before_write (blank = null) and
-- logs_moderation_rules (links, limited accounts, removed reviews), so those see the typed text.
-- "update of review" matters: changing only the rating must leave waiting words alone.
create function public.logs_text_hold() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.review := public.hold_text(
    'review', new.user_id, case when tg_op = 'UPDATE' then old.review end, new.review, new.id);
  return new;
end;
$$;

create trigger logs_text_hold
  before insert or update of review on public.logs
  for each row execute function public.logs_text_hold();

-- Same as 20261127000000_logs.sql, plus: letting a held review through isn't an edit.
create or replace function public.logs_save_revision() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('screenbuff.releasing', true), '') = 'on' then
    return new;
  end if;
  insert into public.log_revisions (log_id, rating, review, contains_spoilers)
  values (old.id, old.rating, old.review, old.contains_spoilers);
  return new;
end;
$$;

-- Same as 20261212000000_audit_fixes.sql, plus: the rules about typing (links, limited and suspended
-- accounts) ran when the text was typed, so they don't stop checked text from being let through. A
-- removed review still can't come back that way.
create or replace function public.logs_moderation_rules() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_importing boolean := coalesce(pg_catalog.current_setting('screenbuff.importing', true), '') = 'on';
  v_releasing boolean := coalesce(pg_catalog.current_setting('screenbuff.releasing', true), '') = 'on';
begin
  if tg_op = 'UPDATE' and old.review is null and new.review is not null and not public.is_staff()
     and exists (select 1 from public.log_review_removals rr where rr.log_id = new.id) then
    if v_importing or v_releasing then
      new.review := null;
    else
      raise exception 'review_removed';
    end if;
  end if;
  if v_releasing then
    return new;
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

-- ---------------------------------------------------------------- display names, bios, usernames

-- One trigger per column, each "update of" its own, so saving a name leaves a waiting bio alone.
-- (Profiles are only ever created blank, by the sign-up trigger.)
create function public.profiles_text_hold() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_argv[0] = 'bio' then
    new.bio := public.hold_text('bio', new.id, old.bio, new.bio);
  else
    new.display_name := public.hold_text('display_name', new.id, old.display_name, new.display_name);
  end if;
  return new;
end;
$$;

create trigger profiles_text_hold_bio
  before update of bio on public.profiles
  for each row execute function public.profiles_text_hold('bio');
create trigger profiles_text_hold_display_name
  before update of display_name on public.profiles
  for each row execute function public.profiles_text_hold('display_name');

-- A username works at once and is checked right after.
create function public.profiles_username_check() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.username is not null and public.text_needs_check(new.id) then
    perform public.enqueue_check('username', new.id);
  else
    perform public.drop_check('username', new.id);
  end if;
  return null;
end;
$$;

create trigger profiles_username_check
  after update of username on public.profiles
  for each row
  when (old.username::text is distinct from new.username::text)
  execute function public.profiles_username_check();

-- Same as 20261212000000_audit_fixes.sql, plus: not while checked text is being let through.
create or replace function public.profiles_moderation_rules() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('screenbuff.releasing', true), '') = 'on' then
    return new;
  end if;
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

-- ---------------------------------------------------------------- list notes

-- The writer is whoever is signed in (a collaborator can rewrite a note); an import has nobody signed
-- in, so it is the person who added the title.
create function public.list_entries_text_hold() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.note := public.hold_text(
    'list_note', coalesce((select auth.uid()), new.added_by),
    case when tg_op = 'UPDATE' then old.note end, new.note,
    null, new.list_id, new.title_id);
  return new;
end;
$$;

create trigger list_entries_text_hold
  before insert or update of note on public.list_entries
  for each row execute function public.list_entries_text_hold();

-- ---------------------------------------------------------------- Top 5 notes

-- Same as 20261128000000_top5_favorites.sql, plus: a new or changed note waits for a check. Every save
-- deletes and re-adds the picks, so each note is compared with the one its episode had before: moving
-- an episode up or down changes nothing about its note. This is the only thing that writes picks.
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

-- ---------------------------------------------------------------- comments, lists, ideas

-- For all three tables. The arguments are the kind, then the columns that hold its text.
create function public.row_text_hold() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := tg_argv[0];
  v_new jsonb := to_jsonb(new);
  v_old jsonb;
  v_user uuid := coalesce(v_new ->> 'author_id', v_new ->> 'owner_id')::uuid;
  v_comment bigint := case when v_kind = 'comment' then new.id end;
  v_list bigint := case when v_kind = 'list' then new.id end;
  v_idea bigint := case when v_kind = 'idea' then new.id end;
begin
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    if not exists (
      select 1 from unnest(tg_argv[1:]) as col where v_new -> col is distinct from v_old -> col
    ) then
      return new;
    end if;
  end if;
  if public.text_needs_check(v_user) then
    new.held_at := now();
    perform public.enqueue_check(v_kind, v_user, null, null, v_comment, v_list, null, v_idea);
  else
    new.held_at := null;
    perform public.drop_check(v_kind, v_user, null, v_comment, v_list, null, v_idea);
  end if;
  return new;
end;
$$;

create trigger comments_text_hold
  before insert or update of body on public.comments
  for each row execute function public.row_text_hold('comment', 'body');
create trigger lists_text_hold
  before insert or update of name, description on public.lists
  for each row execute function public.row_text_hold('list', 'name', 'description');
create trigger ideas_text_hold
  before insert or update of title, body on public.ideas
  for each row execute function public.row_text_hold('idea', 'title', 'body');

-- A moderator removed the row: its check goes, so no answer can let it through afterwards. Put back
-- (undo) while it was still held: it waits for a check again. If checks are off by then, it shows.
create function public.removal_follow_check() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := tg_argv[0];
  v_row jsonb := to_jsonb(new);
  v_user uuid := coalesce(v_row ->> 'author_id', v_row ->> 'owner_id')::uuid;
  v_comment bigint := case when v_kind = 'comment' then new.id end;
  v_list bigint := case when v_kind = 'list' then new.id end;
  v_idea bigint := case when v_kind = 'idea' then new.id end;
begin
  if new.removed_at is not null then
    perform public.drop_check(v_kind, v_user, null, v_comment, v_list, null, v_idea);
  elsif new.held_at is not null then
    if not (select s.enabled from public.check_settings s) then
      new.held_at := null;
    elsif v_user is not null then
      perform public.enqueue_check(v_kind, v_user, null, null, v_comment, v_list, null, v_idea);
    end if;
  end if;
  return new;
end;
$$;

create trigger comments_text_hold_removed
  before update of removed_at on public.comments
  for each row when (old.removed_at is distinct from new.removed_at)
  execute function public.removal_follow_check('comment');
create trigger lists_text_hold_removed
  before update of removed_at on public.lists
  for each row when (old.removed_at is distinct from new.removed_at)
  execute function public.removal_follow_check('list');
create trigger ideas_text_hold_removed
  before update of removed_at on public.ideas
  for each row when (old.removed_at is distinct from new.removed_at)
  execute function public.removal_follow_check('idea');

-- An idea outlives its author's account, without their name. One that is still held goes with the
-- account instead: its check is deleted with the author, so nothing could ever let it through.
-- Anything merged into it was already off the board with it, and stays off.
create function public.profiles_delete_held_ideas() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ideas i
    set merged_into = null, removed_at = coalesce(i.removed_at, now())
    from public.ideas h
    where i.merged_into = h.id and h.author_id = old.id and h.held_at is not null;
  delete from public.ideas i where i.author_id = old.id and i.held_at is not null;
  return old;
end;
$$;

create trigger profiles_delete_held_ideas
  before delete on public.profiles
  for each row execute function public.profiles_delete_held_ideas();

-- ---------------------------------------------------------------- who sees a held comment

-- Same as 20261211000001_moderation.sql, plus: a held comment only to its author (not even to the
-- owner of the review or list), and a held list's comments only to the list's owner.
create or replace function public.comment_visible_to_me(p_comment_id bigint) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select
      (c.removed_at is null or c.author_id = (select auth.uid()))
      and (c.held_at is null or c.author_id = (select auth.uid()))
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
          else coalesce((select li.removed_at is not null or li.held_at is not null from public.lists li where li.id = c.list_id), false)
        end as target_removed
    ) x
    where c.id = p_comment_id
  ), false)
$$;

-- Same as 20261204000000_comments_notifications.sql, plus: the owner of the review or list can't
-- delete (or learn of) a held comment.
create or replace function public.can_delete_comment(p_comment_id bigint) returns boolean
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
        or (c.held_at is null and (
          exists (select 1 from public.logs l where l.id = c.log_id and l.user_id = (select auth.uid()))
          or exists (select 1 from public.lists li where li.id = c.list_id and li.owner_id = (select auth.uid()))
        ))
      )
  )
$$;

-- Same as 20261211000000_blocks_mutes.sql, plus: nor hide one.
create or replace function public.hide_comment(p_comment_id bigint, p_hidden boolean) returns void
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
      and (c.held_at is null or c.author_id = uid)
      and (
        exists (select 1 from public.logs l where l.id = c.log_id and l.user_id = uid)
        or exists (select 1 from public.lists li where li.id = c.list_id and li.owner_id = uid)
      );
  if not found then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------- who sees a held list

-- Only its owner, like a removed list. list_entries, list_likes, feed and search read lists through
-- this policy, so they follow it.
alter policy lists_select_visible on public.lists
  using (
    public.can_see_user(owner_id)
    and (removed_at is null or owner_id = (select auth.uid()))
    and (held_at is null or owner_id = (select auth.uid()))
  );

-- Is the caller on this list, and is it out of its check? Says nothing about any other list.
create function public.on_shown_list(p_list_id bigint) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.list_collaborators c
    join public.lists l on l.id = c.list_id
    where c.list_id = p_list_id and c.user_id = (select auth.uid()) and l.held_at is null
  )
$$;

revoke execute on function public.on_shown_list(bigint) from public;
grant execute on function public.on_shown_list(bigint) to anon, authenticated;

-- Same as 20261206000000_list_privacy.sql, plus: your own invite to (or place on) a held list is
-- hidden from you until the list passes.
alter policy list_collaborators_select_visible on public.list_collaborators
  using (
    (user_id = (select auth.uid()) and public.on_shown_list(list_id))
    or exists (
      select 1 from public.lists l
      where l.id = list_collaborators.list_id
        and (
          l.owner_id = (select auth.uid())
          or (
            list_collaborators.status = 'accepted'
            and public.can_see_user(l.owner_id)
            and public.can_see_user(list_collaborators.user_id)
          )
        )
    )
  );

-- Same as 20261203000000_lists.sql, plus: a collaborator can't change a held list (they can't see it).
create or replace function public.can_edit_list(p_list_id bigint) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select l.owner_id = (select auth.uid())
           or (
             l.is_collaborative
             and l.held_at is null
             and exists (
               select 1 from public.list_collaborators c
               where c.list_id = l.id and c.user_id = (select auth.uid()) and c.status = 'accepted'
             )
             and public.are_friends(l.owner_id, (select auth.uid()))
           )
    from public.lists l
    where l.id = p_list_id
  ), false)
$$;

-- Same as 20261203000000_lists.sql, plus: an invite to a held list isn't there yet.
create or replace function public.answer_list_invite(p_list_id bigint, p_accept boolean) returns void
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
  if exists (select 1 from public.lists l where l.id = p_list_id and l.held_at is not null) then
    raise exception 'invite_not_found';
  end if;
  if p_accept then
    update public.list_collaborators c
      set status = 'accepted'
      where c.list_id = p_list_id and c.user_id = uid and c.status = 'invited';
  else
    delete from public.list_collaborators c
      where c.list_id = p_list_id and c.user_id = uid and c.status = 'invited';
  end if;
  if not found then
    raise exception 'invite_not_found';
  end if;
  update public.lists l set updated_at = now() where l.id = p_list_id;
end;
$$;

-- Same as 20261211000001_moderation.sql, plus: nothing for a held list unless it's yours.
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
    and (l.held_at is null or l.owner_id = (select auth.uid()))
    and (l.owner_id = (select auth.uid()) or public.can_see_user(e.added_by))
$$;

-- Same as 20261211000001_moderation.sql, plus: a held list counts as hidden.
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
        and (li.held_at is null or li.owner_id = (select auth.uid()))
    )
$$;

-- Same as 20261211000001_moderation.sql, plus: a held list can't be liked.
create or replace function public.list_likes_before_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_removed timestamptz;
  v_held timestamptz;
begin
  select li.owner_id, li.removed_at, li.held_at into v_owner, v_removed, v_held
  from public.lists li
  where li.id = new.list_id;
  if v_owner is null or not public.can_see_user(v_owner)
     or (v_removed is not null and v_owner is distinct from (select auth.uid()))
     or (v_held is not null and v_owner is distinct from (select auth.uid())) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_owner = new.user_id then
    raise exception 'cannot_like_own_list';
  end if;
  return new;
end;
$$;

-- Same as 20261212000000_audit_fixes.sql, plus: only its owner can comment on a held list.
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
  v_held timestamptz;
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
    select li.owner_id, li.removed_at, li.held_at into v_owner, v_removed, v_held from public.lists li where li.id = p_list_id;
    if v_owner is null or not public.can_see_user(v_owner)
       or (v_removed is not null and v_owner <> uid)
       or (v_held is not null and v_owner <> uid) then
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

-- ---------------------------------------------------------------- who sees a held idea

-- Same as 20261218000001_ideas.sql, plus: a held idea only to its author. The answer is now always
-- yes or no: for a signed-out visitor it could come out as "unknown", which get_idea took for yes.
create or replace function public.idea_visible(p_idea public.ideas, p_viewer uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_idea.removed_at is null
     and p_idea.merged_into is null
     and (p_idea.held_at is null or p_idea.author_id = p_viewer)
     and (
       p_idea.author_id is null
       or p_idea.author_id = p_viewer
       or (
         public.account_standing(p_idea.author_id) <> 'suspended'
         and not exists (
           select 1 from public.blocks b
           where (b.blocker_id = p_viewer and b.blocked_id = p_idea.author_id)
              or (b.blocker_id = p_idea.author_id and b.blocked_id = p_viewer)
         )
       )
     ), false)
$$;

-- Same as 20261218000001_ideas.sql, plus held: whether others can't see it yet. True only for its own
-- author, false for everyone else. A new column in the result means it has to be dropped first.
drop function public.list_ideas(text, int, int);
create function public.list_ideas(p_tab text, p_limit int default 30, p_offset int default 0)
returns table (
  id bigint,
  title text,
  body text,
  status text,
  votes int,
  voted boolean,
  author_username text,
  author_supporter boolean,
  created_at timestamptz,
  is_team boolean,
  held boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_limit int := greatest(1, least(50, coalesce(p_limit, 30)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
begin
  if p_tab is null or p_tab not in ('top', 'new', 'planned', 'shipped') then
    raise exception 'invalid_tab';
  end if;

  return query
  select x.id, x.title, x.body, x.status, x.votes, x.voted, x.author_username, x.author_supporter, x.created_at, x.is_team, x.held
  from (
    select i.id, i.title, i.body, i.status,
           (select count(*)::int from public.idea_votes v where v.idea_id = i.id) as votes,
           coalesce(me is not null and exists (
             select 1 from public.idea_votes v where v.idea_id = i.id and v.user_id = me), false) as voted,
           a.username::text as author_username,
           coalesce(a.supporter, false) as author_supporter,
           i.created_at,
           i.is_team,
           coalesce(i.held_at is not null and i.author_id = me, false) as held,
           i.updated_at
    from public.ideas i
    left join public.profiles a on a.id = i.author_id
    where public.idea_visible(i, me)
      and case p_tab
            when 'planned' then i.status in ('planned', 'in_progress')
            when 'shipped' then i.status = 'shipped'
            else i.status not in ('shipped', 'declined')
          end
  ) x
  order by
    case when p_tab in ('top', 'planned') then x.votes end desc nulls last,
    case when p_tab = 'shipped' then x.updated_at end desc nulls last,
    x.created_at desc,
    x.id desc
  limit v_limit offset v_offset;
end;
$$;
revoke execute on function public.list_ideas(text, int, int) from public;
grant execute on function public.list_ideas(text, int, int) to anon, authenticated;

-- Same as 20261218000001_ideas.sql, plus held, as in list_ideas.
create or replace function public.get_idea(p_id bigint) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_idea public.ideas;
  v_author public.profiles;
  v_check public.ideas;
begin
  select * into v_idea from public.ideas i where i.id = p_id;
  if v_idea.id is null or v_idea.removed_at is not null then
    return null;
  end if;
  v_check := v_idea;
  v_check.merged_into := null;
  if not public.idea_visible(v_check, me) then
    return null;
  end if;
  if v_idea.merged_into is not null then
    return jsonb_build_object('merged_into', v_idea.merged_into);
  end if;

  select * into v_author from public.profiles a where a.id = v_idea.author_id;
  return jsonb_build_object(
    'id', v_idea.id,
    'title', v_idea.title,
    'body', v_idea.body,
    'status', v_idea.status,
    'votes', (select count(*)::int from public.idea_votes v where v.idea_id = v_idea.id),
    'voted', coalesce(me is not null and exists (
      select 1 from public.idea_votes v where v.idea_id = v_idea.id and v.user_id = me), false),
    'author_username', v_author.username::text,
    'author_supporter', coalesce(v_author.supporter, false),
    'created_at', v_idea.created_at,
    'is_team', v_idea.is_team,
    'held', coalesce(v_idea.held_at is not null and v_idea.author_id = me, false)
  );
end;
$$;

-- ---------------------------------------------------------------- reports

-- Same as 20261218000002_idea_reports.sql, plus: a held list can't be reported. (Held reviews,
-- comments and ideas are already out of reach here: their text is blank or the rules above hide them.)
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
    where li.id = v_num and li.removed_at is null and public.can_see_user(li.owner_id)
      and (li.held_at is null or li.owner_id = uid);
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

-- ---------------------------------------------------------------- notifications wait too

-- Sends a comment's notifications, once. Does nothing while the comment, or the list it is on, is
-- held (or removed), so it is safe to call at any time. The body is comments_notify() from
-- 20261204000000_comments_notifications.sql.
create function public.comment_send_notifications(p_comment_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_comment public.comments;
  v_owner uuid;
  v_owner_notified boolean;
  v_mentioned uuid;
begin
  -- Waits for a check that is letting the list through right now, and makes one that starts later wait
  -- for this, so one of the two always sends.
  perform 1 from public.lists li
    where li.id = (select c.list_id from public.comments c where c.id = p_comment_id)
    for share;
  -- Marking it first means two calls at once can't both send.
  update public.comments c
    set notified_at = now()
    where c.id = p_comment_id and c.notified_at is null and c.held_at is null and c.removed_at is null
      and not exists (select 1 from public.lists li where li.id = c.list_id and li.held_at is not null)
    returning c.* into v_comment;
  if not found then
    return;
  end if;

  if v_comment.log_id is not null then
    select l.user_id into v_owner from public.logs l where l.id = v_comment.log_id;
  else
    select li.owner_id into v_owner from public.lists li where li.id = v_comment.list_id;
  end if;

  v_owner_notified := public.create_notification(
    v_owner, v_comment.author_id, 'comment', v_comment.log_id, v_comment.list_id, v_comment.id);

  -- The first 10 distinct names in the comment (in the order they appear); the rest are ignored.
  -- A name must end at a non-name character, so @ plus 21+ name characters mentions nobody.
  for v_mentioned in
    select p.id
    from (
      select lower(r.m[2]) as uname, min(r.n) as first_at
      from regexp_matches(v_comment.body, '(^|[^a-z0-9_])@([a-z0-9_]{3,20})(?![a-z0-9_])', 'gi')
        with ordinality as r (m, n)
      group by lower(r.m[2])
      order by first_at
      limit 10
    ) u
    join public.profiles p on p.username operator(extensions.=) u.uname::extensions.citext
  loop
    continue when v_mentioned = v_comment.author_id;
    continue when v_mentioned = v_owner and v_owner_notified;
    continue when not public.can_user_see_user(v_mentioned, v_owner);
    continue when not public.can_user_see_user(v_mentioned, v_comment.author_id);
    perform public.create_notification(
      v_mentioned, v_comment.author_id, 'mention', v_comment.log_id, v_comment.list_id, v_comment.id);
  end loop;
end;
$$;

-- Was the whole of the sending; now it asks the function above, which waits for held comments.
create or replace function public.comments_notify() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.comment_send_notifications(new.id);
  return null;
end;
$$;

-- Tells someone they were invited to a list, once, and not while the list is held.
create function public.list_invite_send(p_list_id bigint, p_user uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  -- Waits for a check that is letting the list through right now, and makes one that starts later wait
  -- for this, so one of the two always sends. (Stronger than "for share" on purpose:
  -- invite_collaborator updates the list next, and two invites at once would block each other.)
  perform 1 from public.lists li where li.id = p_list_id for no key update;
  update public.list_collaborators c
    set notified_at = now()
    from public.lists li
    where c.list_id = p_list_id and c.user_id = p_user
      and c.status = 'invited' and c.notified_at is null
      and li.id = c.list_id and li.held_at is null
    returning li.owner_id into v_owner;
  if found then
    perform public.create_notification(p_user, v_owner, 'list_invite', null, p_list_id);
  end if;
end;
$$;

-- The same for invites.
create or replace function public.list_collaborators_notify() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.list_invite_send(new.list_id, new.user_id);
  return null;
end;
$$;

-- A comment passed its check (or went back on show): send what was waiting.
create function public.comments_released() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.comment_send_notifications(new.id);
  return null;
end;
$$;

-- No "update of held_at" here: a trigger above can clear held_at in a statement that doesn't name it.
create trigger comments_released
  after update on public.comments
  for each row when (old.held_at is not null and new.held_at is null)
  execute function public.comments_released();

-- A list passed its check: send its waiting invites, and the notifications of comments made on it.
create function public.lists_released() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.list_invite_send(c.list_id, c.user_id)
    from public.list_collaborators c
    where c.list_id = new.id and c.status = 'invited' and c.notified_at is null;
  perform public.comment_send_notifications(c.id)
    from public.comments c
    where c.list_id = new.id and c.notified_at is null and c.held_at is null;
  return null;
end;
$$;

create trigger lists_released
  after update on public.lists
  for each row when (old.held_at is not null and new.held_at is null)
  execute function public.lists_released();

-- ---------------------------------------------------------------- staff: cases, removing, undoing

-- Same as 20261218000002_idea_reports.sql, plus: staff see the waiting words of a review, name or
-- bio, because removing takes those away too.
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

-- Same as 20261218000002_idea_reports.sql, plus: removing a review or profile takes its held text too
-- (kept in the snapshot, marked as held). Blanking the columns drops the checks, and for comments,
-- lists and ideas removed_at does, so nothing can let the text through afterwards.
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

-- Same as 20261218000002_idea_reports.sql, plus: text that was still held when it was removed goes
-- back to waiting for a check, rather than public. The name and bio are put back one at a time, so an
-- undo can't wipe one the person has typed since.
create or replace function public.mod_undo(p_action_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  a public.moderation_actions;
  v_old text;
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
    if a.target_kind = 'review' and v_checks_on and coalesce((a.snapshot ->> 'held')::boolean, false) then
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
    elsif a.target_kind = 'profile' then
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

  insert into public.account_notices (user_id, message)
  values (a.target_user_id, 'We looked again and put things back. Sorry about that.');
end;
$$;

-- ---------------------------------------------------------------- imports

-- Same as apply_import_item in 20261210000002_import_apply.sql (renamed in 20261211000002_rate_limits.sql),
-- plus: a show log whose review is waiting for a check counts as having one, so an import can't
-- replace it.
create or replace function public.apply_import_item_inner(p_item bigint, p_title bigint) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  item public.import_items;
  job public.import_jobs;
  uid uuid;
  p jsonb;
  v_media text;
  v_result text;
  v_rows int;
  v_log bigint;
  v_existing public.logs;
  v_rating numeric;
  v_review text;
  v_watched date;
  v_key text;
  v_list bigint;
  v_list_name text;
  v_list_desc text;
  v_count int;
  v_waiting boolean;
begin
  -- Same lock order as match_import_item: the item, then its job.
  select i.* into item from public.import_items i where i.id = p_item for update;
  if not found then
    return 'gone';
  end if;
  select j.* into job from public.import_jobs j where j.id = item.job_id for update;
  if job.status = 'cancelled' then
    raise exception 'import_cancelled';
  end if;
  if job.status <> 'running' then
    raise exception 'job_not_running';
  end if;
  if item.status <> 'pending' then
    return 'gone';
  end if;

  select t.media_type into v_media from public.titles t where t.id = p_title;
  if v_media is null then
    raise exception 'title_not_found';
  end if;

  uid := job.user_id;
  p := item.payload;

  case p ->> 'kind'
  when 'log' then
    v_rating := case when jsonb_typeof(p -> 'rating') = 'number'
      then least(greatest(round((p ->> 'rating')::numeric * 2) / 2, 0.5), 5) end;
    v_review := left(nullif(btrim(p ->> 'review', E' \t\r\n'), ''), 20000);
    v_watched := least(coalesce((p ->> 'watchedOn')::date, current_date), current_date);

    if exists (select 1 from public.log_import_refs r where r.user_id = uid and r.ref = item.ref) then
      v_result := 'already_imported';
    elsif v_media = 'tv' then
      -- One show log per person. An imported one only gets a rating or review it doesn't have; one
      -- made in the app is never touched (filling its review would put imported text in feeds).
      select l.* into v_existing from public.logs l
        where l.user_id = uid and l.title_id = p_title and l.kind = 'show' for update;
      if found and v_existing.source <> 'import' then
        v_result := 'already_logged';
      elsif found then
        v_waiting := public.held_text('review', uid, v_existing.id) is not null;
        if v_waiting then
          -- The review column is left out: naming it would drop the waiting text.
          if v_existing.rating is null and v_rating is not null then
            update public.logs l set rating = v_rating where l.id = v_existing.id;
            v_result := 'applied';
          else
            v_result := 'already_logged';
          end if;
        elsif (v_existing.rating is null and v_rating is not null)
           or (v_existing.review is null and v_review is not null) then
          update public.logs l
            set rating = coalesce(l.rating, v_rating), review = coalesce(l.review, v_review)
            where l.id = v_existing.id;
          v_result := 'applied';
        else
          v_result := 'already_logged';
        end if;
        -- A show log keeps the first ref that touched it; the fill above is safe to repeat.
        insert into public.log_import_refs (log_id, user_id, ref)
          values (v_existing.id, uid, item.ref) on conflict do nothing;
      else
        insert into public.logs (user_id, title_id, kind, watched_on, rating, review, is_rewatch, liked, source)
          values (uid, p_title, 'show', v_watched, v_rating, v_review,
                  coalesce((p ->> 'rewatch')::boolean, false), coalesce((p ->> 'liked')::boolean, false), 'import')
          returning id into v_log;
        insert into public.log_import_refs (log_id, user_id, ref) values (v_log, uid, item.ref);
        v_result := 'applied';
      end if;
    elsif not coalesce((p ->> 'dated')::boolean, true)
          and exists (select 1 from public.logs l where l.user_id = uid and l.title_id = p_title) then
      -- A rating or "watched" with no date never adds to a diary that already has the film.
      v_result := 'already_logged';
    else
      insert into public.logs (user_id, title_id, kind, watched_on, rating, review, is_rewatch, liked, source)
        values (uid, p_title, 'movie', v_watched, v_rating, v_review,
                coalesce((p ->> 'rewatch')::boolean, false), coalesce((p ->> 'liked')::boolean, false), 'import')
        returning id into v_log;
      insert into public.log_import_refs (log_id, user_id, ref) values (v_log, uid, item.ref);
      v_result := 'applied';
    end if;

  when 'watchlist' then
    -- Something the person has already logged doesn't go back on their watchlist.
    if exists (select 1 from public.logs l where l.user_id = uid and l.title_id = p_title) then
      v_result := 'already_logged';
    else
      insert into public.watchlist (user_id, title_id, added_at)
        values (uid, p_title, coalesce(least((p ->> 'addedOn')::date, current_date)::timestamptz, now()))
        on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_result := case when v_rows > 0 then 'applied' else 'already_on_watchlist' end;
    end if;

  when 'favorite' then
    if job.favorites_allowed is null then
      job.favorites_allowed := not exists (
        select 1 from public.favorites f where f.user_id = uid and f.media_type = 'movie'
      );
      update public.import_jobs set favorites_allowed = job.favorites_allowed where id = job.id;
    end if;
    if not job.favorites_allowed then
      v_result := 'favorites_already_set';
    else
      insert into public.favorites (user_id, media_type, position, title_id)
        values (uid, v_media, least(greatest(coalesce((p ->> 'position')::int, 1), 1), 5)::smallint, p_title)
        on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_result := case when v_rows > 0 then 'applied' else 'already_favorite' end;
    end if;

  when 'list_entry' then
    v_key := coalesce(p ->> 'listKey', '');
    v_list := (job.list_ids ->> v_key)::bigint;
    if v_list is null or not exists (select 1 from public.lists l where l.id = v_list and l.owner_id = uid) then
      select l ->> 'name', l ->> 'description' into v_list_name, v_list_desc
        from jsonb_array_elements(job.lists) l where l ->> 'key' = v_key limit 1;
      v_list_name := btrim(left(coalesce(nullif(btrim(v_list_name), ''), 'Imported list'), 100));
      v_list_desc := left(nullif(btrim(v_list_desc), ''), 1000);
      -- Importing the same file again fills the list an earlier import made instead of a copy.
      -- Only a list an import made (never one made in the app, or someone else's), and never one
      -- this job already uses for another key, so two same-named lists in one file stay apart.
      select l.id into v_list from public.lists l
        where l.owner_id = uid and l.source = 'import' and l.name = v_list_name
          and not exists (
            select 1 from jsonb_each_text(job.list_ids) m where m.value = l.id::text
          )
        order by l.id limit 1;
      if v_list is null then
        insert into public.lists (owner_id, name, description, source)
          values (uid, v_list_name, v_list_desc, 'import') returning id into v_list;
      end if;
      update public.import_jobs
        set list_ids = list_ids || jsonb_build_object(v_key, v_list) where id = job.id;
    end if;

    perform 1 from public.lists l where l.id = v_list for update;
    select count(*) into v_count from public.list_entries e where e.list_id = v_list;
    if exists (select 1 from public.list_entries e where e.list_id = v_list and e.title_id = p_title) then
      v_result := 'already_in_list';
    elsif v_count >= 500 then
      v_result := 'list_full';
    else
      insert into public.list_entries (list_id, title_id, position, note, added_by)
        values (v_list, p_title, v_count + 1, left(nullif(btrim(p ->> 'note'), ''), 280), uid);
      update public.lists l set updated_at = now() where l.id = v_list;
      v_result := 'applied';
    end if;

  when 'episodes' then
    insert into public.episode_watches (user_id, episode_id, watched_on)
      select uid, e.id, least(coalesce((x ->> 'watchedOn')::date, current_date), current_date)
      from jsonb_array_elements(coalesce(p -> 'episodes', '[]'::jsonb)) x
      join public.episodes e
        on e.title_id = p_title
       and e.season_number = (x ->> 'season')::int
       and e.episode_number = (x ->> 'episode')::int
      on conflict do nothing;
    get diagnostics v_rows = row_count;
    v_result := case when v_rows > 0 then 'applied' else 'already_watched' end;

  else
    v_result := 'unsupported_kind';
  end case;

  -- Once written (or skipped), the item's copy of the entry (a review, say) isn't needed any more:
  -- only its kind is kept. The unmatched list and the counts never read a finished item's payload.
  update public.import_items
    set status = case when v_result = 'applied' then 'applied' else 'skipped' end,
        skip_reason = case when v_result = 'applied' then null else v_result end,
        title_id = p_title,
        payload = jsonb_build_object('kind', p ->> 'kind')
    where id = p_item;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------- export

-- Same as 20261218000001_ideas.sql, plus: my own text that is waiting for a check is in it, and
-- someone else's held list or idea isn't.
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
        'display_name', coalesce(p.display_name, public.held_text('display_name', me)),
        'bio', coalesce(p.bio, public.held_text('bio', me)),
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
        'review', coalesce(l.review, public.held_text('review', me, l.id)),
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
            'note', coalesce(k.note, public.held_text('top5_note', me, l.id, p_episode_id => k.episode_id))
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
            'note', coalesce(
              case when e.added_by = me then e.note end,
              public.held_text('list_note', me, p_list_id => e.list_id, p_title_id => e.title_id)
            ),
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
      where (l.owner_id = me or (public.can_see_user(l.owner_id) and l.removed_at is null and l.held_at is null))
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
        'title', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or (l.removed_at is null and l.held_at is null) or l.owner_id = me)) then t.name end,
        'list', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or (l.removed_at is null and l.held_at is null) or l.owner_id = me)) then l.name end,
        'owner', case when (public.can_see_user(coalesce(lg.user_id, l.owner_id)) and (l.id is null or (l.removed_at is null and l.held_at is null) or l.owner_id = me))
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
        where ll.user_id = me and public.can_see_user(l.owner_id)
          and ((l.removed_at is null and l.held_at is null) or l.owner_id = me)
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
    ), '[]'),

    -- Titles I marked Not interested or Already seen in my picks.
    'pick_marks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', jsonb_build_object('media_type', t.media_type, 'tmdb_id', t.tmdb_id, 'name', t.name),
        'mark', m.mark,
        'created_at', m.created_at
      ) order by m.created_at, t.id)
      from public.recs_marks m
      join public.titles t on t.id = m.title_id
      where m.user_id = me
    ), '[]'),

    -- Picks that were shown to me.
    'picks_shown', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', jsonb_build_object('media_type', t.media_type, 'tmdb_id', t.tmdb_id, 'name', t.name),
        'row', h.row_kind,
        'first_shown_at', h.first_shown_at,
        'tapped_at', h.tapped_at,
        'dismissed', h.dismissed
      ) order by h.first_shown_at, t.id, h.row_kind)
      from public.recs_history h
      join public.titles t on t.id = h.title_id
      where h.user_id = me
    ), '[]'),

    -- My supporter status and early-access choice.
    'supporter', (
      select jsonb_build_object('supporter', p.supporter, 'early_access', p.early_access)
      from public.profiles p where p.id = me
    ),

    -- Ideas I suggested (including ones the team has since declined or merged).
    'ideas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', i.title,
        'body', i.body,
        'status', i.status,
        'created_at', i.created_at
      ) order by i.created_at, i.id)
      from public.ideas i
      where i.author_id = me
    ), '[]'),

    -- The titles of the ideas I voted for (ideas the team removed are left out).
    'idea_votes', coalesce((
      select jsonb_agg(i.title order by v.created_at, i.id)
      from public.idea_votes v
      join public.ideas i on i.id = v.idea_id
      where v.user_id = me and i.removed_at is null and (i.held_at is null or i.author_id = me)
    ), '[]')
  );
end;
$$;

-- ---------------------------------------------------------------- privileges

-- Called only by the triggers and functions above. (Re-created functions keep their grants.)
revoke execute on function
  public.check_target_key(text, uuid, bigint, bigint, bigint, bigint, bigint, bigint),
  public.held_text_limit(text),
  public.text_needs_check(uuid),
  public.enqueue_check(text, uuid, text, bigint, bigint, bigint, bigint, bigint, bigint),
  public.drop_check(text, uuid, bigint, bigint, bigint, bigint, bigint, bigint),
  public.held_text(text, uuid, bigint, bigint, bigint, bigint),
  public.hold_text(text, uuid, text, text, bigint, bigint, bigint, bigint),
  public.logs_text_hold(),
  public.profiles_text_hold(),
  public.profiles_username_check(),
  public.profiles_delete_held_ideas(),
  public.list_entries_text_hold(),
  public.row_text_hold(),
  public.removal_follow_check(),
  public.comment_send_notifications(bigint),
  public.list_invite_send(bigint, uuid),
  public.comments_released(),
  public.lists_released()
  from public, anon, authenticated;
