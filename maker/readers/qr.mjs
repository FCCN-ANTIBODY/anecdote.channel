// A link's query and a network's password are withheld, as civic-node's codes reader does.
import { line } from "../xray.mjs";
import { native, overall } from "../lens.mjs";

export function said(text) {
  if (/^WIFI:/i.test(text)) return [line("code", "qr", "wifi", "network", /(?:^WIFI:|;)S:((?:\\.|[^;\\])*)/i.exec(text)?.[1].replace(/\\(.)/g, "$1"))];
  if (/^(BEGIN:VCARD|MECARD:)/i.test(text)) return ["code.qr.contact.withheld"];
  let u = null;
  try { u = new URL(text); } catch { /* plain words */ }
  if (!u?.host) return [line("code", "qr", "text", text.slice(0, 160))];
  return ["code.qr.link", line("link", `${u.protocol}//${u.host}${u.pathname}`), ...(u.search ? ["link.query.withheld"] : [])];
}

export const qr = { name: "qr", v: 1, of: "image", async read({ img }) {
  const found = (await native(img)).filter((c) => c.format === "qr_code").map((c) => c.rawValue), ours = found.length ? null : await overall(img, "qr");
  return ours ? said(ours) : [...new Set(found.flatMap(said))];
} };
