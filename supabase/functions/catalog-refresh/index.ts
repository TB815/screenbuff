// `catalog-refresh` Edge Function: run nightly by .github/workflows/catalog-refresh.yml. It has no
// Supabase JWT check (verify_jwt = false in supabase/config.toml); instead the caller must send the
// CATALOG_CRON_SECRET secret in the x-cron-secret header. The logic lives in
// packages/catalog/src/handlers/refresh.ts.
import { handleRefresh } from "@screenbuff/catalog";
import { catalogDbFromEnv, env, json, tmdbFromEnv } from "../_shared/catalog-db.ts";

const tmdb = tmdbFromEnv();
const db = catalogDbFromEnv();

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const result = await handleRefresh({
      tmdb,
      db,
      expectedSecret: env("CATALOG_CRON_SECRET"),
      providedSecret: req.headers.get("x-cron-secret"),
    });
    return json(result.body, result.status);
  } catch (err) {
    console.error("catalog-refresh: unexpected error", err);
    return json({ error: "internal" }, 500);
  }
});
