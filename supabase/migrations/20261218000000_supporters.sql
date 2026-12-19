-- Supporters (docs/superpowers/specs/2026-12-17-supporters-and-ideas-design.md).
--
-- A supporter membership is paid for on the website through Stripe. Stripe tells our billing Edge
-- Function about each change; that function (service role) keeps a private record of the Stripe
-- customer and subscription here and a public "is a supporter" flag on the profile up to date.
-- People never read the billing tables. Supporters get More stats and an early-access switch.
--
-- Backward-compatible: new columns (with defaults), tables and functions; export_my_data gains a key.

-- ---------------------------------------------------------------- profile flags
-- Both are readable like every other profile column (the badge is public). Neither is in the
-- profiles column update grant, so people can't set them on their own row: supporter is set only by
-- billing_apply_subscription, early_access only by set_early_access.
alter table public.profiles
  add column supporter boolean not null default false,
  add column early_access boolean not null default false;

-- ---------------------------------------------------------------- billing records (private)
-- One Stripe customer per person.
create table public.billing_customers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);

-- One row per Stripe subscription, as of the newest Stripe event we've seen for it (event_at), so an
-- event that arrives late can't undo a newer one.
create table public.billing_subscriptions (
  stripe_subscription_id text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null,
  price_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  event_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index billing_subscriptions_user_idx on public.billing_subscriptions (user_id);

alter table public.billing_customers enable row level security;
alter table public.billing_subscriptions enable row level security;

-- No policies and no grants: only the service role (through the functions below) touches them.
revoke all on public.billing_customers, public.billing_subscriptions from anon, authenticated;

-- ---------------------------------------------------------------- billing functions (service role)
create function public.billing_customer_for(p_user uuid) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select c.stripe_customer_id from public.billing_customers c where c.user_id = p_user
$$;

create function public.billing_set_customer(p_user uuid, p_customer text) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.billing_customers (user_id, stripe_customer_id)
  values (p_user, p_customer)
  on conflict (user_id) do update set stripe_customer_id = excluded.stripe_customer_id
$$;

create function public.billing_user_for_customer(p_customer text) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.user_id from public.billing_customers c where c.stripe_customer_id = p_customer
$$;

-- Saves what one Stripe event says about a subscription, then works out the supporter flag again:
-- a supporter has a subscription that is active, trialing or past_due (Stripe is still retrying the
-- card) whose paid period hasn't ended. Returns the flag. An event older than the one already saved
-- for that subscription changes nothing (and returns the current flag). Losing supporter status
-- also turns early access off. Raises unknown_customer when the customer isn't one of ours.
create function public.billing_apply_subscription(
  p_subscription text,
  p_customer text,
  p_status text,
  p_price text,
  p_period_end timestamptz,
  p_cancel_at_period_end boolean,
  p_event_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_flag boolean;
begin
  select c.user_id into v_user from public.billing_customers c where c.stripe_customer_id = p_customer;
  if v_user is null then
    raise exception 'unknown_customer';
  end if;

  insert into public.billing_subscriptions as s
    (stripe_subscription_id, user_id, status, price_id, current_period_end, cancel_at_period_end, event_at, updated_at)
  values
    (p_subscription, v_user, p_status, p_price, p_period_end, coalesce(p_cancel_at_period_end, false), p_event_at, now())
  on conflict (stripe_subscription_id) do update set
    user_id = excluded.user_id,
    status = excluded.status,
    price_id = excluded.price_id,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    event_at = excluded.event_at,
    updated_at = now()
  -- The database keeps events in order, even when two arrive together: an older event writes nothing.
  -- Stripe's times are whole seconds, so two events can tie. Then an ended subscription stays ended
  -- and "incomplete" (always the first state) never replaces what's saved, whichever came first.
  where s.event_at < excluded.event_at
     or (s.event_at = excluded.event_at
         and s.status not in ('canceled', 'incomplete_expired')
         and excluded.status <> 'incomplete');

  if not found then
    select p.supporter into v_flag from public.profiles p where p.id = v_user;
    return coalesce(v_flag, false);
  end if;

  v_flag := exists (
    select 1 from public.billing_subscriptions s
    where s.user_id = v_user
      and s.status in ('active', 'trialing', 'past_due')
      and s.current_period_end > now()
  );

  update public.profiles p
  set supporter = v_flag,
      early_access = case when v_flag then p.early_access else false end
  where p.id = v_user
    and (p.supporter is distinct from v_flag or (not v_flag and p.early_access));

  return v_flag;
end;
$$;

revoke execute on function public.billing_customer_for(uuid) from public, anon, authenticated;
revoke execute on function public.billing_set_customer(uuid, text) from public, anon, authenticated;
revoke execute on function public.billing_user_for_customer(text) from public, anon, authenticated;
revoke execute on function public.billing_apply_subscription(text, text, text, text, timestamptz, boolean, timestamptz)
  from public, anon, authenticated;
grant execute on function public.billing_customer_for(uuid) to service_role;
grant execute on function public.billing_set_customer(uuid, text) to service_role;
grant execute on function public.billing_user_for_customer(text) to service_role;
grant execute on function public.billing_apply_subscription(text, text, text, text, timestamptz, boolean, timestamptz)
  to service_role;

-- ---------------------------------------------------------------- deleting an account
-- Same as 20261123000000_profiles.sql, plus: refused (active_membership) while a membership could
-- still charge the person. The apps call the billing function's cancel_all first.
create or replace function public.delete_my_account() returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if exists (
    select 1 from public.billing_subscriptions s
    where s.user_id = auth.uid()
      and s.status in ('active', 'trialing', 'past_due', 'unpaid', 'paused', 'incomplete')
  ) then
    raise exception 'active_membership';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------- early access (signed-in people)
-- Whether the signed-in person has a billing account, so they always get a way to manage a membership
-- even when the supporter flag is off (an unpaid or paused subscription). Only yes or no.
create function public.has_billing_account() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.billing_customers c where c.user_id = auth.uid())
$$;

revoke execute on function public.has_billing_account() from public, anon;
grant execute on function public.has_billing_account() to authenticated;

-- Supporters may turn it on; anyone may turn it off.
create function public.set_early_access(p_on boolean) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;
  if coalesce(p_on, false) and not coalesce((select p.supporter from public.profiles p where p.id = me), false) then
    raise exception 'supporters_only';
  end if;
  update public.profiles set early_access = coalesce(p_on, false) where id = me;
end;
$$;

revoke execute on function public.set_early_access(boolean) from public, anon;
grant execute on function public.set_early_access(boolean) to authenticated;

-- ---------------------------------------------------------------- More stats (supporters, own only)
-- The caller's own extra numbers; there is no way to ask for someone else's. p_year null = all time,
-- otherwise only logs watched that year (the same logs profile_stats uses). Keys:
--   decades    [{decade, count}]  logged titles by release decade, oldest first
--   countries  [{code, count}]    logged titles by country of origin, top 10
--   languages  [{code, count}]    logged titles by original language, top 10
--   rewatches  {count, titles: [{title_id, name, count}]}  a log is a rewatch when it is marked as
--              one or an earlier log of the same thing (title, kind, season) exists; top 5 titles
--   years      [{year, films, shows}]  different films and shows logged each year, oldest first
--   vsEveryone {mine, everyone, titles}  my average rating against the average of other people's
--              ratings on the same titles (only titles someone else rated; nulls when none). Each
--              person counts once per title, the same way as the community rating.
--   weekdays   [7 counts]          logs by day of the week watched, Monday first
create function public.supporter_stats(p_year int default null) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_result jsonb;
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;
  if not coalesce((select p.supporter from public.profiles p where p.id = me), false) then
    raise exception 'supporters_only';
  end if;

  with lg as (
    select l.id, l.title_id, l.season_id, l.kind, l.rating, l.watched_on, l.is_rewatch,
           t.name, t.media_type, t.release_date, t.original_language
    from public.logs l
    join public.titles t on t.id = l.title_id
    where l.user_id = me
      and (p_year is null or extract(year from l.watched_on) = p_year)
  ),
  decades as (
    select coalesce(jsonb_agg(jsonb_build_object('decade', d.decade, 'count', d.n) order by d.decade), '[]'::jsonb) as v
    from (
      select (extract(year from x.release_date)::int / 10) * 10 as decade, count(*)::int as n
      from (select distinct title_id, release_date from lg where release_date is not null) x
      group by 1
    ) d
  ),
  countries as (
    select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'count', c.n) order by c.n desc, c.code), '[]'::jsonb) as v
    from (
      select x.code, count(distinct x.title_id)::int as n
      from (
        select distinct lg.title_id, unnest(e.origin_countries) as code
        from lg join public.title_extras e on e.title_id = lg.title_id
      ) x
      group by x.code
      order by 2 desc, 1
      limit 10
    ) c
  ),
  languages as (
    select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'count', g.n) order by g.n desc, g.code), '[]'::jsonb) as v
    from (
      select lg.original_language as code, count(distinct lg.title_id)::int as n
      from lg
      where lg.original_language is not null and lg.original_language <> ''
      group by 1
      order by 2 desc, 1
      limit 10
    ) g
  ),
  rewatch_logs as (
    select lg.title_id, lg.name
    from lg
    where lg.is_rewatch
       or exists (
         select 1 from public.logs e
         where e.user_id = me
           and e.title_id = lg.title_id
           and e.kind = lg.kind
           and e.season_id is not distinct from lg.season_id
           and (e.watched_on, e.id) < (lg.watched_on, lg.id)
       )
  ),
  rewatches as (
    select jsonb_build_object(
      'count', (select count(*)::int from rewatch_logs),
      'titles', coalesce((
        select jsonb_agg(jsonb_build_object('title_id', r.title_id, 'name', r.name, 'count', r.n) order by r.n desc, r.name, r.title_id)
        from (
          select rl.title_id, rl.name, count(*)::int as n
          from rewatch_logs rl
          group by rl.title_id, rl.name
          order by 3 desc, 2, 1
          limit 5
        ) r
      ), '[]'::jsonb)
    ) as v
  ),
  years as (
    select coalesce(jsonb_agg(jsonb_build_object('year', y.yr, 'films', y.films, 'shows', y.shows) order by y.yr), '[]'::jsonb) as v
    from (
      select extract(year from lg.watched_on)::int as yr,
             count(distinct lg.title_id) filter (where lg.kind = 'movie')::int as films,
             count(distinct lg.title_id) filter (where lg.kind in ('show', 'season'))::int as shows
      from lg
      group by 1
    ) y
  ),
  -- My rating per title: my latest rated movie log (films) or show log (TV) in range.
  mine as (
    select distinct on (lg.title_id) lg.title_id, lg.rating
    from lg
    where lg.rating is not null
      and lg.kind = case lg.media_type when 'movie' then 'movie' else 'show' end
    order by lg.title_id, lg.watched_on desc, lg.id desc
  ),
  -- Everyone else's rating per title, each person once (as in title_rating_summary), averaged.
  others as (
    select pp.title_id, avg(pp.rating) as average
    from (
      select distinct on (l.title_id, l.user_id) l.title_id, l.user_id, l.rating
      from public.logs l
      join public.titles t on t.id = l.title_id
      where l.title_id in (select m.title_id from mine m)
        and l.user_id <> me
        and l.rating is not null
        and l.kind = case t.media_type when 'movie' then 'movie' else 'show' end
      order by l.title_id, l.user_id, l.watched_on desc, l.created_at desc, l.id desc
    ) pp
    group by pp.title_id
  ),
  vs as (
    select jsonb_build_object(
      'mine', round(avg(m.rating), 2),
      'everyone', round(avg(o.average), 2),
      'titles', count(*)::int
    ) as v
    from mine m
    join others o on o.title_id = m.title_id
  ),
  weekdays as (
    select jsonb_agg(coalesce(w.n, 0) order by b.i) as v
    from generate_series(1, 7) b (i)
    left join (
      select extract(isodow from lg.watched_on)::int as i, count(*)::int as n from lg group by 1
    ) w on w.i = b.i
  )
  select jsonb_build_object(
    'decades', decades.v,
    'countries', countries.v,
    'languages', languages.v,
    'rewatches', rewatches.v,
    'years', years.v,
    'vsEveryone', vs.v,
    'weekdays', weekdays.v
  )
  into v_result
  from decades, countries, languages, rewatches, years, vs, weekdays;

  return v_result;
end;
$$;

revoke execute on function public.supporter_stats(int) from public, anon;
grant execute on function public.supporter_stats(int) to authenticated;

-- ---------------------------------------------------------------- staff totals
-- Totals only. ideas_under_review is filled in by the ideas migration.
create function public.supporter_counts() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'not_staff';
  end if;
  return jsonb_build_object(
    'supporters', (select count(*)::int from public.profiles p where p.supporter),
    'ideas_under_review', 0
  );
end;
$$;

revoke execute on function public.supporter_counts() from public, anon;
grant execute on function public.supporter_counts() to authenticated;

-- ---------------------------------------------------------------- export
-- Same as 20261215000000_recommendations.sql, plus: supporter.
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
    )
  );
end;
$$;
