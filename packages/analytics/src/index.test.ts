import { afterEach, describe, expect, it, vi } from "vitest";
import { identify, resetAnalytics, setAnalyticsSink, track } from "./index";
import { scrubBreadcrumb, scrubErrorEvent } from "./error-event";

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
  it("scrubs extra, contexts and breadcrumbs, and drops email, ip, cookies and headers", () => {
    const event = scrubErrorEvent({
      extra: { email: "a@b.com", ok: 1 },
      contexts: { form: { token: "t", field: "name" } },
      breadcrumbs: [{ message: "m", data: { code: "123456", url: "/x" } }],
      user: { id: "u1", email: "a@b.com", ip_address: "1.2.3.4" },
      request: { url: "/x", cookies: { a: "b" }, headers: { cookie: "a=b" } },
    });
    expect(event).toEqual({
      extra: { ok: 1 },
      contexts: { form: { field: "name" } },
      breadcrumbs: [{ message: "m", data: { url: "/x" } }],
      user: { id: "u1" },
      request: { url: "/x" },
    });
  });

  it("leaves a bare event alone", () => {
    expect(scrubErrorEvent({})).toEqual({});
    expect(scrubBreadcrumb({ message: "m" })).toEqual({ message: "m" });
  });
});
