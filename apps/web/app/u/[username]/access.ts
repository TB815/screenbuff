import "server-only";
import { getProfileAccess } from "@screenbuff/db";
import { cache } from "react";
import { decodeParam, loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";

/**
 * The profile at /u/[username], who is looking at it and how they relate to it, or null when
 * nobody has that username. Cached per request, so generateMetadata and the page share one lookup.
 */
export const loadProfileAccess = cache(async (param: string) => {
  const viewer = await loadViewer().catch(() => null);
  const access = await getProfileAccess(
    await createClient(),
    decodeParam(param),
    viewer?.id ?? null,
  );
  return access && { ...access, viewer };
});
