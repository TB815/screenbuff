// Connects the automatic checks (packages/catalog/src/handlers/checks.ts) to the database with a
// service-role client, following recs-db.ts. The checks_* SQL functions and claude_reserve are only
// runnable by the service role. Errors carry the database's code only: its message could quote a post.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChecksDb, ClaimedCheck } from "@screenbuff/catalog/checks";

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
    async finish(id, version, outcome, reason) {
      const args = { p_id: id, p_version: version, p_outcome: outcome, p_reason: reason };
      return check("checks_finish", await sb.rpc("checks_finish", args)) === true;
    },
    async freeOk() {
      check("checks_free_ok", await sb.rpc("checks_free_ok"));
    },
    async releaseOverdue() {
      return check("checks_release_overdue", await sb.rpc("checks_release_overdue")) ?? 0;
    },
    async reserveClaude(purpose) {
      return (
        check("claude_reserve", await sb.rpc("claude_reserve", { p_purpose: purpose })) === true
      );
    },
  };
}
