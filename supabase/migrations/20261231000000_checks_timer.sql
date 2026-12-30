-- Wakes the automatic checks every 10 minutes from the database itself (pg_cron and pg_net). GitHub's own
-- schedule (checks-sweep.yml) can be hours late, so that is only the backup now. Two calls close together do no harm.
--
-- The function's address and the CATALOG_CRON_SECRET it expects are kept encrypted in Vault. deploy-db.yml
-- saves them after every deploy, so GitHub stays the one place to change the secret. Until they are saved, as
-- on a local database, the timer does nothing.
--
-- Whether the checks are on is not looked at here: the function does nothing while they are off, and a call
-- that is answered (202) proves that the timer works before anything is switched on.
--
-- pg_net gives the API roles access to its own tables, and only its owner can change that. No client can use
-- it, because the API serves only the public schema: never add `net` to the exposed schemas.
--
-- Backward-compatible: only new things.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Saves, or replaces, what the timer needs. Only for deploy-db.yml.
create function public.set_checks_timer(p_url text, p_secret text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_value text;
  v_id uuid;
begin
  if coalesce(p_url, '') = '' or coalesce(p_secret, '') = '' then
    raise exception 'invalid_timer';
  end if;
  for v_name, v_value in values ('checks_url', p_url), ('checks_cron_secret', p_secret) loop
    select s.id into v_id from vault.secrets s where s.name = v_name;
    if v_id is null then
      perform vault.create_secret(v_value, v_name);
    else
      perform vault.update_secret(v_id, v_value);
    end if;
  end loop;
end;
$$;

-- Asks the `checks` function to do its regular sweep. The request is sent in the background, so this never
-- waits. Returns its number (net._http_response has the answer for a few hours), or null when not set up.
create function public.checks_wake() returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'checks_url');
  v_secret text := (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'checks_cron_secret');
begin
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 30000
  );
end;
$$;

-- pg_cron writes down every run and never clears it.
create function public.timer_history_trim() returns void
language sql
security definer
set search_path = ''
as $$ delete from cron.job_run_details d where d.end_time < now() - interval '7 days' $$;

revoke execute on function public.set_checks_timer(text, text), public.checks_wake(), public.timer_history_trim()
  from public, anon, authenticated, service_role;

select cron.schedule('checks-wake', '*/10 * * * *', 'select public.checks_wake()');
select cron.schedule('timer-history', '20 9 * * *', 'select public.timer_history_trim()');
