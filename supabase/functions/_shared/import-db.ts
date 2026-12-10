// Connects the import worker (packages/importers/src/worker) to the database with a service-role
// client, following catalog-db.ts. The service role is only used inside the `import` function,
// and every row the worker writes takes its owner from the job (in apply_import_item).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ImportDb, ImportItem } from "@screenbuff/importers";
import { env } from "./catalog-db.ts";

/** How long a run may hold a job before another run may take it over. Runs stop by 140 s. */
const LEASE_SECONDS = 180;

function check<T>(what: string, r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

export function serviceClientFromEnv(): SupabaseClient {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** The signed-in person a user token belongs to, or null when the token isn't valid. */
export async function userIdFromToken(sb: SupabaseClient, token: string): Promise<string | null> {
  const { data, error } = await sb.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

/** Who owns a job; null when there is no such job. */
export async function jobOwner(sb: SupabaseClient, jobId: number): Promise<string | null> {
  const row = check(
    "job owner",
    await sb.from("import_jobs").select("user_id").eq("id", jobId).maybeSingle(),
  );
  return row?.user_id ?? null;
}

export function importDb(sb: SupabaseClient): ImportDb {
  return {
    async claim(jobId) {
      return check(
        "claim_import_job",
        await sb.rpc("claim_import_job", { p_job: jobId, p_lease_seconds: LEASE_SECONDS }),
      );
    },
    async job(jobId) {
      const row = check(
        "import job",
        await sb
          .from("import_jobs")
          .select("id, user_id, source, status, lists")
          .eq("id", jobId)
          .maybeSingle(),
      );
      return row
        ? {
            id: row.id,
            userId: row.user_id,
            source: row.source,
            status: row.status,
            lists: row.lists,
          }
        : null;
    },
    async pendingItems(jobId, limit, afterId) {
      const rows = check(
        "pending items",
        await sb
          .from("import_items")
          .select("id, payload, title_id")
          .eq("job_id", jobId)
          .eq("status", "pending")
          .gt("id", afterId)
          .order("id")
          .limit(limit),
      );
      return (rows ?? []).map(
        (r: { id: number; payload: ImportItem; title_id: number | null }) => ({
          id: r.id,
          payload: r.payload,
          titleId: r.title_id,
        }),
      );
    },
    async cachedMatch(key) {
      const row = check(
        "match cache",
        await sb.from("import_title_matches").select("title_id").eq("key", key).maybeSingle(),
      );
      return row?.title_id ?? null;
    },
    async saveMatch(key, titleId) {
      check(
        "save match",
        await sb
          .from("import_title_matches")
          .upsert({ key, title_id: titleId }, { onConflict: "key", ignoreDuplicates: true }),
      );
    },
    async localTitle(media, name, year) {
      const rows = check(
        "import_local_title",
        await sb.rpc("import_local_title", { p_media: media, p_name: name, p_year: year }),
      );
      const row = (rows ?? [])[0];
      return row ? { id: row.id, tmdbId: row.tmdb_id } : null;
    },
    async apply(itemId, titleId) {
      const result: string = check(
        "apply_import_item",
        await sb.rpc("apply_import_item", { p_item: itemId, p_title: titleId }),
      );
      if (result === "applied" || result === "gone") return { status: result };
      return { status: "skipped", reason: result };
    },
    async deferItem(itemId, reason) {
      return check(
        "defer_import_item",
        await sb.rpc("defer_import_item", { p_item: itemId, p_reason: reason }),
      );
    },
    async setItem(itemId, status, fields) {
      check(
        "set item",
        await sb
          .from("import_items")
          .update({ status, skip_reason: fields?.reason ?? null })
          .eq("id", itemId)
          .eq("status", "pending"),
      );
    },
    async finishIfDone(jobId) {
      return check("finish_import_job", await sb.rpc("finish_import_job", { p_job: jobId }));
    },
    async release(jobId, delaySeconds = 0) {
      // Long expired (not "now", which could be a little ahead of the database's clock), or,
      // for a job told to wait, that many seconds from now.
      const until = delaySeconds > 0 ? new Date(Date.now() + delaySeconds * 1000) : new Date(0);
      check(
        "release job",
        await sb
          .from("import_jobs")
          .update({ locked_until: until.toISOString() })
          .eq("id", jobId)
          .eq("status", "running"),
      );
    },
  };
}
