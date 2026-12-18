# B7 — PvM Experience Profile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build a pure, offline, deterministic read-model that turns an account's per-boss kill counts plus the B6 boss-mechanics catalogue into a structured PvM *experience/exposure* profile — never a skill, enjoyment, or preference score.

**Architecture:** One shared ESM module `src/shared/profile/experience.js` (pure functions, no I/O, no engine/IPC/renderer imports, no `Date`). It reuses the existing `killCount(entry, account)` for KC and imports `boss-mechanics.json` (its first consumer). Output is **four separate sub-models** — observed experience, core-mechanic exposure, encounter context, player motivation — with **no overall score**. Engine method, IPC, preload, and UI are explicitly out of scope (deferred to B9/B10).

**Branch:** `work/live-gear` (base `894fc3a`). **Spec:** the approved B7 design message (2026-12-18), summarised below.

## Global Constraints

- **KC is three-valued**: `known` (kc>0), `zero` (confirmed kc===0), `unknown` (kc===null). "Absent-from-source" is **not** honestly distinguishable from "never-synced" (Hiscores drops unranked rows), so there is no fourth state. A missing value must **never** become zero.
- **KC weight** = `Math.log1p(kc)` for kc>0, else 0. No tunable base or knee parameter. The log base is irrelevant to relative shares — do not expose one. This weight is an exposure contribution, **never** a preference/mastery score.
- **No `now` / no `Date`** anywhere in the module. The model has no recency data; determinism is tested directly without a time parameter.
- **Four separate sub-models, no overall score.** Player motivation must never enter core mechanics; encounter context must never mix into core mechanics. Do **not** reuse `featuresOf()` / `sharedWeight()` (they flatten all tiers into one weighted bag).
- **`length`** is secondary (encounter context), never in core mechanics. **`skilling`** is not a catalogue field and is never read.
- **Positive-presence + known-absence**: `true`/a real enum value/a non-empty array contributes to `knownWeight`; `false` also counts as a **known** claim in `knownWeight` for descriptive exposure, but **never** becomes a negative preference or a negative similarity token. `null`/absent metadata affects **no** exposure value and is tracked only as a coverage gap. `prayerStyles: []` is **known absence** of prayer styles (counts as known data via a `none`/`knownEmptyWeight` bucket), distinct from `null`, and emits no similarity token.
- **Mechanics ≠ behaviour**: `slayerTask`, `wilderness`, `social`, `prayerStyles` describe the **boss**, not how the player performed the kill. No output may assert player skill, enjoyment, or preference from KC. Allowed register: "experience with bosses involving…".
- **Evidence/confidence is a separate descriptor**, never multiplied into exposure. Derived fields (`prayerStyles`, `rewardGp`, `wilderness`, `slayerTask`): `reviewedShare` is **null / not-applicable** (they need no human authoring). Estimated fields: `reviewedShare` computed per field from the row's actual `reviewed` list. Unreviewed estimates may be used as exposure data but carry lower evidence status than reviewed estimates.
- **Preserve**: Playstyle Advisor output (`buildRecommendations` → `engines.playstyle`) and Focus V1 must stay byte-identical. B7 stores **no** new state (no `manual.*` changes), wires no engine/IPC/UI, and never mutates the read-only account object.
- **Import fence** (`test/shell.test.js`): `src/shared` imports only `src/shared`; never `electron`/main/renderer.

## Review Focus

- A `null` KC silently becoming `0` (or entering a weight) — unknown must stay out of every numerator/denominator.
- `false` or absent metadata leaking a negative signal into exposure.
- `prayerStyles: []` being conflated with `null` (it is known absence).
- Non-determinism (any `Date`/ordering instability) — output must be deep-equal across calls.
- Account mutation — the account object is shared and read-only.

---

## Data model (output shape)

```
ExperienceProfile = {
  accountId,
  observed:        ObservedExperience,   // B7.1
  coreMechanics:   { prayerSwitching, specialAttacks, gearSwitching, prayerStyles,
                     complexity, movement, positioning, style },   // B7.2
  encounterContext:{ social, wilderness, slayerTask, length },     // B7.3
  motivation:      { gp, uniques, pet, progression, note },        // B7.3
  evidence:        { kc, registers, caveats },                     // B7.4
}

ObservedExperience = {
  killed: [{ key, name, kc, weight }],      // kc>0 only, sorted kc desc then name asc
  mostExperienced: [{ key, name, kc }],     // top 5 by kc
  breadth: { killed, knownZero, unknown, catalogueTotal, coverage },  // coverage = (killed+knownZero)/catalogueTotal
  totalWeight,                              // Σ weight over killed
}

BoolExposure  = { exposure:0..1|null, positiveWeight, knownWeight, unknownWeight, confidence }
LevelExposure = { byLevel:{low,medium,high}, knownWeight, unknownWeight, confidence }
confidence    = { register:'derived'|'estimated', coverage:0..1, reviewedShare:0..1|null, level:'low'|'medium'|'high' }
```

