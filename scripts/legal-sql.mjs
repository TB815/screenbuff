// Prints the SQL that publishes legal pages from a folder of Markdown drafts. It changes nothing itself.
//   node scripts/legal-sql.mjs <folder> privacy terms ...  > publish.sql
// Drafts are named like "1-privacy-policy.md", begin with "# Title", and have a line that says DRAFT, which
// is left out here. It refuses a page that still has [[blanks]]; so does the database.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FILES = {
  privacy: "privacy-policy",
  terms: "terms-of-service",
  copyright: "copyright-policy",
  "intimate-images": "intimate-images",
  "delete-account": "delete-account",
  "supporter-terms": "supporter-terms",
};

const [folder, ...slugs] = process.argv.slice(2);
function stop(message) {
  console.error(message);
  process.exit(1);
}
if (!folder || slugs.length === 0) {
  stop(
    `Usage: node scripts/legal-sql.mjs <folder> <page...>\nPages: ${Object.keys(FILES).join(", ")}`,
  );
}

const names = readdirSync(folder);
const sql = slugs.map((slug) => {
  if (!Object.hasOwn(FILES, slug)) stop(`There is no page called "${slug}".`);
  const file = names.find((name) => name.replace(/^\d+-/, "") === `${FILES[slug]}.md`);
  if (!file) stop(`No draft for "${slug}" in ${folder}.`);
  const text = readFileSync(join(folder, file), "utf8").replace(/\r\n/g, "\n").trim();
  const title = /^# (.+)\n/.exec(text);
  if (!title) stop(`${file} has to begin with "# Title".`);
  const body = text
    .slice(title[0].length)
    .replace(/^\*\*DRAFT\b.*\n/m, "")
    .trim();
  const blanks = [...new Set(body.match(/\[\[.*?\]\]/gs) ?? [])];
  if (blanks.length > 0) stop(`${file} still has blanks: ${blanks.join(", ")}`);
  if (/\bDRAFT\b/.test(body)) stop(`${file} still says DRAFT.`);
  if (body.includes("$legal$")) stop(`${file} can't contain $legal$.`);
  return `select public.legal_publish('${slug}', $legal$${title[1].trim()}$legal$, $legal$${body}$legal$);`;
});
console.log(`begin;\n${sql.join("\n")}\ncommit;`);
