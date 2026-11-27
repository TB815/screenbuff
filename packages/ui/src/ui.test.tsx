// @vitest-environment jsdom
import { APP_NAME } from "@screenbuff/config";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Body, Button, Heading, Screen, TextField, UIProvider, Wordmark } from "./index";

// jsdom has no Web Animations API; the Spinner calls element.animate.
Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

describe("components render through react-native-web", () => {
  it("Button renders a labelled role=button and presses", () => {
    const onPress = vi.fn();
    wrap(<Button label="Log it" onPress={onPress} />);
    const b = screen.getByRole("button", { name: "Log it" });
    expect(b.textContent).toContain("Log it");
    fireEvent.click(b);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it("Button can have a fuller spoken name than its visible label", () => {
    wrap(<Button label="Approve" accessibilityLabel="Approve @dana" onPress={() => {}} />);
    const b = screen.getByRole("button", { name: "Approve @dana" });
    expect(b.textContent).toContain("Approve");
  });
  it.each([{ disabled: true }, { loading: true }])("Button does not activate when %o", (flag) => {
    const onPress = vi.fn();
    wrap(<Button label="Save" onPress={onPress} {...flag} />);
    const b = screen.getByRole("button", { name: "Save" });
    fireEvent.click(b);
    expect(onPress).not.toHaveBeenCalled();
    expect(b.hasAttribute("disabled") || b.getAttribute("aria-disabled") === "true").toBe(true);
  });
  it("Button is a native button element (keyboard focusable)", () => {
    wrap(<Button label="Follow" onPress={() => {}} />);
    expect(screen.getByRole("button", { name: "Follow" }).tagName).toBe("BUTTON");
  });
  it("TextField shows label, value and error", () => {
    const onChangeText = vi.fn();
    wrap(
      <TextField
        label="Email"
        value="a@b.co"
        onChangeText={onChangeText}
        error="Check this email"
      />,
    );
    const input = screen.getByLabelText("Email") as HTMLInputElement;
    expect(input.value).toBe("a@b.co");
    fireEvent.change(input, { target: { value: "x" } });
    expect(onChangeText).toHaveBeenCalledWith("x");
    expect(screen.getByText("Check this email")).toBeTruthy();
  });
  it("TextField puts testID and the phone keyboard settings on the input", () => {
    wrap(
      <TextField
        label="Email"
        value=""
        onChangeText={() => {}}
        autoCapitalize="none"
        autoCorrect={false}
        testID="email"
      />,
    );
    const input = screen.getByLabelText("Email");
    expect(input.getAttribute("data-testid")).toBe("email");
    // On the web "none" is written as the HTML equivalent, "off".
    expect(input.getAttribute("autocapitalize")).toBe("off");
    expect(input.getAttribute("autocorrect")).toBe("off");
  });
  it("Heading, Body and Screen render children", () => {
    wrap(
      <Screen>
        <Heading>Your diary</Heading>
        <Body>Nothing logged yet.</Body>
      </Screen>,
    );
    expect(screen.getByText("Your diary")).toBeTruthy();
    expect(screen.getByText("Nothing logged yet.")).toBeTruthy();
  });
  it("Wordmark shows APP_NAME lowercased", () => {
    wrap(<Wordmark />);
    expect(screen.getByText(APP_NAME.toLowerCase()).textContent).toBe(APP_NAME.toLowerCase());
  });
});

describe("state styles", () => {
  it("emits hover, press and focus rules (object syntax is the installed API)", () => {
    wrap(
      <>
        <Button label="Hover me" onPress={() => {}} />
        <TextField label="Name" value="" onChangeText={() => {}} />
      </>,
    );
    const css =
      [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n") +
      [...document.styleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join("\n");
    expect(css).toMatch(/:hover/);
    expect(css).toMatch(/:active|press/i);
    expect(css).toMatch(/:focus/);
  });
});

describe("text line height on the web", () => {
  // CSS reads a bare number as "times the font size", so 23 would mean 23 lines tall.
  it("is written in pixels, not as a bare multiplier", () => {
    wrap(
      <>
        <Body>Body text</Body>
        <Heading>Heading text</Heading>
        <Wordmark />
      </>,
    );
    const css =
      [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n") +
      [...document.styleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join("\n");
    const inline = [...document.querySelectorAll<HTMLElement>("[style]")]
      .map((el) => el.style.lineHeight)
      .filter(Boolean);
    const values = [...css.matchAll(/line-height:\s*([^;}]+)/g)]
      .map((m) => m[1]!.trim())
      .concat(inline);
    expect(values.length).toBeGreaterThan(0);
    for (const value of values) expect(value).toMatch(/px$|^var\(|^normal$/);
  });
});
