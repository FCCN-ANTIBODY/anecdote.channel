// whom you trust and what you keep (docs/anti-signature.md, docs/offline-transfer.md).

import { attest, verifyAttestation } from "./sign.mjs";
import { verifyTransfer, transferId } from "./transfer.mjs";

export const FRIEND = "anecdote.friend/v1";
export const ACCEPT = "anecdote.accept/v1";
const FRIENDS_KEY = "anecdote:friends";
const ACCEPTED_KEY = "anecdote:accepted";

// ---- 1. the friend list -------------------------------------------------------------------------------

export function friendsList(store) {
  const load = async () => (await store.get(FRIENDS_KEY)) || [];
  return {
    async add(fingerprint, { label = "", how = "first-contact", now } = {}) {
      if (!fingerprint || typeof fingerprint !== "string") throw new Error("accept: a friend is a fingerprint");
      const all = await load();
      if (all.some((f) => f.fingerprint === fingerprint)) return { added: false, count: all.length };
      all.push({ schema: FRIEND, fingerprint, label, how, enrolledAt: now || new Date().toISOString() });
      await store.set(FRIENDS_KEY, all);
      return { added: true, count: all.length };
    },
    async remove(fingerprint) {
      const all = await load();
      const kept = all.filter((f) => f.fingerprint !== fingerprint);
      await store.set(FRIENDS_KEY, kept);
      return { removed: kept.length !== all.length, count: kept.length };
    },
    async has(fingerprint) { return (await load()).some((f) => f.fingerprint === fingerprint); },
    async list() { return load(); },
    async fingerprints() { return (await load()).map((f) => f.fingerprint); },
  };
}

// ---- 2. the accept ------------------------------------------------------------------------------------

// Grade a verified transfer on the ladder.
const gradeOf = (v, myFingerprint) => (v.by === myFingerprint ? "mine" : v.trusted ? "friend" : "anonymous");

// Accept a caught transfer into the trove.
export async function accept(signed, journey, { identity, store, now } = {}) {
  if (!identity || !store) throw new Error("accept: needs an identity and a store");
  const friends = friendsList(store);
  const v = await verifyTransfer(signed, { friends: await friends.fingerprints() });
  if (!v.ok) return { ok: false, grade: null, id: null, record: null, errors: v.errors };
  const id = await transferId(signed);
  const all = (await store.get(ACCEPTED_KEY)) || [];
  if (all.some((a) => a.record.id === id)) return { ok: true, grade: all.find((a) => a.record.id === id).record.grade, id, record: null, duplicate: true };
  const record = await attest({
    schema: ACCEPT,
    id, kind: signed.kind, by: v.by,
    grade: gradeOf(v, identity.fingerprint),
    journey: { dents: journey?.dents ?? 0, foreign: journey?.foreign ?? 0, layout: journey?.layout ?? null },
    at: now || new Date().toISOString(),
  }, identity);
  all.push({ record, signed });                       // keep the exact caught bytes — the film
  await store.set(ACCEPTED_KEY, all);
  return { ok: true, grade: record.grade, id, record };
}

export async function acceptedList(store) { return (await store.get(ACCEPTED_KEY)) || []; }

// An accept record is itself verifiable — anyone holding your encounter log can check you really wrote it.
export async function verifyAccept(record) {
  const v = await verifyAttestation(record, {});
  return { ok: v.ok && record.schema === ACCEPT, by: v.by, errors: v.errors || [] };
}

// ---- probe-line capabilities ---------------------------------------------------------------------------
export function acceptOps({ identity, store } = {}) {
  const friends = friendsList(store);
  return {
    "friends.add": async (input, api) => { api.emit(await friends.add((input || {}).fingerprint, input || {})); },
    "friends.list": async (_input, api) => { api.emit({ friends: await friends.list() }); },
    "carrier.accept": async (input, api) => {
      const r = await accept((input || {}).signed, (input || {}).journey, { identity, store });
      api.emit({ ok: r.ok, grade: r.grade, id: r.id, duplicate: !!r.duplicate, errors: r.errors || [] });
    },
  };
}
