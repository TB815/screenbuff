// Connects the recommendation handlers (packages/catalog/src/handlers/recs.ts) to the database with
// a service-role client, following import-db.ts. The recs_* SQL functions are only runnable by the
// service role. Catalog stubs reuse catalog-db.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExtrasRow, MediaType, RecsDb } from "@screenbuff/catalog";
import { catalogDbFromEnv } from "./catalog-db.ts";

function check<T>(what: string, r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

export function recsDb(sb: SupabaseClient): RecsDb {
  const catalog = catalogDbFromEnv();
  return {
    async poolAdd(titleIds) {
      return check("recs_pool_add", await sb.rpc("recs_pool_add", { p_title_ids: titleIds })) ?? 0;
    },
    upsertStubs(stubs) {
      return catalog.upsertStubs(stubs);
    },
    async extrasTodo(max, userId) {
      const rows = check(
        "recs_extras_todo",
        await sb.rpc("recs_extras_todo", { p_max: max, ...(userId ? { p_user: userId } : {}) }),
      ) as { title_id: number; media_type: MediaType; tmdb_id: number }[] | null;
      return (rows ?? []).map((r) => ({ titleId: r.title_id, media: r.media_type, tmdbId: r.tmdb_id }));
    },
    async upsertExtras(rows: ExtrasRow[]) {
      return check("recs_extras_upsert", await sb.rpc("recs_extras_upsert", { p_rows: rows })) ?? 0;
    },
    async fingerprintTodo(max, userId) {
      const rows = check(
        "recs_fingerprint_todo",
        await sb.rpc("recs_fingerprint_todo", { p_max: max, ...(userId ? { p_user: userId } : {}) }),
      ) as { title_id: number; fingerprint_text: string }[] | null;
      return (rows ?? []).map((r) => ({ titleId: r.title_id, text: r.fingerprint_text }));
    },
    async storeFingerprints(rows, model) {
      // The SQL reads snake_case keys; the handler uses camelCase.
      const p_rows = rows.map((r) => ({ title_id: r.titleId, text_md5: r.textMd5, embedding: r.embedding }));
      return (
        check("recs_fingerprints_store", await sb.rpc("recs_fingerprints_store", { p_rows, p_model: model })) ?? 0
      );
    },
    async usersToBuild(max) {
      return (
        (check("recs_users_to_build", await sb.rpc("recs_users_to_build", { p_max: max })) as string[] | null) ?? []
      );
    },
    async build(userId) {
      return check("recs_build", await sb.rpc("recs_build", { p_user: userId })) ?? 0;
    },
    async claimKick(userId) {
      return check("recs_claim_kick", await sb.rpc("recs_claim_kick", { p_user: userId })) === true;
    },
  };
}
