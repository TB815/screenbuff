// The bot check at sign-in (Cloudflare Turnstile), apart from the screen so it can be tested without
// a phone. Turnstile can't run inside an app, so components/HumanCheck.tsx shows a small page of our
// own website, /app-check, which tells the app how it went (apps/web/lib/app-check-page.ts).
import { isCaptchaError } from "@screenbuff/db";
import { orNull } from "./or-null";

/** What the page told us. Why it failed makes no difference here, so the reason is dropped. */
export type CheckMessage =
  | { type: "token"; token: string }
  | { type: "interactive" }
  | { type: "expired" }
  | { type: "failed" };

// Cloudflare's tokens have at most 2,048 characters.
const TOKEN = /^[\x21-\x7e]{1,2048}$/;
const MAX_MESSAGE = 2200;

const LOCAL = /^(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d{1,3}\.\d{1,3})$/;

/**
 * The address of the check's page, or null for no check: the setting isn't "on", or the site address
 * isn't safe to use. Only the site's origin counts, so a path or slash after it changes nothing.
 */
export function checkPageFor(
  setting: string | undefined,
  siteUrl: string,
  development: boolean,
): string | null {
  if (setting?.trim() !== "on") return null;
  try {
    const { protocol, hostname, host } = new URL(siteUrl);
    const safe =
      protocol === "https:" || (development && protocol === "http:" && LOCAL.test(hostname));
    return safe ? `${protocol}//${host}/app-check` : null;
  } catch {
    return null;
  }
}

/** The check's page for this app. (Expo only copies a setting in when it is written out in full.) */
export function checkPage(siteUrl: string, development: boolean): string | null {
  return checkPageFor(process.env.EXPO_PUBLIC_TURNSTILE, siteUrl, development);
}

/**
 * Reads a message from the page, or null if it isn't one of ours. `from` is the message event's url:
 * the page's full address on iPhone, but only its origin on Android (react-native-webview passes on
 * what Android reports). Both are compared as whole strings, so nothing that looks alike gets in.
 * Old Android WebViews report the top page's address even for a message from Cloudflare's frame inside
 * it. That is harmless: Cloudflare makes the tokens anyway, and Supabase checks each one with it.
 */
export function parseCheckMessage(data: unknown, from: unknown, page: string): CheckMessage | null {
  if (from !== page && from !== page.slice(0, -"/app-check".length)) return null;
  if (typeof data !== "string" || data.length > MAX_MESSAGE) return null;
  let message: unknown;
  try {
    message = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof message !== "object" || message === null) return null;
  const { type, token, reason } = message as Record<string, unknown>;
  if (type === "interactive" || type === "expired") return { type };
  if (type === "failed") return reason === "unavailable" || reason === "off" ? { type } : null;
  if (type !== "token" || typeof token !== "string" || !TOKEN.test(token)) return null;
  return { type, token };
}

/**
 * Whether the WebView may go to an address: our page, or a frame inside it that Cloudflare needs
 * (its guide asks for about:blank and about:srcdoc too). Only iPhones say which frame it is.
 */
export function mayLoad(
  { url, isTopFrame }: { url: string; isTopFrame?: boolean },
  page: string,
): boolean {
  if (url === page) return true;
  if (isTopFrame) return false;
  return (
    url === "about:blank" ||
    url === "about:srcdoc" ||
    url.startsWith("https://challenges.cloudflare.com/")
  );
}

export type CheckResult =
  | { kind: "token"; token: string }
  /** No token: not passed, or the check couldn't run (offline, Cloudflare down, too slow...). */
  | { kind: "unavailable" }
  /** The person closed it or left the screen. */
  | { kind: "cancelled" };

/** `run` is different for every page load: a new one means a new WebView. */
export type CheckState =
  | { status: "idle" }
  /** Running by itself. */
  | { status: "checking"; run: number }
  /** The person has something to do on the page. */
  | { status: "asking"; run: number };

/** For the whole check, loading the page included. The page itself gives up 15 seconds after that. */
export const CHECK_LIMIT_MS = 25_000;

/** How often one check may start over after the background, so it can't go on forever. */
const MAX_RESTARTS = 2;

export type HumanCheckFlow = ReturnType<typeof createHumanCheck>;

