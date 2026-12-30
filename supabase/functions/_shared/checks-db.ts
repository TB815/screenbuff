// Connects the automatic checks (packages/catalog/src/handlers/checks.ts) to the database with a
// service-role client, following recs-db.ts. The checks_* SQL functions are only runnable
// by the service role. Errors carry the database's code only: its message could quote a post.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChecksDb, ClaimedCheck, ClaudeTurn } from "@screenbuff/catalog/checks";

function check<T>(what: string, r: { data: T; error: { code?: string } | null }): T {
  if (r.error) throw new Error(`${what} failed (${r.error.code || "no code"})`);
  return r.data;
}

type ClaimRow = {
  id: number;
  version: number;
  kind: string;
  body: string;
  context: Record<string, unknown> | null;
  new_account: boolean;
  has_link: boolean;
  repeated: boolean;
  status: ClaimedCheck["status"];
};

type TriageRow = {
  case_key: string;
  hash: string;
  kind: string;
  text: string;
  title_name?: string;
  year?: number;
  type?: "movie" | "tv";
  reasons: string[];
  reports: number;
};

export function checksDb(sb: SupabaseClient): ChecksDb {
  return {
    async anyWaiting() {
      const settings = check(
        "check_settings",
        await sb.from("check_settings").select("enabled").maybeSingle(),
      );
      if (settings?.enabled !== true) return false;
      // Waiting and not being worked on right now.
      const rows = check(
        "content_checks",
        await sb
          .from("content_checks")
          .select("id")
          .in("status", ["pending", "needs_claude"])
          .or(`lease_until.is.null,lease_until.lte.${new Date().toISOString()}`)
          .limit(1),
      );
      return (rows ?? []).length > 0;
    },
    async claim(max, leaseSeconds) {
      const rows = check(
        "checks_claim",
        await sb.rpc("checks_claim", { p_limit: max, p_lease_seconds: leaseSeconds }),
      ) as ClaimRow[] | null;
      return (rows ?? []).map((r) => ({
        id: r.id,
        version: r.version,
        kind: r.kind,
        body: r.body,
        context: r.context ?? {},
        newAccount: r.new_account,
        hasLink: r.has_link,
        repeated: r.repeated,
        status: r.status,
      }));
    },
    async finish(id, version, outcome, reason, spoiler) {
      const args = {
        p_id: id,
        p_version: version,
        p_outcome: outcome,
        p_reason: reason,
        p_spoiler: spoiler ?? null,
      };
      return check("checks_finish", await sb.rpc("checks_finish", args)) === true;
    },
    async freeOk() {
      check("checks_free_ok", await sb.rpc("checks_free_ok"));
    },
    async releaseOverdue() {
      return check("checks_release_overdue", await sb.rpc("checks_release_overdue")) ?? 0;
    },
    async askClaude(id, version, purpose) {
      const args = { p_id: id, p_version: version, p_purpose: purpose };
      return check("checks_ask_claude", await sb.rpc("checks_ask_claude", args)) as ClaudeTurn;
    },
    async triageNext() {
      const row = check(
        "checks_triage_next",
        await sb.rpc("checks_triage_next"),
      ) as TriageRow | null;
      if (!row) return null;
      return {
        caseKey: row.case_key,
        hash: row.hash,
        kind: row.kind,
        text: row.text,
        titleName: row.title_name,
        year: row.year,
        titleType: row.type,
        reasons: row.reasons,
        reports: row.reports,
      };
    },
    async triageSave(caseKey, hash, severity, note) {
      const args = { p_case_key: caseKey, p_hash: hash, p_severity: severity, p_note: note };
      return check("checks_triage_save", await sb.rpc("checks_triage_save", args)) === true;
    },
    async scanRatings() {
      return check("ratings_scan", await sb.rpc("ratings_scan")) ?? 0;
    },
  };
}
