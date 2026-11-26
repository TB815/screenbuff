-- Logs (diary entries / ratings / reviews), review likes, revision history, community ratings.

-- ---------------------------------------------------------------- tables

create table public.logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title_id bigint not null references public.titles (id) on delete restrict,
  season_id bigint null references public.seasons (id) on delete restrict,
  kind text not null check (kind in ('movie', 'show', 'season')),
  watched_on date not null default current_date,
  rating numeric(2,1) null,
  review text null,
  contains_spoilers boolean not null default false,
  is_rewatch boolean not null default false,
  liked boolean not null default false,
  watched_through_season int null,
  source text not null default 'app' check (source in ('app', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint logs_watched_on_not_future check (watched_on <= current_date + 1),
  constraint logs_rating_valid check (rating between 0.5 and 5 and rating * 2 = trunc(rating * 2)),
  constraint logs_review_length check (char_length(review) <= 20000),
  constraint logs_watched_through_season_valid check (
    watched_through_season is null or (watched_through_season >= 1 and kind = 'show')
  )
);

-- Previous versions of a rating/review. Kept, never shown (spec section 11).
create table public.log_revisions (
  id bigint generated always as identity primary key,
  log_id bigint not null references public.logs (id) on delete cascade,
  rating numeric(2,1) null,
  review text null,
  contains_spoilers boolean not null,
  revised_at timestamptz not null default now()
);

create table public.review_likes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  log_id bigint not null references public.logs (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, log_id)
);

-- ---------------------------------------------------------------- indexes

create unique index logs_one_show_per_user on public.logs (user_id, title_id) where kind = 'show';
create unique index logs_one_season_per_user on public.logs (user_id, season_id) where kind = 'season';
create index logs_user_watched_idx on public.logs (user_id, watched_on desc, created_at desc);
create index logs_title_idx on public.logs (title_id, user_id);
create index log_revisions_log_idx on public.log_revisions (log_id);
create index review_likes_log_idx on public.review_likes (log_id);

-- ---------------------------------------------------------------- triggers

-- Blank reviews are stored as null; kind must agree with the title; ownership/identity never changes.
create function public.logs_before_write() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_media_type text;
  v_season_title_id bigint;
begin
  new.review := nullif(btrim(new.review, E' \t\r\n'), '');

  if tg_op = 'UPDATE' and (
    new.user_id is distinct from old.user_id
    or new.title_id is distinct from old.title_id
    or new.kind is distinct from old.kind
    or new.season_id is distinct from old.season_id
  ) then
    raise exception 'log_immutable';
  end if;

  select t.media_type into v_media_type from public.titles t where t.id = new.title_id;

  if new.kind = 'movie' and (v_media_type is distinct from 'movie' or new.season_id is not null) then
    raise exception 'log_kind_mismatch';
  elsif new.kind = 'show' and (v_media_type is distinct from 'tv' or new.season_id is not null) then
    raise exception 'log_kind_mismatch';
  elsif new.kind = 'season' then
    if v_media_type is distinct from 'tv' or new.season_id is null then
      raise exception 'log_kind_mismatch';
    end if;
    select s.title_id into v_season_title_id from public.seasons s where s.id = new.season_id;
    if v_season_title_id is distinct from new.title_id then
      raise exception 'log_kind_mismatch';
    end if;
  end if;

  return new;
end;
$$;

create trigger logs_before_write
  before insert or update on public.logs
  for each row execute function public.logs_before_write();

create trigger logs_set_updated_at
  before update on public.logs
  for each row execute function public.set_updated_at();

-- Runs as the owner: users have no access to log_revisions.
create function public.logs_save_revision() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.log_revisions (log_id, rating, review, contains_spoilers)
  values (old.id, old.rating, old.review, old.contains_spoilers);
  return new;
end;
$$;

create trigger logs_save_revision
  after update on public.logs
  for each row
  when (old.rating is distinct from new.rating or old.review is distinct from new.review)
  execute function public.logs_save_revision();

-- Runs as the owner, but first applies the same visibility rule as the logs select policy, so it
-- can't be used to probe whether a hidden log exists or has a review.
create function public.review_likes_before_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_review text;
  v_private boolean;
begin
  select l.user_id, l.review, p.is_private into v_owner, v_review, v_private
  from public.logs l join public.profiles p on p.id = l.user_id
  where l.id = new.log_id;
  if v_owner is null
     or (v_owner is distinct from (select auth.uid()) and v_private) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_owner = new.user_id then
    raise exception 'cannot_like_own_review';
  end if;
  if v_review is null then
    raise exception 'not_a_review';
  end if;
  return new;
end;
$$;

create trigger review_likes_before_insert
  before insert on public.review_likes
  for each row execute function public.review_likes_before_insert();

-- ---------------------------------------------------------------- RLS + privileges

alter table public.logs enable row level security;
alter table public.log_revisions enable row level security;
alter table public.review_likes enable row level security;

