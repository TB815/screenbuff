import { afterEach, describe, expect, it, vi } from "vitest";
import { identify, resetAnalytics, setAnalyticsSink, track } from "./index";
import { scrubAnalyticsEvent, scrubBreadcrumb, scrubErrorEvent } from "./error-event";

afterEach(() => setAnalyticsSink(undefined));

describe("track, identify and resetAnalytics", () => {
  it("do nothing without a sink", () => {
    expect(() => {
      track("signed_in");
      identify("u1");
      resetAnalytics();
    }).not.toThrow();
  });

  it("scrub properties before they reach the sink", () => {
    const sink = { capture: vi.fn(), identify: vi.fn(), reset: vi.fn() };
    setAnalyticsSink(sink);
    track("signed_in", { email: "a@b.com", method: "email_code" });
    identify("u1");
    resetAnalytics();
    expect(sink.capture).toHaveBeenCalledWith("signed_in", { method: "email_code" });
    expect(sink.identify).toHaveBeenCalledWith("u1");
    expect(sink.reset).toHaveBeenCalled();
  });
});

describe("scrubErrorEvent", () => {
  it("redacts emails in exception values, messages and the transaction name", () => {
    const event = scrubErrorEvent({
      message: "Email x@y.com is invalid",
      transaction: "/u/x@y.com",
      exception: { values: [{ type: "AuthError", value: "Email x@y.com not allowed" }] },
    });
    expect(event.exception.values[0]?.value).toBe("Email [email] not allowed");
    expect(event.message).toBe("Email [email] is invalid");
    expect(event.transaction).toBe("/u/[email]");
  });

  it("redacts breadcrumb messages and cleans their data", () => {
    const event = scrubErrorEvent({
      breadcrumbs: [
        { message: "sent to a@b.com", data: { url: "https://x.dev/a?code=1#h", token: "t" } },
      ],
    });
    expect(event.breadcrumbs[0]).toEqual({
      message: "sent to [email]",
      data: { url: "https://x.dev/a" },
    });
    expect(scrubBreadcrumb({ message: "hi a@b.com" })).toEqual({ message: "hi [email]" });
  });

  it("strips query and hash from the request url and drops cookies, headers, body, query", () => {
    const event = scrubErrorEvent({
      request: {
        url: "https://screenbuff.app/auth/callback?code=abc&email=a@b.com#x",
        query_string: "code=abc",
        cookies: { a: "b" },
        headers: { cookie: "a=b" },
        data: { email: "a@b.com" },
        method: "GET",
      },
    });
    expect(event.request).toEqual({
      url: "https://screenbuff.app/auth/callback",
      method: "GET",
    });
  });

  it("keeps only the user id", () => {
    const event = scrubErrorEvent({ user: { id: "u1", email: "a@b.com", ip_address: "1.2.3.4" } });
    expect(event.user).toEqual({ id: "u1" });
  });

  it("scrubs extra, contexts and tags by key and by text", () => {
    const event = scrubErrorEvent({
      extra: { email: "a@b.com", ok: 1, note: "hi a@b.com" },
      contexts: { form: { token: "t", field: "name" } },
      tags: { access_token: "x", page: "home" },
    });
    expect(event.extra).toEqual({ ok: 1, note: "hi [email]" });
    expect(event.contexts).toEqual({ form: { field: "name" } });
    expect(event.tags).toEqual({ page: "home" });
  });

  it("cleans transaction span descriptions and data", () => {
    const event = scrubErrorEvent({
      spans: [
        {
          description: "GET https://db.example.co/rest/v1/profiles?email=a@b.com&select=*",
          data: { "http.query": "email=a@b.com", "url.full": "https://db.example.co/x?y=1", n: 1 },
        },
      ],
    });
    expect(event.spans[0]).toEqual({
      description: "GET https://db.example.co/rest/v1/profiles",
      data: { "url.full": "https://db.example.co/x", n: 1 },
    });
  });

  it("keeps release, dist, environment, sdk, modules and debug_meta exactly as they are", () => {
    const kept = {
      release: "app.screenbuff@0.0.0+1",
      dist: "1",
      environment: "production",
      sdk: { name: "sentry.javascript.nextjs", packages: [{ name: "npm:@sentry/nextjs@11.16.0" }] },
      modules: { "@supabase/auth-js": "2.80.0" },
      debug_meta: { images: [{ code_file: "/app/.pnpm/@supabase+auth-js@2.80.0/x.js?v=1" }] },
    };
    expect(scrubErrorEvent({ ...kept, message: "for a@b.com" })).toEqual({
      ...kept,
      message: "for [email]",
    });
  });

  it("drops the query from span http.target", () => {
    const event = scrubErrorEvent({
      spans: [{ data: { "http.target": "/auth/callback?code=x" } }],
    });
    expect(event.spans[0]).toEqual({ data: { "http.target": "/auth/callback" } });
  });

  it("does not crash on circular extra", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(() => scrubErrorEvent({ extra: { loop } })).not.toThrow();
  });

  it("leaves a bare event alone", () => {
    expect(scrubErrorEvent({})).toEqual({});
    expect(scrubBreadcrumb({})).toEqual({});
  });
});

describe("scrubAnalyticsEvent", () => {
  it("strips query and hash from page addresses and redacts emails", () => {
    const event = scrubAnalyticsEvent({
      event: "$pageview",
      properties: {
        $current_url: "https://screenbuff.app/sign-in?error=oauth&email=a@b.com#top",
        $referrer: "https://screenbuff.app/home?x=1",
        $pathname: "/sign-in",
        note: "a@b.com",
      },
    });
    expect(event.properties).toEqual({
      $current_url: "https://screenbuff.app/sign-in",
      $referrer: "https://screenbuff.app/home",
      $pathname: "/sign-in",
      note: "[email]",
    });
  });

  it("keeps the project token PostHog needs", () => {
    const event = scrubAnalyticsEvent({
      properties: { token: "phc_x", $current_url: "https://x/a?y=1" },
    });
    expect(event.properties).toEqual({ token: "phc_x", $current_url: "https://x/a" });
  });

  it("cleans $set and $set_once too", () => {
    const event = scrubAnalyticsEvent({
      properties: {},
      $set: { $referrer: "https://x/a?y=1", who: "a@b.com" },
      $set_once: { $initial_referrer: "https://x/b#h", utm_source: "news" },
    });
    expect(event.$set).toEqual({ $referrer: "https://x/a", who: "[email]" });
    expect(event.$set_once).toEqual({ $initial_referrer: "https://x/b", utm_source: "news" });
  });
});
