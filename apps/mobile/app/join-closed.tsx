import { resetAnalytics } from "@screenbuff/analytics";
import { SUPPORT_EMAIL } from "@screenbuff/config";
import { JOIN_CLOSED_COPY } from "@screenbuff/db";
import { Body, Heading, TextLink } from "@screenbuff/ui";
import { useEffect } from "react";
import { Page } from "../components/Page";
import { supabase } from "../lib/supabase";
import { useOpenLink } from "../lib/useOpenLink";

/**
 * Where the join step sends someone who can't use Screenbuff. The same screen whatever the reason. It
 * signs them out itself: signing out first would let the gate show sign-in instead of this.
 */
export default function JoinClosed() {
  const openLink = useOpenLink();
  useEffect(() => {
    resetAnalytics();
    void supabase().auth.signOut({ scope: "local" });
  }, []);
  return (
    <Page>
      <Heading>{JOIN_CLOSED_COPY.title}</Heading>
      <Body color="$textSoft">{JOIN_CLOSED_COPY.body}</Body>
      <Body color="$textSoft">{JOIN_CLOSED_COPY.mistake}</Body>
      <TextLink
        href={`mailto:${SUPPORT_EMAIL}`}
        color="$accent"
        onPress={() => openLink(`mailto:${SUPPORT_EMAIL}`)}
      >
        {SUPPORT_EMAIL}
      </TextLink>
    </Page>
  );
}
