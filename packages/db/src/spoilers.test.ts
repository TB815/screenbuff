import { describe, expect, it, vi } from "vitest";
import { getLogCard } from "./cards";
import type { ScreenbuffClient } from "./client";
import { getReview } from "./reviews";
import { autoBlurred, clearAutoSpoiler, isBlurred } from "./spoilers";

const NO_SPOILER = { code: "42703", message: "column logs.spoiler_auto does not exist" };
const NO_BADGE = { code: "42703", message: "column profiles_1.supporter does not exist" };

/** Answers one log. `missing` names columns this database doesn't have yet. */
function clientWith(row: object, missing: ("spoiler_auto" | "supporter")[] = [], broken?: object) {
  const selects: string[] = [];
  const answer = (columns: string) => {
    if (broken) return { data: null, error: broken };
    const lacks = missing.find((m) => columns.includes(m));
    if (lacks) return { data: null, error: lacks === "supporter" ? NO_BADGE : NO_SPOILER };
    const data = { id: 5, rating: 4, review: "He did it", contains_spoilers: false, ...row };
    return { data, error: null };
  };
  const from = () => ({
    select: (columns: string) => {
      selects.push(columns);
      const query = { eq: () => query, maybeSingle: async () => answer(columns) };
      return query;
    },
  });
  const auth = {
    getSession: async () => ({ data: { session: null } }),
    getUser: async () => ({ data: { user: null }, error: null }),
  };
  const rpc = vi.fn(async () => ({ data: 0, error: null as object | null }));
  return { selects, rpc, client: { from, auth, rpc } as unknown as ScreenbuffClient };
}

describe("isBlurred", () => {
  it.each([
    [false, false, false, false],
    [true, false, true, false],
    [false, true, true, true],
    [true, true, true, false],
  ])("author's mark %s, ours %s", (theirs, ours, blurred, byUs) => {
    const row = { contains_spoilers: theirs, spoiler_auto: ours };
    expect([isBlurred(row), autoBlurred(row)]).toEqual([blurred, byUs]);
  });
  it("without our column, only the author's mark counts", () => {
    expect(isBlurred({ contains_spoilers: false })).toBe(false);
    expect(autoBlurred({ contains_spoilers: false })).toBe(false);
    expect(isBlurred({ contains_spoilers: true })).toBe(true);
  });
});

describe("reading one review", () => {
  it("covers one that we blurred, on its page and its card", async () => {
    const { client } = clientWith({ spoiler_auto: true });
    expect(await getReview(client, 5)).toMatchObject({ containsSpoilers: true, autoBlurred: true });
    expect(await getLogCard(client, 5)).toMatchObject({ containsSpoilers: true });
  });
  it("one the author marked isn't ours to explain", async () => {
    const { client } = clientWith({ contains_spoilers: true, spoiler_auto: true });
    expect(await getReview(client, 5)).toMatchObject({
      containsSpoilers: true,
      autoBlurred: false,
    });
  });
  it.each([[["spoiler_auto"]], [["supporter"]], [["supporter", "spoiler_auto"]]] as const)(
    "still works on a database without %s",
    async (missing) => {
      const { client } = clientWith({}, [...missing]);
      expect(await getReview(client, 5)).toMatchObject({
        review: "He did it",
        containsSpoilers: false,
        autoBlurred: false,
      });
      expect(await getLogCard(client, 5)).toMatchObject({ containsSpoilers: false });
    },
  );
  it.each([
    { code: "42703", message: "column logs.rating does not exist" },
    { code: "42501", message: "permission denied for column spoiler_auto" },
  ])("doesn't hide another error: $message", async (broken) => {
    const { client } = clientWith({}, [], broken);
    await expect(getLogCard(client, 5)).rejects.toEqual(broken);
    await expect(getReview(client, 5)).rejects.toEqual(broken);
  });
});

describe("clearAutoSpoiler", () => {
  it("asks the database, and passes on a refusal", async () => {
    const { client, rpc } = clientWith({});
    await clearAutoSpoiler(client, 5);
    expect(rpc).toHaveBeenCalledWith("clear_auto_spoiler", { p_log_id: 5 });
    const refused = { code: "42501", message: "insufficient_privilege" };
    rpc.mockResolvedValueOnce({ data: 0, error: refused });
    await expect(clearAutoSpoiler(client, 5)).rejects.toEqual(refused);
  });
});
