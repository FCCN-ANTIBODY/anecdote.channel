// run every *.test.mjs suite in the repo, dependency-free. One command locally and in CI: `node scripts/test.mjs`.
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dirs = ["reducer", "composer", "git-enough", "viewer", "jekyll-enough", "probe-test", "vault", "scripts", "press", "maker"];

// A LISTED DIRECTORY THAT CONTRIBUTES NO SUITES IS A FAILURE, NOT A SKIP.
const barren = [];
const files = [];
for (const d of dirs) {
  let entries = [];
  try { entries = readdirSync(join(root, d)); } catch { entries = []; }
  const suites = entries.filter((f) => f.endsWith(".test.mjs"));
  if (suites.length === 0) { barren.push(d); continue; }
  for (const f of suites) files.push(`${d}/${f}`);
}
files.sort();

if (barren.length) {
  console.error(`\ntest: ${barren.length} listed director${barren.length === 1 ? "y contributes" : "ies contribute"} no suites: ${barren.join(", ")}`);
  console.error("      An unhydrated submodule looks exactly like this — the directory is there and empty:");
  console.error("        git submodule update --init --recursive");
  console.error("      In CI that is `submodules: recursive` on actions/checkout.");
  console.error("      If a directory was renamed or genuinely has no tests, update the list in this file.");
  process.exit(1);
}

const failed = [];
for (const f of files) {
  process.stdout.write(`\n▶ ${f}\n`);
  try { execFileSync("node", [join(root, f)], { stdio: "inherit" }); }
  catch { failed.push(f); }
}

console.log(`\n${files.length - failed.length}/${files.length} suites passed`);
if (failed.length) { console.error("FAILED: " + failed.join(", ")); process.exit(1); }
