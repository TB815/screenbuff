// Turns fingerprint text into numbers (an "embedding") with OpenAI, for recommendations. Server code
// only: the API key comes from the OPENAI_API_KEY secret and is never logged or put in errors.

export const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_DIMENSIONS = 512;
const EMBEDDINGS_URL = "https://api.openai.com/v1/embeddings";
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_RETRY_WAIT_MS = 10_000;

export class EmbedError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "EmbedError";
    this.status = status;
  }
}

export type EmbedderOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  /** Gives up on one request after this many milliseconds (EmbedError 504). Default 20000. */
  timeoutMs?: number;
  /** Waits this many milliseconds. Replaceable so tests don't really wait. */
  sleep?: (ms: number) => Promise<void>;
};

export type Embedder = {
  /** One 512-number vector per text, in the same order as `texts`. */
  embed(texts: string[]): Promise<number[][]>;
};

type EmbeddingsResponse = { data?: { index?: unknown; embedding?: unknown }[] };

export function createEmbedder(options: EmbedderOptions): Embedder {
  const fetchFn = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  /** One request, including reading its body, limited to timeoutMs (same approach as tmdb.ts). */
  async function timed(body: string): Promise<{ status: number; headers: Headers; json: unknown }> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = () => new EmbedError(504, `OpenAI timed out after ${timeoutMs} ms`);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(timedOut());
      }, timeoutMs);
    });
    const attempt = (async () => {
      const res = await fetchFn(EMBEDDINGS_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
        body,
        signal: controller.signal,
      });
      return { status: res.status, headers: res.headers, json: res.ok ? await res.json() : null };
    })();
    attempt.catch(() => {}); // a late failure after the timeout must not be an unhandled rejection
    try {
      return await Promise.race([attempt, timeout]);
    } catch (err) {
      if (!(err instanceof EmbedError) && controller.signal.aborted) throw timedOut();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  const retryable = (status: number) => status === 429 || (status >= 500 && status <= 599);

  return {
    async embed(texts) {
      if (texts.length === 0) return [];
      const body = JSON.stringify({ model: EMBEDDING_MODEL, input: texts, dimensions: EMBEDDING_DIMENSIONS });

      let res = await timed(body);
      if (retryable(res.status)) {
        const header = res.headers.get("retry-after");
        const seconds = header === null || header.trim() === "" ? NaN : Number(header);
        const waitMs = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 1000;
        await sleep(Math.min(waitMs, MAX_RETRY_WAIT_MS));
        res = await timed(body);
      }
      if (res.status < 200 || res.status > 299) throw new EmbedError(res.status, `OpenAI embeddings ${res.status}`);

      const data = (res.json as EmbeddingsResponse | null)?.data;
      const vectors: (number[] | undefined)[] = texts.map(() => undefined);
      for (const item of Array.isArray(data) ? data : []) {
        const i = item.index;
        if (typeof i === "number" && i >= 0 && i < texts.length && Array.isArray(item.embedding)) {
          vectors[i] = item.embedding as number[];
        }
      }
      if (!Array.isArray(data) || data.length !== texts.length || vectors.some((v) => v === undefined)) {
        throw new EmbedError(502, `OpenAI returned ${Array.isArray(data) ? data.length : 0} vectors for ${texts.length} texts`);
      }
      return vectors as number[][];
    },
  };
}
