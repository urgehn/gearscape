# B7.6 — Top-Level Experience Profile Assembly Implementation Plan

> **For agentic workers:** this plan is executed controller-in-session with an independent adversarial review before commit (the established B7 cadence), not via a subagent-per-task loop.

**Goal:** Add one pure, deterministic `buildExperienceProfile({ entries, account })` that composes the existing B7.1–B7.4 sub-models into one coherent profile object, without duplicating or changing any underlying calculation, and without a combined score.

**Architecture:** A thin assembler appended to `src/shared/profile/experience.js` (the module that already owns all five pieces, so no new cross-module import and no coupling to B7.5 similarity). It calls the existing exported builders and nests their outputs; the only new wiring is attaching `observedEvidenceOf` (the one B7.4 descriptor not yet surfaced anywhere). No new scoring, aggregation, or caveat-prose logic.

**Branch:** `work/live-gear` (HEAD `3b1ee9a`). **Spec:** the B7.6 work order (2026-12-18) + the original B7 plan's de-scoped "Task B7.5 — Assembly + guards".

## Global Constraints (verbatim from the work order)

- Preserve all B7.1–B7.5 behaviour. Do not change existing exposure values or weighting.
- Do not modify the B6 catalogue. Do not add human-reviewed sign-offs.
- Do not introduce a global or combined player score. Do not infer enjoyment from KC.
- Keep observed, derived, estimated and unknown information distinct.
- Preserve per-account isolation and deterministic output.
- Do not add I/O, Electron, IPC, UI or external API dependencies. Avoid unnecessary abstraction or refactoring.
- B7.5 similarity remains a separate operation that can consume the assembled profile or its relevant components; the assembler must not import or call it.
- Do not collapse confidence, coverage, similarity strength or KC familiarity into one number.
- The assembled profile must let future consumers reach each dimension and its evidence independently.

## Design decisions (conservative, documented)

