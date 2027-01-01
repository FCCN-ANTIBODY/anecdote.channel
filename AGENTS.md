# Orientation

This repository is **the offline origin**: Anecdote, an offline-first PWA that lets a city poll
itself from the smartphones people already carry — no persistent backend, no privacy policy to
consent to. Once held, it boots with no connection and the origin unreachable. It is also the
**destination** of the constellation's ongoing migration: capability is moving off GitHub and down
onto this client, so what this repo can do is, increasingly, what the whole project can do.

This file is deliberately `AGENTS.md`, not a Claude-specific file — any agent working here needs
the same map.

## Decisions — read before designing anything cross-cutting

`notes/anecdote.channel/study/decisions.md` is the constellation's decision record: the load-bearing architectural choices
and the **why**, so you don't re-derive settled ground. Read it before designing across repos (pins,
bottles, the glove, identity/secrets, mirror discipline). When you make or change a cross-cutting
decision, **record it there** in the same shape — one entry with its reasoning, superseding rather
than silently contradicting. This is how a decision gets made once instead of every session.

## The demo shelf — read this before designing anything

The demos are the representative, technical reflection of the project's real capabilities. They are
not toys beside the product; they are the product's capability index. **Before you build, check the
shelf** — if your need category is represented here, the machinery exists: compose it, don't
rebuild it.

Serve the repo (`node scripts/serve.mjs`, or `python3 -m http.server 8000`) and open them —
they are ES modules and chamber-spawners, so `file://` won't work. `reducer/demo.mjs` runs under
plain `node`. The camera demos want a real device.

| Demo | What it proves |
| --- | --- |
| `composer/composer-chamber-demo.html` | The compose UI running in a powerless `data:` chamber, summoning label/sign capabilities from the Elevated page over the probe line — the app's two load-bearing ideas in one page |
| `composer/qr-mint-demo.html` | Elevated operator tool: mints a signed poll QR — token authorizes replies, on-device Ed25519 signature proves origin, emits the `keys/tell.signers` enrollment line |
| `composer/poll-answer-demo.html` | The respondent's view of a poll QR: question + options in a chamber, answer always custom, builds the pre-filled issue link — nothing phones home |
| `composer/qr-carrier-demo.html` | The 99% carrier: a signed payload deflated to raw octets and drawn as a **byte-mode** QR of whatever size it needs (auto up to v40), then self-decoded to prove the bytes — and the signature inside — survive the trip. Not a URL |
| `composer/answered-demo.html` | "Polls you've answered": chamber lists remembered answers joined to trove receipts; memory lives Elevated, never in the chamber |
| `composer/gesture-demo.html` | The two-factor consent surface: a WebAuthn/passkey gesture gates use of the signing key, and proof-of-presence is folded into the signed bytes |
| `composer/grants-panel-demo.html` | "Running on your behalf": mint/touch/revoke standing consent grants, each row showing the artifact that proves it |
| `composer/constituency-demo.html` | Self-constituency assertion over signed Atlas dumps, entirely on-device — a live counter proves outbound network calls stay at zero |
| `composer/carrier-loop-demo.html` | A payload as an endless rateless QR-droplet billboard, healing through deliberate frame damage — the optical transfer substrate |
| `composer/carrier-catch-demo.html` | The receiving end: this device's camera drinks another device's billboard through the repo's own QR lens |
| `composer/meet-demo.html` | Two phones trading pockets face-to-face over light — one page playing both roles, hello→trade→receipt |
| `composer/register-chamber-demo.html` | GitHub's propose-then-merge, represented offline: A opens a registration, it flies to B as a byte-mode QR, B signs a consent receipt that flies back — one page playing both roles. The verified pair replays onto the mirror as the ordinary `_data/*.yml` entry (`register-exchange.mjs`) |
| `composer/host-demo.html` | The runtime tunnel: a stand-in Tell poll sheet iframes the guest, which does data-assisted intake + egress without ever exposing key or trove |
| `git-enough/git-chamber-demo.html` | The offline origin's own git, driven from a powerless chamber over the probe line — commits happen Elevated, the chamber only asks |
| `viewer/viewer-demo.html` | The "your repositories" account page: every locally hosted repo with its `anecdote://` id and trust grade, opened on-ice |
| `viewer/landing-demo.html` | The landing index every storage manifest on the device becomes (work-in-progress scratch for the future landing page) |
| `press/` (`halt` · `bench` · `counter` · `overlay`) | **The total experience, four ways, over one engine** (`press/press.mjs`): one page that feels like one place while every view is a frame onto another origin. A bottle's README shown as its index (`index.md` wins; unbuilt Jekyll rendered from source by `jekyll-enough`, missing pieces *named*), always in a sterile `data:` chamber; a statement with an object attached, signed and printed into a pile as a commit, pointing at the *version* it was said over; a bottle caught through a floor on **another origin**, opened sterile, kept only by an explicit act. Needs the subdomain world: `node scripts/serve-constellation.mjs` → `http://anecdote.localhost:8137/press/`. See `press/README.md` |
| `maker/` | Make an anecdote from photos: each reader in `maker/readers/` writes its own x-ray lines, on the device and offline, and they are kept by the photo's hash. The holder's own API key is the last reader, for what code can't get |
| `press/broadcast.html` | **The target: a page that does nothing but broadcast.** A bottle cut three ways — one still code, a collage of n at once, or an endless stream — each reporting the FLOOR of screen-reads a perfect camera would need, so two phones pointed at each other produce a yield instead of an impression (`notes/anecdote.channel/study/preview-paradigm.md`) |
| `reducer/demo.mjs` | (Node CLI) Two gatherers reduce independently, label sets union, the merge-only ratchet collapses duplicates, and the cache cold-loads by re-derivation |

