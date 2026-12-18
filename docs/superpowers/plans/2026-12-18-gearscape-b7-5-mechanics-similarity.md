# B7.5 — Mechanics Similarity Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A pure, deterministic engine that answers "given the bosses a player has substantial experience with, which *other* bosses have combat **mechanics** that may feel familiar — and *why*?" Boss-to-boss similarity is computed from mechanics only, never penalises unknown data, is weakened by thin evidence, and explains every match.

**Architecture:** New pure module `src/shared/profile/similarity.js`. It reads `boss-mechanics.json` and reuses `buildObserved` (B7.1) for the player's log1p-weighted killed list. It does **not** reuse `featuresOf()`/`sharedWeight()` (those co-mingle mechanic + category tiers into one flat, unnormalised bag with no graded levels and no unknown handling — exactly what the mission forbids). No engine/IPC/preload/UI wiring.

**Spec:** the overnight mission's "Phase 2 – B7.5 Mechanics Similarity Engine" brief (2026-12-18). This revision incorporates the adversarial design review (fixes C1, I1–I4, M1–M5 below).

## Scope note / re-scoping

The original B7 plan reserved "B7.5" for top-level profile assembly and "B8" for the similarity engine. The mission re-scopes **B7.5 = the mechanics similarity engine**. This plan follows the mission. Top-level `buildExperienceProfile` assembly is **not** built here (not required by the mission; the engine consumes `buildObserved` + the catalogue directly).

## Catalogue facts (verified, 71 rows)

- Feel axes `complexity`, `movement`, `positioning`, `specialAttacks`, `gearSwitching`: authored on the **same 48 rows, all-or-nothing** (48 have all five, 23 have none, 0 partial).
- `prayerSwitching`: 70/71 (only `the-royal-titans` missing).
- `prayerStyles`: 71/71 known arrays, **6 empty** (`kraken`, `lunar-chests`, `tempoross`, `thermonuclear-smoke-devil`, `wintertodt`, `zalcano`).
- `style`: 6/71 (excluded).
- Acceptance bosses: `zulrah`, `vardorvis` are full-feel; **`yama` is a no-feel boss** (only `prayerSwitching` + `prayerStyles`).

## Global Constraints

- **Mechanics only**, grouped into **5 effective dimensions**, each weight 1:
  1. `difficulty` — the collapsed level cluster `{complexity, movement, positioning}` (co-authored and co-varying; collapsed so the execution-difficulty profile does not get triple weight — fixes review I4).
  2. `prayerSwitching` (boolean).
  3. `prayerStyles` (array of melee/missiles/magic).
  4. `specialAttacks` (boolean).
  5. `gearSwitching` (boolean).
  **Excluded**: `style` (the mission forbids similarity on "combat style"; also 6/71 sparse), `social`/`length` (encounter context), `wilderness` (location), `slayerTask`, `rewardGp`/`rewardExtra` (motivation).
- **Unknown is never a mismatch.** An axis (or the whole difficulty group) unknown for either boss is skipped entirely — it neither raises nor lowers similarity and does not enter the denominator.
- **Shared absence is never similarity.** Both `false`, or both `prayerStyles: []`, contribute nothing — not a match, not a penalty (the B6/B7 positive-presence keystone).
- **Weak evidence weakens conclusions, and gates ranking.** Every pair carries `comparableAxes`, `matchedAxes`, and a qualitative `strength`; a candidate too thin to defend is never ranked as "familiar" — it goes to an insufficient-data bucket.
- **Explain every match.** Each pair carries `reasons`: the dimensions that positively matched and their shared value.
- **KC is experience, not preference.** Familiarity is weighted by log1p KC (observed experience) and must never imply the player likes / prefers / is good at anything.
- Keep experience / mechanics / encounter context / motivation separate. No overall "score" mixing tiers. No reuse of `featuresOf`/`sharedWeight`.
- Pure: no Date/now, no I/O, no engine/IPC/renderer; `src/shared` imports only `src/shared` (+ shared JSON). No account/entries mutation. Do not change B6 data or B7.1–B7.4. No external/cloud/LLM. No Wiki prose.

## Review Focus

- **Thin match must never outrank a broad one (C1).** A candidate matching one experienced boss on a single dimension (e.g. prayerStyles Jaccard 1) yields similarity 1.0; it must NOT be ranked above a candidate matching across four dimensions at 0.9. Ranking is gated and ordered by strength band first.
- **Self-similarity is 1 only with a presence axis (I1).** A boss whose every known value is an absence (`wintertodt`: prayerSwitching=false, prayerStyles=[]) has self-similarity **null**, not 1. `kraken` (levels low/low/low are positive claims) self-sims to 1.
- **A no-positive-match candidate is insufficient, not "familiar" at 0.0 (I2).** A skilling-only account vs a combat candidate is *comparable* (prayerSwitching one-true, prayerStyles [] vs non-empty) giving similarity 0.0 with `matchedAxes` 0 → routed to insufficient-data, never surfaced as a 0.0-familiar ranking.
- **Null is skipped from both sides of the familiarity mean (M4)**, never treated as 0.
- **The difficulty cluster cannot dominate a shared standalone mechanic (I4)** — it is one dimension of five.

