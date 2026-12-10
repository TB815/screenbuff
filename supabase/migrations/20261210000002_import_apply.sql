-- The import worker's database side. The `import` Edge Function (service role) matches each item
-- to a title, then calls apply_import_item, which writes it for the job's owner in one transaction:
-- a log, watchlist entry, favorite, list entry or episode check-offs. Imported history is quiet:
-- logs and lists are marked source = 'import', which keeps them out of feeds, and nothing here notifies.
-- Also hardens three Task 2 functions (claim lease, match title check, failed items shown).

-- ---------------------------------------------------------------- job state the worker keeps

-- Whether this import may fill Five Favorites (decided once, from before its first favorite is
-- written), and which list each of the file's lists became: { "<list key>": <list id> }.
alter table public.import_jobs
  add column favorites_allowed boolean null,
  add column list_ids jsonb not null default '{}';

-- Lists an import made, so they stay out of friends' feeds like imported logs do.
alter table public.lists
  add column source text not null default 'app' check (source in ('app', 'import'));

-- ---------------------------------------------------------------- matching by name

-- Lowercase, accents and punctuation removed, spaces collapsed; names with nothing Latin left are
-- only lowercased. Mirrors normalizeName in packages/importers/src/worker/match.ts.
create function public.import_normalize(p_name text) returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(
    nullif(btrim(regexp_replace(lower(public.immutable_unaccent(coalesce(p_name, ''))), '[^a-z0-9]+', ' ', 'g')), ''),
    lower(btrim(coalesce(p_name, '')))
  )
$$;

create index titles_import_name on public.titles (media_type, public.import_normalize(name));
create index titles_import_original_name on public.titles (media_type, public.import_normalize(original_name))
  where original_name is not null;

