# The wiki-evidence sidecar

The shipped curated tables under `src/shared/data` must carry no verbatim OSRS Wiki text. The wiki is
licensed CC BY-NC-SA 3.0, whose NonCommercial term does not fit a paid product, so the prose each
table was validated against — every `quote`, the wear requirements' `sentence`, and their wiki
`note` — is stripped from the bundle and kept out of band in an **evidence sidecar**. The build and
the tests put it back in memory before the validators run; the app itself never reads any of those
fields at run time (only `evidence[0].page`, which stays in the bundle).

This document is deliberately free of wiki prose. It explains where the sidecar lives, how to restore
it, and what fails loudly when it is missing or from the wrong revision.

## Where it lives

- **In the repo, gitignored:** `evidence/wiki-evidence.json` at the repo root. It is never committed
  and never published. `GEARSCAPE_WIKI_EVIDENCE` overrides the path.
- **Canonical private copy, outside the repo:** `E:\Koding\GearScape\wiki-evidence\wiki-evidence.json`,
  with dated backups under `E:\Koding\GearScape\wiki-evidence\backups\`. These live entirely outside
  the working tree, not merely gitignored.

The sidecar is `{ "<file>.json": [ { "path": [...], "value": ... }, ... ], "_manifest": {...} }`: per
stripped file, the records needed to put each removed field back exactly (nulls included), plus a
revision manifest.

## The revision manifest

`scripts/data/evidence.mjs` writes a `_manifest` into the sidecar: `schemaVersion`, a `builtAt` date,
and the SHA-256 of each stripped file's on-disk bytes. When the validators read the sidecar
(`withEvidence` / `readFullTable`), they recompute each file's SHA-256 and compare. On **any** mismatch
they throw, naming the file:

> the wiki-evidence sidecar is for a different revision of `<file>` (hash mismatch); restore the
> matching sidecar (see scripts/data/EVIDENCE.md) or rebuild it, or set `GEARSCAPE_WIKI_EVIDENCE` to
> the matching copy.

This catches a sidecar that no longer matches the data it was built for, before any prose is stitched
onto the wrong rows. The structural path-drift checks in `applyEvidence` are the second layer under
it. Missing **or** mismatched evidence always fails loudly — there is no skip or soft path, by design.

## Fresh clone: expect a loud failure, then restore

A fresh clone has no `evidence/` directory, so the data validators and `npm test` **fail on purpose**
until the sidecar is restored. To restore:

1. Copy the canonical sidecar into place:
   `E:\Koding\GearScape\wiki-evidence\wiki-evidence.json` → `evidence/wiki-evidence.json`.
   Or point at it without copying: set `GEARSCAPE_WIKI_EVIDENCE` to the canonical path.
2. Re-run the tests. The manifest hash check confirms the sidecar matches this revision of the
   stripped files. If it reports a hash mismatch, you have a sidecar from a different revision —
   restore the copy whose manifest matches, or rebuild (below).

## Rebuild fallback

If no matching sidecar is at hand but the saved wiki cache is, the prose can be regenerated:

- `node scripts/data/split-evidence.mjs --write` rebuilds the sidecar (and its manifest) from the
  files **as they currently stand** — it does not re-fetch or read the saved cache; it only moves
  prose that is still in the files. On an already-stripped checkout it only (re)writes the manifest.
- A true rebuild from the saved wiki pages runs the data build scripts. **Known limitation:** only
  `build-wear-requirements.mjs` currently emits its stripped file and updates the sidecar. The other
  seven prose files (`boss-prayers`, `equipment-sets`, `item-conditions`, `milestones`, `skilling`,
  `slayer-combat-classes`, `transports`) are stripped by `split-evidence.mjs`; their own build
  scripts do **not** yet write the sidecar, so a full regeneration of those tables from the saved
  cache would need the same wiring added to each. That wiring is out of scope for now.

## Never

No wiki prose goes back into the repository or the bundle — not in the data files, not in this doc,
not in test fixtures. The sidecar stays out of band.

## CI and the sidecar

GitHub CI never has the sidecar: it is CC BY-NC-SA, so it is not committed, not uploaded, and not
stored as a secret. CI therefore runs `npm run test:ci`, which uses `vitest.ci.config.mjs` — the
full config minus the 13 test files that call a sidecar loader (the list lives in that file, and
`test/build/ci-licensed-split.test.js` fails if it drifts from the tests that actually need the
sidecar). Each CI run prints, to the log and the job summary, that licensed-data validation was
**NOT RUN**.

Full local `npm test` is unchanged. It runs every test, including the licensed validators, and still
fails loudly on a missing, malformed or hash-mismatched sidecar. Run it with the real sidecar before
calling anything ready.

**What a green CI run proves:** the deterministic unit tests pass and the production webpack build
succeeds.

**What it does not prove:** that the shipped tables agree with the wiki evidence, that the manifest
hashes match the shipped bytes, or that the bundle is free of wiki prose. Only the licensed tests
against the real sidecar check those, so they remain required before release readiness. Some
deterministic checks that share a file with licensed ones (parts of `evidence`, `noVerbatim`,
`slayerTables`, `runtimeParity`, `validateSlayer`) are skipped in CI for now.
