import { track } from "@screenbuff/analytics";
import { EmptyState, Heading, JustWatchCredit, PickCard } from "@screenbuff/ui";
import { useEffect } from "react";
import { XStack } from "tamagui";
import { ErrorText } from "../components/ErrorText";
import { usePicks } from "../components/home/usePicks";
import { Loading, Unavailable } from "../components/LoadStates";
import { Scroller } from "../components/Scroller";
import { TopBar } from "../components/TopBar";

/** "Something different": the bold picks, one card after another, with the same buttons as Home. */
export default function ForYou() {
  const { result, loaded, picks, error, cardProps, reload } = usePicks("bold");

  useEffect(() => {
    track("bolder_opened");
  }, []);

  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Something different</Heading>
      <ErrorText>{error}</ErrorText>
      {!loaded ? <Loading /> : null}
      {loaded && !result ? <Unavailable onRetry={() => void reload()} /> : null}
      {result && picks.length === 0 ? (
        <EmptyState title="Nothing bold yet">Rate a few more titles and check back tomorrow.</EmptyState>
      ) : null}
      {result && picks.length > 0 ? (
        <XStack gap={16} flexWrap="wrap" alignItems="flex-start">
          {picks.map((pick) => {
            const { key, ...card } = cardProps(pick);
            return <PickCard key={key} {...card} />;
          })}
        </XStack>
      ) : null}
      <JustWatchCredit />
    </Scroller>
  );
}
