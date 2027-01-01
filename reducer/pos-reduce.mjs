// the Node/bundler BINDING of the POS reducer (docs/label-reducer.md; #79/#80).

import nlp from "compromise";
import { reduceWithNlp, DROP_TAGS, LIGHT_VERBS } from "./pos-schedule.mjs";

export { DROP_TAGS, LIGHT_VERBS, reduceWithNlp };

// Pure, synchronous: an utterance -> its fewest-verbs caveman kernel. Deterministic for a fixed compromise.
export function posReduce(text) {
  return reduceWithNlp(nlp, text);
}
