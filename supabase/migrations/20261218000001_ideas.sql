-- Feature board (docs/superpowers/specs/2026-12-17-supporters-and-ideas-design.md).
--
-- People suggest ideas for Screenbuff and vote on them; the team sets a status on each. Everyone can
-- read the board, including signed-out visitors. Nobody touches the tables directly: every read and
-- write goes through the functions below, which apply the account, rate-limit, link and blocking
-- rules. An idea by someone you blocked, or who blocked you, never shows up for you.
--
-- Backward-compatible: new tables and functions; supporter_counts and export_my_data are re-created
-- with one addition each.

-- ---------------------------------------------------------------- tables
create table public.ideas (
  id bigint generated always as identity primary key,
  -- null = the author's account is gone, or it is a team idea (is_team)
  author_id uuid null references public.profiles (id) on delete set null,
  title text not null constraint ideas_title_length check (char_length(btrim(title)) between 1 and 80),
  body text null constraint ideas_body_length check (char_length(body) <= 1000),
  status text not null default 'under_review'
    constraint ideas_status check (status in ('under_review', 'planned', 'in_progress', 'shipped', 'declined')),
  is_team boolean not null default false,
  merged_into bigint null references public.ideas (id),
  removed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ideas_status_idx on public.ideas (status, created_at desc);
create index ideas_author_idx on public.ideas (author_id, created_at desc);
create index ideas_merged_idx on public.ideas (merged_into) where merged_into is not null;

create table public.idea_votes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  idea_id bigint not null references public.ideas (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, idea_id)
);

create index idea_votes_idea_idx on public.idea_votes (idea_id);

alter table public.ideas enable row level security;
alter table public.idea_votes enable row level security;

-- No policies and no grants: only the functions below (security definer) touch them.
revoke all on public.ideas, public.idea_votes from anon, authenticated;

-- ---------------------------------------------------------------- helper
-- Can this person (null = signed out) see this idea at all? Not removed, not merged away, and no block
-- either way between them and the author. Internal.
create function public.idea_visible(p_idea public.ideas, p_viewer uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_idea.removed_at is null
     and p_idea.merged_into is null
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
     )
$$;

revoke execute on function public.idea_visible(public.ideas, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- suggest and vote
-- Raises idea_title_length (1-80 characters), idea_body_length (up to 1,000), links_not_allowed_yet
-- (new accounts) and daily_limit_reached (3 in 24 hours; staff are exempt). The author's own vote is
-- added. Returns the new idea's id.
create function public.suggest_idea(p_title text, p_body text) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_id bigint;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  perform public.assert_can_post(uid);
  if char_length(v_title) < 1 or char_length(v_title) > 80 then
    raise exception 'idea_title_length';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'idea_body_length';
  end if;
  if public.is_new_account(uid) and public.contains_link(v_title || ' ' || coalesce(v_body, '')) then
    raise exception 'links_not_allowed_yet';
  end if;
  if not public.is_staff()
     and (select count(*) from public.ideas i
          where i.author_id = uid and i.created_at > now() - interval '24 hours') >= 3 then
    raise exception 'daily_limit_reached';
  end if;

  insert into public.ideas (author_id, title, body) values (uid, v_title, v_body) returning id into v_id;
  insert into public.idea_votes (user_id, idea_id) values (uid, v_id);
  return v_id;
end;
$$;

-- Votes (or removes the vote) and returns the new count. Repeating either does nothing more. Only on an
-- idea the caller can see. Raises idea_not_found otherwise.
create function public.vote_idea(p_idea bigint, p_on boolean) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_idea public.ideas;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_idea from public.ideas i where i.id = p_idea;
  if v_idea.id is null or not public.idea_visible(v_idea, uid) then
    raise exception 'idea_not_found';
  end if;

  if coalesce(p_on, false) then
    insert into public.idea_votes (user_id, idea_id) values (uid, p_idea) on conflict do nothing;
  else
    delete from public.idea_votes where user_id = uid and idea_id = p_idea;
  end if;
  return (select count(*)::int from public.idea_votes v where v.idea_id = p_idea);
end;
$$;

-- ---------------------------------------------------------------- read
-- One page of the board. Tabs: top (votes, then newest; not shipped or declined), new (newest; not
-- shipped or declined), planned (planned and in progress, by votes), shipped (latest update first).
-- Raises invalid_tab. Limit is kept between 1 and 50. author_username is null for team ideas.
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
  is_team boolean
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
  select x.id, x.title, x.body, x.status, x.votes, x.voted, x.author_username, x.author_supporter, x.created_at, x.is_team
  from (
    select i.id, i.title, i.body, i.status,
           (select count(*)::int from public.idea_votes v where v.idea_id = i.id) as votes,
           coalesce(me is not null and exists (
             select 1 from public.idea_votes v where v.idea_id = i.id and v.user_id = me), false) as voted,
           a.username::text as author_username,
           coalesce(a.supporter, false) as author_supporter,
           i.created_at,
           i.is_team,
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

-- One idea, same visibility. A merged idea answers {merged_into} so a link to it can move on; an idea
-- that isn't there (or can't be seen) answers null.
create function public.get_idea(p_id bigint) returns jsonb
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
    'is_team', v_idea.is_team
  );
