import { track } from "@screenbuff/analytics";
import {
  ideaErrorCopy,
  listIdeas,
  requireSession,
  voteIdea,
  withMyHeldIdeas,
  type Idea,
} from "@screenbuff/db";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "./auth";
import { personFrom } from "./auth-state";
import { ideaBoardStore, ideaVotes } from "./idea-board";
import { supabase } from "./supabase";

/** One for the whole app, so the board and an idea's page agree. */
export const votes = ideaVotes((id, on) => voteIdea(supabase(), id, on));

/** Marks your own ideas that others can't see. If that fails they still show, without the mark. */
export function markMyIdeas(ideas: Idea[], username: string | null): Promise<Idea[]> {
  return withMyHeldIdeas(supabase(), ideas, username).catch(() => ideas);
}

/** The board: loads when it first shows, and looks again each time you come back to it. */
export function useIdeaBoard() {
  const { state } = useAuth();
  const username = state.status === "ready" ? state.username : null;
  // A board per person, so one account's own ideas never show for the next.
  const store = useMemo(
    () =>
      ideaBoardStore(async (tab, page) => {
        // Without their sign-in, an idea of theirs that is being checked would be missing.
        if (username !== null) await requireSession(supabase());
        return markMyIdeas(await listIdeas(supabase(), tab, page), username);
      }, votes),
    [username],
  );
  useEffect(() => store.connect(), [store]);
  // Once it is known who is signed in, so the board doesn't load for a visitor first.
  const known = personFrom(state) !== undefined;
  useFocusEffect(
    useCallback(() => {
      if (known) store.focus();
    }, [store, known]),
  );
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
