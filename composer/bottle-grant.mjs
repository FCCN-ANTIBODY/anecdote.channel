// a bottle's operation expressed as CONSENT, on the existing standing-grant machinery.
import { parseBottleUrl } from "./bottle-uri.mjs";

export const OPERATE = "bottle.operate";

// The bottle a scope names: "<label>.<storage>" (the host without the apex).
function bottleKey(target) {
  const p = typeof target === "string" ? parseBottleUrl(target) : target;
  if (!p || !p.label || !p.storage) throw new Error("bottle-grant: target is not a bottle");
  return p.label + "." + p.storage;
}

// The scope for operating one bottle's one adapter: { bottle:[key], adapter:[name] }.
export function operateScope(target, adapter) {
  if (!adapter || typeof adapter !== "string") throw new Error("bottle-grant: an adapter name is required");
  return { bottle: [bottleKey(target)], adapter: [adapter] };
}

// What a TOOL adds to its probe request (probe-line request opts) so the user's grant can cover it.
export function operateTag(target, adapter) {
  return { behavior: OPERATE, scope: operateScope(target, adapter) };
}

// The spec the USER's gesture mints — consent.mjs mintGrant(store, spec, identity).
export function operateGrantSpec(target, adapter, { basis = null, expiry = null } = {}) {
  return { behavior: OPERATE, scope: operateScope(target, adapter), basis, expiry };
}
