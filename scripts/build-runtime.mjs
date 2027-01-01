// Build the vendored Tier-0 browser runtime under /runtime/ (see docs/DELIVERY.md).

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { copyFileSync, mkdirSync, statSync } from "node:fs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const reducer = join(ROOT, "reducer");
const require = createRequire(join(reducer, "package.json"));
const esbuild = require("esbuild");
const ORT = join(reducer, "node_modules", "@huggingface", "transformers", "node_modules", "onnxruntime-web", "dist");
const OUT = join(ROOT, "runtime");
mkdirSync(OUT, { recursive: true });

await esbuild.build({
  stdin: { contents: `export { pipeline, env } from "@huggingface/transformers";`, resolveDir: reducer, loader: "js" },
  bundle: true, format: "esm", platform: "browser", target: "es2022",
  outfile: join(OUT, "transformers.bundle.mjs"), legalComments: "none",
});

const WASM = ["ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"];
for (const f of WASM) copyFileSync(join(ORT, f), join(OUT, f));

const mb = (p) => (statSync(p).size / 1e6).toFixed(2) + " MB";
console.log("built runtime/:");
for (const f of ["transformers.bundle.mjs", ...WASM]) console.log(`  ${mb(join(OUT, f))}  ${f}`);
console.log("next: node reducer/weights.mjs record-runtime");
