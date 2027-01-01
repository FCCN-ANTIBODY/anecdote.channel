// the probe line: the ingress tunnel INVERTED (Milestone: Origin, Edge 3 phase 3).

import { authorize, describeOp } from "./authorize.mjs";

// Handshake (over window.postMessage, before the port exists — the inverted hello, Edge 6):
export const READY = "probe.line.ready/v1";       // chamber -> Elevated: booted, awaiting my port
export const INIT  = "probe.line.init/v1";        // Elevated -> chamber: here is your port (transferred)
// Over the transferred port (after the handshake):
export const REQUEST   = "probe.line.request/v1";   // chamber -> Elevated: invoke an op
export const FRAME     = "probe.line.frame/v1";     // Elevated -> chamber: a stream frame {id, seq, final}
export const CANCEL    = "probe.line.cancel/v1";    // chamber -> Elevated: stop a request mid-stream
export const CANCELLED = "probe.line.cancelled/v1"; // Elevated -> chamber: acknowledged; stopped cleanly
export const ERROR     = "probe.line.error/v1";     // Elevated -> chamber: refused / failed (correlated by id)

// ---- chamber side: request builders (a chamber is inline HTML; these document the wire shape) --------

// Ask Elevated to run an op. `op` is a catalog name (its rung/persist is fixed by the ADMIN side — a chamber…
export function request({ id, op, input = null, behavior, scope, confirmed = false } = {}) {
  if (!id) throw new Error("probe-line: a request needs a correlation id");
  if (!op) throw new Error("probe-line: a request needs an op");
  return { type: REQUEST, id, op, input, behavior, scope, confirmed };
}
export function cancel({ id } = {}) {
  if (!id) throw new Error("probe-line: cancel needs the request id");
  return { type: CANCEL, id };
}

export const isFrame = (m) => m && m.type === FRAME;
export const isCancelled = (m) => m && m.type === CANCELLED;
export const isError = (m) => m && m.type === ERROR;

// ---- Elevated side: a stateful session that vends capabilities over the port --------------------------
export function elevatedSession(deps = {}) {
  if (!deps.ops) throw new Error("probe-line: Elevated needs an ops map");
  if (typeof deps.emit !== "function") throw new Error("probe-line: Elevated needs an emit sink");
  const context = deps.context || (() => ({ recordingOn: true, grants: [] }));
  const turn = deps.yield_ || ((ms = 0) => new Promise((r) => setTimeout(r, ms)));
  const tap = (dir, msg) => { if (deps.trace) { try { deps.trace({ dir, msg }); } catch {} } };
  const send = (frame) => { tap("out", frame); deps.emit(frame); };
  const inflight = new Map(); // id -> { cancelled }

  class Cancelled extends Error {}

  async function runRequest(msg) {
    const { id } = msg;
    if (inflight.has(id)) return send({ type: ERROR, id, reason: "duplicate request id" });

    // The gate first — the chamber declares op+behavior+scope; the CATALOG (admin) fixes rung/persist.
    const op = describeOp(msg.op, { behavior: msg.behavior, scope: msg.scope });
    const decision = authorize(op, { ...context(), confirmed: !!msg.confirmed });
    if (!decision.allow) {
      return send({ type: ERROR, id, reason: decision.reason, rung: decision.rung,
                         needsConfirm: !!decision.needsConfirm });
    }
    const handler = deps.ops[msg.op];
    if (!handler) return send({ type: ERROR, id, reason: `no such op ${msg.op}` });

    const s = { cancelled: false };
    inflight.set(id, s);
    let seq = 0;
    const api = {
      // Envelope fields are authoritative — a payload key (e.g. `id`) can never clobber the correlation.
      emit: (data = {}) => send({ ...data, type: FRAME, id, seq: seq++, final: false }),
      cancelled: () => s.cancelled,
      tick: async (ms = 0) => { await turn(ms); if (s.cancelled) throw new Cancelled(); },
    };
    try {
      // The gate's decision reaches the op as read-only meta — so an Elevated op that KEEPS ITS OWN LOG.
      await handler(msg.input, api, { grantId: decision.grantId, rung: decision.rung });
      if (s.cancelled) send({ type: CANCELLED, id, seq });
      else send({ type: FRAME, id, seq, final: true, grantId: decision.grantId });
    } catch (e) {
      if (e instanceof Cancelled) send({ type: CANCELLED, id, seq });
      else send({ type: ERROR, id, reason: e.message });
    } finally {
      inflight.delete(id);
    }
  }

  // Process one inbound port message.
  function handle(msg) {
    if (!msg || typeof msg !== "object") return;
    tap("in", msg);
    if (msg.type === REQUEST) return runRequest(msg);
    if (msg.type === CANCEL) { const s = inflight.get(msg.id); if (s) s.cancelled = true; return; }
    // unknown/foreign messages are ignored (the transport already filters by prefix)
  }

  return { handle, inflight };
}

