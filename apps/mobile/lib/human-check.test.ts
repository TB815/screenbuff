import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHECK_LIMIT_MS,
  checkPageFor,
  createCodeRequest,
  createHumanCheck,
  mayLoad,
  parseCheckMessage,
  type CheckMessage,
  type CheckResult,
} from "./human-check";

const SITE = "https://screenbuff.vercel.app";
const PAGE = `${SITE}/app-check`;
const token = JSON.stringify({ type: "token", token: "0.abc-DEF_123" });

describe("parseCheckMessage", () => {
  it("accepts_token", () => {
    expect(parseCheckMessage(token, PAGE, PAGE)).toEqual({ type: "token", token: "0.abc-DEF_123" });
  });

  it("rejects_other_origin", () => {
    expect(parseCheckMessage(token, "https://evil.example/app-check", PAGE)).toBeNull();
  });

  it("rejects_non_string", () => {
    for (const data of [undefined, null, 1, {}, { type: "token", token: "abc" }, [token]]) {
      expect(parseCheckMessage(data, PAGE, PAGE)).toBeNull();
    }
  });

  it("accepts our bare origin, which is all Android tells us", () => {
    expect(parseCheckMessage(token, SITE, PAGE)).not.toBeNull();
  });

  it.each([
    "https://screenbuff.vercel.app.evil.example/app-check",
    "https://screenbuff.vercel.app@evil.example/app-check",
    "https://evil.example/https://screenbuff.vercel.app/app-check",
    "https://xscreenbuff.vercel.app/app-check",
    "https://screenbuff.vercel.app:8443/app-check",
    "http://screenbuff.vercel.app/app-check",
    "http://screenbuff.vercel.app",
    "https://challenges.cloudflare.com",
    `${SITE}/`,
    `${SITE}/sign-in`,
    `${PAGE}/`,
    `${PAGE}/more`,
    `${PAGE}?next=x`,
    `${PAGE}#x`,
    "about:blank",
    "null",
    "",
    undefined,
    null,
    7,
  ])("refuses a message from %s", (from) => {
    expect(parseCheckMessage(token, from, PAGE)).toBeNull();
  });

  it("reads every other message", () => {
    const read = (value: unknown) => parseCheckMessage(JSON.stringify(value), PAGE, PAGE);
    expect(read({ type: "interactive" })).toEqual({ type: "interactive" });
    expect(read({ type: "expired" })).toEqual({ type: "expired" });
    expect(read({ type: "failed", reason: "unavailable" })).toEqual({ type: "failed" });
    expect(read({ type: "failed", reason: "off" })).toEqual({ type: "failed" });
  });

  it.each([
    "",
    "0.abc-DEF_123",
    "{",
    "null",
    "[]",
    '"token"',
    "{}",
    '{"type":"other"}',
    '{"type":["token"],"token":"abc"}',
    '{"type":"token"}',
    '{"type":"token","token":""}',
    '{"type":"token","token":5}',
    '{"type":"token","token":["abc"]}',
    '{"type":"token","token":"a b"}',
    '{"type":"token","token":"a\\nb"}',
    '{"type":"failed"}',
    '{"type":"failed","reason":"other"}',
  ])("refuses the odd shape %s", (data) => {
    expect(parseCheckMessage(data, PAGE, PAGE)).toBeNull();
  });

  it("takes Cloudflare's longest token and nothing longer", () => {
    const of = (length: number) => JSON.stringify({ type: "token", token: "a".repeat(length) });
    expect(parseCheckMessage(of(2048), PAGE, PAGE)).not.toBeNull();
    expect(parseCheckMessage(of(2049), PAGE, PAGE)).toBeNull();
    const padded = JSON.stringify({ type: "expired", more: "a".repeat(5000) });
    expect(parseCheckMessage(padded, PAGE, PAGE)).toBeNull();
  });
});

describe("checkPageFor", () => {
  it("is off unless the setting is on", () => {
    for (const setting of [undefined, "", " ", "off", "false"]) {
      expect(checkPageFor(setting, SITE, false)).toBeNull();
    }
    expect(checkPageFor("on", SITE, false)).toBe(PAGE);
    expect(checkPageFor(" on ", SITE, false)).toBe(PAGE);
  });

  it("uses only the site's origin", () => {
    for (const site of [
      `${SITE}/`,
      `${SITE}/some/path/`,
      `${SITE}?a=b#c`,
      "https://user:pw@screenbuff.vercel.app",
      "https://SCREENBUFF.vercel.app:443",
    ]) {
      expect(checkPageFor("on", site, false)).toBe(PAGE);
    }
  });

  it("allows http only for a local address in development", () => {
    for (const site of [
      "http://localhost:3000",
      "http://10.0.2.2:3000",
      "http://192.168.1.20:3000",
    ]) {
      expect(checkPageFor("on", site, true)).toBe(`${site}/app-check`);
      expect(checkPageFor("on", site, false)).toBeNull();
    }
    for (const site of [
      "http://screenbuff.vercel.app",
      "http://localhost.evil.example",
      "http://192.168.1.20.evil.example",
      "http://localhost@evil.example",
      "file:///app-check",
      "javascript:alert(1)",
      "not an address",
    ]) {
      expect(checkPageFor("on", site, true)).toBeNull();
    }
  });
});

