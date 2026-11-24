"use client";

import * as Sentry from "@sentry/nextjs";
import NextError from "next/error";
import { useEffect } from "react";

// Shown when the whole page breaks; reports the error first.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        {/* The App Router doesn't expose a status code here, so 0 gives the generic message. */}
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
