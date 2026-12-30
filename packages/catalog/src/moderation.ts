// The free check: OpenAI's moderation service scores a text for harassment, sexual content, self-harm,
// violence and so on. It costs nothing. Server code only: the API key comes from the OPENAI_API_KEY
// secret, and neither the key nor the text is ever logged or put in errors.

export const MODERATION_MODEL = "omni-moderation-latest";
const MODERATIONS_URL = "https://api.openai.com/v1/moderations";
const DEFAULT_TIMEOUT_MS = 20_000;

export class ModerationError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ModerationError";
    this.status = status;
  }
}

export type ModeratorOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  /** Gives up on one request after this many milliseconds (ModerationError 504). Default 20000. */
  timeoutMs?: number;
};

export type ModerationResult = {
  /** OpenAI's own overall yes or no. */
  flagged: boolean;
  /** How sure it is per category ("hate/threatening", "self-harm", ...), from 0 to 1. */
  scores: Record<string, number>;
};

export type Moderator = {
  /** One request, never repeated: the queue tries again later. */
  check(text: string): Promise<ModerationResult>;
};

type ModerationsResponse = { results?: { flagged?: unknown; category_scores?: unknown }[] };

/** The result, or null when the answer isn't one we understand (it must never pass for "fine"). */
function parse(json: unknown): ModerationResult | null {
  const results = (json as ModerationsResponse | null)?.results;
  const result = Array.isArray(results) ? results[0] : undefined;
  const scores = result?.category_scores;
  if (typeof result?.flagged !== "boolean" || typeof scores !== "object" || scores === null)
    return null;
  const values: unknown[] = Object.values(scores);
  if (values.length === 0 || !values.every((v) => typeof v === "number")) return null;
  return { flagged: result.flagged, scores: scores as Record<string, number> };
}

export function createModerator(options: ModeratorOptions): Moderator {
  const fetchFn = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async check(text) {
      // One time limit covers the request and reading its body (same approach as openai.ts).
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = () => new ModerationError(504, `OpenAI timed out after ${timeoutMs} ms`);
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(timedOut());
        }, timeoutMs);
      });
      const attempt = (async () => {
        const res = await fetchFn(MODERATIONS_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ model: MODERATION_MODEL, input: text }),
          signal: controller.signal,
        });
        if (!res.ok) throw new ModerationError(res.status, `OpenAI moderation ${res.status}`);
        const json: unknown = await res.json().catch((err: unknown) => {
          if (err instanceof SyntaxError) return null; // not JSON: an answer we can't read
          throw err;
        });
        const result = parse(json);
        if (!result)
          throw new ModerationError(502, "OpenAI moderation sent an answer we don't understand");
        return result;
      })();
      attempt.catch(() => {}); // a late failure after the timeout must not be an unhandled rejection
      try {
        return await Promise.race([attempt, timeout]);
      } catch (err) {
        if (!(err instanceof ModerationError) && controller.signal.aborted) throw timedOut();
        throw err;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
