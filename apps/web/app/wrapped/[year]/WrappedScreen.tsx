"use client";

import { track } from "@screenbuff/analytics";
import type { WrappedSlide } from "@screenbuff/db";
import { WrappedPlayer } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CardShareSheet } from "../../components/ShareButton";

/** The Wrapped player; Share opens the share sheet for the slide on screen. */
export function WrappedScreen({
  year,
  slides,
  backTo,
}: {
  year: number;
  slides: WrappedSlide[];
  /** Where closing goes: your Stats tab. */
  backTo: string;
}) {
  const router = useRouter();
  // The zero-based slide being shared, or null.
  const [sharing, setSharing] = useState<number | null>(null);

  useEffect(() => {
    track("wrapped_opened", { year });
  }, [year]);

  return (
    <>
      <WrappedPlayer
        slides={slides}
        onClose={() => router.push(backTo)}
        onShare={(index) => {
          track("wrapped_slide_shared", { slide: index + 1 });
          setSharing(index);
        }}
      />
      {sharing !== null ? (
        <CardShareSheet
          // A new slide is a new card: start from Story again.
          key={sharing}
          card={{ kind: "wrapped", year, slide: sharing + 1 }}
          path="/"
          open
          onClose={() => setSharing(null)}
        />
      ) : null}
    </>
  );
}
