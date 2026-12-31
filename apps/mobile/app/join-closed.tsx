import { resetAnalytics } from "@screenbuff/analytics";
import { SUPPORT_EMAIL } from "@screenbuff/config";
import { JOIN_CLOSED_COPY } from "@screenbuff/db";
import { Body, Heading, TextLink } from "@screenbuff/ui";
import { useEffect } from "react";
import { Page } from "../components/Page";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { useOpenLink } from "../lib/useOpenLink";

/**
 * Where the join step sends someone who can't use Screenbuff. The same screen whatever the reason. It
 * signs them out itself: signing out first would let the gate show sign-in instead of this. Anyone else
 * who ends up here (from a link) stays signed in.
 */
export default function JoinClosed() {
  const openLink = useOpenLink();
  const { state } = useAuth();
  const mustGo = state.status === "ready" && state.needsAgreement;
  useEffect(() => {
    if (!mustGo) return;
    resetAnalytics();
    void supabase().auth.signOut({ scope: "local" });
  }, [mustGo]);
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
