// THE OFFLINE JUDGE RUNNER: the gesture IS the workflow run.

import { attest, verifyAttestation, canonicalize } from "./sign.mjs";
import { defaultHash } from "./anecdote.mjs";
import { verifyClaim, verifyWitness, CLAIM, WITNESS } from "./presence.mjs";
import { verifyMembership } from "./enroll.mjs";
import { gatedAttest, verifyGated } from "./gesture.mjs";

export const JUDGMENT = "anecdote.judgment/v1";
export const RESOLUTION = "anecdote.judgment-resolution/v1";
export const VERDICTS = ["accept", "reject", "needs-judgment"];
const te = new TextEncoder();

// ---- the lattice fast-path — the "table of known common constitutions" ---------------------------------
export function judge({ answer, declared, lattice = {} } = {}) {
  if (!answer) return "reject";
  if (!declared) return "reject";
  if (answer === declared) return "accept";
  if ((lattice.refuses?.[answer] || []).includes(declared)) return "reject";
  if ((lattice.permits?.[answer] || []).includes(declared)) return "accept";
  return "needs-judgment";
}

// The default `resolveCommon`: read the meet from the lattice you hold (a registered Antidote's known common causes).
export function defaultResolveCommon(a, b, { lattice = {} } = {}) {
  const v = judge({ answer: a, declared: b, lattice });
  if (v === "accept") return { status: "known", common: a === b ? a : b, reason: a === b ? "identical constitutions" : "the lattice permits this pair" };
  if (v === "reject") return { status: "none", reason: (!a || !b) ? "a request must name both constitutions" : "the lattice refuses this pair" };
  return { status: "pending", reason: "no known common constitution — lodge with an antidote" };
}

// ---- metadata predicates — proven, not disclosed -------------------------------------------------------
export const DEFAULT_VERIFIERS = {
  // asserts: { constituency }; evidence: a presence CLAIM or WITNESS record.
  async presence(asserts, evidence, _opts) {
    if (!evidence || typeof evidence !== "object") return { result: "unseen", detail: "no presence evidence" };
    let by = null, constituency = null;
    if (evidence.schema === WITNESS) {
      const v = await verifyWitness(evidence, {});
      if (!v.ok) return { result: "unseen", detail: "witness did not verify: " + v.errors.join("; ") };
      by = v.claimant; constituency = v.constituency;
    } else if (evidence.schema === CLAIM) {
      const v = await verifyClaim(evidence);
      if (!v.ok) return { result: "unseen", detail: "claim did not verify: " + v.errors.join("; ") };
      by = v.by; constituency = v.constituency;
    } else return { result: "unseen", detail: "evidence is neither a claim nor a witness" };
    if (asserts?.constituency && constituency !== asserts.constituency)
      return { result: "unmet", detail: `evidence places ${constituency}, asserts ${asserts.constituency}`, by };
    return { result: "held", detail: `present in ${constituency}`, by, witnessed: evidence.schema === WITNESS };
  },
  // asserts: { atlas, constituency }; evidence: a membership record. Freshness judged at `opts.now`.
  async membership(asserts, evidence, opts) {
    const v = await verifyMembership(evidence, { now: opts?.now });
    if (!v.ok) return { result: "unseen", detail: "membership did not verify: " + (v.errors || []).join("; ") };
    if (asserts?.atlas && v.atlas !== asserts.atlas) return { result: "unmet", detail: `membership in atlas ${v.atlas}, asserts ${asserts.atlas}` };
    if (asserts?.constituency && v.constituency !== asserts.constituency) return { result: "unmet", detail: `membership in ${v.constituency}, asserts ${asserts.constituency}` };
    if (!v.fresh) return { result: "unseen", detail: "membership is stale — a fresh one must be shown", by: v.member };
    return { result: "held", detail: `member of ${v.constituency}`, by: v.member };
  },
};

// ---- assemble the case record — derive everything, resolve nothing -------------------------------------

// The stable content-id binds the DERIVED FACTS so every resolver renders on the same case.
async function caseId({ constitution_a, constitution_b, subject, guidance, common, commonStatus, verdict, predicates, needsToSee }) {
  const facts = {
    constitution_a, constitution_b, subject, guidance, common: common || null, commonStatus, verdict,
    predicates: (predicates || []).map((p) => ({ kind: p.kind, asserts: p.asserts, result: p.result })),
    needsToSee,
  };
  return "judgment:" + (await defaultHash(te.encode(canonicalize(facts))));
}