## Similarity metric (the defensible core)

For bosses A, B, accumulate `match` and `total` over the five dimensions, only where the dimension is **comparable** (known for BOTH), with per-dimension weight `w = 1`:

- **`difficulty`** (collapsed levels): comparable iff `complexity`, `movement`, `positioning` are **all known for both** (else skip the whole group — unknown is not a mismatch). Map low/medium/high → 0/1/2. Per level `agree = 1 − |a−b|/2`; group agreement = mean of the three. `match += w·groupAgreement`, `total += w`. (A level is a positive claim, so low↔low is a real match, not shared absence.)
- **Boolean** (`prayerSwitching`, `specialAttacks`, `gearSwitching`): both known →
  - both `true` → `match += w`, `total += w`.
  - exactly one `true` → `total += w` (known difference).
  - both `false` → skip (shared absence, neutral).
  - either unknown → skip.
- **`prayerStyles`** (tokens melee/missiles/magic): both known arrays and union non-empty → Jaccard `|A∩B|/|A∪B|`; `match += w·jaccard`, `total += w`. Both `[]` (empty union) → skip. Either not a known array → skip.

`similarity = total > 0 ? match / total : null`. In `[0,1]`, symmetric, `null` when nothing comparable. `comparableAxes` = number of dimensions that entered `total`. `matchedAxes` = number with `match > 0`. `maxAxes = 5`.

**Why these weights:** uniform weight 1 across the five *dimensions* (not the seven raw fields), after collapsing the correlated difficulty triad. Prayer deliberately spans two dimensions (`prayerSwitching` = whether you flick, `prayerStyles` = what you pray) because they are distinct mechanics; the difficulty triad is collapsed because its three fields co-vary and are co-authored. No finer weighting is claimed (that would be false precision).

## Pairwise evidence / strength

Per pair: `comparableAxes`, `matchedAxes`, `maxAxes` (5), and qualitative `strength` from `comparableAxes`:
- `none` — 0 (similarity null).
- `low` — 1–2.
- `medium` — 3.
- `high` — 4–5.

Two no-feel bosses can compare on at most `prayerSwitching` + `prayerStyles` → `strength` never exceeds `low`. This floor is surfaced, never hidden.

## Explanation

Per pair, `reasons` lists the positively-matched dimensions, each `{ dimension, shared }`:
- boolean → `{dimension:'prayerSwitching', shared:true}` (only when both true).
- prayerStyles → `{dimension:'prayerStyles', shared:[...intersection]}` (only when the intersection is non-empty).
- difficulty → listed only when `groupAgreement ≥ 0.5` (M1), as `{dimension:'difficulty', agreement, levels:{complexity:[a,b], movement:[a,b], positioning:[a,b]}}`.

Optionally `differences` lists known one-true / disjoint / level-mismatch dimensions, for honesty. `reasons` is the "why these feel familiar".

## Experience-weighted familiarity

`familiarBosses({ entries, account, limit = 10 })`:
1. `killed = buildObserved({entries, account}).killed` → `[{key, weight}]` (log1p KC weights, B7.1).
2. Candidates = catalogue bosses the player has **not** killed (the "other bosses").
3. For each candidate c compute `pair_e = bossSimilarity(cRow, eRow)` for each experienced boss e. Keep the `defined` pairs (similarity not null).
4. **Eligibility gate (C1/I2):** c is rankable iff at least one defined pair has `comparableAxes ≥ 2` **and** `matchedAxes ≥ 1`. Otherwise c goes to `insufficient` (not ranked, returned separately), even if a 0.0 similarity is defined.
5. `familiarity = Σ_e weight_e·similarity(c,e) / Σ_e weight_e` over **defined** pairs only (null skipped from numerator AND denominator — M4). `null` if no defined pair.
6. `strength` (familiarity-level), from the **best contributing pair** (max `weight_e·similarity` among defined, matched pairs):
   - `high` — best pair `comparableAxes ≥ 4` and `matchedAxes ≥ 2`.
   - `medium` — best pair `comparableAxes ≥ 3`.
   - `low` — eligible but thinner.