/** Runs one check at a time. Every check ends in one answer, and its token is handed over once. */
export function createHumanCheck() {
  let state: CheckState = { status: "idle" };
  let answer: ((result: CheckResult) => void) | undefined;
  let run = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let left = CHECK_LIMIT_MS;
  let since = 0;
  let isAway = false;
  /** The page died while the app was in the background. */
  let pageGone = false;
  /** Our page is showing, so anything refused from now on leaves it as it is. */
  let pageThere = false;
  let restarts = 0;
  const listeners = new Set<() => void>();

  function set(next: CheckState) {
    state = next;
    listeners.forEach((listen) => listen());
  }

  function stopClock() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    left = Math.max(0, left - Math.max(0, Date.now() - since));
  }

  function startClock() {
    if (timer !== undefined || isAway) return;
    since = Date.now();
    timer = setTimeout(() => finish({ kind: "unavailable" }), left);
  }

  /** Loads the page anew, with the full time. */
  function load() {
    stopClock();
    left = CHECK_LIMIT_MS;
    pageGone = false;
    pageThere = false;
    run += 1;
    set({ status: "checking", run });
    startClock();
  }

  function finish(result: CheckResult) {
    stopClock();
    const waiting = answer;
    answer = undefined;
    if (state.status !== "idle") set({ status: "idle" });
    waiting?.(result);
  }

  const isCurrent = (from: number) => state.status !== "idle" && state.run === from;

  function broke(from: number) {
    if (!isCurrent(from)) return;
    if (isAway) pageGone = true;
    else finish({ kind: "unavailable" });
  }

  return {
    get: () => state,
    subscribe(listen: () => void) {
      listeners.add(listen);
      return () => void listeners.delete(listen);
    },

    /** Runs a new check. One that was still running is cancelled. */
    getToken(): Promise<CheckResult> {
      finish({ kind: "cancelled" });
      return new Promise((resolve) => {
        answer = resolve;
        restarts = 0;
        load();
      });
    },

    /** The page of this run said something. */
    message(from: number, message: CheckMessage) {
      if (!isCurrent(from)) return;
      pageThere = true;
      if (message.type === "token") return finish({ kind: "token", token: message.token });
      if (message.type === "interactive") {
        stopClock();
        if (state.status !== "asking") set({ status: "asking", run });
      } else if (message.type === "expired") {
        // The page has started a new check by itself.
        if (state.status !== "checking") set({ status: "checking", run });
        startClock();
      } else if (!isAway) {
        // (In the background the page's own clock runs out. back() deals with that.)
        finish({ kind: "unavailable" });
      }
    },

    /** The page of this run didn't load, or its process died. */
    broke,

    /** Our page has arrived in this run's WebView. */
    loaded(from: number) {
      if (isCurrent(from)) pageThere = true;
    },

    /**
     * mayLoad refused an address. Before our page is there that is a redirect of the page itself, which
     * no phone reports as an error, so waiting on is pointless. Android doesn't say which frame it was
     * (`isTopFrame` is undefined), but a frame can't exist before the page it is in. Once our page is
     * there, a refusal changes nothing on it and never ends the check.
     */
    refused(from: number, isTopFrame: boolean | undefined) {
      if (!pageThere && isTopFrame !== false) broke(from);
    },

    /** The person closed it, or the screen went away. */
    close: () => finish({ kind: "cancelled" }),

    /** The app went to the background, where phones pause pages and clocks. */
    away() {
      isAway = true;
      stopClock();
    },

    /**
     * The app is on screen again: a check that was running starts over, a waiting box stays. (Android
     * may also say "background" when it only shows a permission request on top.)
     */
    back() {
      if (!isAway) return;
      isAway = false;
      if (state.status === "idle" || (state.status === "asking" && !pageGone)) return;
      if (restarts === MAX_RESTARTS) return finish({ kind: "unavailable" });
      restarts += 1;
      load();
    },
  };
}

type SendError = { code?: string; message: string };

export type CodeRequestResult<E> =
  | { kind: "sent" }
  | { kind: "cancelled" }
  /** Another request is still running: a double tap. */
  | { kind: "busy" }
  /** Supabase refused because of the check. */
  | { kind: "check_failed" }
  /** null: something threw instead of answering. */
  | { kind: "error"; error: E | null };

/**
 * Asks for a sign-in code, with a fresh token each time. Without a token the request goes out anyway:
 * only Supabase decides, so a check that can't run never locks anyone out by itself. `report` gets
 * anything thrown.
 */
export function createCodeRequest<E extends SendError>(
  check: Pick<HumanCheckFlow, "getToken"> | null,
  send: (email: string, captchaToken: string | undefined) => Promise<{ error: E | null }>,
  report: (error: unknown) => void,
) {
  let running = false;

  async function ask(email: string): Promise<CodeRequestResult<E>> {
    const result = await check?.getToken();
    if (result?.kind === "cancelled") return result;
    const { error } = await send(email, result?.kind === "token" ? result.token : undefined);
    if (!error) return { kind: "sent" };
    return check && isCaptchaError(error) ? { kind: "check_failed" } : { kind: "error", error };
  }

  return async (email: string): Promise<CodeRequestResult<E>> => {
    if (check && running) return { kind: "busy" };
    running = true;
    const result = await orNull(() => ask(email), report);
    running = false;
    return result ?? { kind: "error", error: null };
  };
}
