import { describe, expect, it } from "vitest";
import { dedupePersonCredits, type PersonCredit } from "./catalog";

const title = (id: number) => ({
  id,
  media_type: "movie",
  tmdb_id: 900000000 + id,
  name: `Film ${id}`,
  slug: `film-${id}`,
  poster_path: null,
  release_date: null,
});

const credit = (
  titleId: number,
  kind: string,
  role: string,
  source: "title" | "person",
  sortOrder = 0,
): PersonCredit & { source: string } => ({
  kind,
  role,
  department: kind === "cast" ? "Acting" : "Production",
  sort_order: sortOrder,
  source,
  title: title(titleId),
});

describe("dedupePersonCredits", () => {
  it("shows a credit both pages stored once, keeping the title page's copy", () => {
    const out = dedupePersonCredits([
      credit(1, "cast", "Lead", "person", 7),
      credit(1, "cast", "Lead", "title", 1),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ role: "Lead", sort_order: 1 });
  });

  it("keeps the title page's copy whichever comes first", () => {
    const out = dedupePersonCredits([
      credit(1, "cast", "Lead", "title", 1),
      credit(1, "cast", "Lead", "person", 7),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ sort_order: 1 });
  });

  it("keeps different roles, kinds and titles apart", () => {
    const out = dedupePersonCredits([
      credit(1, "cast", "Lead", "title"),
      credit(1, "crew", "Producer", "person"),
      credit(1, "cast", "Narrator", "person"),
      credit(2, "cast", "Lead", "person"),
    ]);
    expect(out.map((c) => `${c.title.id}:${c.kind}:${c.role}`)).toEqual([
      "1:cast:Lead",
      "1:crew:Producer",
      "1:cast:Narrator",
      "2:cast:Lead",
    ]);
  });

  it("doesn't return the source field", () => {
    const [only] = dedupePersonCredits([credit(1, "cast", "Lead", "person")]);
    expect(only).not.toHaveProperty("source");
  });
});
