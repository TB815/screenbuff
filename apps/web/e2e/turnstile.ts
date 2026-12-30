// A stand-in for Cloudflare Turnstile (the bot check), so these tests never need Cloudflare. It
// behaves like the documented browser API: explicit render, one token per check, reset, expiry, and
// the callbacks. The site key is one of Cloudflare's published test keys, which are not secret.
// https://developers.cloudflare.com/turnstile/troubleshooting/testing/
import type { Page, Route } from "@playwright/test";

/** The same build as the other tests, served with a site key (playwright.config.ts). */
export const WITH_KEY = "http://127.0.0.1:3101";
export const CLOUDFLARE = "https://challenges.cloudflare.com/**";

/** What each check does, in order; the last one repeats. */
export type Check = "pass" | "block" | "hang" | "interactive";

interface FakeState {
  plan: Check[];
  /** How many checks have started. */
  started: number;
  /** The options of every widget drawn. */
  rendered: Record<string, unknown>[];
  expire(): void;
}
type FakeWindow = Window & { __turnstile: FakeState };

function fakeTurnstile() {
  const win = window as unknown as FakeWindow & { turnstile: unknown };
  const state = win.__turnstile;
  type Widget = { options: Record<string, unknown>; box: HTMLElement; token?: string };
  const widgets = new Map<string, Widget>();
  let checks = 0;
  const call = (widget: Widget, name: string, ...args: unknown[]) =>
    (widget.options[name] as ((...a: unknown[]) => unknown) | undefined)?.(...args);

  function start(id: string) {
    const widget = widgets.get(id);
    if (!widget) throw new Error("No such widget");
    const outcome = state.plan[Math.min(checks, state.plan.length - 1)] ?? "pass";
    const mine = ++checks;
    state.started = checks;
    widget.token = undefined;
    widget.box.replaceChildren();
    const pass = () => {
      if (!widgets.has(id) || mine !== checks) return;
      widget.token = `fake-token-${mine}`;
      call(widget, "callback", widget.token);
    };
    setTimeout(() => {
      if (!widgets.has(id)) return;
      if (outcome === "pass") pass();
      if (outcome === "block") call(widget, "error-callback", "300030");
      if (outcome === "interactive") {
        call(widget, "before-interactive-callback");
        const box = document.createElement("button");
        box.textContent = "Verify you are human";
        // Cloudflare's documented heights.
        box.style.height = widget.options.size === "compact" ? "140px" : "65px";
        box.style.display = "block";
        box.onclick = () => {
          call(widget, "after-interactive-callback");
          pass();
        };
        widget.box.append(box);
      }
    }, 20);
  }

  state.expire = () => {
    for (const widget of widgets.values()) {
      if (!widget.token) continue;
      widget.token = undefined;
      call(widget, "expired-callback");
    }
  };
  win.turnstile = {
    render(target: string | HTMLElement, options: Record<string, unknown>) {
      const box = typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
      if (!box) throw new Error("No container");
      const id = `fake-${widgets.size + 1}`;
      widgets.set(id, { options, box });
      state.rendered.push(options);
      start(id);
      return id;
    },
    reset: (id: string) => start(id),
    remove: (id: string) => {
      widgets.get(id)?.box.replaceChildren();
      widgets.delete(id);
    },
    getResponse: (id: string) => widgets.get(id)?.token,
    isExpired: (id: string) => !widgets.get(id)?.token,
  };
}

/** Answers for Cloudflare's script. Call before opening the page. */
export async function fakeCloudflare(page: Page, ...plan: Check[]) {
  await page.addInitScript((checks) => {
    (window as unknown as FakeWindow).__turnstile = {
      plan: checks,
      started: 0,
      rendered: [],
      expire: () => {},
    };
  }, plan);
  await page.route(CLOUDFLARE, (route) =>
    route.fulfill({ contentType: "text/javascript", body: `(${fakeTurnstile.toString()})()` }),
  );
}

export const checksStarted = (page: Page) =>
  page.evaluate(() => (window as unknown as FakeWindow).__turnstile.started);
export const expireToken = (page: Page) =>
  page.evaluate(() => (window as unknown as FakeWindow).__turnstile.expire());
export const widgetOptions = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as FakeWindow).__turnstile.rendered.map((options) => ({
      sitekey: options.sitekey,
      appearance: options.appearance,
    })),
  );

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};

/** What Supabase answers when its CAPTCHA setting is on and the token is missing or refused. */
export const CAPTCHA_REFUSED = {
  status: 400,
  body: {
    code: 400,
    error_code: "captcha_failed",
    msg: "captcha protection: request disallowed (no captcha_token found)",
  },
};

/**
 * Catches the "send me a code" request, so no email is sent, and records the token of each one
 * (null when it had none). `answer` can refuse; by default every request is accepted.
 */
export async function catchCodeRequests(
  page: Page,
  answer: (token: string | null, count: number) => { status: number; body: object } | null = () =>
    null,
) {
  const tokens: (string | null)[] = [];
  await page.route("**/auth/v1/otp*", async (route: Route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: CORS });
    }
    const body = route.request().postDataJSON() as {
      gotrue_meta_security?: { captcha_token?: string };
    };
    const token = body.gotrue_meta_security?.captcha_token ?? null;
    tokens.push(token);
    const refusal = answer(token, tokens.length);
    return route.fulfill({
      status: refusal?.status ?? 200,
      headers: CORS,
      contentType: "application/json",
      body: JSON.stringify(refusal?.body ?? {}),
    });
  });
  return tokens;
}