-- A title already in the catalog with this name (or original name) and a year within one, the
-- closest year first. With no year, only a name that belongs to a single title counts.
create function public.import_local_title(p_media text, p_name text, p_year int)
returns table (id bigint, tmdb_id int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text := public.import_normalize(p_name);
begin
  if p_year is null then
    return query
      select c.id, c.tmdb_id
      from (
        select t.id, t.tmdb_id, count(*) over () as n
        from public.titles t
        where t.media_type = p_media
          and (public.import_normalize(t.name) = v_name
               or (t.original_name is not null and public.import_normalize(t.original_name) = v_name))
      ) c
      where c.n = 1;
    return;
  end if;

  return query
    select t.id, t.tmdb_id
    from public.titles t
    where t.media_type = p_media
      and (public.import_normalize(t.name) = v_name
           or (t.original_name is not null and public.import_normalize(t.original_name) = v_name))
      and t.release_date is not null
      and abs(extract(year from t.release_date)::int - p_year) <= 1
    order by abs(extract(year from t.release_date)::int - p_year), t.popularity desc, t.id
    limit 1;
end;
$$;

-- ---------------------------------------------------------------- applying one item

-- Writes one matched item for the job's owner and marks it applied or skipped. Returns 'applied',
-- the skip reason ('already_imported', 'already_logged', 'already_on_watchlist',
-- 'favorites_already_set', 'already_favorite', 'already_in_list', 'list_full', 'already_watched',
-- 'unsupported_kind'), or 'gone' when the item is no longer pending (never written twice).
-- Every row takes its user from the job, never from the item.
create function public.apply_import_item(p_item bigint, p_title bigint) returns text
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
        if (v_existing.rating is null and v_rating is not null)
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

-- Something passing went wrong with an item (TMDB down, a database hiccup). It stays pending for a
-- later run, and is marked failed (waiting for the person) on its third try. Returns its status
-- ('pending' or 'failed'), or 'gone' when it was no longer pending.
create function public.defer_import_item(p_item bigint, p_reason text) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  update public.import_items
    set attempts = attempts + 1,
        status = case when attempts + 1 >= 3 then 'failed' else 'pending' end,
        skip_reason = left(p_reason, 100)
    where id = p_item and status = 'pending'
    returning status into v_status;
  return coalesce(v_status, 'gone');
end;
$$;

-- Recounts the job from its items (failed items count as unmatched: both wait for the person),
-- and marks it done when nothing is pending. Returns 'more' while items are pending, so an item
-- the person matched by hand during a run is never left behind.
create function public.finish_import_job(p_job bigint) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select j.status into v_status from public.import_jobs j where j.id = p_job for update;
  if not found then
    return 'done';
  end if;

  -- Reaching here means this run got through a batch, so the job is not stuck: run_attempts resets.
  update public.import_jobs j set
    applied = c.applied, skipped = c.skipped, unmatched = c.unmatched, run_attempts = 0
  from (
    select
      count(*) filter (where i.status = 'applied')::int as applied,
      count(*) filter (where i.status = 'skipped')::int as skipped,
      count(*) filter (where i.status in ('unmatched', 'failed'))::int as unmatched
    from public.import_items i where i.job_id = p_job
  ) c
  where j.id = p_job;

  if v_status <> 'running' then
    return 'done';
  end if;
  if exists (select 1 from public.import_items i where i.job_id = p_job and i.status = 'pending') then
    return 'more';
  end if;
  update public.import_jobs
    set status = 'done', finished_at = now(), locked_until = null
    where id = p_job;
  return 'done';
end;
$$;

-- ---------------------------------------------------------------- hardening Task 2's functions

-- A null lease used to leave locked_until null, so a stopped job could never be picked up again.
-- Also counts runs: each claim adds one to run_attempts and finish_import_job resets it, so a job
-- whose last five runs all broke off before getting through a batch is marked failed, not retried
-- forever.
create or replace function public.claim_import_job(p_job bigint default null, p_lease_seconds int default 120)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed bigint;
begin
  update public.import_jobs j
    set status = 'failed', finished_at = now(), locked_until = null
    where (p_job is null or j.id = p_job)
      and j.status = 'running' and j.run_attempts >= 5
      and (j.locked_until is null or j.locked_until < now());

  select j.id into claimed
  from public.import_jobs j
  where (p_job is null or j.id = p_job)
    and (j.status = 'queued' or (j.status = 'running' and (j.locked_until is null or j.locked_until < now())))
  order by j.id
  limit 1
  for update skip locked;

  if claimed is null then
    return null;
  end if;

  update public.import_jobs
    set status = 'running',
        locked_until = now() + make_interval(secs => greatest(coalesce(p_lease_seconds, 120), 1)),
        run_attempts = run_attempts + 1
    where id = claimed;
  return claimed;
end;
$$;

-- Same as before, plus a coded error for a missing or unknown title (was a raw foreign-key error).
create or replace function public.match_import_item(p_item bigint, p_title bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  item public.import_items;
  job_status text;
begin
  select i.* into item from public.import_items i where i.id = p_item and i.user_id = uid for update;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select j.status into job_status from public.import_jobs j where j.id = item.job_id for update;
  if job_status = 'cancelled' then
    raise exception 'import_cancelled';
  end if;
  if item.status not in ('unmatched', 'failed') then
    raise exception 'not_unmatched';
  end if;
  if p_title is null or not exists (select 1 from public.titles t where t.id = p_title) then
    raise exception 'title_not_found';
  end if;

  -- A fresh start for the item and, if it was finished, for the job.
  update public.import_items set status = 'pending', title_id = p_title, skip_reason = null, attempts = 0
    where id = p_item;

  if job_status in ('done', 'failed') then
    begin
      update public.import_jobs
        set status = 'queued', finished_at = null, locked_until = null, run_attempts = 0
        where id = item.job_id;
    exception when unique_violation then
      raise exception 'import_running';
    end;
  end if;
  perform public.import_recount(item.job_id);
end;
$$;

-- Items the worker couldn't write because TMDB was down ('failed') wait for the person too.
create or replace function public.unmatched_import_items(p_job bigint)
returns table (id bigint, kind text, name text, year int, media text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    i.id,
    i.payload ->> 'kind',
    i.payload -> 'title' ->> 'name',
    case when (i.payload -> 'title' ->> 'year') ~ '^[0-9]{4}$'
      then (i.payload -> 'title' ->> 'year')::int end,
    i.payload -> 'title' ->> 'media'
  from public.import_items i
  where i.job_id = p_job and i.user_id = (select auth.uid()) and i.status in ('unmatched', 'failed')
  order by i.id;
$$;

create or replace function public.import_recount(p_job bigint) returns void
language sql
security definer
set search_path = ''
as $$
  update public.import_jobs j set
    unmatched = (select count(*) from public.import_items i
                 where i.job_id = j.id and i.status in ('unmatched', 'failed')),
    skipped = (select count(*) from public.import_items i where i.job_id = j.id and i.status = 'skipped')
  where j.id = p_job;
$$;

-- ---------------------------------------------------------------- feed

-- Same as in 20261205000000_feed_search.sql, except that lists an import made are left out too
-- ("listed" now means a new list made in the app).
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

-- ---------------------------------------------------------------- privileges

-- import_normalize is a plain text function (not security definer), so it keeps the default grant.
revoke execute on function
  public.import_local_title(text, text, int),
  public.apply_import_item(bigint, bigint),
  public.defer_import_item(bigint, text),
  public.finish_import_job(bigint)
  from public, anon, authenticated;

grant execute on function
  public.import_local_title(text, text, int),
  public.apply_import_item(bigint, bigint),
  public.defer_import_item(bigint, text),
  public.finish_import_job(bigint)
  to service_role;
