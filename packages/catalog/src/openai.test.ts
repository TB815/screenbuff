import { describe, expect, it, vi } from "vitest";
import { createEmbedder, EmbedError } from "./openai.ts";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const vectors = (n: number, order: number[] = Array.from({ length: n }, (_, i) => i)) => ({
  object: "list",
  data: order.map((index) => ({ object: "embedding", index, embedding: [index, index + 0.5] })),
  model: "text-embedding-3-small",
});

describe("createEmbedder", () => {
  it("sends model, dimensions: 512 and the bearer key", async () => {
    const fetchFn = vi.fn(async () => json(vectors(2)));
    const embedder = createEmbedder({ apiKey: "sk-test", fetch: fetchFn as unknown as typeof fetch });
    await embedder.embed(["a", "b"]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/embeddings");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({
      model: "text-embedding-3-small",
      input: ["a", "b"],
      dimensions: 512,
    });
  });

  it("returns vectors in input order when the API returns them shuffled", async () => {
    const fetchFn = vi.fn(async () => json(vectors(3, [2, 0, 1])));
    const embedder = createEmbedder({ apiKey: "k", fetch: fetchFn as unknown as typeof fetch });
    expect(await embedder.embed(["a", "b", "c"])).toEqual([
      [0, 0.5],
      [1, 1.5],
      [2, 2.5],
    ]);
  });

  it("returns nothing for no texts without calling the API", async () => {
    const fetchFn = vi.fn(async () => json(vectors(0)));
    const embedder = createEmbedder({ apiKey: "k", fetch: fetchFn as unknown as typeof fetch });
    expect(await embedder.embed([])).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("retries once on 429, honoring retry-after", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(json({ error: {} }, 429, { "retry-after": "3" }))
      .mockResolvedValueOnce(json(vectors(1)));
    const sleep = vi.fn(async () => {});
    const embedder = createEmbedder({ apiKey: "k", fetch: fetchFn as unknown as typeof fetch, sleep });
    expect(await embedder.embed(["a"])).toEqual([[0, 0.5]]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  it("retries once on a 5xx, caps the wait at 10 s, then throws EmbedError", async () => {
    const fetchFn = vi.fn(async () => json({ error: {} }, 503, { "retry-after": "60" }));
    const sleep = vi.fn(async () => {});
    const embedder = createEmbedder({ apiKey: "k", fetch: fetchFn as unknown as typeof fetch, sleep });
    const err = await embedder.embed(["a"]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmbedError);
    expect((err as EmbedError).status).toBe(503);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(10_000);
  });

  it("throws EmbedError on 401 without retry", async () => {
    const fetchFn = vi.fn(async () => json({ error: { message: "bad key" } }, 401));
    const sleep = vi.fn(async () => {});
    const embedder = createEmbedder({ apiKey: "sk-secret", fetch: fetchFn as unknown as typeof fetch, sleep });
    const err = await embedder.embed(["a"]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmbedError);
    expect((err as EmbedError).status).toBe(401);
    expect((err as EmbedError).message).not.toContain("sk-secret");
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("throws EmbedError when the answer has the wrong number of vectors", async () => {
    const fetchFn = vi.fn(async () => json(vectors(1)));
    const embedder = createEmbedder({ apiKey: "k", fetch: fetchFn as unknown as typeof fetch });
    await expect(embedder.embed(["a", "b"])).rejects.toMatchObject({ name: "EmbedError", status: 502 });
  });

  it("times out", async () => {
    let signal: AbortSignal | undefined;
    const fetchFn = vi.fn((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    const embedder = createEmbedder({ apiKey: "k", fetch: fetchFn as unknown as typeof fetch, timeoutMs: 20 });
    const err = await embedder.embed(["a"]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmbedError);
    expect((err as EmbedError).status).toBe(504);
    expect(signal?.aborted).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("uses a 20 second timeout by default", async () => {
    vi.useFakeTimers();
    try {
      const fetchFn = vi.fn(() => new Promise<Response>(() => {}));
      const embedder = createEmbedder({ apiKey: "k", fetch: fetchFn as unknown as typeof fetch });
      const result = embedder.embed(["a"]).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(19_999);
      expect(fetchFn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(await result).toMatchObject({ name: "EmbedError", status: 504 });
    } finally {
      vi.useRealTimers();
    }
  });
});
