import { readCode } from "./slant.mjs";
import { readStripes } from "./stripes.mjs";
import { decodeImage } from "../composer/qr-decode.mjs";

export const reading = ({ kind, look, turned }) => (kind === "bars" ? readStripes(look) : (readCode(look, 73) ?? decodeImage(turned))?.text ?? null);
