// Proves that Claude's spending caps, and the limits for one person, hold when several database connections ask at the same moment.
// The normal database tests can't show this, because they all run in one connection.
//
//   node scripts/check-claude-caps.mjs
//
// Local database only: it runs psql inside the local Supabase container, takes no address, and stops
// if Docker points at another computer. Nothing is sent to Claude; these functions
// only count. It makes one test account and removes it. Settings and counts are put back afterwards, also after an error or Ctrl+C. Exits with 1 if a cap was
// broken or anything went wrong.
import { execFileSync, spawn } from "node:child_process";
import console from "node:console";
import { readFileSync } from "node:fs";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { URL } from "node:url";

const isLocalDocker = (host) =>
  /^(npipe|unix):\/\//.test(host) ||
  /^tcp:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/.test(host);

if (process.argv.length > 2) {
  console.error("This takes no options: it only ever uses the local database.");
  process.exit(1);
}
const dockerHost =
  process.env.DOCKER_HOST ||
  execFileSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], {
    encoding: "utf8",
  }).trim();
if (!isLocalDocker(dockerHost)) {
  console.error("Docker points at another computer. This check only runs on the local database.");
  process.exit(1);
}

const config = readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8");
const project = /^project_id\s*=\s*"([^"]+)"/m.exec(config)?.[1];
if (!project) throw new Error("No project_id in supabase/config.toml");

// Our own connections carry this name, so putting things back can stop any that are still asking.
const APP = "check-claude-caps";
let stopping = false;

