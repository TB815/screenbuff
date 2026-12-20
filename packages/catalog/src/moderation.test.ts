import { beforeEach, describe, expect, it, vi } from "vitest";
import { createModerator, ModerationError } from "./moderation.ts";

// Every test passes its own fake. This makes a forgotten one fail instead of reaching the internet.
beforeEach(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("tests must not use the network");
  });
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const answer = (flagged: unknown, category_scores: unknown) => ({
  results: [{ flagged, category_scores }],
});
const withFetch = (fn: unknown, timeoutMs?: number) =>
  createModerator({ apiKey: "sk-test", fetch: fn as typeof fetch, timeoutMs });

describe("createModerator", () => {
  it("sends only the model and the text, with the bearer key", async () => {
    const fetchFn = vi.fn(async () => json(answer(false, { violence: 0.1 })));
    expect(await withFetch(fetchFn).check("Great film")).toEqual({
      flagged: false,
      scores: { violence: 0.1 },
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/moderations");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    expect(JSON.parse(init.body as string)).toEqual({
      model: "omni-moderation-latest",
      input: "Great film",
    });
  });

  it.each([400, 401, 429, 503])(
    "throws ModerationError on %i, once, without the key or the text",
    async (status) => {
      const fetchFn = vi.fn(async () =>
        json({ error: { message: "about: secret words" } }, status),
      );
      const err = await withFetch(fetchFn)
        .check("secret words")
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ModerationError);
      expect((err as ModerationError).status).toBe(status);
      expect((err as ModerationError).message).not.toMatch(/sk-test|secret words/);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["no results", {}],
    ["an empty list", { results: [] }],
    ["no flag", answer(undefined, { violence: 0.1 })],
    ["no scores", answer(false, {})],
    ["a score that isn't a number", answer(false, { violence: "high" })],
  ])("never reads a strange answer as fine: %s", async (_name, body) => {
    await expect(withFetch(async () => json(body)).check("x")).rejects.toMatchObject({
      status: 502,
    });
  });

  it("an answer that isn't JSON is unreadable, not a network error", async () => {
    const html = withFetch(async () => new Response("<html>", { status: 200 }));
    await expect(html.check("x")).rejects.toMatchObject({ status: 502 });
  });

  it("times out, even when only the answer's body hangs", async () => {
    const never = withFetch(() => new Promise(() => {}), 10);
    await expect(never.check("x")).rejects.toMatchObject({ status: 504 });
    const hangingBody = withFetch(
      async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) }),
      10,
    );
    await expect(hangingBody.check("x")).rejects.toMatchObject({ status: 504 });
  });
});
