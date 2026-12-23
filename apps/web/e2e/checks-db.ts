// Stands in for the `checks` function in tests: switches the automatic checks on or off, and answers a
// waiting check the way the function would, through the same database functions. Nothing is sent to
// anyone. It runs psql inside the local Supabase container, like scripts/check-claude-caps.mjs, so it
// can't reach any other database.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const isLocalDocker = (host: string) =>
  /^(npipe|unix):\/\//.test(host) ||
  /^tcp:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/.test(host);

let container: string | undefined;
function localContainer(): string {
  if (container) return container;
  const host =
    process.env.DOCKER_HOST ||
    execFileSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], {
      encoding: "utf8",
    }).trim();
  if (!isLocalDocker(host)) throw new Error("Docker points at another computer.");
  const config = readFileSync(new URL("../../../supabase/config.toml", import.meta.url), "utf8");
  const project = /^project_id\s*=\s*"([^"]+)"/m.exec(config)?.[1];
  if (!project) throw new Error("No project_id in supabase/config.toml");
  return (container = `supabase_db_${project}`);
}

function sql(text: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", localContainer(), "psql", "-U", "postgres", "-d", "postgres"].concat([
      "-qAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      text,
    ]),
    { encoding: "utf8" },
  ).trim();
}

/** The switch is for the whole local database, so only the "checks" project may turn it on. */
export function setChecks(on: boolean): void {
  const now = sql(`update public.check_settings set enabled = ${on} returning enabled`);
  if (now !== (on ? "t" : "f")) throw new Error("Couldn't change the checks switch.");
}

/**
 * Opens a check on a review or idea that is already public, the way older posts get theirs, and leaves
 * it with staff. The post stays public.
 */
export function staffLookAt(kind: "review" | "idea", id: number, reason: "harassment" | "risk") {
  if (!Number.isInteger(id)) throw new Error("Not an id.");
  const [table, owner, target] =
    kind === "review" ? ["logs", "user_id", "p_log_id"] : ["ideas", "author_id", "p_idea_id"];
  sql(
    `select public.enqueue_check('${kind}', x.${owner}, null, ${target} => x.id)
     from public.${table} x where x.id = ${id}`,
  );
  const answered = sql(
    `select public.checks_finish(k.id, k.version, 'staff', '${reason}')
     from public.content_checks k where k.kind = '${kind}' and ${id} in (k.log_id, k.idea_id)`,
  );
  if (answered !== "t") throw new Error(`No open check on that ${kind} (${answered}).`);
}

type Kind = "review" | "comment" | "list" | "list_note" | "top5_note" | "display_name" | "bio";

/** Answers everything of one kind that a person has waiting. Fails when there is nothing. */
export function answerCheck(
  username: string,
  kind: Kind,
  outcome: "approve" | "reject" | "staff",
  reason: "spam" | "harassment" | "risk" | null = null,
): void {
  if (!/^[a-z0-9_]+$/.test(username)) throw new Error("Not a username.");
  const answered = sql(
    `select public.checks_finish(k.id, k.version, '${outcome}', ${reason ? `'${reason}'` : "null"})
     from public.content_checks k join public.profiles p on p.id = k.user_id
     where p.username = '${username}' and k.kind = '${kind}' and k.status in ('pending', 'needs_claude')`,
  );
  if (!/^t(\nt)*$/.test(answered)) throw new Error(`No ${kind} was waiting (${answered}).`);
}
