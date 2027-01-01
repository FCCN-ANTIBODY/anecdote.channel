// the streamlined git CLIENT: the "request half" an engine delivers over the install grammar.

const dataFrame = (res, key) => (res && res.frames ? res.frames.find((f) => f && f[key] !== undefined) || res.frames[0] || null : null);

export function makeGitClient(invoke) {
  if (typeof invoke !== "function") throw new Error("git-client: needs a probe invoke(op, input, opts)");
  const confirmed = (op, input) => invoke(op, input, { confirmed: true });
  return {
    // stand a newborn repo up from a file-set → { init, tip, bytes, refs, head } (bytes: the pile persists them)
    init: (files, opts = {}) => confirmed("git.init", { files, ...opts }).then((r) => dataFrame(r, "init")),
    // serialize the current repo → { bytes, refs, head } (re-persist after a change)
    export: () => invoke("git.export", {}).then((r) => dataFrame(r, "bytes")),
    // rehydrate from persisted bytes → { loaded, refs, head }
    load: (bytes, refs, head) => confirmed("git.load", { bytes, refs, head }).then((r) => dataFrame(r, "loaded")),
    // commit a file-set → { commit, ref }
    commit: (files, message, opts = {}) => confirmed("git.commit", { files, message, ...opts }).then((r) => dataFrame(r, "commit")),
    log: (ref) => invoke("git.log", ref ? { ref } : {}).then((r) => dataFrame(r, "log")),
    files: (ref) => invoke("git.files", ref ? { ref } : {}).then((r) => dataFrame(r, "files")),
    fastForward: (ref, to) => confirmed("git.fast-forward", { ref, to }).then((r) => dataFrame(r, "advanced")),
  };
}

export default makeGitClient;
