import { randomBytes } from "node:crypto";
import { appCheckPage } from "../../lib/app-check-page";
import { turnstileSiteKey } from "../../lib/turnstile";

// The site key is read per request, never while building.
export const dynamic = "force-dynamic";

/** The bot check on a page by itself, for the phone app. See lib/app-check-page.ts. */
export function GET() {
  const nonce = randomBytes(16).toString("base64");
  return new Response(appCheckPage(turnstileSiteKey(), nonce), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      // next.config.ts leaves this header to us here, and adds X-Frame-Options.
      // Only our own script and Cloudflare's may run, and no site may show this page in a frame.
      "Content-Security-Policy": [
        "default-src 'none'",
        `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`,
        `style-src 'unsafe-inline'`,
        "frame-src https://challenges.cloudflare.com",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join("; "),
    },
  });
}
