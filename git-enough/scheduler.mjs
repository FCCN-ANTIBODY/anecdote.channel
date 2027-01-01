// what drives the staging beat's tick() on a cadence: Origin's "privileged budget" made concrete.

// The core. Auto-starts. Returns { stop, beatOnce, stats }. beat a stagingBeat.
export function beatScheduler(beat, {
  period = 30_000, minGap = 0, maxCommits = Infinity,
  setTimer = globalThis.setInterval, clearTimer = globalThis.clearInterval,
  onTeardown = null, now = () => Date.now(),
} = {}) {
  let handle = null, unregister = null, stopped = false;
  let commits = 0, lastAt = -Infinity;

  async function beatOnce(reason = "tempo") {
    if (stopped) return { committed: false, reason: "stopped" };
    if (commits >= maxCommits) return { committed: false, reason: "budget:max-commits" };
    if (reason !== "teardown" && (now() - lastAt) < minGap) return { committed: false, reason: "budget:min-gap" };
    const r = reason === "teardown" ? await beat.teardownFlush() : await beat.tick();
    if (r && r.committed) { commits++; lastAt = now(); }   // only real commits spend budget
    return r;
  }

  handle = setTimer(() => { beatOnce("tempo"); }, period);
  if (onTeardown) unregister = onTeardown(() => beatOnce("teardown"));

  return {
    beatOnce,
    stop() { if (stopped) return; stopped = true; if (handle != null) clearTimer(handle); if (unregister) unregister(); },
    stats: () => ({ commits, lastAt }),
  };
}

// Browser-only: flush on the session going away.
export function browserTeardown(handler) {
  const onHide = () => { if (document.visibilityState === "hidden") handler(); };
  const onPageHide = () => handler();
  addEventListener("visibilitychange", onHide);
  addEventListener("pagehide", onPageHide);
  return () => { removeEventListener("visibilitychange", onHide); removeEventListener("pagehide", onPageHide); };
}
