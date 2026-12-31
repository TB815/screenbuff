import { getLegalPage, listLegalPages, type Loaded } from "@screenbuff/db";
import { Heading, LegalText } from "@screenbuff/ui";
import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { Loading, NotFound, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";
import { useOpenLink } from "../../lib/useOpenLink";

type Doc = { title: string; body: string; published: string[] };

async function loadDoc(slug: string): Promise<Loaded<Doc>> {
  const [page, links] = await Promise.all([
    getLegalPage(supabase(), slug),
    listLegalPages(supabase()),
  ]);
  if (!page) return { status: "not_found" };
  return { status: "ok", data: { ...page, published: links.map((link) => link.slug) } };
}

/** The privacy policy, terms and the others, as published: the same text as the website. */
export default function LegalDoc() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const openLink = useOpenLink();
  const load = useCallback(() => loadDoc(doc), [doc]);
  const { loaded, retry } = useLoaded(load);
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      {loaded?.status === "ok" ? (
        <>
          <Heading fontSize={32}>{loaded.data.title}</Heading>
          <LegalText body={loaded.data.body} published={loaded.data.published} onLink={openLink} />
        </>
      ) : loaded?.status === "not_found" ? (
        <NotFound />
      ) : loaded ? (
        <Unavailable onRetry={retry} />
      ) : (
        <Loading />
      )}
    </Scroller>
  );
}