describe("mayLoad", () => {
  it("allows our page, Cloudflare's frames and the blank frames Cloudflare needs", () => {
    expect(mayLoad({ url: PAGE, isTopFrame: true }, PAGE)).toBe(true);
    const frame = "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x?y=1";
    for (const url of [frame, "about:blank", "about:srcdoc"]) {
      expect(mayLoad({ url, isTopFrame: false }, PAGE)).toBe(true);
      // Android doesn't say which frame it is.
      expect(mayLoad({ url }, PAGE)).toBe(true);
      expect(mayLoad({ url, isTopFrame: true }, PAGE)).toBe(false);
    }
    expect(mayLoad({ url: PAGE }, PAGE)).toBe(true);
  });

  it.each([
    SITE,
    `${SITE}/sign-in`,
    `${PAGE}/more`,
    `${PAGE}?x=1`,
    "http://screenbuff.vercel.app/app-check",
    "https://screenbuff.vercel.app.evil.example/app-check",
    "https://challenges.cloudflare.com.evil.example/",
    "https://challenges.cloudflare.com@evil.example/",
    "https://challenges.cloudflare.com",
    "http://challenges.cloudflare.com/",
    "https://www.cloudflare.com/privacypolicy/",
    "about:blank#x",
    "javascript:alert(1)",
    "data:text/html,x",
    "file:///etc/hosts",
    "intent://x",
    "screenbuff://sign-in",
    "",
  ])("refuses %s", (url) => {
    expect(mayLoad({ url }, PAGE)).toBe(false);
  });
});

