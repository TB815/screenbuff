// With SITE_INDEXING on, only the pages that opt in may be listed: the layout's default is
// noindex, the people lists stay out, and the public home page and guidelines say "index".
import { beforeEach, describe, expect, it, vi } from "vitest";

const env = { SITE_URL: "https://screenbuff.app", SITE_INDEXING: true };
vi.mock("./env", () => ({ publicEnv: () => env }));
// The layout and pages pull in fonts, UI and data code that a unit test doesn't need.
vi.mock("./loaders", () => ({
  decodeParam: (s: string) => s,
  loadViewer: vi.fn(),
  loadUnreadCount: vi.fn(),
  loadStaffOpenCount: vi.fn(),
}));
vi.mock("@screenbuff/ui/tokens", () => ({ themes: { dark: { bg: "#000" } } }));
vi.mock("../app/components/SiteFooter", () => ({ SiteFooter: () => null }));
vi.mock("../app/components/TopNav", () => ({ TopNav: () => null }));
vi.mock("../app/components/Landing", () => ({ Landing: () => null }));
vi.mock("../app/components/Content", () => ({ Content: () => null }));
vi.mock("../app/fonts", () => {
  const font = { className: "f" };
  return {
    bagelFatOne: font,
    figtree: font,
    gabarito: font,
    jetbrainsMono: font,
    newsreader: font,
  };
});
vi.mock("../app/providers", () => ({ Providers: () => null }));
vi.mock("../app/guidelines/GuidelinesView", () => ({ GuidelinesView: () => null }));
vi.mock("../app/u/[username]/PeoplePage", () => ({ PeoplePage: () => null }));

const layout = await import("../app/layout");
const landing = await import("../app/page");
const guidelines = await import("../app/guidelines/page");
const followers = await import("../app/u/[username]/followers/page");
const following = await import("../app/u/[username]/following/page");
const { previewMetadata, profilePreview } = await import("./seo");

const NO = { index: false, follow: false };
const YES = { index: true, follow: true };
const params = { params: Promise.resolve({ username: "alice" }) };

describe("indexing switched on", () => {
  beforeEach(() => {
    env.SITE_INDEXING = true;
    vi.stubEnv("VERCEL_ENV", "production");
  });

  it("makes noindex the layout default, so a page that says nothing is never listed", () => {
    expect(layout.generateMetadata().robots).toEqual(NO);
  });

  it("keeps the followers and following lists out", async () => {
    expect((await followers.generateMetadata(params)).robots).toEqual(NO);
    expect((await following.generateMetadata(params)).robots).toEqual(NO);
  });

  it("lists the public home page and guidelines", () => {
    expect(landing.generateMetadata().robots).toEqual(YES);
    expect(guidelines.generateMetadata().robots).toEqual(YES);
  });

  it("lists a public profile but not a private one", () => {
    const profile = {
      username: "alice",
      displayName: null,
      bio: null,
      isPrivate: false,
      visible: true,
      favoritesMedia: null,
    };
    expect(previewMetadata(profilePreview("https://screenbuff.app", profile)).robots).toEqual(YES);
    expect(
      previewMetadata(profilePreview("https://screenbuff.app", { ...profile, isPrivate: true }))
        .robots,
    ).toEqual(NO);
  });

  it("lists nothing while indexing is off", () => {
    env.SITE_INDEXING = false;
    expect(landing.generateMetadata().robots).toEqual(NO);
    expect(guidelines.generateMetadata().robots).toEqual(NO);
  });
});
