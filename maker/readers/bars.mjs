import { line } from "../xray.mjs";
import { native, overall } from "../lens.mjs";

export function said({ format, text }) {
  return [line("code", format, text.slice(0, 80)), ...(/^97[89]\d{10}$/.test(text) ? [line("isbn", text)] : [])];
}

export const bars = { name: "bars", v: 1, of: "image", async read({ img }) {
  const found = (await native(img)).filter((c) => c.format !== "qr_code").map((c) => ({ format: c.format, text: c.rawValue }));
  return [...new Set((found.length ? found : await overall(img, "bars")).flatMap(said))];
} };
