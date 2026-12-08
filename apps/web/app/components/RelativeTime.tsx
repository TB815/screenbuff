"use client";

import { timeAgo } from "@screenbuff/db";
import { useEffect, useState } from "react";

/**
 * "5m", "2d", "Mar 2". Blank until the page is live in the browser: the server's clock and time
 * zone differ from the reader's, and drawing different text in each is a React error.
 */
export function RelativeTime({ iso }: { iso: string }) {
  const [text, setText] = useState("");
  useEffect(() => setText(timeAgo(iso)), [iso]);
  return <>{text}</>;
}
