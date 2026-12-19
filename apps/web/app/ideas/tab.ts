import { IDEA_TABS, type IdeaTab } from "@screenbuff/db";

/** The tab an address asks for (?tab=): Top when it names none, or one we don't have. */
export const ideaTabFrom = (param: string | string[] | null | undefined): IdeaTab =>
  IDEA_TABS.find((t) => t.id === param)?.id ?? "top";
