// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JoinForm, LegalText, parseBirth, parseLegal, UIProvider } from "./index";

// jsdom has no animations; the loading button spins.
Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);
const now = new Date(2026, 11, 30);

describe("parseBirth", () => {
  it("reads a month and a four-digit year", () => {
    expect(parseBirth("3", "1990", now)).toEqual({ month: 3, year: 1990 });
    expect(parseBirth(" 03 ", " 1990 ", now)).toEqual({ month: 3, year: 1990 });
    expect(parseBirth("12", "2026", now)).toEqual({ month: 12, year: 2026 });
  });
  it("refuses anything else, the future included", () => {
    for (const [month, year] of [
      ["", "1990"],
      ["0", "1990"],
      ["13", "1990"],
      ["March", "1990"],
      ["3", ""],
      ["3", "90"],
      ["3", "1899"],
      ["1", "2027"],
    ] as const) {
      expect(parseBirth(month, year, now)).toBeNull();
    }
    expect(parseBirth("12", "2026", new Date(2026, 10, 30))).toBeNull();
  });
});

describe("JoinForm", () => {
  const form = (onJoin = vi.fn(async () => true), over = {}) => {
    wrap(
      <JoinForm existing={false} onJoin={onJoin} onLink={() => {}} onLeave={() => {}} {...over} />,
    );
    return onJoin;
  };
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const tickBoth = () => screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));

  it("starts empty and unticked, without saying what the minimum age is", () => {
    form();
    expect(screen.getByRole("textbox", { name: "Month (1 to 12)" })).toHaveProperty("value", "");
    expect(screen.getByRole("textbox", { name: "Year" })).toHaveProperty("value", "");
    for (const box of screen.getAllByRole("checkbox")) {
      expect(box.getAttribute("aria-checked")).toBe("false");
    }
    expect(document.body.textContent).not.toMatch(/\b13\b|too young|at least|minimum|years old/i);
    press("Continue");
    // An example year would hint at an answer that passes.
    expect(screen.getByRole("alert").textContent).not.toMatch(/\b(19|20)\d\d\b/);
  });

  it("needs a real month and year, then both boxes", () => {
    const onJoin = form();
    tickBoth();
    press("Continue");
    expect(screen.getByRole("alert").textContent).toMatch(/month from 1 to 12 and a 4-digit year/);
    type("Month (1 to 12)", "3");
    type("Year", "1990");
    fireEvent.click(screen.getAllByRole("checkbox")[1]!);
    press("Continue");
    expect(screen.getByRole("alert").textContent).toBe("Tick both boxes to use Screenbuff.");
    expect(onJoin).not.toHaveBeenCalled();
  });

  it("asks everyone to confirm the date before sending it", async () => {
    const onJoin = form();
    type("Month (1 to 12)", "3");
    type("Year", "2019");
    tickBoth();
    press("Continue");
    expect(screen.getByRole("heading", { name: "March 2019. Is that right?" })).toBeTruthy();
    expect(onJoin).not.toHaveBeenCalled();
    press("Change it");
    expect(screen.getByRole("textbox", { name: "Year" })).toHaveProperty("value", "2019");
    type("Year", "1990");
    press("Continue");
    press("Yes, that's right");
    await waitFor(() => expect(onJoin).toHaveBeenCalledWith({ month: 3, year: 1990 }));
    expect(onJoin).toHaveBeenCalledTimes(1);
  });

  it("says so when it didn't work, and lets them try again", async () => {
    const onJoin = form(vi.fn(async () => false));
    type("Month (1 to 12)", "3");
    type("Year", "1990");
    tickBoth();
    press("Continue");
    press("Yes, that's right");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/didn't go through/));
    press("Yes, that's right");
    await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(2));
  });

  it("links to what people agree to", () => {
    const onLink = vi.fn();
    form(undefined, { onLink });
    fireEvent.click(screen.getByRole("link", { name: "Terms" }));
    expect(onLink).toHaveBeenCalledWith("/legal/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" }).getAttribute("href")).toBe(
      "/legal/privacy",
    );
    expect(screen.getByRole("link", { name: "Community Guidelines" })).toBeTruthy();
  });

  it("offers a way out: delete the new account, or settings for an existing one", () => {
    const onLeave = vi.fn();
    form(undefined, { onLeave });
    press("No thanks, delete my account");
    expect(onLeave).toHaveBeenCalledTimes(1);
    cleanup();
    form(undefined, { existing: true });
    expect(screen.queryByRole("button", { name: /No thanks/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Download your data" }).getAttribute("href")).toBe(
      "/settings/export",
    );
    expect(screen.getByRole("link", { name: "Delete my account" }).getAttribute("href")).toBe(
      "/settings/account",
    );
  });
});

const PAGE = `**Effective date:** May 1

## 1. What we collect

Read our [Terms](terms) or **[email us](mailto:a@b.test)**.
Second line.

- One
- **Two** things

1. First
2. Second

| What | How long |
|---|---|
| **Logs** | Until you delete them |
| Mail | A year |

### Smaller

See [this](javascript:alert), [that](supporter-terms) and [the law](https://example.test/x).`;

describe("legal text", () => {
  it("splits a page into its parts", () => {
    expect(parseLegal(PAGE).map((block) => block.kind)).toEqual([
      "text",
      "heading",
      "text",
      "list",
      "list",
      "table",
      "heading",
      "text",
    ]);
  });

  it("draws them, with links only to pages that exist and safe addresses", () => {
    const onLink = vi.fn();
    wrap(<LegalText body={PAGE} published={["terms", "privacy"]} onLink={onLink} />);
    expect(screen.getByRole("heading", { name: "1. What we collect" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Terms" }).getAttribute("href")).toBe("/legal/terms");
    expect(screen.getByRole("link", { name: "email us" }).getAttribute("href")).toBe(
      "mailto:a@b.test",
    );
    expect(screen.getByRole("link", { name: "the law" })).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(document.body.textContent).toContain("See this, that and the law.");
    expect(document.body.textContent).not.toMatch(/\*\*|\]\(|\|/);
    // A table reads as one block per row, which also fits a phone.
    expect(document.body.textContent).toContain("Until you delete them");
    fireEvent.click(screen.getByRole("link", { name: "Terms" }));
    expect(onLink).toHaveBeenCalledWith("/legal/terms");
  });
});
