import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./lib/sentry-options";

// Runs in the browser before the app starts. Does nothing without NEXT_PUBLIC_SENTRY_DSN.
// Session Replay is left out on purpose: it records the screen, which could capture the
// email address typed into the sign-in form.
const options = sentryOptions();
if (options) Sentry.init(options);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
