import type { ImportBundle } from "@screenbuff/importers";
import type { ScreenbuffClient } from "./client";
import { importSummary, type ImportProgress } from "@screenbuff/importers";
import { isForbidden } from "./current-user";
import type { Json } from "./database.types";

// Start an import, follow it, and steer it. The file is parsed on the device (@screenbuff/importers);
// the database keeps the job and a background function does the matching and writing. These
// helpers are shared by the web and phone apps.

export { importSummary, type ImportProgress };

/** How often a screen should ask for fresh progress while an import runs. */
export const IMPORT_POLL_MS = 2000;

export type ImportErrorCode =
  | "import_running"
  | "too_many_items"
  | "bad_items"
  | "not_found"
  | "not_unmatched"
  | "import_cancelled"
  | "title_not_found"
  | "unavailable";

export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode, options?: { cause?: unknown }) {
    super(code, options);
    this.name = "ImportError";
    this.code = code;
  }
}

// Postgres message text -> code. 42501 is "not allowed" (also what another person's job gives).
const MESSAGE_CODES: readonly ImportErrorCode[] = [
  "import_running",
  "too_many_items",
  "bad_items",
  "not_unmatched",
  "import_cancelled",
  "title_not_found",
];

function fail(error: { code?: string; message: string }): never {
  if (isForbidden(error)) throw new ImportError("not_found", { cause: error });
  for (const code of MESSAGE_CODES) {
    if (error.message.includes(code)) throw new ImportError(code, { cause: error });
  }
  // Anything else (offline, server trouble): the person can try again later.
  throw new ImportError("unavailable", { cause: error });
}

/**
 * Asks the `import` function to start work on a job. It answers at once and works in the
 * background, so this returns quickly. A failed kick is ignored on purpose: the job is saved and
 * the hourly background run picks up anything that was not started.
 */
async function kick(client: ScreenbuffClient, jobId: number): Promise<void> {
  try {
    await client.functions.invoke("import", { body: { job_id: jobId } });
  } catch {
    // Left for the hourly run.
  }
}

/** Saves the parsed file as a new import and starts it. Returns the job id straight away. */
export async function startImport(client: ScreenbuffClient, bundle: ImportBundle): Promise<number> {
  const { data, error } = await client.rpc("start_import", {
    p_source: bundle.source,
    p_items: bundle.items as unknown as Json,
    p_lists: bundle.lists as unknown as Json,
  });
  if (error) fail(error);
  await kick(client, data);
  return data;
}

export async function getImportProgress(
  client: ScreenbuffClient,
  jobId: number,
): Promise<ImportProgress> {
  const { data, error } = await client.rpc("import_status", { p_job: jobId });
  if (error) fail(error);
  const row = data[0];
  if (!row) throw new ImportError("not_found");
  return {
    status: row.status as ImportProgress["status"],
    total: row.total ?? 0,
    applied: row.applied,
    skipped: row.skipped,
    unmatched: row.unmatched,
  };
}

/** The person's newest import, or null if they never imported. */
export async function getLatestImport(client: ScreenbuffClient): Promise<number | null> {
  const { data, error } = await client.rpc("latest_import");
  if (error) fail(error);
  return data ?? null;
}

export type UnmatchedItem = {
  id: number;
  name: string;
  year: number | null;
  media: "movie" | "tv";
};

/** The entries the importer could not match to a title, for the "pick the right one" screen. */
export async function getUnmatched(
  client: ScreenbuffClient,
  jobId: number,
): Promise<UnmatchedItem[]> {
  const { data, error } = await client.rpc("unmatched_import_items", { p_job: jobId });
  if (error) fail(error);
  return data.map((r) => ({
    id: r.id,
    name: r.name,
    year: r.year ?? null,
    media: r.media === "tv" ? "tv" : "movie",
  }));
}

/** Pairs an unmatched entry with the title the person picked, then lets the import finish it. */
export async function matchItem(
  client: ScreenbuffClient,
  itemId: number,
  titleId: number,
): Promise<void> {
  const { error } = await client.rpc("match_import_item", { p_item: itemId, p_title: titleId });
  if (error) fail(error);
  // A finished job is put back in line by the match; wake the function to pick it up.
  const { data } = await client
    .from("import_items")
    .select("job_id")
    .eq("id", itemId)
    .maybeSingle();
  if (data) await kick(client, data.job_id);
}

export async function skipItem(client: ScreenbuffClient, itemId: number): Promise<void> {
  const { error } = await client.rpc("skip_import_item", { p_item: itemId });
  if (error) fail(error);
}

export async function cancelImport(client: ScreenbuffClient, jobId: number): Promise<void> {
  const { error } = await client.rpc("cancel_import", { p_job: jobId });
  if (error) fail(error);
}