// Run the pure half. `request` = { constitution_a, constitution_b, subject?, guidance?, context?, predicates?[] }.
export async function assemble(request, { resolveCommon = defaultResolveCommon, lattice = {}, verifiers = DEFAULT_VERIFIERS, now, at, live = false } = {}) {
  const { constitution_a = "", constitution_b = "", subject = "", guidance = "", context = null } = request || {};
  const common = await resolveCommon(constitution_a, constitution_b, { lattice, now });

  const predicates = [];
  for (const p of request?.predicates || []) {
    const fn = verifiers[p.kind];
    const r = fn ? await fn(p.asserts || {}, p.evidence, { now }) : { result: "unseen", detail: `no verifier for kind '${p.kind}'` };
    predicates.push({ kind: p.kind, asserts: p.asserts || {}, result: r.result, detail: r.detail, by: r.by ?? null });
  }
  const needsToSee = predicates.filter((p) => p.result === "unseen").map((p) => ({ kind: p.kind, asserts: p.asserts, detail: p.detail }));
  const unmet = predicates.filter((p) => p.result === "unmet");

  // Verdict, driven by the common's status and then the local ruling.
  const reasons = [];
  let verdict, tabled = false;
  if (common.status === "none") { verdict = "reject"; reasons.push(common.reason || "no shared common constitution"); }
  else if (common.status === "pending") { verdict = "needs-judgment"; tabled = true; reasons.push(common.reason || "common constitution pending — lodged, retry later"); }
  else {                                                 // known
    if (unmet.length) { verdict = "reject"; unmet.forEach((p) => reasons.push(`predicate unmet: ${p.detail}`)); }
    else if (needsToSee.length) { verdict = "needs-judgment"; needsToSee.forEach((p) => reasons.push(`must see: ${p.detail}`)); }
    else if (subject) { verdict = "needs-judgment"; reasons.push("common known; the subject must be ruled by the agent (online) or the human (offline)"); }
    else { verdict = "accept"; reasons.push("common known; every predicate held; no subject left to rule"); }
  }
  const deferrable = tabled && !live;                    // only a pending common, and only when not live, may table
  const leans = verdict;                                 // the opinion mirrors the derived verdict; never a ruling

  const base = { constitution_a, constitution_b, subject, guidance, context,
                 common: common.status === "known" ? (common.common ?? null) : null, commonStatus: common.status,
                 verdict, tabled, predicates, needsToSee };
  const id = await caseId(base);
  return { schema: JUDGMENT, id, ...base, deferrable, opinion: { leans, reasons }, at: at || new Date().toISOString() };
}

// A case is DECISIVE on its own only when the verdict is accept or reject; needs-judgment.
export function needsHuman(caseRecord) {
  if (!caseRecord) return true;
  return caseRecord.verdict === "needs-judgment";
}

// For a decisive case, the resolution is the derived verdict itself.
export function autoResolution(caseRecord) {
  if (needsHuman(caseRecord)) return null;
  return { schema: RESOLUTION, case: caseRecord.id, decision: caseRecord.verdict, reason: "decisive: " + caseRecord.opinion.reasons.join("; "), auto: true, at: caseRecord.at };
}

// ---- resolve by gesture — the offline workflow "run" ---------------------------------------------------

// The offline run: a human renders `decision` ∈ accept | reject | needs-judgment, and the privileged gesture SIGNS…
export async function resolveByGesture(caseRecord, { decision, reason = "", defer = false } = {}, identity, cred, { gate = gatedAttest, ...deps } = {}) {
  if (!caseRecord || caseRecord.schema !== JUDGMENT) throw new Error("judgment: resolve needs a case record");
  let decided = decision;
  if (defer) {
    if (!caseRecord.deferrable) throw new Error("judgment: this case cannot be deferred — the receipt is needed now (live or rule-now)");
    decided = "needs-judgment";                          // deferring parks it as needs-judgment
  }
  if (!VERDICTS.includes(decided)) throw new Error("judgment: decision must be accept | reject | needs-judgment");
  const obj = { schema: RESOLUTION, case: caseRecord.id, decision: decided, reason, deferred: !!defer, auto: false, at: deps.at || new Date().toISOString() };
  return gate(obj, identity, cred, deps);   // gatedAttest -> { signed, gesture }; the signature carries the presence
}

// Verify a resolution end to end.
export async function verifyResolution(resolution, { spki, alg, rpId, origin } = {}) {
  if (!resolution || resolution.schema !== RESOLUTION) return { ok: false, by: null, case: null, decision: null, deferred: false, gated: false, errors: ["not a resolution"] };
  if (!VERDICTS.includes(resolution.decision)) return { ok: false, by: null, case: resolution.case, decision: resolution.decision, deferred: !!resolution.deferred, gated: false, errors: ["bad decision"] };
  if (resolution.auto) {
    const v = await verifyAttestation(resolution, {});
    return { ok: v.ok, by: v.by, case: resolution.case, decision: resolution.decision, deferred: false, gated: false, errors: v.errors };
  }
  const g = await verifyGated(resolution, { spki, alg, rpId, origin });
  return { ok: g.ok, by: g.by, case: resolution.case, decision: resolution.decision, deferred: !!resolution.deferred, gated: true, errors: g.errors };
}