## Module boundary

`src/shared/profile/experience.js`, pure, importing only `killCount` from `../bosses/readiness.js` and (from B7.2) `../data/boss-mechanics.json` + `../playstyle/model.js` enums. Exports grow per batch.

---

## Task B7.1 — KC foundation + observed experience model

**Files:**
- Create: `src/shared/profile/experience.js`
- Test: `test/shared/profile/experience.test.js`

**Produces (consumed by B7.2–B7.5):**
- `weightOf(kc:number|null) → number` — `Math.log1p(kc)` for kc>0, else 0.
- `kcStateOf(entry, account) → { kc:number|null, state:'known'|'zero'|'unknown' }` — thin wrapper over `killCount`.
- `buildObserved({ entries, account }) → ObservedExperience`.

- [ ] **Step 1: Write the failing tests** (`test/shared/profile/experience.test.js`): acceptance Vardorvis 58 / Yama 108 / Zulrah 274 (Zulrah share in (0.35, 0.45), below the raw 0.60; order zulrah→yama→vardorvis); `weightOf` uses log1p, zero/null/negative → 0; high-KC non-domination (10000 vs 50×3 → top share < 0.5); unknown vs zero kept distinct (`breadth` counts + `kcStateOf`); breadth + coverage (broad vs concentrated); determinism (two calls deep-equal, no time param); `mostExperienced` capped at 5 and carries `{key,name,kc}` only; never mutates a frozen account; empty entries → zeroed breadth.
- [ ] **Step 2: Run the tests, verify they fail** (`npx vitest run test/shared/profile/experience.test.js`).
- [ ] **Step 3: Implement the three functions** in `src/shared/profile/experience.js`. Reuse `killCount` (DRY). `killed` sorted by `kc` desc then `name` localeCompare asc. `coverage = catalogueTotal>0 ? (killed+knownZero)/catalogueTotal : 0`. `unknown` excluded from coverage. No `Date`.
- [ ] **Step 4: Run the tests, verify they pass.**
- [ ] **Step 5: Full Vitest suite** — confirm Advisor (`recommend`/`explain`) and Focus tests unchanged.
- [ ] **Step 6: Commit** `feat(profile): B7.1 observed PvM experience (KC state + log1p weight)`.

## Task B7.2 — Core mechanic exposure (deferred)

Per-axis, over killed bosses, positive-presence + coverage-gated. Booleans → `BoolExposure`. Enums (`complexity`/`movement`/`positioning`/`style`) → KC-weighted distribution. `prayerStyles` (derived array) → per-style share with a **known-empty (`none`)** bucket for `[]`. `style` surfaced low-confidence (6/71), never inferred from absence. No reward, no length, no skilling here.

## Task B7.3 — Encounter context + motivation (deferred)

`encounterContext`: `social` (distribution), `wilderness`/`slayerTask` (BoolExposure), `length` (distribution, flagged secondary). `motivation`: `gp`/`uniques`/`pet`/`progression` exposure, labelled metadata, never skill. Structural separation from core mechanics.

## Task B7.4 — Evidence + confidence (deferred)

`confidenceOf` from register (derived → `reviewedShare: null`; estimated → per-field from `reviewed`), coverage, and KC-knownness; a separate descriptor, never folded into exposure. `evidence.caveats` in plain language. Surface that only 7 field-instances are reviewed today.

## Task B7.5 — Assembly + guards (deferred)

`buildExperienceProfile({ entries, account }) → ExperienceProfile` (no `now`). Determinism, per-account isolation, Advisor-unchanged regression, whole-module review.

---

## Regression risks

- `boss-mechanics.json` becomes wired (first consumer) in B7.2 — the existing drift guard protects its shape.
- Import fence must hold (shared-only).
- Account is read-only — never mutate.
- Advisor/Focus untouched by scope; the full suite + a B7.5 regression test pin it.

## Dependencies

B7.1 is a prerequisite for B7.2–B7.4 (they consume `killed`/`weight`). B7.2/B7.3/B7.4 are mutually independent. B7.5 integrates. Each batch is one focused commit, independently reviewed; **stop after each for review**.
