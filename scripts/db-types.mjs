// Cross-platform: runs `supabase gen types typescript --local` and writes the result
// to packages/db/src/database.types.ts (avoids shell `>` redirection).
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "packages/db/src/database.types.ts");

const types = execSync("pnpm exec supabase gen types typescript --local", {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, types);
console.log(`Wrote ${out}`);
