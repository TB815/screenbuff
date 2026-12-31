-- The join step and the legal pages (docs/superpowers/specs/2026-12-30-join-step-design.md).
--  * Off until legal_set_join(true), which needs the terms and the privacy policy to be published first.
--  * Once on, everyone has to say when they were born and agree, once, before they can pick a first
--    username, log, post or start an import. Someone under 13 is deleted, with their email address.
--  * The birth date is never saved, only that the person passed, when, and what they agreed to.
--  * Words of people who haven't agreed are not given to the automatic checks.
--
-- Backward-compatible: new tables and functions. The functions re-created at the end are their latest
-- definitions plus the one rule named above each of them; with the join step off they do what they did.

-- ---------------------------------------------------------------- tables

-- One row per published version; people see the newest. There are no drafts in here.
create table public.legal_pages (
  slug text not null constraint legal_pages_slug check (
    slug in ('privacy', 'terms', 'copyright', 'intimate-images', 'delete-account', 'supporter-terms')),
  version int not null constraint legal_pages_version check (version > 0),
  title text not null constraint legal_pages_title check (char_length(btrim(title)) between 1 and 80),
  -- Markdown: headings, paragraphs, lists, tables, bold and links.
  body text not null constraint legal_pages_body check (char_length(btrim(body)) between 1 and 100000),
  published_at timestamptz not null default now(),
  primary key (slug, version)
);
alter table public.legal_pages enable row level security;
create policy legal_pages_select_all on public.legal_pages for select to anon, authenticated using (true);
revoke all on public.legal_pages from anon, authenticated;
grant select on public.legal_pages to anon, authenticated;

-- One row, read and changed only by the functions and the service role.
create table public.join_settings (
  id boolean primary key default true constraint join_settings_one_row check (id),
  required boolean not null default false,
  -- People who agreed to an older version of the terms or the privacy policy are asked again.
  min_terms_version int not null default 1,
  min_privacy_version int not null default 1
);
insert into public.join_settings default values;
alter table public.join_settings enable row level security;
revoke all on public.join_settings from anon, authenticated;

-- What someone agreed to: being old enough, these versions, and having what they post checked by outside
-- services. All of it or nothing, so a row means yes to all.
create table public.join_agreements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  terms_version int not null,
  privacy_version int not null,
  agreed_at timestamptz not null default now(),
  primary key (user_id, terms_version, privacy_version)
);
alter table public.join_agreements enable row level security;
revoke all on public.join_agreements from anon, authenticated;

-- ---------------------------------------------------------------- who still has to agree

