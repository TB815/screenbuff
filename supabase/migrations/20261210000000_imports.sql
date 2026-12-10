-- Imports: bring a Letterboxd, IMDb or Trakt export into Screenbuff.
-- The apps parse the file on the device and hand the items to start_import(). A background worker
-- (service role) then matches each item to a title and writes the log, watchlist entry, etc.
-- People can only see and steer their own jobs; the worker is the only thing that writes progress.

-- ---------------------------------------------------------------- tables

create table public.import_jobs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('letterboxd', 'imdb', 'trakt')),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'cancelled', 'failed')),
  total int,
  applied int not null default 0,
  skipped int not null default 0,
  unmatched int not null default 0,
  lists jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz null,
  locked_until timestamptz null,
  -- Runs started since one last got through a batch of items; the job is failed at 5.
  run_attempts int not null default 0
);

-- One active import per person at a time.
create unique index import_jobs_one_active on public.import_jobs (user_id)
  where status in ('queued', 'running');
create index import_jobs_user_latest on public.import_jobs (user_id, id desc);
-- The worker looks for queued jobs and running jobs whose lease ran out.
create index import_jobs_claimable on public.import_jobs (id) where status in ('queued', 'running');

create table public.import_items (
  id bigint generated always as identity primary key,
  job_id bigint not null references public.import_jobs (id) on delete cascade,
  user_id uuid not null,
  ref text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'applied', 'skipped', 'unmatched', 'failed')),
  skip_reason text null,
  -- Tries that hit a passing error (TMDB down); the item is failed on the third.
  attempts int not null default 0,
  title_id bigint null references public.titles (id) on delete restrict,
  updated_at timestamptz not null default now(),
  unique (job_id, ref)
);

create index import_items_job_status on public.import_items (job_id, status);

-- Matches found once are reused for everyone. Catalog facts only, no user data.
-- Key: 'letterboxd:<lowercased, accent-stripped name>|<year>'.
create table public.import_title_matches (
  key text primary key,
  title_id bigint not null references public.titles (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Which import entry each log came from, so re-importing never double-logs. Kept off `logs`
-- because logs are publicly readable and a ref can be a person's own Letterboxd link.
-- Service role only, like import_title_matches.
create table public.log_import_refs (
  log_id bigint primary key references public.logs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  ref text not null,
  unique (user_id, ref)
);

create trigger import_jobs_set_updated_at
  before update on public.import_jobs
  for each row execute function public.set_updated_at();
create trigger import_items_set_updated_at
  before update on public.import_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- RLS + privileges

alter table public.import_jobs enable row level security;
alter table public.import_items enable row level security;
alter table public.import_title_matches enable row level security;
alter table public.log_import_refs enable row level security;

create policy import_jobs_select_own on public.import_jobs
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy import_items_select_own on public.import_items
  for select to authenticated
  using (user_id = (select auth.uid()));

-- import_title_matches and log_import_refs have no policies: only the service role touches them.

revoke all on public.import_jobs, public.import_items, public.import_title_matches, public.log_import_refs
  from anon, authenticated;
grant select on public.import_jobs, public.import_items to authenticated;
grant all on public.import_jobs, public.import_items, public.import_title_matches, public.log_import_refs
  to service_role;

-- ---------------------------------------------------------------- functions

-- Starts an import from already-parsed items. Returns the new job id.
create function public.start_import(p_source text, p_items jsonb, p_lists jsonb) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  new_job bigint;
  item_count int;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'bad_items';
  end if;
  -- An empty list would start an import that can only say "Done! 0 added".
  if jsonb_array_length(p_items) = 0 then
    raise exception 'bad_items';
  end if;
  if jsonb_array_length(p_items) > 25000 then
    raise exception 'too_many_items';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) <> 'object'
       or jsonb_typeof(e -> 'ref') is distinct from 'string'
       or jsonb_typeof(e -> 'kind') is distinct from 'string'
  ) then
    raise exception 'bad_items';
  end if;

  if exists (
    select 1 from public.import_jobs j where j.user_id = uid and j.status in ('queued', 'running')
  ) then
    raise exception 'import_running';
  end if;

  begin
    insert into public.import_jobs (user_id, source, lists)
    values (
      uid, p_source,
      case when jsonb_typeof(p_lists) = 'array' then p_lists else '[]'::jsonb end
    )
    returning id into new_job;
  exception when unique_violation then
    -- Two starts raced; the index let only one through.
    raise exception 'import_running';
  end;

  -- A ref repeated in the file is kept once.
  insert into public.import_items (job_id, user_id, ref, payload)
  select new_job, uid, e ->> 'ref', e
  from jsonb_array_elements(p_items) e
  on conflict (job_id, ref) do nothing;
  get diagnostics item_count = row_count;

  update public.import_jobs set total = item_count where id = new_job;
  return new_job;
