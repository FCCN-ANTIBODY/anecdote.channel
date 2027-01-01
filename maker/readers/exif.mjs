import { taken } from "../exif.mjs";
import { gpsLines, line } from "../xray.mjs";

export const exif = { name: "exif", v: 2, of: "file", read({ bytes }) {
  const { t, at, make, model } = taken(bytes);
  const out = [t && line("taken", "at", t), make && line("camera", "make", make), model && line("camera", "model", model), ...(at ? gpsLines(at) : [])].filter(Boolean);
  return out.length ? out : ["exif.none"];
} };