-- Own logs always; other people's logs unless their profile is private.
create policy logs_select_visible on public.logs
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = logs.user_id and not p.is_private)
  );

create policy logs_insert_own on public.logs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy logs_update_own on public.logs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy logs_delete_own on public.logs
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- No policies on log_revisions: nobody but the owner role and service role can touch it.

-- Your own likes; or likes by public accounts on logs you can see (the subquery runs under logs RLS).
create policy review_likes_select_visible on public.review_likes
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or (
      exists (select 1 from public.profiles p where p.id = review_likes.user_id and not p.is_private)
      and exists (select 1 from public.logs l where l.id = review_likes.log_id)
    )
  );

create policy review_likes_insert_own on public.review_likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.logs l where l.id = review_likes.log_id)  -- RLS: only logs you can see
  );

create policy review_likes_delete_own on public.review_likes
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.logs, public.log_revisions, public.review_likes from anon, authenticated;

grant select on public.logs to anon, authenticated;
grant insert (user_id, title_id, season_id, kind, watched_on, rating, review, contains_spoilers,
              is_rewatch, liked, watched_through_season, source)
  on public.logs to authenticated;
-- user_id, title_id, season_id, kind and source are fixed once created.
grant update (watched_on, rating, review, contains_spoilers, is_rewatch, liked, watched_through_season)
  on public.logs to authenticated;
grant delete on public.logs to authenticated;

grant select on public.review_likes to anon, authenticated;
grant insert (user_id, log_id) on public.review_likes to authenticated;
grant delete on public.review_likes to authenticated;

-- ---------------------------------------------------------------- community rating

-- Security definer so private members' ratings still count; it returns only aggregates.
-- Each person counts once: their latest rated movie log, or their rated show log for TV.
create function public.title_rating_summary(p_title_id bigint)
returns table (average numeric, total int, histogram int[])
language sql
stable
security definer
set search_path = ''
as $$
  with per_person as (
    select distinct on (l.user_id) l.user_id, l.rating
    from public.logs l
    join public.titles t on t.id = l.title_id
    where l.title_id = p_title_id
      and l.rating is not null
      and l.kind = case t.media_type when 'movie' then 'movie' else 'show' end
    order by l.user_id, l.watched_on desc, l.created_at desc, l.id desc
  )
  select
    round(avg(pp.rating), 2),
    count(*)::int,
    array(
      select count(pp2.rating)::int
      from generate_series(1, 10) as s
      left join per_person pp2 on (pp2.rating * 2)::int = s
      group by s
      order by s
    )
  from per_person pp
$$;

-- Counts every like (private likers included) but only for logs the caller can see.
create function public.review_like_count(p_log_id bigint) returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.review_likes rl
  where rl.log_id = p_log_id
    and exists (
      select 1
      from public.logs l join public.profiles p on p.id = l.user_id
      where l.id = p_log_id
        and (l.user_id = (select auth.uid()) or not p.is_private)
    )
$$;

-- Runs as the caller, so the logs RLS policy decides whose reviews appear.
create function public.title_reviews(p_title_id bigint, p_limit int default 20, p_offset int default 0)
returns table (
  log_id bigint,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  rating numeric,
  review text,
  contains_spoilers boolean,
  is_rewatch boolean,
  watched_on date,
  source text,
  like_count int,
  liked_by_me boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select q.id, q.user_id, q.username, q.display_name, q.avatar_url, q.rating, q.review,
         q.contains_spoilers, q.is_rewatch, q.watched_on, q.source, q.like_count, q.liked_by_me
  from (
    select
      l.id, l.user_id, p.username::text as username, p.display_name, p.avatar_url, l.rating, l.review,
      l.contains_spoilers, l.is_rewatch, l.watched_on, l.source, l.created_at,
      public.review_like_count(l.id) as like_count,
      exists (
        select 1 from public.review_likes rl
        where rl.log_id = l.id and rl.user_id = (select auth.uid())
      ) as liked_by_me
    from public.logs l
    join public.profiles p on p.id = l.user_id
    where l.title_id = p_title_id
      and l.kind in ('movie', 'show')
      and l.review is not null
  ) q
  order by q.like_count desc, q.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 0), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke execute on function public.title_rating_summary(bigint) from public;
revoke execute on function public.title_reviews(bigint, int, int) from public;
revoke execute on function public.review_like_count(bigint) from public;
grant execute on function public.review_like_count(bigint) to anon, authenticated;
grant execute on function public.title_rating_summary(bigint) to anon, authenticated;
grant execute on function public.title_reviews(bigint, int, int) to anon, authenticated;

-- Trigger functions are never called directly.
revoke execute on function public.logs_before_write() from public, anon, authenticated;
revoke execute on function public.logs_save_revision() from public, anon, authenticated;
revoke execute on function public.review_likes_before_insert() from public, anon, authenticated;
