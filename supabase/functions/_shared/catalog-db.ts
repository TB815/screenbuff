// Connects the catalog handlers (packages/catalog/src/handlers) to the database with a
// service-role client. Supabase injects SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY into every
// Edge Function; the service role is the only role allowed to run the catalog_* write functions.
import { createClient } from "@supabase/supabase-js";
import { createTmdb, type CatalogDb, type Tmdb } from "@screenbuff/catalog";

export function env(name: string): string | undefined {
  const v = Deno.env.get(name);
  return v && v.trim() !== "" ? v : undefined;
}

/** null when TMDB_READ_ACCESS_TOKEN isn't set: the functions then work from local data only. */
export function tmdbFromEnv(): Tmdb | null {
  const token = env("TMDB_READ_ACCESS_TOKEN");
  return token ? createTmdb({ token }) : null;
}

function check<T>(what: string, r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

export function catalogDbFromEnv(): CatalogDb {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set");
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  return {
    async searchCatalog(q, maxResults) {
      return (
        check("search_catalog", await sb.rpc("search_catalog", { q, max_results: maxResults })) ??
        []
      );
    },
    async findTitle(mediaType, tmdbId) {
      return check(
        "find title",
        await sb
          .from("titles")
          .select("id, details_synced_at")
          .eq("media_type", mediaType)
          .eq("tmdb_id", tmdbId)
          .maybeSingle(),
      );
    },
    async findPerson(tmdbId) {
      return check(
        "find person",
        await sb.from("people").select("id, details_synced_at").eq("tmdb_id", tmdbId).maybeSingle(),
      );
    },
    async upsertTitle(bundle) {
      return check("catalog_upsert", await sb.rpc("catalog_upsert", { bundle }));
    },
    async upsertStubs(stubs) {
      return check("catalog_upsert_stubs", await sb.rpc("catalog_upsert_stubs", { stubs })) ?? [];
    },
    async upsertPerson(payload) {
      return check("catalog_upsert_person", await sb.rpc("catalog_upsert_person", { payload }));
    },
    async replaceList(listKey, titleIds) {
      check(
        "catalog_replace_list",
        await sb.rpc("catalog_replace_list", { list_key: listKey, title_ids: titleIds }),
      );
    },
    async setAvailability(titleId, rows) {
      check(
        "catalog_set_availability",
        await sb.rpc("catalog_set_availability", { p_title: titleId, p_rows: rows }),
      );
    },
    async upsertProviders(rows) {
      const withCountry = rows.map((r) => ({ ...r, country_code: "US" }));
      check(
        "streaming_providers",
        await sb.from("streaming_providers").upsert(withCountry, { onConflict: "id" }),
      );
    },
  };
}

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}
