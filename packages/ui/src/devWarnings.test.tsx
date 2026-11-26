// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Badge,
  Body,
  Button,
  Chip,
  EmptyState,
  Heading,
  Icon,
  IconButton,
  Poster,
  RatingDisplay,
  RatingHistogram,
  RatingInput,
  ReviewCard,
  Screen,
  Sheet,
  Skeleton,
  Switch,
  Tabs,
  TextArea,
  TextField,
  UIProvider,
  Wordmark,
} from "./index";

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
          <Poster title="Harbor Lights" kind="tv" size="lg" tilt={-2} onPress={() => {}} />
          <Poster title="The Long Intermission" kind="film" imageUrl="https://example.test/p.jpg" />
          <RatingDisplay value={4.5} showValue count="12k ratings" />
          <RatingInput value={3} onChange={() => {}} />
          <RatingHistogram counts={[0, 0, 0, 1, 2, 3, 5, 9, 4, 1]} />
          <ReviewCard
            author="Dana Okafor"
            date="Watched Mar 2"
            rating={4.5}
            text="Worth every minute."
            likes={3}
            imported
            sticker="fan favorite"
            onReport={() => {}}
          />
          <ReviewCard author="Sam" date="Today" rating={null} text="Hidden" likes={0} spoiler />
          <Tabs items={["Reviews", "Cast"]} value="Reviews" onChange={() => {}} />
          <Switch label="Rewatch" checked onChange={() => {}} />
          <TextArea label="Review" review value="" onChange={() => {}} />
          <Chip selected icon="check">
            On my services
          </Chip>
          <Badge kind="founding" />
          <IconButton icon="heart" label="Like" count={2} active />
          <Icon name="star" label="Rate" />
          <Skeleton poster width={88} />
          <EmptyState title="Nothing logged yet">Rate the last thing you watched.</EmptyState>
          <Sheet open title="What did you think?" onClose={() => {}}>
            <Body>Inside</Body>
          </Sheet>
        </Screen>
      </UIProvider>,
    );
    const messages = [...warn.mock.calls, ...error.mock.calls].map((call) => String(call[0]));
    expect(messages.filter((message) => message.includes("tamagui"))).toEqual([]);
  });
});