// Each call is its own connection. Returns the output lines. Once things are being put back, only the
// restore itself may still run.
function psql(sql, { restoring = false } = {}) {
  return new Promise((resolve, reject) => {
    if (stopping && !restoring) throw new Error("Stopped.");
    const container = `supabase_db_${project}`;
    const args = ["exec", "-i", "-e", `PGAPPNAME=${APP}`, container, "psql", "-U", "postgres"];
    // On its own, so Ctrl+C reaches this script only and can't cut the restore short.
    const child = spawn("docker", [...args, "-d", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"], {
      detached: true,
      windowsHide: true,
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(out.split(/\r?\n/).filter(Boolean)) : reject(new Error(err.trim())),
    );
    child.stdin.end(sql);
  });
}

const setUp = (daily, monthly, used) =>
  psql(`begin;
    update public.check_settings set enabled = true, claude_enabled = true,
      claude_daily_limit = ${daily}, claude_monthly_limit = ${monthly};
    delete from public.claude_usage;
    insert into public.claude_usage values ((now() at time zone 'utc')::date, ${used});
    commit;`);
const counted = async () => Number((await psql("select sum(calls) from public.claude_usage;"))[0]);

// Runs everything to its end, then throws if any part failed. (Promise.all would give up at the first
// failure and leave the others running.)
async function all(promises) {
  const results = await Promise.allSettled(promises);
  const broken = results.find((r) => r.status === "rejected");
  if (broken) throw broken.reason;
  return results.map((r) => r.value);
}

let failed = false;
function report(what, ok, detail) {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}: ${detail}`);
  if (!ok) failed = true;
}

// Eight connections, ten asks each, all at once.
async function burst(what, limit) {
  const ask = "select public.claude_reserve('unclear');\n".repeat(10);
  const answers = (await all(Array.from({ length: 8 }, () => psql(ask)))).flat();
  const yes = answers.filter((a) => a === "t").length;
  const total = await counted();
  const ok = answers.length === 80 && yes === limit && total === limit;
  report(what, ok, `${answers.length} asks, limit ${limit}, ${yes} yes, ${total} counted`);
}

// One person with `count` posts waiting for Claude, leased so that nothing else picks them up. Returns the
// question to ask about each.
const PERSON = "c8000000-0000-4000-8000-000000000001";
async function onePerson(count) {
  await setUp(1000, 1000, 0);
  return psql(`begin;
    update public.check_settings set claude_person_unclear = 5;
    delete from auth.users where id = '${PERSON}';
    insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values ('${PERSON}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
              'claude-caps@example.test', '{}', '{}', now(), now());
    set local request.jwt.claims = '{"sub": "${PERSON}", "role": "authenticated"}';
    insert into public.logs (user_id, title_id, kind, rating, review)
      select '${PERSON}', (select id from public.titles where media_type = 'movie' order by id limit 1), 'movie', 4, 'Caps ' || n
      from generate_series(1, ${count}) n;
    update public.content_checks set status = 'needs_claude', reason = 'spam', lease_until = now() + interval '1 hour'
      where user_id = '${PERSON}';
    select format('select public.checks_ask_claude(%s, %s, ''unclear'');', id, version)
      from public.content_checks where user_id = '${PERSON}' order by id;
    commit;`);
}
const asked = async () =>
  Number((await psql(`select count(*) from public.claude_asked where user_id = '${PERSON}';`))[0]);

const [settings] = await psql("select to_json(s) from public.check_settings s;");
const [usage] = await psql(
  "select coalesce(json_agg(u), '[]'::json)::jsonb::text from public.claude_usage u;",
);

// Puts everything back, once, however many times it is asked for.
let restored;
function restore() {
  stopping = true;
  restored ??= psql(
    `select pg_terminate_backend(pid, 5000) from pg_stat_activity
       where application_name = '${APP}' and pid <> pg_backend_pid();
     begin;
     update public.check_settings s
       set enabled = o.enabled, claude_enabled = o.claude_enabled,
           claude_daily_limit = o.claude_daily_limit, claude_monthly_limit = o.claude_monthly_limit,
           claude_person_unclear = o.claude_person_unclear
       from json_populate_record(null::public.check_settings, $json$${settings}$json$) o;
     delete from auth.users where id = '${PERSON}';
     delete from public.claude_usage;
     insert into public.claude_usage
       select * from json_populate_recordset(null::public.claude_usage, $json$${usage}$json$);
     commit;`,
    { restoring: true },
  ).catch((error) => {
    console.error(`Could not put the local settings back. They were: ${settings} ${usage}`);
    throw error;
  });
  return restored;
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    console.error("Stopping, and putting the local settings back.");
    restore().then(
      () => process.exit(130),
      () => process.exit(1),
    );
  });
}

try {
  // One call left. The first connection takes it and stays open; the second has to wait for it.
  await setUp(12, 1000, 11);
  let waited = 0;
  const [[a], [b]] = await all([
    psql("begin; select public.claude_reserve('unclear'); select pg_sleep(2); commit;"),
    (async () => {
      await sleep(700);
      const started = Date.now();
      const answer = await psql("select public.claude_reserve('unclear');");
      waited = Date.now() - started;
      return answer;
    })(),
  ]);
  const total = await counted();
  report(
    "last call, two at once",
    a === "t" && b === "f" && total === 12,
    `first ${a}, second ${b} after waiting ${waited} ms, ${total} of 12 counted`,
  );

  await setUp(37, 1000, 0);
  await burst("daily limit", 37);
  await setUp(1000, 23, 0);
  await burst("monthly limit", 23);

  // The month's last fifth (10 of 50 a day, so 5 of 25) is only for unclear posts.
  await setUp(50, 25, 0);
  const others = await psql("select public.claude_reserve('spoiler');\n".repeat(25));
  const unclear = await psql("select public.claude_reserve('unclear');\n".repeat(10));
  const yes = (answers) => answers.filter((a) => a === "t").length;
  report(
    "monthly share for unclear posts",
    yes(others) === 20 && yes(unclear) === 5,
    `others got ${yes(others)} of 25, unclear posts the last ${yes(unclear)}`,
  );

  // One person, one call left: the second session has to wait for the first, and is then told no.
  const ask = await onePerson(6);
  await psql(ask.slice(0, 4).join("\n"));
  const [[first], [second]] = await all([
    psql(`begin; ${ask[4]} select pg_sleep(2); commit;`),
    sleep(700).then(() => psql(ask[5])),
  ]);
  report(
    "one person's last call, two at once",
    JSON.parse(first).ask && JSON.parse(second).why === "skip" && (await asked()) === 5,
    `first ${first}, second ${second}, ${await asked()} written down`,
  );

  // One person, twelve posts, all at once.
  const answers = (await all((await onePerson(12)).map((q) => psql(q)))).flat().map(JSON.parse);
  const granted = answers.filter((a) => a.ask).length;
  const skipped = answers.filter((a) => a.why === "skip").length;
  report(
    "one person's limit",
    granted === 5 && skipped === 7 && (await asked()) === 5 && (await counted()) === 5,
    `12 asks, ${granted} yes, ${skipped} skipped, ${await counted()} counted`,
  );
} catch (error) {
  failed = true;
  if (!stopping) console.error(`FAILED ${error.message}`);
} finally {
  await restore();
}
process.exitCode = failed ? 1 : 0;
