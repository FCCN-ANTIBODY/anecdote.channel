# anecdote.channel

Anecdote lets a city poll itself without consenting to anyone's privacy policy — open
questions, write-in answers, anonymized by a revocable nonce, orchestrated on the smartphones
people already carry. It is governed by its own [`CONSTITUTION`](CONSTITUTION.md).

This repository is the **authoritative home** of Anecdote's shared instruments.

## The Mobile LLM reducer

[`reducer/`](reducer/) is the on-device "Mobile LLM" the CONSTITUTION promises
(**§ Mobile LLM**, **§ Responses**): a heavily pruned instrument you run with your own device's
power, whose only job is **label reducing** — shaping free text into the constitution's
fewest-verbs form, **privately, in memory, before anything flies into the network**, and
caching its dictionary **locally, in domain-scoped storage**, never on a backend.

```sh
node reducer/test.mjs   # core + local-cache persistence, dependency-free
node reducer/demo.mjs   # two gatherers collide; dictionary cold-loads from a domain-scoped cache
```

See [`reducer/README.md`](reducer/README.md) for the algorithm, the local cache, and how the
real on-device model drops in behind one seam: an optional, **hash-pinned all-MiniLM-L6-v2**,
vendored and cold-loaded (`reducer/weights.mjs`) — one uniform, verifiable instrument, never a
runtime call to a third party.

## The composer

[`composer/`](composer/) is the front-door **experience**: type a statement → it reduces to its
kernel of intent → a **"to" picker** shows where it can go. anecdote is ingress with no
user-side constitution; it never blocks a statement, it only **routes** it. The picker is driven
by your local cache of destinations — **Tells** you address directly (private) and public,
jurisdiction-scoped **Atlases** (discoverable) — dimming any a statement isn't *offered* into,
with the reason. There are no stupid statements.

```sh
python3 -m http.server 8000   # open http://localhost:8000/composer/
node composer/route.test.mjs  # the routing core, dependency-free
```

See [`composer/README.md`](composer/README.md) for the full experience model.

## Design notes

They are kept in this project's private notes now, where they are still being written. The last public copy is
[`docs/` at `63e4d74`](https://github.com/FCCN-ANTIBODY/anecdote.channel/tree/63e4d74a35f9985758bdf0fdb250d0c95f973355/docs).

## Tests

Every suite is a standalone, dependency-free Node script; run them all with one command (also what CI
runs on every push and PR — [`.github/workflows/ci.yml`](.github/workflows/ci.yml)):

```sh
node scripts/test.mjs
```

The `git-enough/*` suites cross-check against a real `git`; the reducer's MiniLM suites skip cleanly when
the optional model dep isn't installed.

## Other contents

- [`widget/`](widget/) — the baked, dormant (no event loop, no live fetch) public widget a
  civic node embeds.
- [`config/`](config/), [`scripts/`](scripts/) — TLS/ACM edge plumbing for serving the channel.