1. **Home:** `buildExperienceProfile` lives in `experience.js`, exported alongside the builders it composes. It imports nothing new. It does **not** import `similarity.js` — B7.5 stays a separate operation.
2. **Composition over re-derivation:** the assembler calls the *existing* `buildObserved` / `buildCoreMechanics` / `buildEncounterContext` / `buildMotivation` unchanged. It does not re-list axes or recompute exposures by hand (that would duplicate each sub-builder's logic and risk drift). This is the DRY choice.
3. **Accepted recomputation:** each sub-builder calls `buildObserved` internally, so the assembler triggers `buildObserved` ~4× for one call. The result is pure and deterministic, so every recomputation is identical; the cost is negligible for the 71-row catalogue. Eliminating it would mean adding an injected-`observed` parameter to B7.2–B7.4 — a refactor the work order tells us to avoid and a change to three existing contracts. We accept the recomputation and compute `observed` **once** at the top only for the pieces that have no builder of their own (the `observed` block and `observedEvidenceOf`).
4. **Evidence surface:** per-axis evidence already lives on every exposure as its own `confidence` descriptor (reachable at e.g. `profile.coreMechanics.prayerSwitching.confidence`). The assembler adds a top-level `evidence.observed = observedEvidenceOf(observed)` — the observed-KC descriptor, which has no per-axis home — plus a plain-language `note`. No per-axis confidence is copied up (no duplication, no drift), and nothing is aggregated.
5. **Include `accountId`:** the account object DOES carry a stable `id` (`src/shared/account.js` `emptyAccount`), and sibling shared read-models surface it as `accountId: account?.id ?? null` (combatView.js:156, diariesView.js:110, questsView.js:138, travel.js:501). The original B7 sketch listed `accountId`. So the profile carries `accountId: account?.id ?? null` — the house pattern; test-helper accounts (which omit `id`) resolve to `null`. It is used for keying/captioning/caching the profile, never sent anywhere; this module adds no I/O. (Review I2 corrected an earlier premise that the account had no id.)
6. **Determinism / isolation / no-mutation** are inherited from the pure functions being composed; they are pinned by tests, not by new code.
7. **No `byKey` injection:** the assembler and the sub-builders are hardwired to the real `MECHANICS_BY_KEY`; only `familiarBosses` (B7.5) takes a `byKey`. B7.6 adds NO `byKey`/catalogue-injection parameter to any of them — that would refactor three existing contracts the work order forbids. Partially-known-data tests use real catalogue rows that mix known/unknown axes.

## Output shape

```
ExperienceProfile = {
  accountId:        string|null,             // account?.id ?? null (house pattern; helper accounts → null)
  observed:         ObservedExperience,      // B7.1  — buildObserved result (killed, mostExperienced, breadth, totalWeight)
  coreMechanics:    { prayerSwitching, specialAttacks, gearSwitching,
                      complexity, movement, positioning, prayerStyles, style },  // B7.2 (each carries .confidence)
  encounterContext: { social, wilderness, slayerTask, length },                 // B7.3 (each carries .confidence)
  motivation:       { gp, rewardExtra, note },                                  // B7.3 (each carries .confidence)
  evidence: {                                                                    // B7.4
    observed: ObservedEvidence,   // observedEvidenceOf(observed): register 'observed', reviewedShare null, kcCoverage, confidence
    note: string,                 // states that per-axis evidence lives on each dimension's own .confidence; nothing is aggregated
  },
}
```

Key order is fixed by literal construction, so output is byte-stable across calls. `evidence` is intentionally asymmetric: the observed-KC descriptor is centralized here (it has no per-axis home), while per-dimension evidence stays on each axis as its own `.confidence` — centralizing those would duplicate or aggregate, which the work order forbids. The `note` says exactly where per-axis evidence lives.

---

## Task B7.6 — the assembler

**Files:**
- Modify: `src/shared/profile/experience.js` (append one exported function; no change to existing functions).
- Test: `test/shared/profile/experience.test.js` (append a `buildExperienceProfile` describe block; import the new export).

**Interfaces:**
- Consumes (all already exported, unchanged): `buildObserved`, `buildCoreMechanics`, `buildEncounterContext`, `buildMotivation`, `observedEvidenceOf`.
- Produces: `buildExperienceProfile({ entries = [], account } = {}) → ExperienceProfile` (shape above).

- [ ] **Step 1: Write the failing tests** in `test/shared/profile/experience.test.js`, in a new `describe('buildExperienceProfile', ...)`:
  - **assembles every dimension unchanged:** for a small real-catalogue account (e.g. entries for `vardorvis`/`yama`/`zulrah` + a few unkilled, account `{Vardorvis:58, Yama:108, Zulrah:274}`), each of `profile.observed` / `coreMechanics` / `encounterContext` / `motivation` `toEqual` the corresponding standalone `buildObserved`/`buildCoreMechanics`/`buildEncounterContext`/`buildMotivation` call on the same inputs, and `profile.accountId` equals `account?.id ?? null`. (M1: this is a *transform-guard* — same builder on both sides — not a preservation proof; the real B7.1–B7.4 preservation guarantee is that this task is append-only (no edits to existing functions) and the existing hard-coded-expectation suite stays green at Step 5. Comment this in the test so no one over-trusts it.)
  - **evidence exposed correctly:** `profile.evidence.observed` `toEqual` `observedEvidenceOf(buildObserved({entries, account}))`; it has `register: 'observed'`, `reviewedShare: null`; and a sampled per-axis confidence is reachable, e.g. `profile.coreMechanics.prayerSwitching.confidence.register` is a string and `profile.coreMechanics.style.confidence` exists.
  - **empty account / missing data:** `buildExperienceProfile({ entries: [...], account: account({}) })` does not throw; `observed.breadth.killed === 0`; `evidence.observed.evidenceStatus === 'insufficient'`. Also `buildExperienceProfile()` (no args) does not throw and yields an empty-ish profile.
  - **partially-known catalogue data:** using REAL catalogue keys whose rows mix known/unknown axes (no `byKey` injection exists and none is added — M2), assert an unknown axis surfaces as `confidence: 'none'`/`'insufficient'` or share 0, never as a mismatch or invented value, while a known axis on the same profile behaves per B7.2/B7.4. (`style`, authored on 6/71, is a natural unknown-for-most axis; `prayerSwitching` is near-universally known.)
  - **determinism:** two calls with the same inputs are `toEqual` (deep-equal), no time parameter.
  - **per-account isolation:** two different accounts give different `observed.breadth.killed`, and building account B after account A leaves account A's profile unchanged (recompute A, deep-equal).
  - **no mutation of inputs:** deep-freeze BOTH the account (including `account.sections.*.value`) and the entries array + entry objects (M3 — so any nested write throws at the call site), snapshot both with `structuredClone` first, call `buildExperienceProfile`, and assert it returns normally and the inputs deep-equal their snapshots.
  - **no combined score (I1, corrected):** assert no TOP-LEVEL key matches `/score|overall|rating/i` (drop the `total$` alternative — it would false-match the legitimate `catalogueTotal` nested under both `observed.breadth` and `evidence.observed`). Separately assert `Object.keys(profile.evidence)` deep-equals `['observed', 'note']` and that `profile.evidence` carries no aggregate numeric verdict (its only object value is `observed`, its only string is `note`). This pins exactly what the assembler controls without a false positive.
  - **similarity stays separate:** importing and calling `familiarBosses({entries, account})` on the same inputs still works and the assembler neither needs nor returns it (sanity: `profile` has no `familiar`/`similarity` key).

- [ ] **Step 2: Run the new tests, verify they fail** (`npx vitest run test/shared/profile/experience.test.js`) — fail with `buildExperienceProfile is not a function`.

- [ ] **Step 3: Implement `buildExperienceProfile`** in `src/shared/profile/experience.js`:
  - Compute `observed = buildObserved({ entries, account })` once.
  - Return the literal `{ accountId: account?.id ?? null, observed, coreMechanics: buildCoreMechanics({entries, account}), encounterContext: buildEncounterContext({entries, account}), motivation: buildMotivation({entries, account}), evidence: { observed: observedEvidenceOf(observed), note: 'per-dimension evidence lives on each axis as its own `confidence` descriptor (e.g. coreMechanics.<axis>.confidence); this block holds only the observed-KC evidence, which has no per-axis home. Nothing is aggregated into a single score.' } }`.
  - No `Date`, no new imports, no mutation, no aggregation. A short doc comment records decisions 2–5 and 7 (append-only composition; accepted recomputation; no `byKey`; evidence asymmetry).

- [ ] **Step 4: Run the new tests, verify they pass.**

- [ ] **Step 5: Full Vitest suite** (`npx vitest run`) — all green, B7.1–B7.5 + Advisor + Focus unchanged; import-fence/arch test (`test/shell.test.js`) green.

- [ ] **Step 6: Independent adversarial review** of the diff (fresh Opus reviewer, read-only, recomputes the invariants). Resolve all Critical/Important before commit.

- [ ] **Step 7: Commit** `feat(profile): B7.6 top-level experience profile assembly` (one commit, no push/merge).

## Review Focus

- Assembly silently altering a dimension's value (e.g. shallow-merging a `note`, reordering, dropping a field) — the deep-equal-per-dimension tests pin this.
- `observedEvidenceOf` fed a different `observed` than the one in `profile.observed` (they must be the same object/value).
- A hidden combined score or aggregated confidence sneaking in — guarded by the no-score test.
- Mutation of the shared account/entries — guarded by the frozen-input test.
- Accidental coupling to `similarity.js` (import or call) — guarded by the separation test and the existing shared-only import fence.
- `buildExperienceProfile()` with no/empty args throwing instead of yielding an empty profile.