end;
$$;

-- ---------------------------------------------------------------- staff tools
-- Raise not_staff for anyone else and idea_not_found for an idea that isn't there. They do not write
-- moderation_actions (its actions and targets are about people's posts); idea reports come with the
-- reporting migration.
create function public.staff_set_idea_status(p_id bigint, p_status text) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'not_staff';
  end if;
  if p_status is null or p_status not in ('under_review', 'planned', 'in_progress', 'shipped', 'declined') then
    raise exception 'invalid_status';
  end if;
  update public.ideas set status = p_status, updated_at = now() where id = p_id;
  if not found then
    raise exception 'idea_not_found';
  end if;
end;
$$;

-- Moves every vote from one idea to another (a person who voted for both counts once) and points the
-- first at the second. Raises invalid_merge for the same idea twice, or when either is already merged
-- away or removed.
create function public.staff_merge_idea(p_from bigint, p_into bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from public.ideas;
  v_into public.ideas;
begin
  if not public.is_staff() then
    raise exception 'not_staff';
  end if;
  select * into v_from from public.ideas i where i.id = p_from;
  select * into v_into from public.ideas i where i.id = p_into;
  if v_from.id is null or v_into.id is null then
    raise exception 'idea_not_found';
  end if;
  if v_from.id = v_into.id
     or v_from.merged_into is not null or v_into.merged_into is not null
     or v_from.removed_at is not null or v_into.removed_at is not null then
    raise exception 'invalid_merge';
  end if;

  insert into public.idea_votes (user_id, idea_id)
  select v.user_id, p_into from public.idea_votes v where v.idea_id = p_from
  on conflict do nothing;
  delete from public.idea_votes where idea_id = p_from;
  update public.ideas set merged_into = p_into, updated_at = now() where id = p_from;
end;
$$;

create function public.staff_remove_idea(p_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'not_staff';
  end if;
  update public.ideas set removed_at = coalesce(removed_at, now()), updated_at = now() where id = p_id;
  if not found then
    raise exception 'idea_not_found';
  end if;
end;
$$;

create function public.staff_restore_idea(p_id bigint) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'not_staff';
  end if;
  update public.ideas set removed_at = null, updated_at = now() where id = p_id;
  if not found then
    raise exception 'idea_not_found';
  end if;
end;
$$;

revoke execute on function public.suggest_idea(text, text) from public, anon;
revoke execute on function public.vote_idea(bigint, boolean) from public, anon;
revoke execute on function public.list_ideas(text, int, int) from public;
revoke execute on function public.get_idea(bigint) from public;
revoke execute on function public.staff_set_idea_status(bigint, text) from public, anon;
revoke execute on function public.staff_merge_idea(bigint, bigint) from public, anon;
revoke execute on function public.staff_remove_idea(bigint) from public, anon;
revoke execute on function public.staff_restore_idea(bigint) from public, anon;
grant execute on function public.suggest_idea(text, text) to authenticated;
grant execute on function public.vote_idea(bigint, boolean) to authenticated;
grant execute on function public.list_ideas(text, int, int) to anon, authenticated;
grant execute on function public.get_idea(bigint) to anon, authenticated;
grant execute on function public.staff_set_idea_status(bigint, text) to authenticated;
grant execute on function public.staff_merge_idea(bigint, bigint) to authenticated;
grant execute on function public.staff_remove_idea(bigint) to authenticated;
grant execute on function public.staff_restore_idea(bigint) to authenticated;

-- ---------------------------------------------------------------- staff totals
-- Same as 20261218000000_supporters.sql, with ideas_under_review filled in (not removed, not merged away).
create or replace function public.supporter_counts() returns jsonb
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
    'ideas_under_review', (
      select count(*)::int from public.ideas i
      where i.status = 'under_review' and i.removed_at is null and i.merged_into is null)
  );
end;
$$;

-- ---------------------------------------------------------------- seed
-- The first idea on the board, from the team.
insert into public.ideas (author_id, title, body, status, is_team)
select null, 'Showtimes near me', 'See what''s playing at theaters near you, with times and ticket links.', 'under_review', true
where not exists (select 1 from public.ideas i where i.title = 'Showtimes near me' and i.author_id is null);

-- ---------------------------------------------------------------- export
-- Same as 20261218000000_supporters.sql, plus: ideas, idea_votes.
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
      where v.user_id = me and i.removed_at is null
    ), '[]')
  );
end;
$$;
