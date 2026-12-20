// Proves that Claude's spending caps hold when several database connections ask at the same moment.
// The normal database tests can't show this, because they all run in one connection.
//
//   node scripts/check-claude-caps.mjs
//
// Local database only: it runs psql inside the local Supabase container, takes no address, and stops
// if Docker points at another computer. Nothing is sent to Claude; claude_reserve() only counts.
// Settings and counts are put back afterwards. Exits with 1 if a cap was broken.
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

// Each call is its own connection. Returns the output lines.
function psql(sql) {
  return new Promise((resolve, reject) => {
    const args = [
      "exec",
      "-i",
      `supabase_db_${project}`,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
    ];
    const child = spawn("docker", [...args, "-qAt", "-v", "ON_ERROR_STOP=1"]);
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

let failed = false;
function report(what, ok, detail) {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}: ${detail}`);
  if (!ok) failed = true;
}

// Eight connections, ten asks each, all at once.
async function burst(what, limit) {
  const ask = "select public.claude_reserve('unclear');\n".repeat(10);
  const answers = (await Promise.all(Array.from({ length: 8 }, () => psql(ask)))).flat();
  const yes = answers.filter((a) => a === "t").length;
  const total = await counted();
  const ok = answers.length === 80 && yes === limit && total === limit;
  report(what, ok, `${answers.length} asks, limit ${limit}, ${yes} yes, ${total} counted`);
}

const [settings] = await psql("select to_json(s) from public.check_settings s;");
const [usage] = await psql(
  "select coalesce(json_agg(u), '[]'::json)::jsonb::text from public.claude_usage u;",
);

try {
  // One call left. The first connection takes it and stays open; the second has to wait for it.
  await setUp(12, 1000, 11);
  const first = psql("begin; select public.claude_reserve('unclear'); select pg_sleep(2); commit;");
  await sleep(700);
  const started = Date.now();
  const [b] = await psql("select public.claude_reserve('unclear');");
  const waited = Date.now() - started;
  const [a] = await first;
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
} finally {
  await psql(`begin;
    update public.check_settings s
      set enabled = o.enabled, claude_enabled = o.claude_enabled,
          claude_daily_limit = o.claude_daily_limit, claude_monthly_limit = o.claude_monthly_limit
      from json_populate_record(null::public.check_settings, $json$${settings}$json$) o;
    delete from public.claude_usage;
    insert into public.claude_usage
      select * from json_populate_recordset(null::public.claude_usage, $json$${usage}$json$);
    commit;`);
}
process.exitCode = failed ? 1 : 0;
