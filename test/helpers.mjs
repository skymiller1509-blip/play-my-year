// Play My Year — test helper: bundle a TS entry with esbuild and import it.
// Functions and lib files are TypeScript; node --test runs .mjs, so tests
// compile the entry to test/.tmp first. Packages stay external
// (--packages=external) so CJS deps like openai/pg keep working under node;
// the bundle must live inside the project so node resolves node_modules.
import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const PROJECT = new URL("..", import.meta.url).pathname;

export async function bundle(entryRelPath) {
  const base = join(PROJECT, "test", ".tmp");
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "pmy-"));
  const out = join(dir, "bundle.mjs");
  execSync(
    `npx esbuild ${join(PROJECT, entryRelPath)} --bundle --format=esm --platform=node --packages=external --outfile=${out} --log-level=error`,
    { cwd: PROJECT, stdio: "pipe" },
  );
  return import(pathToFileURL(out).href);
}
