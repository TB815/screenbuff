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
 * Publishes short stand-ins for the terms and the privacy policy and turns the join step on, or turns it
 * off and takes them away. For the whole local database, so only the "checks" project may turn it on.
 */
export function setJoin(on: boolean): void {
  sql(
    "select public.legal_set_join(false); delete from public.join_agreements; delete from public.legal_pages",
  );
  if (!on) return;
  sql(
    `select public.legal_publish('terms', 'Terms of Service', E'## 1. Rules\\n\\nBe **kind**. See our [Privacy Policy](privacy) and [Supporter Terms](supporter-terms).');
     select public.legal_publish('privacy', 'Privacy Policy', E'We keep little.\\n\\n| What | How long |\\n|---|---|\\n| Mail | A year |');
     select public.legal_set_join(true)`,
  );
}

/** Whether an account with this email address exists. */
export function accountExists(email: string): boolean {
  if (!/^[\w.]+@example\.test$/.test(email)) throw new Error("Not a test address.");
  return sql(`select count(*) from auth.users where email = '${email}'`) === "1";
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

/**
 * Stands in for Claude saying that someone's waiting review gives something away. Claude is switched on
 * only inside this one transaction, which nobody else can see into, and the call it counts is taken off
 * again: nothing is sent to anyone.
 */
export function blurReview(username: string): void {
  if (!/^[a-z0-9_]+$/.test(username)) throw new Error("Not a username.");
  const mine = `from public.content_checks k join public.profiles p on p.id = k.user_id
     where p.username = '${username}' and k.kind = 'review' and k.status = 'pending'`;
  const answers = sql(
    `update public.check_settings set claude_enabled = true;
     select public.checks_ask_claude(k.id, k.version, 'spoiler') ->> 'ask' ${mine};
     select public.checks_finish(k.id, k.version, 'approve', null, true) ${mine};
     update public.claude_usage set calls = calls - 1 where day = (select max(day) from public.claude_usage);
     delete from public.claude_usage where calls = 0;
     update public.check_settings set claude_enabled = false`,
  );
  if (answers !== "true\nt") throw new Error(`Couldn't blur that review (${answers}).`);
}

/** Stands in for Claude's note about a reported review. */
export function noteOnReview(logId: number, note: string): void {
  if (!Number.isInteger(logId) || !/^[\w .]+$/.test(note)) throw new Error("Not a plain note.");
  const saved = sql(
    `insert into public.case_triage (case_key, user_id, text_hash, note, severity)
     select 'review:${logId}', r.target_user_id,
       public.text_hash(public.case_text(r.target_kind, r.snapshot)), '${note}', 50
     from public.reports r where r.target_kind = 'review' and r.snapshot ->> 'id' = '${logId}' limit 1
     returning true`,
  );
  if (saved !== "t") throw new Error("Nobody reported that review.");
}

/**
 * Thirty new accounts give a made-up film half a star, beside one older account's four, and a sweep looks
 * at the ratings. Returns the film's id. Take it all away again with removeFlood.
 */
export function floodRatings(name: string): number {
  if (!/^[\w ]+$/.test(name)) throw new Error("Not a plain name.");
  const id = sql(
    `insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
       select ('${FLOOD}' || lpad(n::text, 4, '0'))::uuid, '00000000-0000-0000-0000-000000000000',
              'authenticated', 'authenticated', 'flood' || n || '@example.test', now(), now()
       from generate_series(1, 31) n;
     insert into public.titles (tmdb_id, media_type, name, slug, release_date)
       values (${FLOOD_TMDB}, 'movie', '${name}', 'flood', '1995-01-01');
     update public.profiles set created_at = now() - interval '10 days' where id = '${FLOOD}0031';
     insert into public.logs (user_id, title_id, kind, rating)
       select p.id, t.id, 'movie', case when p.id = '${FLOOD}0031' then x.rating else 0.5 end
       from public.profiles p, public.titles t, (values (null), (null), (4)) x (rating)
       where p.id::text like '${FLOOD}%' and t.tmdb_id = ${FLOOD_TMDB}
         and (p.id = '${FLOOD}0031' or x.rating = 4);
     select id from public.titles where tmdb_id = ${FLOOD_TMDB}`,
  );
  if (sql("select public.ratings_scan()") !== "1") throw new Error("The film wasn't flagged.");
  return Number(id);
}
const FLOOD = "f100d000-0000-4000-8000-00000000";
const FLOOD_TMDB = 990000001;

export function removeFlood(): void {
  sql(
    `delete from auth.users where id::text like '${FLOOD}%';
     delete from public.titles where tmdb_id = ${FLOOD_TMDB};
     delete from public.moderation_actions where target_kind = 'ratings'`,
  );
}
