// HOW A BOTTLE IS CUT UP TO BE SHOWN, and what each way costs.

import { canonicalize } from "../composer/sign.mjs";
import { frameTransfer, fountainTransfer } from "../composer/carrier.mjs";
import { chooseVersion } from "../composer/qr-encode.mjs";

export const PROFILES = ["still", "collage", "stream"];
export const CUTS = ["droplets", "blocks"];

const te = new TextEncoder();

// The QR a frame string needs, or null when it does not fit one at all (v40 is the ceiling).
export function codeFor(frame, ecLevel = "M") {
  try { const version = chooseVersion(te.encode(frame).length, ecLevel); return { version, size: 17 + 4 * version }; }
  catch { return null; }
}

// Build a broadcast plan for a signed transfer.
export async function planBroadcast(signed, { profile = "stream", cut = "droplets", blockSize = 256,
                                              tiles = 9, ecLevel = "M", fps = 8 } = {}) {
  if (!PROFILES.includes(profile)) throw new Error("broadcast: unknown profile " + profile);
  if (!CUTS.includes(cut)) throw new Error("broadcast: unknown cut " + cut);
  const bytes = te.encode(canonicalize(signed)).length;
  const base = { profile, cut, bytes, ecLevel, fps, blockSize };

  if (profile === "still") {
    // One block frame carrying the whole payload.
    const [frame] = await frameTransfer(signed, Math.max(bytes, 1));
    const code = codeFor(frame, ecLevel);
    if (!code) {
      // The finding, not a failure: say how far over, so the ceiling can be located instead of guessed at.
      const fits = largestStill(ecLevel);
      return { ...base, cut: "blocks", ok: false, pieces: 1, perScreen: 1, floorScreens: null, floorSeconds: null,
               version: null, size: null, modules: null, over: frame.length - fits,
               why: `${frame.length} frame bytes is ${frame.length - fits} over what one code holds at level ${ecLevel}`,
               frames: () => [] };
    }
    return { ...base, cut: "blocks", ok: true, pieces: 1, perScreen: 1, floorScreens: 1, floorSeconds: 0,
             version: code.version, size: code.size, modules: code.size * code.size, why: null,
             frames: () => [frame] };
  }

  const perScreen = profile === "collage" ? Math.max(1, Math.floor(tiles)) : 1;

  if (cut === "blocks") {
    const all = await frameTransfer(signed, blockSize);
    const code = codeFor(all[0], ecLevel);
    // A fixed set: every piece is needed exactly once.
    const floorScreens = Math.ceil(all.length / perScreen);
    return { ...base, cut, ok: !!code, pieces: all.length, perScreen,
             floorScreens, floorSeconds: floorScreens / fps,
             version: code && code.version, size: code && code.size, modules: code && code.size * code.size,
             why: code ? null : "a block does not fit one code — lower blockSize",
             frames: (screen) => Array.from({ length: perScreen }, (_, i) => all[(screen * perScreen + i) % all.length]) };
  }

  const ft = await fountainTransfer(signed, { blockSize });
  const code = codeFor(ft.frame(0), ecLevel);
  // K is the information floor: a rateless code needs at least K pieces, and in practice a small overhead above it.
  const floorScreens = Math.ceil(ft.K / perScreen);
  return { ...base, cut, ok: !!code, pieces: ft.K, perScreen, floorScreens, floorSeconds: floorScreens / fps,
           version: code && code.version, size: code && code.size, modules: code && code.size * code.size,
           why: code ? null : "a droplet does not fit one code — lower blockSize",
           frames: (screen) => Array.from({ length: perScreen }, (_, i) => ft.frame(screen * perScreen + i)) };
}

// The largest frame string one code can hold at a level — the still's ceiling, computed rather than recalled.
export function largestStill(ecLevel = "M") {
  let lo = 1, hi = 8000;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (codeFor("x".repeat(mid), ecLevel)) lo = mid; else hi = mid - 1; }
  return lo;
}

// A one-line tuning report, in the catcher's vocabulary.
export function tuningLine(plan) {
  if (!plan.ok) return `${plan.profile} · ${plan.bytes} B · WILL NOT FIT (${plan.why})`;
  const each = `v${plan.version} ${plan.size}×${plan.size}`;
  const floor = plan.profile === "still" ? "one glance" : `${plan.floorScreens} screens ≥ ${plan.floorSeconds.toFixed(1)}s at ${plan.fps}/s`;
  return `${plan.profile}/${plan.cut} · ${plan.bytes} B · ${plan.pieces} pieces · ${plan.perScreen}/screen · ${each} · floor ${floor}`;
}
