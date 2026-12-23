// What a screen that loads itself shows (useLoaded), apart from React so it can be tested without a phone.
import { type Loaded, requireSession, type ScreenbuffClient } from "@screenbuff/db";

/** An answer, with what was asked for and for whom (null: nobody signed in). */
export type LoadedState<T> = { load: unknown; userId: string | null; value: Loaded<T> };

const isFor = <T>(state: LoadedState<T> | null, load: unknown, userId: string | null) =>
  state !== null && state.load === load && state.userId === userId;

/** What to show, or null while it isn't in yet. One person's answer never shows for the next. */
export function shown<T>(
  state: LoadedState<T> | null,
  load: unknown,
  userId: string | null,
): Loaded<T> | null {
  return state !== null && isFor(state, load, userId) ? state.value : null;
}

/** The state after an answer comes in. A refresh that fails keeps what is showing. */
export function withAnswer<T>(
  current: LoadedState<T> | null,
  next: LoadedState<T>,
): LoadedState<T> {
  return next.value.status === "unavailable" &&
    shown(current, next.load, next.userId)?.status === "ok"
    ? current!
    : next;
}

/** The state with something just saved put in, in case loading it again fails. */
export function changed<T>(
  current: LoadedState<T> | null,
  load: unknown,
  userId: string | null,
  change: (data: T) => T,
): LoadedState<T> | null {
  if (!current || !isFor(current, load, userId) || current.value.status !== "ok") return current;
  return { ...current, value: { status: "ok", data: change(current.value.data) } };
}

/**
 * Loads something for the person signed in. When their sign-in can't be read right now (phones lose
 * their connection while renewing it) it is "unavailable": the database would answer as if to a
 * visitor, without their own words that are being checked.
 */
export async function loadAs<T>(
  client: ScreenbuffClient,
  userId: string | null,
  load: () => Promise<Loaded<T>>,
): Promise<Loaded<T>> {
  try {
    if (userId !== null) await requireSession(client);
    return await load();
  } catch {
    return { status: "unavailable" };
  }
}
