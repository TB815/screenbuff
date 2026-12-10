import { describe, expect, it, vi } from "vitest";
import type { ImportBundle } from "@screenbuff/importers";
import type { ScreenbuffClient } from "./client";
import {
  cancelImport,
  getImportProgress,
  getLatestImport,
  getUnmatched,
  ImportError,
  importSummary,
  matchItem,
  skipItem,
  startImport,
} from "./imports";

type Reply = { data?: unknown; error?: { code?: string; message: string } | null };

/** A fake client: rpc answers come from `rpc`, the one kick function from `invoke`. */
function fake(
  rpc: Record<string, Reply>,
  opts: { invoke?: () => Promise<unknown>; itemJob?: number | null } = {},
) {
  const calls: { name: string; args: unknown }[] = [];
  const invoke = vi.fn(opts.invoke ?? (async () => ({ data: { state: "accepted" }, error: null })));
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      const r = rpc[name] ?? { data: null };
      return { data: r.data ?? null, error: r.error ?? null };
    },
    functions: { invoke },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: opts.itemJob == null ? null : { job_id: opts.itemJob },
            error: null,
          }),
        }),
      }),
    }),
  } as unknown as ScreenbuffClient;
  return { client, calls, invoke };
}

const bundle: ImportBundle = {
  source: "letterboxd",
  items: [
    {
      kind: "watchlist",
      ref: "letterboxd:watchlist:1",
      title: { media: "movie", name: "Heat", year: 1995 },
      addedOn: "2026-01-01",
    },
  ],
  lists: [{ key: "k", name: "K", description: null }],
  skipped: [],
};

describe("startImport", () => {
  it("saves the items and lists, kicks the function with the job id, and returns the id", async () => {
    const { client, calls, invoke } = fake({ start_import: { data: 42 } });
    expect(await startImport(client, bundle)).toBe(42);
    expect(calls[0]).toEqual({
      name: "start_import",
      args: { p_source: "letterboxd", p_items: bundle.items, p_lists: bundle.lists },
    });
    expect(invoke).toHaveBeenCalledWith("import", { body: { job_id: 42 } });
  });

  it("still succeeds when the kick fails (the hourly run picks the job up)", async () => {
    const rejected = fake(
      { start_import: { data: 7 } },
      { invoke: async () => Promise.reject(new Error("offline")) },
    );
    expect(await startImport(rejected.client, bundle)).toBe(7);
    const errored = fake(
      { start_import: { data: 8 } },
      { invoke: async () => ({ data: null, error: new Error("500") }) },
    );
    expect(await startImport(errored.client, bundle)).toBe(8);
  });

  it("maps import_running, too_many_items and bad_items", async () => {
    for (const code of ["import_running", "too_many_items", "bad_items"] as const) {
      const { client, invoke } = fake({ start_import: { error: { message: code } } });
      const err = await startImport(client, bundle).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ImportError);
      expect((err as ImportError).code).toBe(code);
      expect(invoke).not.toHaveBeenCalled();
    }
  });

  it("calls anything else unavailable", async () => {
    const { client } = fake({ start_import: { error: { message: "fetch failed" } } });
    await expect(startImport(client, bundle)).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("getImportProgress", () => {
  it("turns the status row into progress", async () => {
    const row = {
      status: "running",
      total: 10,
      applied: 3,
      skipped: 1,
      unmatched: 2,
      finished_at: null,
    };
    const { client } = fake({ import_status: { data: [row] } });
    expect(await getImportProgress(client, 5)).toEqual({
      status: "running",
      total: 10,
      applied: 3,
      skipped: 1,
      unmatched: 2,
    });
  });
  it("is not_found for a job that is not yours or does not exist", async () => {
    const { client } = fake({ import_status: { data: [] } });
    await expect(getImportProgress(client, 5)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("getLatestImport / getUnmatched", () => {
  it("returns the newest job id, or null", async () => {
    expect(await getLatestImport(fake({ latest_import: { data: 9 } }).client)).toBe(9);
    expect(await getLatestImport(fake({}).client)).toBeNull();
  });
  it("lists unmatched items with their kind of title", async () => {
    const { client } = fake({
      unmatched_import_items: {
        data: [
          { id: 1, kind: "log", name: "Heat", year: 1995, media: "movie" },
          { id: 2, kind: "log", name: "Harbor Lights", year: null, media: "tv" },
        ],
      },
    });
    expect(await getUnmatched(client, 3)).toEqual([
      { id: 1, name: "Heat", year: 1995, media: "movie" },
      { id: 2, name: "Harbor Lights", year: null, media: "tv" },
    ]);
  });
});

describe("matchItem / skipItem / cancelImport", () => {
  it("matchItem pairs the title, then kicks the item's job", async () => {
    const { client, calls, invoke } = fake({}, { itemJob: 11 });
    await matchItem(client, 4, 99);
    expect(calls[0]).toEqual({ name: "match_import_item", args: { p_item: 4, p_title: 99 } });
    expect(invoke).toHaveBeenCalledWith("import", { body: { job_id: 11 } });
  });
  it("matchItem maps the database's complaints and does not kick", async () => {
    for (const code of [
      "not_unmatched",
      "import_cancelled",
      "title_not_found",
      "import_running",
    ] as const) {
      const { client, invoke } = fake(
        { match_import_item: { error: { message: code } } },
        { itemJob: 1 },
      );
      await expect(matchItem(client, 4, 99)).rejects.toMatchObject({ code });
      expect(invoke).not.toHaveBeenCalled();
    }
    const { client } = fake({
      match_import_item: { error: { code: "42501", message: "forbidden" } },
    });
    await expect(matchItem(client, 4, 99)).rejects.toMatchObject({ code: "not_found" });
  });
  it("skipItem and cancelImport call their functions", async () => {
    const { client, calls } = fake({});
    await skipItem(client, 6);
    await cancelImport(client, 8);
    expect(calls).toEqual([
      { name: "skip_import_item", args: { p_item: 6 } },
      { name: "cancel_import", args: { p_job: 8 } },
    ]);
    const bad = fake({ skip_import_item: { error: { message: "not_unmatched" } } });
    await expect(skipItem(bad.client, 6)).rejects.toMatchObject({ code: "not_unmatched" });
  });
});

describe("re-exports", () => {
  it("importSummary is available from the db package", () => {
    expect(
      importSummary({ status: "cancelled", total: 1, applied: 0, skipped: 0, unmatched: 0 }),
    ).toBe("Import stopped.");
  });
});
