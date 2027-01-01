// the consumer half of the install grammar: mount the VERIFIED client blobs.

// Mount verified files as URLs. Returns { urls: { name -> url }, entry: <entry url>, revoke() }.
export function mountInstall(verified, { createURL, revokeURL, mime = "text/javascript" } = {}) {
  if (!verified || !verified.ok || !verified.files || !verified.entry) throw new Error("install-loader: mount needs a verified install ({ ok, entry, files })");
  const mk = createURL || ((bytes) => URL.createObjectURL(new Blob([bytes], { type: mime })));
  const rm = revokeURL || ((u) => { try { URL.revokeObjectURL(u); } catch {} });
  const urls = {};
  for (const [name, bytes] of Object.entries(verified.files)) urls[name] = mk(bytes, name);
  return { urls, entry: urls[verified.entry], revoke: () => { for (const u of Object.values(urls)) rm(u); } };
}

// Mount + import the entry. Returns { module, urls, revoke } — `module` is the entry's live exports.
export async function loadInstall(verified, { importer, ...opts } = {}) {
  const mounted = mountInstall(verified, opts);
  const imp = importer || ((u) => import(u));
  try {
    const module = await imp(mounted.entry);
    return { module, urls: mounted.urls, revoke: mounted.revoke };
  } catch (e) {
    mounted.revoke();
    throw e;
  }
}
