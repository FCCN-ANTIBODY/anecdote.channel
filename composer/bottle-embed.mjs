// the GENERIC client-side bottle transport (browser-only).
import { connectProbeLine, READY, INIT } from "./probe-line.mjs";

// Iframe a bottle by URL, wait for its READY, hand it a private MessagePort, and return a connected probe client.
export function embedBottle(url, { document: doc = globalThis.document, targetWindow = globalThis, mount = null, sandbox = null,
                                   allow = null, expectOrigin = null, title = null } = {}) {
  const iframe = doc.createElement("iframe");
  if (sandbox) iframe.setAttribute("sandbox", sandbox);
  if (allow) iframe.setAttribute("allow", allow);
  if (title) iframe.setAttribute("title", title);
  iframe.src = url;
  (mount || doc.body).appendChild(iframe);
  const channel = new MessageChannel();
  return new Promise((resolve) => {
    const onReady = (event) => {
      if (event.source !== iframe.contentWindow || !event.data || event.data.type !== READY) return;
      if (expectOrigin && event.origin !== expectOrigin) return;   // not the bottle that was named: no port
      targetWindow.removeEventListener("message", onReady);
      iframe.contentWindow.postMessage({ type: INIT }, "*", [channel.port2]); // transfer the capability
      resolve({
        client: connectProbeLine(channel.port1),
        iframe,
        teardown: () => { try { channel.port1.close(); } catch {} iframe.remove(); },
      });
    };
    targetWindow.addEventListener("message", onReady);
  });
}
