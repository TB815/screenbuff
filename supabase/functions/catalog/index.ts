// `catalog` Edge Function: search and on-demand TMDB sync for the web and mobile apps, called with
// supabase.functions.invoke("catalog", { body }). It needs no signed-in user and never reads the
// Authorization header: verify_jwt is off (supabase/config.toml), since the app key callers send
// is public anyway. The logic lives in packages/catalog/src/handlers/catalog.ts.
import { handleCatalog } from "@screenbuff/catalog";
import { catalogDbFromEnv, CORS_HEADERS, json, tmdbFromEnv } from "../_shared/catalog-db.ts";

const tmdb = tmdbFromEnv();
const db = catalogDbFromEnv();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, CORS_HEADERS);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400, CORS_HEADERS);
  }

  try {
    const result = await handleCatalog(body, { tmdb, db, now: () => new Date() });
    return json(result.body, result.status, CORS_HEADERS);
  } catch (err) {
    console.error("catalog: unexpected error", err);
    return json({ error: "internal" }, 500, CORS_HEADERS);
  }
});