7. `basis`: the contributing experienced bosses sorted by `weight_e·similarity` desc, each with its `reasons` (names the KC-heavy driver, e.g. "shares prayer-switching + high movement with Zulrah").
8. **Ranking:** eligible candidates sorted by `(strengthRank desc, round(familiarity, 1e-9) desc, key asc)` (M5 — round before the float tie-break). Respect `limit`. Return `{ familiar: [...], insufficient: [...] }` so thin candidates are visible but never presented as confident matches.

Output is boss metadata + observed-experience weighting only — it states mechanical familiarity, never preference.

---

## Task B7.5 — the engine

**Files:** Create `src/shared/profile/similarity.js`; Test `test/shared/profile/similarity.test.js`.

- [ ] **Step 1: Write failing tests.**
  - bossSimilarity: both-true match; one-true known difference (in `total`, not `match`); both-false neutral (adding a both-false boolean leaves similarity unchanged); **unknown skipped** (adding an unknown axis to one boss leaves similarity unchanged); difficulty group graded — high/high/high vs high/high/high = 1, high/low = per-level 0, **high/medium = 0.5 midpoint (M3)**, group comparable only when all three levels known both sides; prayerStyles Jaccard incl. `[]` vs `[]` neutral (skip) and `[]` vs non-empty as a known difference (total+1, match 0); symmetry `sim(A,B)===sim(B,A)`; **self-sim = 1 for a presence boss (kraken), null for an absence-only boss (wintertodt) (I1)**; null when nothing comparable; `comparableAxes`/`matchedAxes`/`maxAxes` correct; strength bands none/low/medium/high; **bounded property: 0 ≤ match ≤ total over fixture + catalogue pairs (M2)**; reasons list the shared dimensions (difficulty only when agreement ≥ 0.5); excluded fields (style/social/wilderness/slayerTask/length/reward) never affect similarity; **difficulty cluster cannot outweigh a shared standalone mechanic (I4)**.
  - familiarBosses: Zulrah/Vardorvis/Yama-experienced account ranks mechanically-similar unkilled bosses above dissimilar ones; log1p-weighted (KC-heavy experience pulls its neighbours up); candidates already killed excluded; **thin single-axis 1.0 match ranked below a broad 0.9 match via strength band (C1)**; **a candidate with matchedAxes 0 everywhere → `insufficient`, not ranked (I2)**; **null skipped from both sums — mixed case where c is comparable to some experienced bosses and null to others; familiarity is the weighted mean over only the comparable ones (M4)**; basis explains with the KC-heavy driver; determinism + per-account isolation; skilling-only account → `insufficient` dominated, honest.
- [ ] **Step 2: Run tests, verify they fail.**
- [ ] **Step 3: Implement** `similarity.js`: dimension specs + `DIFFICULTY_LEVELS` map, `bossSimilarity(rowA, rowB)`, `familiarBosses({entries, account, limit})`, reusing `buildObserved` and importing `boss-mechanics.json`. No `style`/category/reward fields. No `featuresOf`/`sharedWeight`.
- [ ] **Step 4: Run tests, verify pass.**
- [ ] **Step 5: Full Vitest suite** — confirm B7.1–B7.4, Advisor, Focus unchanged.
- [ ] **Step 6: Commit** `feat(profile): B7.5 mechanics similarity engine`.

## Assumptions (conservative, documented)

- `prayerStyles` (overhead protection styles) is a **mechanic** (what you must pray against) and is included; `style` (the boss's combat-style classification) is **excluded** as the mission's "combat style".
- The difficulty triad is collapsed into one dimension (co-authored, co-varying); prayer is intentionally two dimensions (two distinct mechanics). Uniform weight 1 per dimension; no finer weighting claimed.
- Level agreement is linear over low/medium/high (0/1/2); a one-step gap is a half-match.
- Candidates exclude bosses the player already killed ("other bosses").
- Eligibility and ranking are governed by evidence (comparable + matched axes), so a thin match is never presented as a confident one.
- The engine is unwired (no engine/IPC/UI) per the mission.

## Edge cases / data-quality risks

- 23 no-feel bosses expose only `prayerSwitching` + `prayerStyles` → at most 2 comparable dimensions → `strength` capped at `low`. Honest, surfaced via strength and the eligibility gate.
- Absence-only bosses (skilling: prayerSwitching=false, prayerStyles=[]) → self-similarity null; vs a combat candidate → similarity 0.0 defined but `matchedAxes` 0 → `insufficient`, not a fabricated ranking.
- Feel/difficulty values are authored **estimates** (register `estimated`, almost none reviewed). Every similarity rests on estimated data; this is the evidence reality, reported via the pair's low/medium strength — not hidden behind a number.
- `null` similarity must be excluded from the familiarity weighted mean (not treated as 0).

## Stop / escalate conditions

If the catalogue cannot support a defensible metric, stop and document rather than ship false precision. The design review cleared the revised metric; proceed to implement.