describe("createHumanCheck", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** Starts a check and keeps its answer. */
  function start(check = createHumanCheck()) {
    const seen: { result?: CheckResult } = {};
    void check.getToken().then((result) => (seen.result = result));
    const run = () => {
      const state = check.get();
      return state.status === "idle" ? 0 : state.run;
    };
    const say = async (message: CheckMessage, from = run()) => {
      check.message(from, message);
      await vi.advanceTimersByTimeAsync(0);
    };
    return { check, seen, run, say };
  }
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("hands over the token and closes at once", async () => {
    const { check, seen, say } = start();
    expect(check.get().status).toBe("checking");
    await say({ type: "token", token: "t1" });
    expect(seen.result).toEqual({ kind: "token", token: "t1" });
    expect(check.get()).toEqual({ status: "idle" });
  });

  it("uses a new page and a new token each time", async () => {
    const { check, say, run } = start();
    const first = run();
    await say({ type: "token", token: "t1" });
    const again = start(check);
    expect(again.run()).not.toBe(first);
    await again.say({ type: "token", token: "old" }, first);
    expect(again.seen.result).toBeUndefined();
    await again.say({ type: "token", token: "t2" });
    expect(again.seen.result).toEqual({ kind: "token", token: "t2" });
  });

  it("ignores a token nobody is waiting for", async () => {
    const { check, say, run } = start();
    const first = run();
    check.close();
    await say({ type: "token", token: "late" }, first);
    expect(check.get()).toEqual({ status: "idle" });
  });

  it("asks the person only when the page says so", async () => {
    const { check, say } = start();
    await say({ type: "interactive" });
    expect(check.get().status).toBe("asking");
  });

  it("goes on without a token when the page fails or breaks", async () => {
    const failed = start();
    await failed.say({ type: "failed" });
    expect(failed.seen.result).toEqual({ kind: "unavailable" });
    const broken = start();
    broken.check.broke(broken.run());
    await wait(0);
    expect(broken.seen.result).toEqual({ kind: "unavailable" });
  });

  it("gives up after the time limit", async () => {
    const { check, seen } = start();
    await wait(CHECK_LIMIT_MS - 1);
    expect(seen.result).toBeUndefined();
    await wait(1);
    expect(seen.result).toEqual({ kind: "unavailable" });
    expect(check.get()).toEqual({ status: "idle" });
  });

  it("stops the clock while a person is asked, and goes on from there", async () => {
    const { check, seen, say } = start();
    await wait(CHECK_LIMIT_MS - 1000);
    await say({ type: "interactive" });
    await say({ type: "interactive" });
    await wait(10 * CHECK_LIMIT_MS);
    expect(seen.result).toBeUndefined();
    await say({ type: "expired" });
    expect(check.get().status).toBe("checking");
    await wait(999);
    expect(seen.result).toBeUndefined();
    await wait(1);
    expect(seen.result).toEqual({ kind: "unavailable" });
  });

  it("an expiry while checking doesn't restart the clock", async () => {
    const { seen, say } = start();
    await wait(CHECK_LIMIT_MS - 1);
    await say({ type: "expired" });
    await wait(1);
    expect(seen.result).toEqual({ kind: "unavailable" });
  });

  it("closing sends nothing, and the next try works", async () => {
    const { check, seen, say } = start();
    await say({ type: "interactive" });
    check.close();
    await wait(0);
    expect(seen.result).toEqual({ kind: "cancelled" });
    const again = start(check);
    await again.say({ type: "token", token: "t2" });
    expect(again.seen.result).toEqual({ kind: "token", token: "t2" });
  });

  it("starts over after being in the background", async () => {
    const { check, seen, say, run } = start();
    const first = run();
    check.away();
    // The page's own clock may have run out meanwhile.
    await say({ type: "failed" });
    await wait(10 * CHECK_LIMIT_MS);
    expect(seen.result).toBeUndefined();
    check.back();
    expect(run()).not.toBe(first);
    await wait(CHECK_LIMIT_MS - 1);
    expect(seen.result).toBeUndefined();
    await wait(1);
    expect(seen.result).toEqual({ kind: "unavailable" });
  });

  it("keeps a waiting box after the background, unless its page is gone", async () => {
    const { check, seen, say, run } = start();
    await say({ type: "interactive" });
    const first = run();
    check.away();
    check.back();
    expect(check.get()).toEqual({ status: "asking", run: first });
    check.away();
    check.broke(first);
    check.back();
    expect(check.get().status).toBe("checking");
    expect(run()).not.toBe(first);
    await wait(CHECK_LIMIT_MS);
    expect(seen.result).toEqual({ kind: "unavailable" });
  });

  it("starts over twice at most, then goes on without a token", async () => {
    const { check, seen, run } = start();
    for (let trip = 0; trip < 2; trip += 1) {
      const before = run();
      check.away();
      check.back();
      expect(run()).not.toBe(before);
    }
    check.away();
    check.back();
    await wait(0);
    expect(seen.result).toEqual({ kind: "unavailable" });
    expect(check.get()).toEqual({ status: "idle" });

    // The next check may start over again.
    const again = start(check);
    check.away();
    check.back();
    await again.say({ type: "token", token: "t2" });
    expect(again.seen.result).toEqual({ kind: "token", token: "t2" });
  });

  it("a refused redirect ends the check at once", async () => {
    // true: iPhone says it is the main page. undefined: Android doesn't say.
    for (const isTopFrame of [true, undefined]) {
      const { check, seen, run } = start();
      check.refused(run(), isTopFrame);
      await wait(0);
      expect(seen.result).toEqual({ kind: "unavailable" });
    }
  });

  it("a refused frame doesn't end the check", async () => {
    const { check, seen, run } = start();
    check.refused(run(), false);
    await wait(0);
    expect(seen.result).toBeUndefined();
  });

  it("nothing refused ends a check once our page is there or has spoken", async () => {
    const loaded = start();
    loaded.check.loaded(loaded.run());
    const spoken = start();
    await spoken.say({ type: "interactive" });
    for (const { check, seen, run } of [loaded, spoken]) {
      check.refused(run(), undefined);
      check.refused(run(), true);
      await wait(0);
      expect(seen.result).toBeUndefined();
    }
  });

  it("a refusal counts for its own page only", async () => {
    const { check, seen, run } = start();
    const first = run();
    check.loaded(first);
    check.away();
    check.back();
    check.loaded(first);
    check.refused(first, true);
    await wait(0);
    expect(seen.result).toBeUndefined();
    check.refused(run(), true);
    await wait(0);
    expect(seen.result).toEqual({ kind: "unavailable" });
  });

  it("coming back means nothing when it never left or nothing runs", () => {
    const { check, run } = start();
    const first = run();
    check.back();
    expect(run()).toBe(first);
    check.close();
    check.away();
    check.back();
    expect(check.get()).toEqual({ status: "idle" });
  });

  it("tells listeners about each change", () => {
    const check = createHumanCheck();
    const listen = vi.fn();
    const stop = check.subscribe(listen);
    start(check);
    expect(listen).toHaveBeenCalledTimes(1);
    stop();
    check.close();
    expect(listen).toHaveBeenCalledTimes(1);
  });
});

