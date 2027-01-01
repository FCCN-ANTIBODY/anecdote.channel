// THE GIT BOTTLE: git-enough served as a signed, headless probe.
import { elevatedSession, serveProbeLine, READY, INIT } from "../composer/probe-line.mjs";
import { verifyBottleAttestation, bottleHost } from "../composer/bottle-attest.mjs";
import { installOps } from "../composer/install-op.mjs";
import { describeOps } from "../composer/describe-op.mjs";
import { gitOps } from "./probe-ops.mjs";

// The bottle's op surface: git, and — when this bottle was PROVISIONED as a storage engine.
function bottleOps({ repo, credential, fetch, inflate, author, manifest, descriptor, attestation }) {
  return {
    ...(attestation ? { "attest": async (_input, api) => { api.emit({ attestation }); } } : {}),
    ...(descriptor ? describeOps({ descriptor }) : {}),
    ...(manifest ? installOps({ manifest }) : {}),
    ...gitOps({ repo, credential, fetch, inflate, author }),
  };
}

// The headless session — drive it with probe-line REQUEST/CANCEL messages; frames go to `emit`.
export function gitBottleSession({ repo, credential, fetch, inflate, author, manifest, descriptor, emit, context, yield_, trace } = {}) {
  return elevatedSession({
    ops: bottleOps({ repo, credential, fetch, inflate, author, manifest, descriptor }),
    emit,
    context,
    yield_,
    trace,
  });
}

// Browser convenience: serve the git bottle over the MessagePort the iframing tool transferred in.
export function serveGitBottle(port, { repo, credential, fetch, inflate, author, manifest, descriptor, attestation, context } = {}) {
  return serveProbeLine(port, { ops: bottleOps({ repo, credential, fetch, inflate, author, manifest, descriptor, attestation }), context });
}

// the thin cross-origin transport (browser-only; verified in Chromium, like probe-line's spawnChamber).

// Our running domain anchor from where this code actually loaded (or null if it isn't a bottle host).
function runningHost(win) {
  try { return bottleHost("https://" + win.location.host + "/"); } catch { return null; }
}

// BOTTLE side: THE BOOT GATE, then the hello.
export async function serveOnHello({ repo, credential, fetch, inflate, author, manifest, descriptor, context, attestation, platformKey, host, self: win = globalThis } = {}) {
  const anchor = host || runningHost(win);
  const gate = await verifyBottleAttestation(attestation, { host: anchor, platformKey });
  if (!gate.ok) return { ok: false, reason: gate.reason }; // the API crashes its own surface — offers nothing

  let served = null;
  const onMessage = (event) => {
    const d = event.data;
    if (!d || d.type !== INIT || !event.ports || !event.ports[0] || served) return;
    served = serveGitBottle(event.ports[0], { repo, credential, fetch, inflate, author, manifest, descriptor, attestation, context });
  };
  win.addEventListener("message", onMessage);
  (win.parent || win).postMessage({ type: READY }, "*"); // the inverted hello — we don't know the parent's origin
  return { ok: true, stop: () => { win.removeEventListener("message", onMessage); if (served) served.stop(); } };
}

// PARENT (client) side: iframe a bottle by URL, wait for its READY, hand it a private MessagePort.
export { embedBottle } from "../composer/bottle-embed.mjs";
