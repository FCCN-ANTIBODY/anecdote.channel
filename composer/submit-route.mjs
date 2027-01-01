// the THIN ROUTER over the backend line (docs/backend-seam.md).

import { parseQR, answerView, submissionBlock } from "./submission.mjs";
import { deliver } from "./egress-github.mjs";

// The poll-answer view as probe-line capabilities.
export function pollAnswerOps({ qr, canonicalRepo, ts, egressApi } = {}) {
  const cfg = parseQR(qr, { canonicalRepo });
  const b = cfg.backend || {};   // the backend namespace — carried by the core, read only here + the adapter
  const hasPublicRoute = (credential) => (credential || b.cred || b.submitUrl) && b.canonical;
  return {
    "poll.view": async (_input, api) => { api.emit({ view: answerView(cfg) }); },
    "poll.compose": async (input, api) => {
      const answer = ((input && input.answer) || "").trim();
      api.emit({ answer, block: answer ? submissionBlock(cfg, answer, { ts }) : null });
    },
    // The confirm-gated SEND. A host-injected credential.
    "poll.submit": async (input, api) => {
      const answer = ((input && input.answer) || "").trim();
      const credential = (input && input.credential) || (b.submitUrl ? null : b.cred);
      if (!answer) { api.emit({ submitted: null }); return; }
      if (!hasPublicRoute(credential)) { api.emit({ submitted: null, held: true }); return; }  // → carry as a ballot
      try {
        const { placement } = await deliver(cfg, answer, { api: egressApi, credential, submitUrl: b.submitUrl, ts });
        api.emit({ submitted: true, placement });                 // no credential in the frame
      } catch (e) {
        api.emit({ submitted: false, error: e.message, held: true });  // never silent; hold to retry/carry
      }
    },
  };
}
