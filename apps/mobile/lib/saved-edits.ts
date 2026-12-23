// Puts what someone just saved on the screen they saved it from. The screen loads again too, but on a
// phone that can fail, and then its forms would open with the old words.
import type { ListDetail, ListInput, Log } from "@screenbuff/db";

/** Your logs of a title (newest first, like getMyLogsForTitle) with the one saveLog returned. */
export function withSavedLog(myLogs: readonly Log[], saved: Log): Log[] {
  return [saved, ...myLogs.filter((log) => log.id !== saved.id)].sort(
    (a, b) => b.watched_on.localeCompare(a.watched_on) || b.created_at.localeCompare(a.created_at),
  );
}

/** A list after "Edit list". New words are checked again, so what was said about the old ones goes. */
export function withListSettings(list: ListDetail, input: ListInput): ListDetail {
  const sameWords = input.name === list.name && input.description === list.description;
  return {
    ...list,
    name: input.name,
    description: input.description,
    isRanked: input.ranked,
    isCollaborative: input.collaborative,
    held: sameWords ? list.held : null,
  };
}

/** A list with a new note on one title (null: the note was cleared). */
export function withListNote(list: ListDetail, titleId: number, note: string | null): ListDetail {
  return {
    ...list,
    entries: list.entries.map((e) => (e.title.id === titleId ? { ...e, note, held: null } : e)),
  };
}
