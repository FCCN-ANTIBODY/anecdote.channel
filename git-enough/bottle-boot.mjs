// THE BOOT of the served git bottle, extracted from bottle.html's inline script so the same brain runs anywhere…
import { repo } from "./repo.mjs";
import { serveOnHello } from "./bottle.mjs";
import { INCEPTION } from "./bottle-inception.mjs";

export function bootBottle({ inception = INCEPTION, self: win = globalThis } = {}) {
  const cfg = inception || {};
  const r = repo(); // the bottle's repo (its storage). In-memory for the shell; a provisioned bottle rehydrates its own.
  const author = { name: "bottle", email: "bottle@origin", epoch: 1700000000, tz: "+0000" };
  const boot = serveOnHello({
    repo: r,
    author,
    attestation: cfg.attestation,
    platformKey: cfg.platformKey,
    manifest: cfg.manifest || undefined,
    descriptor: cfg.descriptor || undefined,
    self: win,
  });
  win.__BOTTLE_BOOT__ = boot;
  return boot;
}

export default bootBottle;
