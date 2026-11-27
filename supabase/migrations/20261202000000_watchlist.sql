-- Watchlist: titles you want to watch. Logging a movie or a whole show takes it off the list.

-- ---------------------------------------------------------------- tables

create table public.watchlist (
  user_id uuid not null references public.profiles (id) on delete cascade,
  title_id bigint not null references public.titles (id) on delete restrict,
  added_at timestamptz not null default now(),
  primary key (user_id, title_id)
);

-- ---------------------------------------------------------------- triggers

-- Logging a movie or a show clears it from that user's watchlist. Season logs don't: the show
-- isn't finished. Security definer so it works whatever the logger's table grants are, and it
-- deletes only the row for the title being logged.
create function public.logs_clear_watchlist() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('movie', 'show') then
    delete from public.watchlist w
    where w.user_id = new.user_id and w.title_id = new.title_id;
  end if;
  return new;
end;
$$;

create trigger logs_clear_watchlist
  after insert on public.logs
  for each row
  execute function public.logs_clear_watchlist();

revoke execute on function public.logs_clear_watchlist() from public, anon, authenticated;

-- ---------------------------------------------------------------- RLS + privileges

alter table public.watchlist enable row level security;

create policy watchlist_select_visible on public.watchlist
  for select to anon, authenticated
  using (public.can_see_user(user_id));

create policy watchlist_insert_own on public.watchlist
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy watchlist_delete_own on public.watchlist
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- No update: add or remove only.
revoke all on public.watchlist from anon, authenticated;
grant select on public.watchlist to anon, authenticated;
grant insert (user_id, title_id) on public.watchlist to authenticated;
grant delete on public.watchlist to authenticated;
