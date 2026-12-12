import { z } from "zod";

// A blank line such as `POSTHOG_KEY=` counts the same as leaving the variable out.
const blankAsUnset = (value: unknown) => (value === "" ? undefined : value);

// Feature flags are written as the text "true" or "false" in environment files.
// Anything missing or blank counts as "false".
const flag = z
  .preprocess(blankAsUnset, z.enum(["true", "false"]).default("false"))
  .transform((value) => value === "true");

// Optional text settings: blank counts as not set.
const optionalText = z
  .string()
  .transform((value) => (value === "" ? undefined : value))
  .optional();

const publicSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  POSTHOG_KEY: optionalText,
  SENTRY_DSN: optionalText,
  AUTH_APPLE_ENABLED: flag,
  AUTH_GOOGLE_ENABLED: flag,
  // The site's own address, used for every absolute link and share card.
  SITE_URL: z.preprocess(blankAsUnset, z.url().default("https://screenbuff.vercel.app")),
  // Whether search engines may index the site. Off until the real domain is connected.
  SITE_INDEXING: flag,
});

const serverSchema = publicSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
});

export type PublicEnv = z.output<typeof publicSchema>;
export type ServerEnv = z.output<typeof serverSchema>;

type Source = Record<string, string | undefined>;

// Turns a failed check into one plain error that names every bad variable.
function unwrap<T>(result: z.ZodSafeParseResult<T>): T {
  if (result.success) {
    return result.data;
  }
  const problems = result.error.issues.map(
    (issue) => `${String(issue.path[0])} (${issue.message})`,
  );
  throw new Error(`Invalid environment variables: ${problems.join(", ")}`);
}

export function parsePublicEnv(source: Source): PublicEnv {
  return unwrap(publicSchema.safeParse(source));
}

export function parseServerEnv(source: Source): ServerEnv {
  return unwrap(serverSchema.safeParse(source));
}
