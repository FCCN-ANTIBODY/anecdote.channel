// the GATE TICK as a CLI seam, the bridge the Atlas transport invokes.

import { enqueue, ingest, tick } from "./gate-queue.mjs";

// Enqueue newly-filed items, fold newly-arrived resolutions, and run one tick.
export async function runTick({ queue = [], items = [], resolutions = [], now, knobs = {} } = {}) {
  if (now == null) throw new Error("gate-tick: `now` (an ISO timestamp) is required");
  let q = queue;
  for (const it of items) q = await enqueue(q, it, { at: it?.at || now });
  const ingested = ingest(q, resolutions);
  const r = await tick(ingested, { now, ...knobs });
  return { queue: r.pending, admitted: r.admitted, expired: r.expired };
}

// ---- CLI: one JSON object on stdin -> the tick result JSON on stdout ------------------------------------
async function main() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  let input;
  try { input = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
  catch { console.error("gate-tick: malformed JSON on stdin"); process.exit(2); }
  if (!input.now) { console.error("gate-tick: input.now (ISO timestamp) is required"); process.exit(2); }
  const out = await runTick(input);
  process.stdout.write(JSON.stringify(out));
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