// ---- the thin transport (browser-only; the view, not the logic) --------------------------------------

// ELEVATED: spawn a `data:` chamber in a sandboxed iframe, do the inverted hello.
export function spawnChamber(chamberHtml, { sandbox = "allow-scripts", document: doc = globalThis.document,
                                            targetWindow = globalThis, mount = null } = {}) {
  const iframe = doc.createElement("iframe");
  if (sandbox) iframe.setAttribute("sandbox", sandbox);
  iframe.src = "data:text/html," + encodeURIComponent(chamberHtml);
  (mount || doc.body).appendChild(iframe);   // append into the final parent up front.
  const channel = new MessageChannel();
  return new Promise((resolve) => {
    const onReady = (event) => {
      if (event.source !== iframe.contentWindow) return;
      if (!event.data || event.data.type !== READY) return;
      targetWindow.removeEventListener("message", onReady);
      iframe.contentWindow.postMessage({ type: INIT }, "*", [channel.port2]); // transfer the capability
      const teardown = () => { try { channel.port1.close(); } catch {} iframe.remove(); };
      resolve({ port: channel.port1, iframe, teardown });
    };
    targetWindow.addEventListener("message", onReady);
  });
}

// ELEVATED: serve a session over the port.
export function serveProbeLine(port, deps = {}) {
  const session = elevatedSession({ ...deps, emit: (frame) => port.postMessage(frame) });
  port.onmessage = (event) => {
    const d = event.data;
    if (!d || typeof d.type !== "string" || !d.type.startsWith("probe.line.")) return;
    session.handle(d);
  };
  port.start && port.start();
  return { session, stop: () => { try { port.close(); } catch {} } };
}

// CHAMBER: a fluent client over the port the chamber received on {type:INIT}.
export function connectProbeLine(port, { newId } = {}) {
  const streams = new Map();
  let counter = 0;
  const mkId = newId || (() => "r" + (++counter));
  port.onmessage = (event) => {
    const d = event.data; if (!d || !d.id) return;
    const st = streams.get(d.id); if (!st) return;
    if (d.type === FRAME && d.final) { streams.delete(d.id); st.resolve({ frames: st.frames, grantId: d.grantId }); }
    else if (d.type === FRAME) { st.frames.push(d); st.onFrame && st.onFrame(d); }
    else if (d.type === CANCELLED) { streams.delete(d.id); st.resolve({ frames: st.frames, cancelled: true }); }
    else if (d.type === ERROR) { streams.delete(d.id); st.reject(Object.assign(new Error(d.reason), { needsConfirm: d.needsConfirm, rung: d.rung })); }
  };
  port.start && port.start();
  function invoke(op, input, opts = {}) {
    const id = opts.id || mkId();
    return new Promise((resolve, reject) => {
      streams.set(id, { frames: [], onFrame: opts.onFrame, resolve, reject });
      port.postMessage(request({ id, op, input, behavior: opts.behavior, scope: opts.scope, confirmed: opts.confirmed }));
    });
  }
  const abort = (id) => port.postMessage(cancel({ id }));
  return { invoke, cancel: abort };
}
