export { parseExport } from "./detect.ts";
export {
  ImportFileError,
  MAX_FILE_BYTES,
  MAX_ITEMS,
  type ImportBundle,
  type ImportFileErrorCode,
  type ImportItem,
  type ImportList,
  type ImportSource,
  type SkipReason,
  type TitleRef,
} from "./types.ts";
// The background worker (run by the `import` Edge Function).
export { applyItem, describeError, type ItemOutcome } from "./worker/apply.ts";
export { matchKey, matchTitle, normalizeName } from "./worker/match.ts";
export { isDrain, nextRun, runImport, type NextCall, type RunResult } from "./worker/run.ts";
export type {
  ApplyResult,
  ImportDb,
  ImportJobRow,
  MatchDeps,
  PendingItem,
  WorkerDeps,
} from "./worker/deps.ts";
export { importSummary, type ImportProgress } from "./progress.ts";