`index.html?diag` runs older preflight pages (`composer/crunch.html`, `bench.html`) as cold-load
diagnostics — those are not the demo surface; the table above is.

## Where the rest of the truth is, in reading order

1. **Open issues are urgent.** An open GitHub issue here is a live problem with the current
   implementation — ahead of the deferred backlog. Roadmapping does *not* live in issues; it lives
   in the documents (`notes/`, civic-node `VISION.md`), off the public issue surface.
2. **The deferred half lives in one place** — civic-node
   [`OPEN-QUESTIONS.md`](https://github.com/DiscoveryWritten/notes/blob/civic-node/civic-node/study/OPEN-QUESTIONS.md).
   Record a deferral there, never as caveats threaded through law or spec.
3. **`notes/anecdote.channel/study/` is the design corpus** — `origin.md` (the offline-first thesis), `probe-line-v1.md`
   (normative; supersedes the older `probe-line.md` shaping note), `git-enough.md`,
   `consent-surface.md`, `offline-transfer.md`. `CONSTITUTION.md` is the binding law.
4. **What a poll *is* — and Anecdote's place in it** — is framed in
   [`tell.anecdote.channel/docs/solicitation.md`](https://github.com/DiscoveryWritten/notes/blob/tell.anecdote.channel/tell.anecdote.channel/study/solicitation.md).
   A poll solicits feedback (its signal is a **prefab answer**); Anecdote is the **unsolicited
   half** — the same building gesture with *no* prefab answers, where a statement (text or an
   object, often the constitution field) just stands. Prefab answers live only where solicitation
   is the point; keeping them off statements is what stops "poll" from splitting into a real one
   and a fake one.

## You are the second factor

Signing happens **here, on the device**: WebCrypto Ed25519 under a non-extractable key in
domain-scoped IndexedDB, gesture-gated by a passkey ceremony (`composer/sign.mjs`,
`composer/gesture.mjs`), interoperable with real `ssh-keygen -Y verify` (`composer/ssh-sig.mjs`).
The device proves the operator can do the thing. Elsewhere in the constellation, GitHub workflows
are being kept as a **declarative definition of the pipeline** — a spec the offline origin can read
and mirror — not as the presumed runtime. Whether or not GitHub holds the secrets to run a
workflow, the offline origin does. Build accordingly: capability lands here first; a workflow is
its declarative mirror, not its home.

## Invariants — violate these and you're building the wrong system

1. **Neighbors, not a graph.** No central authority, ever; one hop, no transitive reach. "Above" is
   a position an operator occupies, never an enforced apex.
2. **Verify-from-anyone; trust decides *action*, not *admission*.** Anyone can check a signature
   (`ok`); a local friend/lineage list decides whether to act (`trusted`).
3. **Witness, not judge.** Never rule on whether content is genuine or fit; never block a
   submission — the submitter learns the outcome instead.
4. **Sign ≠ decrypt.** Signing is public authorship/integrity; encryption controls reading. Keep
   them separate.
5. **Honest defaults fire nothing.** Judges, thresholds, automation ship *off* until an operator
   sets policy.
6. **Attest before you run.** New conduct goes into the relevant `CONSTITUTION.md` in plain words
   *before* it is coded.
7. **Content-id is the join key.** `defaultHash(canonicalize(signed))` — reuse
   `ballotId`/`atlasPollId`/`quellId`; never invent a second hashing scheme.
8. **No new cryptography without cause.** WebCrypto Ed25519 (`composer/sign.mjs`), `age` (X25519),
   `sha256`. Every capability here was built by composing these.

## Built here — reuse, don't rebuild

`composer/` is pure, dependency-free ESM with real WebCrypto: `sign.mjs` (the attest/verify
envelope), `ballot.mjs`, `quell.mjs`, `atlaspoll.mjs`, `drop.mjs` (`resolveDrop`), `lease.mjs`
(the freshness lease), `qr-encode.mjs`/`qr-decode.mjs` (our own QR codec — iOS has no
BarcodeDetector), `age-mint.mjs` (browser-minted `age` identity, byte-interoperable),
`register-exchange.mjs` (offline PR-consent), plus `transfer`/`carrier`/`meet`/`satchel`/
`accept`/`route`. `git-enough/` is vendorless browser git, cross-verified against real `git`.
`reducer/` is the on-device labeler behind one embedder seam.

House test style: dependency-free, real crypto, one command — `node scripts/test.mjs` (each
`*.test.mjs` is a standalone `node` script). Verify locally; CI is the final gate.

`probe-test/` is the committed **real-Chromium layer**: `harness.mjs` drives an actual headless
browser over CDP with node-stdlib only (Node 22's built-in WebSocket; multi-origin serving keyed by
Host, plain-http or real-https-on-443), so iframe topology, the probe line, and the shipped pages
run as deployed — the `*.ui.test.mjs` suites there turn the docs' old "VERIFIED (Chromium)" prose
into runnable tests, and self-skip where no browser is available. Sibling repos (tell, antidote)
import the harness from this checkout for their own UI suites — write new browser-truth tests
against it rather than re-verifying by hand.

## Notes, at `notes/`

Design notes, research, plans and experiments go in `notes/`, not in this repo. It is the private
[DiscoveryWritten/notes](https://github.com/DiscoveryWritten/notes) on its `anecdote.channel` branch; follow its
`CONVENTIONS.md`. Fill it with `git submodule update --init --checkout notes`, then switch to a branch before
you write. `update = none` keeps CI, and anyone who mounts this repo, from trying to fetch it.

A comment or a data file here that names `docs/x.md` means the file of that name in `notes/anecdote.channel/study/`.

Comments in code and config are one line. Anything longer goes in `notes/anecdote.channel/comments/`, one note per source file at
the same path, which is where the long comments that used to be here went.
