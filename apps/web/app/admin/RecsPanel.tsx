"use client";

import { getRecsStats, winRateText, type RecsStats } from "@screenbuff/db";
import { Body, RecsStatsPanel } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { createClient } from "../../lib/supabase/browser";

/** The Recommendations tab: how the safe and bold picks are doing. Loads when the tab opens. */
export function RecsPanel() {
  const [stats, setStats] = useState<RecsStats | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    getRecsStats(createClient()).then(
      (loaded) => {
        if (!stale) setStats(loaded);
      },
      () => {
        if (!stale) setFailed(true);
      },
    );
    return () => {
      stale = true;
    };
  }, []);

  if (failed) {
    return (
      <Body role="alert" color="$danger">
        We couldn&apos;t load this right now.
      </Body>
    );
  }
  if (!stats) return <Body color="$textMuted">Loading…</Body>;
  return (
    <section aria-label="Recommendations">
      <RecsStatsPanel stats={stats} winRate={winRateText} />
    </section>
  );
}
