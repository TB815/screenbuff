-- Writes one person's TMDB details and filmography (the output of mapPersonCredits in
-- packages/catalog): the person, bare-bones rows for the titles they worked on, and their credits.
-- Service role only, like the other catalog writers. Returns null (writing nothing) for an adult person.
create function public.catalog_upsert_person(payload jsonb) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  p jsonb := payload -> 'person';
  v_person_id bigint;
  v_title_ids bigint[];
begin
  if p is null or jsonb_typeof(p) <> 'object' or p ->> 'tmdb_id' is null or coalesce(p ->> 'name', '') = '' then
    raise exception 'payload_missing_person';
  end if;
  -- Adult people are never stored (like adult titles in catalog_upsert): write nothing.
  if coalesce((p ->> 'adult')::boolean, false) then
    return null;
  end if;

  insert into public.people (
    tmdb_id, name, slug, profile_path, known_for_department, popularity,
    biography, birthday, deathday, details_synced_at
  ) values (
    (p ->> 'tmdb_id')::int,
    p ->> 'name',
    coalesce(nullif(p ->> 'slug', ''), public.catalog_slug(p ->> 'name')),
    p ->> 'profile_path',
    p ->> 'known_for_department',
    coalesce((p ->> 'popularity')::real, 0),
    p ->> 'biography',
    nullif(p ->> 'birthday', '')::date,
    nullif(p ->> 'deathday', '')::date,
    now()
  )
  on conflict (tmdb_id) do update set
    name = excluded.name,
    slug = excluded.slug,
    profile_path = excluded.profile_path,
    known_for_department = coalesce(excluded.known_for_department, public.people.known_for_department),
    popularity = excluded.popularity,
    biography = excluded.biography,
    birthday = excluded.birthday,
    deathday = excluded.deathday,
    details_synced_at = now()
  returning id into v_person_id;

  -- Title stubs never overwrite fully-synced titles (catalog_upsert_stubs skips them).
  perform public.catalog_upsert_stubs(
    coalesce(
      (select jsonb_agg(s) from jsonb_array_elements(coalesce(payload -> 'stubs', '[]'::jsonb)) s
       where coalesce(s ->> 'kind', 'title') = 'title'),
      '[]'::jsonb
    )
  );

  -- The titles this payload is about: replace only this person's credits on them.
  select coalesce(array_agg(distinct t.id), '{}') into v_title_ids
  from (
    select s ->> 'media_type' as media_type, (s ->> 'tmdb_id')::int as tmdb_id
    from jsonb_array_elements(coalesce(payload -> 'stubs', '[]'::jsonb)) s
    where coalesce(s ->> 'kind', 'title') = 'title'
    union
    select c ->> 'media_type', (c ->> 'title_tmdb_id')::int
    from jsonb_array_elements(coalesce(payload -> 'credits', '[]'::jsonb)) c
  ) wanted
  join public.titles t on t.media_type = wanted.media_type and t.tmdb_id = wanted.tmdb_id;

  delete from public.credits
  where person_id = v_person_id and title_id = any (v_title_ids);

  insert into public.credits (title_id, person_id, kind, role, department, sort_order)
  select t.id, v_person_id, c.kind, coalesce(c.role, ''), c.department, c.sort_order
  from jsonb_to_recordset(coalesce(payload -> 'credits', '[]'::jsonb))
    as c (media_type text, title_tmdb_id int, kind text, role text, department text, sort_order int)
  join public.titles t on t.media_type = c.media_type and t.tmdb_id = c.title_tmdb_id
  on conflict do nothing;

  return v_person_id;
end;
$$;

revoke execute on function public.catalog_upsert_person(jsonb) from public, anon, authenticated;
grant execute on function public.catalog_upsert_person(jsonb) to service_role;