create function public.must_agree(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and coalesce((
    select s.required and not exists (
      select 1 from public.join_agreements a
      where a.user_id = p_user
        and a.terms_version >= s.min_terms_version and a.privacy_version >= s.min_privacy_version)
    from public.join_settings s
  ), false)
$$;

-- The same about the signed-in person, for the website and the app.
create function public.needs_to_agree() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.must_agree((select auth.uid()))
$$;

-- Raises agreement_required for someone who hasn't agreed yet. Internal.
create function public.assert_agreed(p_user uuid) returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.must_agree(p_user) then
    raise exception 'agreement_required';
  end if;
end;
$$;

-- May this person's words go to the outside services? Any version they agreed to counts: being asked
-- again about newer terms doesn't take back the permission. Internal.
create function public.may_send_text(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not coalesce((select s.required from public.join_settings s), false)
      or exists (select 1 from public.join_agreements a where a.user_id = p_user)
$$;

-- ---------------------------------------------------------------- the answers

-- The signed-in person's answers. Returns:
--   joined      they are old enough and agreed
--   too_young   their account, email address and ideas are deleted
--   membership  too young, but a membership could still charge them: end it, then ask again
-- We don't ask for the day, so someone turns 13 here once the month of their birthday is over.
create function public.join_agree(p_month int, p_year int, p_terms boolean, p_checks boolean) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  -- The date in Hawaii, so nobody in the US turns 13 here before they do at home.
  v_today date := (now() at time zone 'Pacific/Honolulu')::date;
  v_first date;
  v_terms int;
  v_privacy int;
begin
  if uid is null or not exists (select 1 from public.profiles p where p.id = uid) then
    raise exception 'not_authenticated';
  end if;
  if not (select s.required from public.join_settings s) then
    raise exception 'join_not_open';
  end if;
  if p_month is null or p_year is null or p_month not between 1 and 12
     or p_year not between 1900 and extract(year from v_today)::int then
    raise exception 'birth_date_invalid';
  end if;
  v_first := make_date(p_year, p_month, 1);
  if v_first > v_today then
    raise exception 'birth_date_invalid';
  end if;

  if (v_first + interval '13 years 1 month' - interval '1 day')::date > v_today then
    if exists (
      select 1 from public.billing_subscriptions s
      where s.user_id = uid
        and s.status in ('active', 'trialing', 'past_due', 'unpaid', 'paused', 'incomplete')
    ) then
      return 'membership';
    end if;
    -- Ideas normally outlive their author's account. A child's don't. What was merged into one was
    -- already off the board, and stays off.
    update public.ideas i
      set merged_into = null, removed_at = coalesce(i.removed_at, now())
      from public.ideas mine
      where i.merged_into = mine.id and mine.author_id = uid;
    delete from public.ideas i where i.author_id = uid;
    update public.reports r set note = null where r.reporter_id = uid;
    delete from auth.users u where u.id = uid;
    return 'too_young';
  end if;

  if p_terms is not true or p_checks is not true then
    raise exception 'agreement_required';
  end if;
  select max(l.version) filter (where l.slug = 'terms'), max(l.version) filter (where l.slug = 'privacy')
    into v_terms, v_privacy
  from public.legal_pages l;
  insert into public.join_agreements (user_id, terms_version, privacy_version)
    values (uid, v_terms, v_privacy)
    on conflict do nothing;
  return 'joined';
end;
$$;

-- ---------------------------------------------------------------- publishing and the switch (service role)

-- Publishes a page, or a new version of one, and returns its version. People aren't asked to agree again
-- unless legal_set_join says so.
create function public.legal_publish(p_slug text, p_title text, p_body text) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version int;
begin
  if coalesce(btrim(p_body, E' \t\r\n'), '') = '' or p_body like '%[[%' or p_body like '%]]%' or p_body ~ '\mDRAFT\M' then
    raise exception 'legal_page_unfinished';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('legal_publish', 0));
  select coalesce(max(l.version), 0) + 1 into v_version from public.legal_pages l where l.slug = p_slug;
  insert into public.legal_pages (slug, version, title, body) values (p_slug, v_version, btrim(p_title), p_body);
  return v_version;
end;
$$;

-- Turns the join step on or off. p_ask_again: everyone has to agree to the newest versions, also people
-- who agreed to older ones.
create function public.legal_set_join(p_on boolean, p_ask_again boolean default false) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_terms int;
  v_privacy int;
begin
  select max(l.version) filter (where l.slug = 'terms'), max(l.version) filter (where l.slug = 'privacy')
    into v_terms, v_privacy
  from public.legal_pages l;
  if p_on and (v_terms is null or v_privacy is null) then
    raise exception 'legal_pages_missing';
  end if;
  update public.join_settings s
    set required = p_on,
        min_terms_version = case when p_ask_again then coalesce(v_terms, 1) else s.min_terms_version end,
        min_privacy_version = case when p_ask_again then coalesce(v_privacy, 1) else s.min_privacy_version end
    where s.id;
end;
$$;

revoke execute on function public.must_agree(uuid) from public, anon, authenticated;
revoke execute on function public.assert_agreed(uuid) from public, anon, authenticated;
revoke execute on function public.may_send_text(uuid) from public, anon, authenticated;
revoke execute on function public.needs_to_agree() from public, anon;
grant execute on function public.needs_to_agree() to authenticated;
revoke execute on function public.join_agree(int, int, boolean, boolean) from public, anon;
grant execute on function public.join_agree(int, int, boolean, boolean) to authenticated;
revoke execute on function public.legal_publish(text, text, text) from public, anon, authenticated;
grant execute on function public.legal_publish(text, text, text) to service_role;
revoke execute on function public.legal_set_join(boolean, boolean) from public, anon, authenticated;
grant execute on function public.legal_set_join(boolean, boolean) to service_role;

-- ---------------------------------------------------------------- the rule, where people post

-- Same as 20261212000000_audit_fixes.sql, plus: people who haven't agreed can't post. An import that was
-- already running when the join step went on may finish.
create or replace function public.assert_can_post(p_user uuid) returns void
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
  if coalesce(pg_catalog.current_setting('screenbuff.importing', true), '') <> 'on' then
    perform public.assert_agreed(p_user);
  end if;
end;
$$;

-- Same as 20261220000000_checks_hold.sql, plus: a log needs the agreement too, also without words.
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
  if tg_op = 'INSERT' and not v_importing and not public.is_staff() then
    perform public.assert_agreed(new.user_id);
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

-- Same as 20261214000000_profile_editing.sql, plus: a first username needs the agreement. (Changing one
-- already asks assert_can_post.)
create or replace function public.claim_username(desired text) returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  clean text := lower(desired);
  current_name text;
  changed_at timestamptz;
  holder uuid;
  is_change boolean;
  result public.profiles;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if clean is null or clean !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'username_invalid';
  end if;
  if exists (select 1 from public.reserved_usernames r where lower(r.name::text) = clean) then
    raise exception 'username_reserved';
  end if;

  -- Claims on the same name take turns. Without this, someone claiming a name at the moment its
  -- owner switches away from it could read "no hold" before the owner's hold is saved, then take
  -- the name once the owner commits. Both names are locked, in a fixed order, so two people
  -- swapping names wait for each other instead of deadlocking.
  select p.username::text into current_name from public.profiles p where p.id = uid;
  perform pg_advisory_xact_lock(hashtextextended('username:' || n, 0))
    from unnest(array_remove(array[clean, current_name], null)) as n
    order by n;

  delete from public.username_holds h where h.held_until <= now();

  select p.username::text, p.username_changed_at into current_name, changed_at
    from public.profiles p where p.id = uid
    for update;

  if current_name = clean then
    select * into result from public.profiles p where p.id = uid;
    return result;
  end if;

  select h.user_id into holder from public.username_holds h
    where h.name operator(extensions.=) clean::extensions.citext;

  is_change := current_name is not null;

  if not is_change then
    perform public.assert_agreed(uid);
  end if;

  if is_change then
    perform public.assert_can_post(uid);
    -- Switching back to your own held name is always allowed.
    if holder is distinct from uid
       and changed_at is not null
       and changed_at > now() - interval '30 days' then
      raise exception 'username_cooldown';
    end if;
  end if;

  if holder is not null and holder <> uid then
    raise exception 'username_taken';
  end if;

  begin
    update public.profiles
      set username = clean::extensions.citext,
          username_changed_at = case when is_change then now() else username_changed_at end
      where id = uid
      returning * into result;
  exception when unique_violation then
    raise exception 'username_taken';
  end;

  if is_change then
    delete from public.username_holds h
      where h.name operator(extensions.=) clean::extensions.citext;
    insert into public.username_holds (name, user_id, held_until)
      values (current_name::extensions.citext, uid, now() + interval '30 days')
      on conflict (name) do update
        set user_id = excluded.user_id, held_until = excluded.held_until;
  end if;

  return result;
end;
$$;

create function public.import_jobs_agreed() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_agreed(new.user_id);
  return new;
end;
$$;
revoke execute on function public.import_jobs_agreed() from public, anon, authenticated;

create trigger import_jobs_agreed
  before insert on public.import_jobs
  for each row execute function public.import_jobs_agreed();

-- ---------------------------------------------------------------- the rule, where words go out

-- Same as 20261220000001_checks_results.sql, plus: only words of people who agreed to it.
create or replace function public.checks_claim(p_limit int, p_lease_seconds int)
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
    where ((k.status = 'pending' and not public.check_tries_used(k) and (k.lease_until is null or k.lease_until <= now()))
       or (k.status = 'needs_claude' and k.lease_until is null))
      and public.may_send_text(k.user_id)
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

-- Same as 20261220000001_checks_results.sql, plus: only words of people who agreed to it. Call it again
-- later for people who agree after it ran.
create or replace function public.checks_backfill(p_limit int) returns int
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
    and public.may_send_text(x.user_id)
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

-- Same as 20261220000002_checks_spoilers_triage.sql, plus: never for people who haven't agreed. What the
-- free check wasn't sure about, and reports, then simply wait for staff.
create or replace function public.claude_person_ok(p_user uuid, p_purpose text) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int;
begin
  if not public.may_send_text(p_user) then
    return false;
  end if;
  select case p_purpose when 'unclear' then s.claude_person_unclear when 'spoiler' then s.claude_person_spoiler
                        when 'triage' then s.claude_person_triage end
    into v_limit
  from public.check_settings s for update;
  return coalesce((
    select count(*) < v_limit from public.claude_asked a
    where a.user_id = p_user and a.purpose = p_purpose and a.asked_at > now() - interval '24 hours'
  ), false);
end;
$$;
