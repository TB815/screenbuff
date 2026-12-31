import { listLegalPages, type LegalLink } from "@screenbuff/db";
import { TextLink } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { XStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { useOpenLink } from "../lib/useOpenLink";

/** Links to the published legal pages (the web has them in its footer). Nothing until there are any. */
export function LegalLinks() {
  const openLink = useOpenLink();
  const [links, setLinks] = useState<LegalLink[]>([]);
  useEffect(() => {
    let live = true;
    listLegalPages(supabase())
      .then((pages) => {
        if (live) setLinks(pages);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (links.length === 0) return null;
  return (
    <XStack flexWrap="wrap" columnGap={20} rowGap={12}>
      {links.map(({ slug, title }) => (
        <TextLink
          key={slug}
          href={`/legal/${slug}`}
          color="$textMuted"
          onPress={() => openLink(`/legal/${slug}`)}
        >
          {title}
        </TextLink>
      ))}
    </XStack>
  );
}