end;
$$;

create function public.import_status(p_job bigint)
returns table (status text, total int, applied int, skipped int, unmatched int, finished_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select j.status, j.total, j.applied, j.skipped, j.unmatched, j.finished_at
  from public.import_jobs j
  where j.id = p_job and j.user_id = (select auth.uid());
$$;

-- Items the worker could not match to a title, for the "pick the right one" screen.
create function public.unmatched_import_items(p_job bigint)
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
  where i.job_id = p_job and i.user_id = (select auth.uid()) and i.status = 'unmatched'
  order by i.id;
$$;

-- Recounts what the person sees after they fix up an item by hand.
create function public.import_recount(p_job bigint) returns void
language sql
security definer
set search_path = ''
as $$
  update public.import_jobs j set
    unmatched = (select count(*) from public.import_items i where i.job_id = j.id and i.status = 'unmatched'),
    skipped = (select count(*) from public.import_items i where i.job_id = j.id and i.status = 'skipped')
  where j.id = p_job;
$$;

-- The person picked a title for an unmatched item: put it back in line for the worker.
create function public.match_import_item(p_item bigint, p_title bigint) returns void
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

  update public.import_items set status = 'pending', title_id = p_title, skip_reason = null where id = p_item;

  if job_status in ('done', 'failed') then
    begin
      update public.import_jobs set status = 'queued', finished_at = null, locked_until = null
        where id = item.job_id;
    exception when unique_violation then
      raise exception 'import_running';
    end;
  end if;
  perform public.import_recount(item.job_id);
end;
$$;

create function public.skip_import_item(p_item bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item public.import_items;
begin
  select i.* into item from public.import_items i where i.id = p_item and i.user_id = auth.uid() for update;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if item.status not in ('unmatched', 'failed') then
    raise exception 'not_unmatched';
  end if;
  update public.import_items set status = 'skipped', skip_reason = 'user_skipped' where id = p_item;
  perform public.import_recount(item.job_id);
end;
$$;

create function public.cancel_import(p_job bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.import_jobs j where j.id = p_job and j.user_id = auth.uid() for update;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Only an active job can be cancelled; anything already finished stays as it is.
  update public.import_jobs
    set status = 'cancelled', finished_at = now(), locked_until = null
    where id = p_job and status in ('queued', 'running');
end;
$$;

-- The caller's newest import, so a screen reopened later can find its progress.
create function public.latest_import() returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select j.id from public.import_jobs j where j.user_id = (select auth.uid()) order by j.id desc limit 1;
$$;

-- Worker only. Takes the given job, or the oldest queued one (or one whose lease ran out) and
-- leases it. Returns null when there is nothing to do.
create function public.claim_import_job(p_job bigint default null, p_lease_seconds int default 120)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed bigint;
begin
  select j.id into claimed
  from public.import_jobs j
  where (p_job is null or j.id = p_job)
    and (j.status = 'queued' or (j.status = 'running' and j.locked_until < now()))
  order by j.id
  limit 1
  for update skip locked;

  if claimed is null then
    return null;
  end if;

  update public.import_jobs
    set status = 'running', locked_until = now() + make_interval(secs => p_lease_seconds)
    where id = claimed;
  return claimed;
end;
$$;

revoke execute on function
  public.start_import(text, jsonb, jsonb),
  public.import_status(bigint),
  public.unmatched_import_items(bigint),
  public.match_import_item(bigint, bigint),
  public.skip_import_item(bigint),
  public.cancel_import(bigint),
  public.latest_import(),
  public.import_recount(bigint),
  public.claim_import_job(bigint, int)
  from public, anon, authenticated;

grant execute on function
  public.start_import(text, jsonb, jsonb),
  public.import_status(bigint),
  public.unmatched_import_items(bigint),
  public.match_import_item(bigint, bigint),
  public.skip_import_item(bigint),
  public.cancel_import(bigint),
  public.latest_import()
  to authenticated;

grant execute on function public.claim_import_job(bigint, int) to service_role;
