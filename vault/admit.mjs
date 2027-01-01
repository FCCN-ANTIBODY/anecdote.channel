// INTAKE admissibility for a whale, the trust model of docs/gravel-whale.md in code.

// Provisional default STORAGE budgets (bytes), scaled by signer trust.
export const DEFAULT_BUDGETS = {
  trusted: 8 * 1024 * 1024 * 1024,   // a friend's whale: generous default (crown may still raise/lower)
  anonymous: 256 * 1024 * 1024,      // an unknown/unverifiable signer: minimal until an explicit crown grant
};

// The storage budget for a signer, before any explicit crown grant.
export function budgetFor({ trusted } = {}, budgets = DEFAULT_BUDGETS) {
  return trusted ? budgets.trusted : budgets.anonymous;
}

// The admissibility gate. `declaredTotal` is the manifest's proposed size (untrusted).
export function admit({ declaredTotal, budget } = {}) {
  if (!Number.isFinite(declaredTotal) || declaredTotal < 0)
    return { ok: false, reason: "declared size missing or invalid" };
  if (!Number.isFinite(budget) || budget < 0)
    return { ok: false, reason: "no resource budget granted" };
  if (declaredTotal > budget)
    return { ok: false, reason: `declared ${declaredTotal}B exceeds granted budget ${budget}B` };
  return { ok: true, budget, declaredTotal };
}

// DISPOSITION — where admitted bytes may go.
export function disposition({ trusted } = {}) {
  return { mark: trusted ? "trusted" : "anonymous", mayExecute: !!trusted };
}

export default admit;
