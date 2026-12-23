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
 * Holds what one screen shows while it loads, reloads and changes. Only the newest load may fill it,
 * and a change beats a load that began before it: that answer may still have the old words.
 */
export function createLoader<T>() {
  type Ask = { load: unknown; userId: string | null };
  let state: LoadedState<T> | null = null;
  let asked: Ask | null = null;
  let run = 0;
  let newest: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  const set = (next: LoadedState<T> | null) => {
    state = next;
    listeners.forEach((listen) => listen());
  };

  return {
    get: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Resolves once the newest answer is in, even when that is a later load's or a change. */
    load(ask: Ask, read: () => Promise<Loaded<T>>): Promise<void> {
      const mine = ++run;
      asked = ask;
      const work = async (): Promise<void> => {
        const value = await read();
        if (mine !== run) return newest;
        set(withAnswer(state, { ...ask, value }));
      };
      newest = work();
      return newest;
    },
    /** Puts something just saved on screen. Does nothing when `ask` isn't what is showing. */
    change(ask: Ask, edit: (data: T) => T): void {
      if (shown(state, ask.load, ask.userId)?.status !== "ok") return;
      if (asked?.load === ask.load && asked?.userId === ask.userId) {
        run++;
        newest = Promise.resolve();
      }
      set(changed(state, ask.load, ask.userId, edit));
    },
    clear: () => set(null),
  };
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
