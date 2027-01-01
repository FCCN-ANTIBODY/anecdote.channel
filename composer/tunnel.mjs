// the runtime tunnel a host opens by iframing us and saying hello.

import { intentOf, verdict, prepare } from "./route.mjs";
import { build } from "./anecdote.mjs";
import { sign } from "./sign.mjs";
import { mintNonce, record, recordDelivery, get as troveGet } from "./consent.mjs";
import { post as egressPost } from "./egress-github.mjs";

export const HELLO = "anecdote.tunnel.hello/v1";       // host -> guest: open the tunnel, declare context
export const HELLO_ACK = "anecdote.tunnel.ack/v1";     // guest -> host: ready, who I am
export const INTAKE = "anecdote.tunnel.intake/v1";     // host -> guest: a confirmed answer going out the door
export const BUILT = "anecdote.tunnel.built/v1";       // guest -> host: signed anecdote + receipt + delivery
export const STATUS = "anecdote.tunnel.status/v1";     // host <-> guest: query/return a nonce's async status
export const DECLINED = "anecdote.tunnel.declined/v1"; // guest -> host: not OFFERED here (never "blocked"), with the reason
export const ERROR = "anecdote.tunnel.error/v1";

// ---- host side: message builders -----------------------------------------------------------------

// Open the tunnel. `destination` is the host's own hub: { kind:"tell"|"atlas", id, url, excludes? }.
export function hello({ destination, poll = null, token = null, egress = null } = {}) {
  if (!destination || !destination.id || !destination.kind) throw new Error("tunnel: hello needs a destination {id,kind}");
  return { type: HELLO, destination, poll, token, egress };
}

// A confirmed answer going out the door.
export function intake({ text, attachments = [] } = {}) {
  return { type: INTAKE, text, attachments };
}

// Ask the guest for a contribution's current async status, by nonce.
export function status({ nonce } = {}) {
  if (!nonce) throw new Error("tunnel: status needs a nonce");
  return { type: STATUS, nonce };
}

export const isAck = (m) => m && m.type === HELLO_ACK;
export const isBuilt = (m) => m && m.type === BUILT;
export const isDeclined = (m) => m && m.type === DECLINED;
export const isStatus = (m) => m && m.type === STATUS;

// ---- guest side: a stateful session that answers messages purely --------------------------------

// deps: identity the constituent's device identity (sign.generateIdentity).
export function guestSession(deps = {}) {
  if (!deps.identity) throw new Error("tunnel: guest needs an identity");
  if (!deps.store) throw new Error("tunnel: guest needs a trove store");
  const state = { ready: false, destination: null, poll: null, hostOrigin: null };

  async function handle(msg, ctx = {}) {
    try {
      if (!msg || typeof msg !== "object") return err("malformed message");

      if (msg.type === HELLO) {
        if (deps.allowOrigin && ctx.origin && !deps.allowOrigin(ctx.origin)) return err("origin not allowed", ctx.origin);
        if (!msg.destination || !msg.destination.id || !msg.destination.kind) return err("hello needs a destination");
        // Prove the host is who it says it is going to talk to — before we will sign anything to it.
        const bind = verifyDestination(msg.destination, ctx.origin, deps);
        if (!bind.ok) return err(bind.reason, ctx.origin);
        state.ready = true;
        state.destination = msg.destination;
        state.poll = msg.poll || null;
        state.token = msg.token || null;
        state.egress = msg.egress || null;
        state.hostOrigin = ctx.origin || null;
        state.verified = bind.verified;
        return {
          type: HELLO_ACK,
          ready: true,
          verified: bind.verified,            // how we proved it: "origin" (served from the url) | "registry"
          instrument: (deps.agent && deps.agent.instrument) || null,
          constitution: (deps.agent && deps.agent.constitution) || null,
          // We tell the host what we will route here, but the host cannot make us sign anything but a user intake.
          accepts: ["text", "ref"],
        };
      }

      if (msg.type === INTAKE) {
        if (!state.ready) return err("intake before hello");
        const dest = state.destination;
        const intent = intentOf(msg.text || "", deps.name);          // data-assisted canonical labeling
        const v = verdict(intent, dest, []);                          // offered here? (never "blocked")
        if (!v.eligible) {
          return { type: DECLINED, reason: v.reason, by: v.by, topic: v.topic, label: intent.label, destination: dest };
        }
        const routed = prepare(msg.text, dest, { name: deps.name });
        const anecdote = await build(routed, msg.attachments || [], { hash: deps.hash });
        // Bind the host's solicitation context.
        if (state.poll) anecdote.poll = state.poll;
        const nonce = mintNonce({ randomBytes: deps.randomBytes });
        const signed = await sign(anecdote, deps.identity, { agent: deps.agent, nonce });
        const receipt = await record(deps.store, signed);            // the receipt stays in OUR trove
        const deliver = outTheDoor(dest, signed, state.poll, state.token);

        // If the host asked us to send it (and gave us the post credential), do it now and remember the result…
        let delivery = null;
        if (state.egress && dest.kind === "tell") {
          try {
            const res = await egressPost(deliver, { ...state.egress, api: deps.egressApi, at: deps.now || null });
            delivery = res.delivery;
          } catch (e) {
            delivery = { state: "error", error: e.message };
          }
          await recordDelivery(deps.store, receipt.nonce, delivery);
        }

        return {
          type: BUILT,
          where: dest.kind === "tell" ? "private" : "unsolicited",   // a Tell for private, an Atlas for unsolicited
          verified: state.verified,                                  // how the destination proved itself at hello
          deliver,                                                   // the artifact (the host may also submit it itself)
          delivery,                                                  // async status if we posted it (else null)
          receipt: { nonce: receipt.nonce, status: receipt.status, label: receipt.label, by: receipt.by },
          signed,
        };
      }

      if (msg.type === STATUS) {
        const r = await troveGet(deps.store, msg.nonce);
        return { type: STATUS, nonce: msg.nonce, found: !!r, status: r ? r.status : null, delivery: r ? r.delivery : null };
      }

      return err(`unknown message type ${msg.type}`);
    } catch (e) {
      return err(e.message);
    }
  }

  return { handle, state };
}

