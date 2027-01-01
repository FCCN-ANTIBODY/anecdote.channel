// the HAND-SIGNED BALLOT: an answer that travels as a person, not a POST.

import { attest, verifyAttestation, canonicalize } from "./sign.mjs";
import { defaultHash } from "./anecdote.mjs";

export const BALLOT_SCHEMA = "anecdote.ballot/v1";
export const SUBMISSION_SCHEMA = "tell.submission/v1";

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

// Assemble the unsigned ballot. pile/poll/answer/ts required; everything else rides if present.
export function buildBallot({ pile, poll, round, tok, answer, ts, labels, scope, constitution } = {}) {
  if (!pile || !SLUG.test(pile)) throw new Error("ballot: pile slug required");
  if (!poll || !SLUG.test(poll)) throw new Error("ballot: poll slug required");
  if (typeof answer !== "string" || !answer) throw new Error("ballot: an answer is required");
  if (!ts) throw new Error("ballot: ts (the age stamp) is required");
  if (constitution !== undefined && constitution !== null && constitution !== "" &&
      !/^sha256:[0-9a-f]{64}$/.test(constitution)) throw new Error("ballot: a constitution must be a sha256: content hash — a malformed pointer is no terms at all");
  const b = { schema: BALLOT_SCHEMA, pile, poll, answer, ts };
  if (round !== undefined && round !== null) b.round = String(round);
  if (tok) b.tok = tok;
  const l = (labels || []).map((s) => String(s).trim()).filter(Boolean);
  if (l.length) b.labels = l;
  if (scope) b.scope = scope;
  // the terms pointer, INSIDE the signature: the answer wears its law wherever it travels.
  if (constitution) b.constitution = constitution;
  return b;
}

// Sign with the respondent's device identity.
export async function signBallot(ballot, identity, opts = {}) {
  if (ballot.schema !== BALLOT_SCHEMA) throw new Error("ballot: not a ballot");
  return attest(ballot, identity, opts);
}

export function isBallot(b) {
  return !!b && b.schema === BALLOT_SCHEMA && typeof b.pile === "string" && typeof b.poll === "string" &&
    typeof b.answer === "string" && !!b.ts && !!b.sig;
}

// Verify from anyone (transfer.mjs's stance): shape + the embedded-key attestation.
export async function verifyBallot(signed, opts = {}) {
  if (!isBallot(signed)) return { ok: false, by: null, errors: ["not a ballot"] };
  const v = await verifyAttestation(signed, opts);
  return { ok: v.ok, by: v.by, errors: v.errors };
}

// Content id for satchel dedup.
export async function ballotId(signed) {
  return defaultHash(new TextEncoder().encode(canonicalize(signed)));
}

// Project a carried ballot into the mirror's ordinary idiom for turn-in: a tell.submission/v1 block.
export function turnInSubmission(signed) {
  if (!isBallot(signed)) throw new Error("ballot: not a ballot");
  const block = { schema: SUBMISSION_SCHEMA, pile: signed.pile, poll: signed.poll };
  if (signed.round !== undefined) block.round = signed.round;
  if (signed.constitution) block.constitution = signed.constitution; // the worn terms ride the turn-in too
  if (signed.tok) block.tok = signed.tok;
  block.answer = signed.answer;
  block.ts = signed.ts;
  block.ballot = signed;
  return block;
}