describe("createCodeRequest", () => {
  const ok = { error: null };
  const captcha = { error: { code: "captcha_failed", message: "captcha protection" } };
  const limited = { error: { code: "over_email_send_rate_limit", message: "wait" } };
  const report = vi.fn();
  beforeEach(() => report.mockClear());
  /** A check whose answers are given in advance. */
  const answers = (...results: CheckResult[]) => ({
    getToken: vi.fn(() => Promise.resolve(results.shift()!)),
  });

  it("without the setting: one plain request, and errors stay as they are", async () => {
    const send = vi.fn().mockResolvedValueOnce(ok).mockResolvedValueOnce(captcha);
    const request = createCodeRequest(null, send, report);
    expect(await request("a@b.co")).toEqual({ kind: "sent" });
    expect(send).toHaveBeenLastCalledWith("a@b.co", undefined);
    expect(await request("a@b.co")).toEqual({ kind: "error", error: captcha.error });
  });

  it("sends each code with its own token", async () => {
    const send = vi.fn().mockResolvedValue(ok);
    const check = answers({ kind: "token", token: "t1" }, { kind: "token", token: "t2" });
    const request = createCodeRequest(check, send, report);
    await request("a@b.co");
    await request("a@b.co");
    expect(send.mock.calls).toEqual([
      ["a@b.co", "t1"],
      ["a@b.co", "t2"],
    ]);
  });

  it("sends without a token when the check couldn't be done", async () => {
    const send = vi.fn().mockResolvedValue(ok);
    expect(
      await createCodeRequest(answers({ kind: "unavailable" }), send, report)("a@b.co"),
    ).toEqual({
      kind: "sent",
    });
    expect(send).toHaveBeenCalledWith("a@b.co", undefined);
  });

  it("sends nothing when the person closed it", async () => {
    const send = vi.fn();
    expect(await createCodeRequest(answers({ kind: "cancelled" }), send, report)("a@b.co")).toEqual(
      {
        kind: "cancelled",
      },
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("says so when Supabase refuses the check, and a new try gets a fresh token", async () => {
    const send = vi.fn().mockResolvedValueOnce(captcha).mockResolvedValueOnce(ok);
    const check = answers({ kind: "unavailable" }, { kind: "token", token: "t2" });
    const request = createCodeRequest(check, send, report);
    expect(await request("a@b.co")).toEqual({ kind: "check_failed" });
    expect(await request("a@b.co")).toEqual({ kind: "sent" });
    expect(send).toHaveBeenLastCalledWith("a@b.co", "t2");
  });

  it("leaves other errors alone", async () => {
    const send = vi.fn().mockResolvedValue(limited);
    const check = answers({ kind: "token", token: "t1" });
    expect(await createCodeRequest(check, send, report)("a@b.co")).toEqual({
      kind: "error",
      error: limited.error,
    });
  });

  it("a double tap makes one check and one request", async () => {
    const send = vi.fn().mockResolvedValue(ok);
    const check = answers({ kind: "token", token: "t1" });
    const request = createCodeRequest(check, send, report);
    const [first, second] = await Promise.all([request("a@b.co"), request("a@b.co")]);
    expect([first.kind, second.kind]).toEqual(["sent", "busy"]);
    expect(check.getToken).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("answers when a request throws without the setting too", async () => {
    const request = createCodeRequest(null, vi.fn().mockRejectedValue(new Error("x")), report);
    expect(await request("a@b.co")).toEqual({ kind: "error", error: null });
  });

  it("reports what was thrown by itself, without the address or the token", async () => {
    const surprise = new Error("x");
    const send = vi.fn().mockRejectedValue(surprise);
    await createCodeRequest(answers({ kind: "token", token: "t1" }), send, report)("a@b.co");
    expect(report.mock.calls).toEqual([[surprise]]);
  });

  it("doesn't report what Supabase answers, or a closed check", async () => {
    const send = vi.fn().mockResolvedValueOnce(limited).mockResolvedValueOnce(captcha);
    const check = answers({ kind: "unavailable" }, { kind: "unavailable" }, { kind: "cancelled" });
    const request = createCodeRequest(check, send, report);
    for (let i = 0; i < 3; i++) await request("a@b.co");
    expect(report).not.toHaveBeenCalled();
  });

  it("isn't stuck after a request that throws", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(ok);
    const check = answers({ kind: "unavailable" }, { kind: "unavailable" });
    const request = createCodeRequest(check, send, report);
    expect(await request("a@b.co")).toEqual({ kind: "error", error: null });
    expect(await request("a@b.co")).toEqual({ kind: "sent" });
  });
});