// What "out the door" means per destination kind.
function outTheDoor(dest, signed, poll, token) {
  if (dest.kind === "tell") {
    return { kind: "tell-issue", to: { id: dest.id, kind: dest.kind, url: dest.url }, poll, token: token || null, anecdote: signed };
  }
  return { kind: "atlas-public", to: { id: dest.id, kind: dest.kind, url: dest.url }, anecdote: signed };
}

// Prove the host is the destination it claims. Two honest ways, no secret in the browser.
function verifyDestination(dest, origin, deps) {
  if (dest.kind === "atlas" && deps.knownAtlas) {
    return deps.knownAtlas(dest) ? { ok: true, verified: "registry" } : { ok: false, reason: `unknown atlas ${dest.id}` };
  }
  if (!origin) return { ok: false, reason: "no embedding origin to bind the destination to" };
  if (!dest.url) return { ok: false, reason: "destination has no url to bind" };
  let o;
  try { o = new URL(dest.url).origin; } catch { return { ok: false, reason: `destination url is not a url: ${dest.url}` }; }
  if (o !== origin) return { ok: false, reason: `destination ${o} is not the embedding origin ${origin}` };
  return { ok: true, verified: "origin" };
}

function err(message, origin) { return { type: ERROR, message, ...(origin ? { origin } : {}) }; }

// ---- the thin postMessage transport (browser-only; the view, not the logic) ----------------------

// Guest: serve the tunnel from inside the iframe.
export function serveTunnel(deps = {}, { allowedOrigins = [], target = globalThis } = {}) {
  const allow = (origin) => allowedOrigins.includes("*") || allowedOrigins.includes(origin);
  const session = guestSession({ ...deps, allowOrigin: allow });
  const onMessage = async (event) => {
    if (!event || !event.data || typeof event.data.type !== "string") return;
    if (!event.data.type.startsWith("anecdote.tunnel.")) return;
    const reply = await session.handle(event.data, { origin: event.origin });
    if (event.source && event.source.postMessage) event.source.postMessage(reply, event.origin);
  };
  target.addEventListener("message", onMessage);
  return () => target.removeEventListener("message", onMessage); // unsubscribe
}

// Host: open a tunnel to an anecdote.channel iframe and get a fluent promise per round-trip.
export function connectTunnel(iframeWindow, targetOrigin, { source = globalThis } = {}) {
  if (!targetOrigin || targetOrigin === "*") throw new Error("tunnel: connect needs an explicit anecdote origin");
  const send = (msg, accept) => new Promise((resolve, reject) => {
    const onMessage = (event) => {
      if (event.origin !== targetOrigin) return;
      if (!event.data || typeof event.data.type !== "string" || !event.data.type.startsWith("anecdote.tunnel.")) return;
      source.removeEventListener("message", onMessage);
      if (event.data.type === ERROR) reject(new Error(event.data.message));
      else resolve(event.data);
    };
    source.addEventListener("message", onMessage);
    iframeWindow.postMessage(msg, targetOrigin);
  });
  return {
    hello: (ctx) => send(hello(ctx)),
    intake: (ctx) => send(intake(ctx)),
    status: (ctx) => send(status(ctx)),
  };
}
