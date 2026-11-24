// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Body, Button, Heading, Screen, TextField, UIProvider, Wordmark } from "./index";

// jsdom has no Web Animations API; the Spinner calls element.animate.
Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("tamagui config", () => {
  it("renders every component without development warnings", () => {
    // Tamagui only checks for missing tokens in development builds.
    vi.stubEnv("NODE_ENV", "development");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <UIProvider>
        <Screen>
          <Wordmark />
          <Heading>Your diary</Heading>
          <Body>Nothing logged yet.</Body>
          <TextField label="Email" value="" onChangeText={() => {}} error="Check this email" />
          <TextField label="Username" value="" onChangeText={() => {}} />
          <Button label="Log it" onPress={() => {}} />
          <Button label="Save" variant="secondary" loading onPress={() => {}} />
          <Button label="Back" variant="ghost" disabled onPress={() => {}} />
        </Screen>
      </UIProvider>,
    );
    const messages = [...warn.mock.calls, ...error.mock.calls].map((call) => String(call[0]));
    expect(messages.filter((message) => message.includes("tamagui"))).toEqual([]);
  });
});
