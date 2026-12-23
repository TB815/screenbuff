import { describe, expect, it } from "vitest";
import { appCheckPage } from "./app-check-page";
import { turnstileSiteKey } from "./turnstile";

describe("turnstileSiteKey", () => {
  it("is undefined when unset or blank, and trims a pasted key", () => {
    expect(turnstileSiteKey({})).toBeUndefined();
    expect(turnstileSiteKey({ NEXT_PUBLIC_TURNSTILE_SITE_KEY: "  " })).toBeUndefined();
    expect(turnstileSiteKey({ NEXT_PUBLIC_TURNSTILE_SITE_KEY: " 0xABC\n" })).toBe("0xABC");
  });
});

describe("appCheckPage", () => {
  it("can't be broken out of by an odd key", () => {
    const html = appCheckPage('"</script><script>alert(1)</script>', "abc");
    expect(html).not.toContain("<script>alert");
  });

  it("without a key loads nothing from Cloudflare", () => {
    expect(appCheckPage(undefined, "abc")).not.toContain("cloudflare");
  });
});
