import { track } from "@screenbuff/analytics";
import { ideaErrorCopy, listIdeas, voteIdea, type Idea } from "@screenbuff/db";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "./auth";
import { ideaBoardStore, ideaVotes } from "./idea-board";
import { supabase } from "./supabase";

/** One for the whole app, so the board and an idea's page agree. */
export const votes = ideaVotes((id, on) => voteIdea(supabase(), id, on));

/** The board: loads when it first shows, and looks again each time you come back to it. */
export function useIdeaBoard() {
  const [store] = useState(() =>
    ideaBoardStore((tab, page) => listIdeas(supabase(), tab, page), votes),
  );
  useEffect(() => store.connect(), [store]);
  useFocusEffect(useCallback(() => store.focus(), [store]));
  return { board: useSyncExternalStore(store.subscribe, store.get), store };
}

/** Voting, for someone signed in; anyone else is sent to sign in. `error` is why the last one failed. */
export function useIdeaVote() {
  const router = useRouter();
  const { state } = useAuth();
  const [error, setError] = useState<string | null>(null);

  async function vote(idea: Pick<Idea, "id" | "voted" | "votes">) {
    if (state.status !== "ready" || !state.signedIn) return router.push("/sign-in");
    setError(null);
    try {
      const saved = await votes.cast(idea);
      if (saved) track("idea_voted", { on: saved.voted });
    } catch (e) {
      setError(ideaErrorCopy(e));
    }
  }

  return {
    vote: (idea: Pick<Idea, "id" | "voted" | "votes">) => void vote(idea),
    error,
    clearError: () => setError(null),
  };
}
