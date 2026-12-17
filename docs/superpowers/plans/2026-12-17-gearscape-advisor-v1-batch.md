# Playstyle Advisor + Focus — V1 improvement batch (#1–#7) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) tracking. Execution mode per the user's working style: build the batches autonomously, fresh reviewer per task, whole-branch review at the end.

**Goal:** Close the gap between GearScape's honest readiness engine and its half-finished assistant surface by landing the seven V1 improvements from the 2026-12-17 product review: show difficulty tier on Advisor cards, cap/paginate the long lanes, make cards actionable, make Discovery explain itself from real data, stop presenting pinnacle content as "almost there", give Focus a cold-start entry, and make the Playstyle Advisor visible and consistently named.

**Architecture:** Every change is a presentation/plumbing change on the existing spine. No new IPC channel is required for #1–#7. Navigation reuses the renderer-only `navigate(id, patch)` + `openBossPatch`; focus-setting reuses the existing `account.setFocus` channel; gap text reuses the Reason objects the readiness rows already carry plus `reasonSentence`; the tier badge reuses the Bosses view's own `badge badge-blue`. The recommendation core (`recommend.js`) and the explainer (`explain.js`) stay pure; the only new data they consume is already on the rows `engines.playstyle` feeds them. Readiness computation is never touched — only how the Advisor presents it.

**Tech Stack:** Vanilla JS ESM, Electron main/renderer split, the existing `html` tagged-template view system, Vitest (node env, 30s timeout). No new libraries, no network, no new `package.json` dependency.

**Spec:** the 2026-12-17 product-review report (`…/scratchpad/GearScape-produktgjennomgang-2026-12-17.md`) and the user's 2026-12-17 approval message scoping improvements #1–#7 into three batches with product rules. The Focus design (`docs/superpowers/specs/2026-12-15-gearscape-focus-design.md`) governs anything touching Focus. This plan argues from those.

## Global Constraints

- **Namespace stays `playstyle`** in code (storage `manual.playstyle`, engine `engines.playstyle`, IPC `gs:playstyle:*`, preload `gearscape.playstyle`, view id `playstyle`). The word "Advisor" in code denotes the existing Setup Advisor — do not reuse it as a code identifier. User-facing copy may say "Playstyle advisor".
- **Focus and Playstyle complement, never merge.** This batch does NOT unify Accept / Planned / Doing / Focus (review improvement #8 is explicitly out of scope). "Set as my focus" on an Advisor card is a distinct, separately-labelled action from "Yes, I'll do this" (accept/Planned) and "I'm on this" (doing). The four-decision model (accept / reject-with-reason / postpone / doing) is unchanged.
- **Do not change readiness requirements** (`readiness.js`, `requirements/*`, `setup/*`) without a documented reason. All lane/label/explanation changes are presentation only; the `state` of a boss (`ready`/`caution`/`unknown`/`locked`) is computed exactly as today.
- **Honesty of explanation.** Every explanation line is either a verified account fact (fact register, gold) or the player's own stored choice (you register, blue) or a neutral hedged note about the activity (guess register, purple). Nothing asserts the player's taste. The cold-start rule holds: when the player has told the app nothing (`isColdStart`), only fact-register lines appear — no `you`, no `guess`. New gap lines are account facts and so belong to the fact register (they may appear at cold start).
- **Content the account cannot realistically reach must be clearly marked as a long-term goal**, never implied to need only a few easy steps.
- **Local only / per-account.** No data leaves the process, no outbound calls, no new dependency. All Advisor/Focus data stays keyed by account id and survives restart and the rsn→hash merge.
- **Reuse over new complexity.** New card actions reuse `navigate` + `openBossPatch` + `account.setFocus`; no new navigation IPC. The tier badge and gap text reuse existing renderers/data.
- **Text files LF; small commits (one per improvement); full Vitest suite stays green.** Boss portraits in the running app keep their existing wiki-thumbnail behaviour — this plan adds no new network use.

## Review Focus

- **Expand/pagination state must reset on account switch and on `home()`** (like `state.rejecting` does today, playstyle.js:220-223), or a lane left expanded on account A shows expanded on account B. → Task 2 test.
- **A card action must never act on a boss not currently on screen** — reuse the `keysOnScreen(v).has(key)` guard every existing Advisor action uses (playstyle.js:70-74, 247). "Set as focus"/"Open setup" get the same guard. → Task 3 test.
- **`account.setFocus` can reject** (non-active account, or `focusTargetKnown` false) and returns null; the card action must tolerate a null return and simply reload (no throw, no false "focus set"). → Task 3 test.
- **Changing `explain.js` output must keep the two hard rules the existing tests pin**: no line asserts the player's taste; at cold start only facts appear. The new locked/unknown/caution gap lines are facts, so they are allowed at cold start — but the existing cold-start assertions that an `unknown` card is empty will change and must be updated to assert the new fact lines, not deleted. → Task 4/5 tests.
- **Empty/sparse account (cold start) never throws** and makes no personalization claim; the Advisor still renders. The automatic smoke sweep opens the view for the empty and seeded profiles. → Task 4/5 + smoke.
- **If `manual.focus` is excluded from `accountDataKey` (optional Task T1), the focus plan must still refresh on a focus change.** `buildFocusPlan` is built inside `buildProgress` (engines.js:1703) under `progressKey`, which derives from `accountDataKey` (engines.js:292). Excluding focus from `accountDataKey` WITHOUT adding it to `progressKey` would leave `view.focus`, `focus()` and the dashboard summary stale after `setFocus`. → Task T1 test (focus change busts progress/focus output but NOT bosses/setup/upgrades caches).

---

## Verified architecture findings (from the four read-only investigations, 2026-12-17)

These ground the tasks; file:line are current as of `work/live-gear` @ `abe8a48`.

**Tier (improvement #1, #5).**
- Tier value space: `LADDER_TIERS = Object.freeze(['Easy','Medium','Hard','Elite','Master','Grandmaster'])` (`src/shared/bosses/ladder.js:14`), easiest→hardest by array index. A boss with no ladder tier is `null` and sorts last.
- The Advisor recommendation object ALREADY carries `tier` (`recommend.js:113` copies `row.tier ?? null`); the view just never renders it.
- The Bosses view already renders tier as `tierBadge(row.tier)` → `<span class="badge badge-blue">${tier}</span>` (`bosses.js:183`, used in `bossTags` at `:290`). Class `badge badge-blue` is reusable.

**Readiness-row gap data (improvement #4, #5).**
- `engines.playstyle` feeds `view.rows` (the Bosses view's rows) into `buildRecommendations` (`engines.js:2000`). Those rows carry Reason objects for every gap: `blockers` (locked), `cautions` (caution), `unknowns` (unknown), each a `[Reason]`, plus `stateReason` = the first of them (`readiness.js:238/241/243`).
- A Reason is `{ code, params, provenance, severity, sourceUrl? }` (`setup/reasons.js:1747`). `reasonSentence(reason, { now })` (`setup/reasons.js:1769`) renders it to plain text, applying freshness/age. Both are pure shared modules, importable by `explain.js`.
- `recommend.js` does not currently copy `blockers`/`cautions`/`unknowns` into the rec; `explain.js` `factLines` emits only generic copy for locked and nothing for unknown.

**Navigation / setup / focus plumbing (improvement #3, #6).**
- Navigation is renderer-only: `ctx.navigate(id, patch)` (`renderer/index.js:205`), where `patch` is merged into the target view's state before load. The action `ctx` exposes `{ api, state, data, navigate, reload, patch, focus, seen }` (`renderer/index.js:259`).
- Open a boss's setup: `ctx.navigate('bosses', openBossPatch(accountId, bossKey))` (`openBossPatch` at `bosses.js:124`; the pattern is already used by `next.js:595` `focus-boss`, `upgrades.js:405`, `quests.js:320`, `dashboard.js:337`).
- Set a focus target: `ctx.api.account.setFocus({ kind: 'boss', key }, accountId)` then `ctx.reload()` (exactly as `bosses.js:880` `set-focus`). Bridge: `preload.js:42` → IPC `gs:account:setFocus` (`ipc.js:348`) → validated by `engines.focusTargetKnown` → `accountStore.setFocus`. Returns `manual.focus` (or null if rejected).
- The current focus target is read from `account.manual.focus.target` (used at `bosses.js:721`, `quests.js:255`). The Advisor view does not load it today; Task 3 adds an `account.get()` to `load`.

**Focus surface + Dashboard + naming (improvement #6, #7).**
- Focus empty state renders NOTHING: `dashboard.js:115` (`if (focus == null) return ''`) and `next.js:322`. The only way to set a focus is "Set as my focus" on a boss/quest/diary/unlock detail page (`goalPanel.js:244-255`). There is no cold-start CTA anywhere.
- The Dashboard renders, in order: news, hero, status, slayer-task strip, focus strip, "Jump to" quick cards (`QUICK` = Bosses / What's next / Quests / Upgrades, `dashboard.js:223`), Favorites, then a two-column Next-steps / Ready-bosses. The Playstyle Advisor appears nowhere on the Dashboard.
- The Dashboard focus strip (`dashboard.js:120`) has no heading label; its two buttons ("Open plan", "Change") both fire `show-next` → `navigate('next', …)` (`dashboard.js:368`), i.e. "Change" opens the Next-steps list, not a focus picker.
- Nav label for the Advisor is "Playstyle" (`playstyle.js:207`), in the "Combat" group. Naming drift: "Playstyle" (nav/title) vs "playstyle advisor" (intro copy, `playstyle.js:31`); "What's next" (`dashboard.js:225/236`) vs "Next steps" (nav `next.js:470`, card `dashboard.js:46`).

**Technical assessment (the "Vurder også" items).**
- `manual.focus` IS in the `accountDataKey` digest (`dataManual` strips only `playstyle`, `engines.js:248-253`; focus included at `:267`). Excluding it would NOT change `bosses()`/`setup()`/`playstyle()`/readiness/`upgrades()` output — none of them read `manual.focus` (verified per-consumer). BUT `progressKey` derives from `accountDataKey` (`engines.js:292`) and the focus plan is built under it (`engines.js:1703`), so excluding focus from `accountDataKey` requires adding it to `progressKey` or the focus summary/`focus()` go stale. → Task T1.
- `progress()` (the Next-steps list and the Dashboard) does NOT call `focus()` or `upgrades()` — cheap. `focus()` calls `upgrades()` only when premium-unlocked AND the focus state is `active`/`needs-input` (`engines.js:1835`); `ready`/`prepared`/`completed`/`gone` return early. The Next-steps VIEW awaits `progress.focus()` (`next.js:493`), so for an unlocked account with an active focus the view's first paint blocks on a full upgrades build (cached afterward on `built.upgrades`). → Task T2 (optional perf).

---

## Batch 1 — Advisor cards and actions

### Task 1: Show difficulty tier on each Advisor card (#1)

**Files:**
- Create: `src/renderer/components/badges.js` — extract the existing `tierBadge` (and, if trivially co-located, `wildernessBadge`/`onTaskBadge`) so the Bosses view and the Advisor share one renderer and cannot drift.
- Modify: `src/renderer/views/bosses.js` — import `tierBadge` from the new component instead of its local definition (behaviour unchanged).
- Modify: `src/renderer/views/playstyle.js` — render `tierBadge(rec.tier)` in `recCard`'s title row (`playstyle.js:146`), before/after the state badge.
- Modify: `src/renderer/styles/playstyle.css` — only if a spacing rule is needed; `badge badge-blue` already exists in the shared badge styles.
- Test: `test/renderer/components/badges.test.js` (new), extend `test/renderer/views/playstyle.test.js`, keep `test/renderer/views/bosses.test.js` green.

**How it works in the app:** every card in Ready / Almost / Discovery shows a small blue tier chip (Easy … Grandmaster) exactly like the Bosses view, so the player can tell a Hard boss from a Grandmaster raid at a glance. A boss with no tier (`null`) shows no chip (no empty badge).

**Interfaces:**
- Produces: `tierBadge(tier)` → `html` badge or `''` when tier is null/absent; `badges.js` default/named exports consumed by `bosses.js` and `playstyle.js`.

- [ ] Step 1: Write failing tests — `tierBadge('Grandmaster')` renders `badge badge-blue` with the tier text; `tierBadge(null)` renders empty; a playstyle `recCard` with `tier:'Elite'` shows the chip and with `tier:null` shows none.
- [ ] Step 2: Run, verify fail.
- [ ] Step 3: Extract `tierBadge` to `components/badges.js`; import it in `bosses.js` and `playstyle.js`; render it in `recCard`.
- [ ] Step 4: Run the new tests + the bosses and playstyle view suites; confirm the Bosses view is byte-unchanged in behaviour.
- [ ] Step 5: Commit (`feat(playstyle): show boss difficulty tier on advisor cards`).

### Task 2: Cap and paginate the Ready / Almost lanes (#2)

**Files:**
- Modify: `src/renderer/views/playstyle.js` — `lane()` (`:179`) slices to a cap; add a "Show more / Show fewer" control and a `ps-show-more` action; add expand state to `home()` and reset it on account change in `load()`.
- Modify: `src/renderer/styles/playstyle.css` — a `.ps-lane-more` row style.
- Test: extend `test/renderer/views/playstyle.test.js`.

**How it works in the app:** Ready and Almost show at most N cards (proposed N = 12) with a "Show all 47" button beneath; pressing it reveals the rest and swaps to "Show fewer". Discovery (capped at 4) and Snoozed are unaffected. The cap stops the late-game 47-card wall while keeping every card reachable.

**Interfaces:**
- Consumes: `view.counts` (already present) for the "Show all N" label.
- Produces: `state.expanded` = a `Set`/record of lane ids currently expanded; `home()` returns it empty; `load()` clears it when `accountId` changes.

- [ ] Step 1: Write failing tests — a lane with 20 recs renders 12 cards + a "Show all 20" control; after `ps-show-more` it renders 20 + "Show fewer"; `home()` starts collapsed; an account switch resets expansion; Discovery/Snoozed never get the control.
- [ ] Step 2: Run, verify fail.
- [ ] Step 3: Implement the cap, the control, the action, and the state reset (mirror the `rejecting` reset at `playstyle.js:220-225`). Make the cap lane-generic (keyed by lane id) so Task 5's new `longTerm` lane can reuse it without a second mechanism.
- [ ] Step 4: Run the playstyle suite.
- [ ] Step 5: Commit (`feat(playstyle): cap the ready and almost lanes with show-more`).

### Task 3: Make Advisor cards actionable — open setup, set as focus (#3)

**Files:**
- Modify: `src/renderer/views/playstyle.js` — add a secondary action row to `recCard` with "Open setup" and "Set as my focus" (or "Your focus", disabled, when this boss is the current focus); add actions `ps-open-setup` and `ps-set-focus`; extend `load()` to fetch `account.get()` so the view knows `manual.focus.target`; thread the focus target into the view object. Import `openBossPatch` from `./bosses.js` (already exported at `bosses.js:124`; `dashboard.js:30`, `next.js:32`, `quests.js:23`, `upgrades.js:21` already import it the same way — no circular import, `bosses.js` imports none of those views). Note this pulls `bosses.js`'s transitive deps into this view; harmless (all bundled, four views already do it).
- Test: extend `test/renderer/views/playstyle.test.js`.

**Guaranteed-valid focus target:** the Advisor rec `key` equals the readiness row's `bossKey` equals `entry.key` (`readiness.js:255` + `engines.js:849`), and `engines.focusTargetKnown` (`:1817`) accepts a `{kind:'boss', key}` whose key matches a progress boss row — the Advisor's bosses come from `bosses()` rows, so "Set as my focus" is guaranteed accepted, never a silent no-op.

**How it works in the app:** each suggestion card gains two "go" actions kept visually apart from the four decision buttons: "Open setup" navigates straight to that boss in the Bosses view (its gear/setup), and "Set as my focus" makes it the account's Focus (the same channel the Bosses/Quests pages use). If the boss is already the focus, the button reads "Your focus" and is disabled. This turns a dead-end card into the start of a progression path, and is the concrete bridge where the Advisor (discover an activity) hands off to Focus (work toward it) without the two features merging.

**Interfaces:**
- Consumes: `navigate` + `reload` from the action `ctx`; `openBossPatch(accountId, key)` from `bosses.js`; `api.account.setFocus(target, accountId)`; `api.account.get()` for the current focus target.
- Produces: view field `focusKey` (the boss key currently focused, or null) used by `recCard` to render the disabled "Your focus" state.

- [ ] Step 1: Write failing tests — `ps-open-setup` on an on-screen boss calls `navigate('bosses', openBossPatch(accountId, key))`; `ps-set-focus` calls `api.account.setFocus({kind:'boss',key}, accountId)` then `reload`; a null return from `setFocus` does not throw and still reloads; a boss that is already the focus renders "Your focus" disabled and fires no setter; both actions are ignored for a key not in `keysOnScreen`.
- [ ] Step 2: Run, verify fail.
- [ ] Step 3: Implement the secondary action row, the two actions (with the `keysOnScreen` guard), and the `account.get()` in `load` (store the focus target on the view object).
- [ ] Step 4: Run the playstyle suite; sanity-check that leaving the view via navigate drops the `rejecting` state cleanly.
- [ ] Step 5: Commit (`feat(playstyle): let advisor cards open setup and set a focus`).

---

## Batch 2 — Recommendation quality

### Task 4: Discovery (and locked/unknown) cards explain themselves from real data (#4)

**Files:**
- Modify: `src/shared/playstyle/explain.js` — `factLines(row, { now })` emits, for `locked`, the first 1–2 `row.blockers` reason sentences instead of the generic line; for `unknown`, the first 1–2 `row.unknowns` reason sentences (replacing the empty output); for `caution`, see Task 5. Import `reasonSentence` from `setup/reasons.js`. **Guard every `reasonSentence` call:** `reasonSentence(reason, { now })` throws `RangeError` on an unknown code or a reason with no sentence for its params (`reasons.js:1771`, `:1774`), and this runs inside `buildRecommendations` → `engines.playstyle`, so one bad reason would take down the ENTIRE Advisor view for that account, not one card. Call `checkReason(reason)` first (or wrap in try/catch) and skip a faulty reason, so a malformed reason yields no line, never a throw.
- Modify: `src/shared/playstyle/recommend.js` — pass `now` through to `explainWhy` (new field on the `buildRecommendations({ rows, playstyle, now })` signature); carry the needed row fields (`blockers`, `cautions`, `unknowns`) are read from `row` directly inside `explain.js`, so `recommend.js` only forwards `now`.
- Modify: `src/main/engines.js` — `playstyle()` passes `now` into `buildRecommendations` (`:2000`); `now` is the same clock value the rest of the build uses.
- Test: extend `test/shared/playstyle/explain.test.js`, `test/shared/playstyle/recommend.test.js`.

**How it works in the app:** a locked goal card now says what is actually missing ("Needs 70 Agility", "Requires Dragon Slayer II") drawn from the row's own requirement reasons, not "Some requirements for this are not met yet." An unknown card now says what cannot be checked yet ("Can't read your bank data"), instead of showing no reason at all. These are account facts, so they render in the gold/fact register and are allowed even at cold start. Freshness is respected because `reasonSentence` applies `now`.

**Interfaces:**
- Consumes: `row.blockers`, `row.unknowns` (`[Reason]`, already on the rows), `reasonSentence(reason, { now })`.
- Produces: `buildRecommendations({ rows, playstyle, now })` — new optional `now` (defaults to a safe value so existing callers/tests keep working); `explainWhy`/`factLines` gain a `{ now }` option.

- [ ] Step 1: Write failing tests — a `locked` row with a known blocker reason produces a fact line naming that requirement (not the generic string); an `unknown` row with an unknown-reason produces a fact line; cap at 2 lines; cold start still shows no `you`/`guess` lines but DOES show the fact gap lines; `reasonSentence` is given `now`; **a row carrying a malformed/unknown reason yields no line and does NOT throw** (the whole lane still builds).
- [ ] Step 2: Run, verify fail (and update the existing cold-start/unknown assertions to the new expected fact lines — update, do not delete).
- [ ] Step 3: Implement the `factLines` branches + `now` threading + the `checkReason`/try-catch guard around every `reasonSentence` call.
- [ ] Step 4: Run the explain + recommend suites.
- [ ] Step 5: Commit (`feat(playstyle): explain locked and unknown cards from the account's own reasons`).

### Task 5: Split "Almost there" from "Long-term goals" — Option B, chosen by the user (#5)

**Decision (locked at approval, 2026-12-17; confirmed four-shelf):** FOUR honest shelves, kept strictly separate — **Ready now**, **Almost there**, **Long-term goals**, **Goals to work toward** (the existing Discovery lane, retained). Elite/Master/Grandmaster `caution` activities that are not realistically close are NOT shown under "Almost there"; they move to "Long-term goals" with a clear, factual explanation of what to build toward. The categorisation itself must be honest — not a warning bolted onto a card still sitting under "Almost there". Readiness `state` is never recomputed; this is a presentation/lane-routing change only.

**Do NOT merge "Long-term goals" and "Goals to work toward" (Discovery).** The user's rule: *being far from meeting the practical bar is different from having unknown or unexplored content.*
- **Long-term goals** = `caution` rows that are genuinely far from the player's current progression (stat floor met, but gear/supplies/access is a big climb) — the mis-filed pinnacle content pulled out of "Almost there".
- **Goals to work toward** (Discovery) = its existing purpose unchanged: locked or not-yet-checked (`unknown`) bosses the player may want to explore/unlock. Source, 4-slot cap and tier diversification stay exactly as today.
The two shelves' blurbs must make the distinction immediately understandable to the player (one = "you qualify on stats, the climb is gear/supplies/access"; the other = "not unlocked or not checked yet").

**Routing rule:** a `caution` row whose tier index is ≥ Elite (index 3 in `LADDER_TIERS`) is routed to the `longTerm` lane; a `caution` row of tier Easy/Medium/Hard (or null tier) stays in `almost`. `ready`, Discovery and Snoozed membership are unchanged. The tier test uses the `LADDER_TIERS` index, so a future tier name added to the ladder is classified by position, not a hard-coded name list. A row still appears in at most one lane.

**Files:**
- Modify: `src/shared/playstyle/recommend.js` — add a `longTerm` lane to the `buildRecommendations({ rows, playstyle, now })` return and to `counts`. Partition `caution` rows into `almost` (tier index < Elite, or null tier) and `longTerm` (tier index ≥ Elite) using the `LADDER_TIERS` index from `src/shared/bosses/ladder.js`. Order within `almost` by the existing `cmp` (score then name). Order within `longTerm` easiest-tier-first then by `cmp`, so the nearest long-term goal leads. Do NOT change any row's readiness `state`; a row's lane is chosen only from its already-computed `state` + `tier`. A row still appears in at most one lane.
- Modify: `src/shared/playstyle/explain.js` — the `caution` branch of `factLines(row, { now })` names the real gap (first usable `row.cautions` reason, guarded exactly as Task 4 guards `reasonSentence`). When the boss tier index is ≥ Elite, add one explicit long-term fact line (e.g. "This is <Tier>-tier — you meet the stat floor, but the usual gear, supplies and access are a big step up"). Fact register only; no taste claim; allowed at cold start.
- Modify: `src/renderer/views/playstyle.js` — insert a `longTerm` entry into `LANES` (`:34`) BETWEEN `almost` and `discovery`, so the order reads ready → almost → longTerm → discovery. Title "Long-term goals", blurb that makes the Long-term-vs-Discovery distinction unmistakable, e.g. "You meet the stats, but the gear, supplies or access is a big climb — pinnacle bosses to build toward." The Ready lane title is ALREADY "Ready now" (no rename needed). Soften the "Almost there" blurb now that it holds only genuinely-close bosses, e.g. "Close now — the gap is gear, supplies or access you can cover soon." Sharpen the existing Discovery blurb so it reads as unlock/explore not "big climb", e.g. "Locked or not checked yet — bosses to explore as you unlock them." Add `'longTerm'` to `PAGINATED_LANES` and render it through `lane()` so it reuses the Task 2 cap; Discovery (capped at 4 upstream) and Snoozed still never get the control.
- Test: extend `test/shared/playstyle/recommend.test.js`, `test/shared/playstyle/explain.test.js`, `test/renderer/views/playstyle.test.js`.

**How it works in the app:** the Advisor now reads as four honest shelves. "Ready now" = do it today. "Almost there" = genuinely within reach, the gap is gear/supplies/access you can cover soon. "Long-term goals" = you clear the stat floor but the practical climb is big (the pinnacle Elite+ `caution` bosses pulled out of "Almost there"), each card naming the real gap and the tier step-up. "Goals to work toward" (Discovery, unchanged) = locked or not-yet-checked bosses to explore as you unlock them. A Grandmaster boss whose stats merely clear the floor no longer reads as "nearly doable" — it sits under "Long-term goals"; a locked/unknown boss stays under "Goals to work toward". The two goal shelves are kept distinct by their blurbs so the player immediately sees "big practical climb" vs "not unlocked/checked yet".

**Interfaces:**
- Consumes: `LADDER_TIERS` index (`src/shared/bosses/ladder.js:14`) for the tier test and ordering; `row.state`, `row.tier`, `row.cautions`; `reasonSentence` (guarded, from Task 4).
- Produces: `buildRecommendations(...)` return gains a `longTerm: [rec]` lane and `counts.longTerm`; the view renders a third capped lane. `almost` now excludes Elite/Master/Grandmaster caution rows.

- [ ] Step 1: Write failing tests — `recommend.js`: a `caution` Grandmaster row lands in `longTerm` and NOT in `almost`; a `caution` Hard row lands in `almost` and NOT in `longTerm`; a `caution` row with null tier stays in `almost`; a `locked` row and an `unknown` row still land in `discovery` and appear in NEITHER `almost` NOR `longTerm` (the two goal shelves stay distinct — far-from-practical-bar vs not-unlocked/unchecked); `counts.longTerm` reflects the routed rows; `longTerm` orders easiest-tier-first. `explain.js`: a `longTerm` (Elite+) caution row's why names the real gap AND carries the long-term fact line; an `almost` (Easy/Medium/Hard) caution row carries the gap line but NO long-term line; cold start still emits no `you`/`guess` lines. `playstyle.js`: the view renders a "Long-term goals" lane when `longTerm` is non-empty, distinct from the "Goals to work toward" (Discovery) lane which still renders locked/unknown, and the long-term lane honours the cap.
- [ ] Step 2: Run, verify fail.
- [ ] Step 3: Implement the `longTerm` partition + counts + ordering in `recommend.js`; the caution gap line + Elite+ long-term line in `explain.js`; the new lane, titles, blurbs and cap wiring in `playstyle.js`.
- [ ] Step 4: Run the recommend + explain + playstyle suites.
- [ ] Step 5: Commit (`feat(playstyle): split long-term goals out of the almost-there lane`).

---

## Batch 3 — Coherent product experience

### Task 6: Give Focus a cold-start entry point (#6)

**Files:**
- Modify: `src/renderer/views/dashboard.js` — `focusPart` (`:112`): when `focus == null`, render a short empty-state card ("Pick something to work toward — choose a boss, quest, diary or unlock and press 'Set as my focus'") with a button that navigates to a place to choose (proposed: "Browse goals" → `navigate('next', …)`), instead of returning `''`.
- Modify: `src/renderer/views/next.js` — `focusCard` (`:320`): the same empty-state when `focus == null`, instead of returning `''`.
- Modify: copy strings minted as Reasons main-side only if a plan label beyond a heading is needed (per the Focus design copy rule); plain headings/button labels can live in the view.
- Test: extend `test/renderer/views/dashboard.test.js`, add/extend a Next-steps view test.

**How it works in the app:** a new player with no focus now sees a one-line invitation (on the Dashboard and at the top of Next steps) explaining what Focus is and how to pick one, with a button that takes them somewhere they can set it — instead of the feature being invisible until they stumble on a "Set as my focus" button on a detail page. Setting a focus still happens only through the existing validated channel.

**Interfaces:**
- Consumes: `navigate`; existing `focus == null` branches.
- Produces: an empty-state renderer reused by both sites (small shared helper, or duplicated 3-line markup — decide by DRY at implementation).

- [ ] Step 1: Write failing tests — with no account focus, `dashboard.js` focus slot renders the CTA (not empty) with a nav button; `next.js` focus section renders the CTA; with a focus set, both render the plan/summary as before.
- [ ] Step 2: Run, verify fail.
- [ ] Step 3: Implement the two empty states (and the shared helper if warranted).
- [ ] Step 4: Run the dashboard + next suites.
- [ ] Step 5: Commit (`feat(focus): show a cold-start call-to-action when no focus is set`).

### Task 7: Make the Playstyle Advisor visible on the Dashboard + consistent naming (#7)

**Files:**
- Modify: `src/renderer/views/dashboard.js` — add a "Playstyle" entry to the `QUICK` cards (`:223`) so it appears under "Jump to" (open-view `playstyle`), with a one-line sub ("Bosses that fit how you play"); **add `playstyle` to `QUICK_VIEWS` — this is required, not optional:** `open-view` is gated by `QUICK_VIEWS` (`dashboard.js:375`), so an ungated quick card silently no-ops.
- Modify: `src/renderer/views/dashboard.js` — unify "What's next" → "Next steps" on the hero button (`:236`) and the quick card (`:225`) so the Dashboard, nav, and card headings all use one term. (Keep the destination `next` view unchanged.)
- Modify: `src/renderer/views/playstyle.js` — ensure the view's intro/heading naming is consistent with the nav/Dashboard term (nav label stays "Playstyle"; intro copy aligned).
- Test: extend `test/renderer/views/dashboard.test.js`, keep `test/renderer/views/playstyle.test.js` green.

**How it works in the app:** the Playstyle advisor is reachable from the Dashboard's "Jump to" row like the other main screens, so a player discovers it without hunting the sidebar; and the app stops calling the same destination "What's next" in one place and "Next steps" in another. Terminology for the Advisor is one word ("Playstyle") across nav, Dashboard and title.

**Interfaces:**
- Consumes: the existing `QUICK`/`open-view` pattern (`dashboard.js:223`, `:375`).
- Produces: one new quick card; renamed labels.

- [ ] Step 1: Write failing tests — the Dashboard renders a quick card that navigates to `playstyle`; the hero/quick "next" label reads "Next steps" (no "What's next" left in the Dashboard); nav label for playstyle is "Playstyle".
- [ ] Step 2: Run, verify fail.
- [ ] Step 3: Implement the quick card + the rename.
- [ ] Step 4: Run the dashboard + playstyle suites.
- [ ] Step 5: Commit (`feat(dashboard): surface the playstyle advisor and align next-steps naming`).

---

## Deferred technical tasks (NOT in this batch — user decision 2026-12-17)

> **Out of scope for this batch.** The user explicitly deferred Task T1 and Task T2: they are not implemented alongside #1–#7. They are kept here, verbatim, only as recorded, separately-scoped technical follow-up proposals for a later session. Do not touch `accountDataKey`/`progressKey` or the Next-steps load sequencing while implementing #1–#7.

### Task T1 (optional, higher-risk): exclude `manual.focus` from `accountDataKey`, add it to `progressKey`

**What and why:** today every `setFocus` write changes `accountDataKey`, which busts the single-slot boss/setup/upgrades account build (`accountFor`, `engines.js:888`) even though none of those outputs depend on focus. Excluding `manual.focus` from `accountDataKey` keeps those caches warm across focus changes. Because the focus plan is built under `progressKey` (which derives from `accountDataKey`), `manual.focus` must be added to `progressKey` so the focus summary / `focus()` still refresh on a focus change.

**Files:** `src/main/engines.js` (`dataManual`/`accountDataKey` `:248-274`, `progressKey` `:276-302`); tests in `test/main/*engines*`/store tests; smoke.

**Consequences (documented):** correctness-sensitive. If `progressKey` does not pick up focus, the Dashboard/Next-steps focus summary and `focus()` go stale after `setFocus`. The test must assert: a focus change changes `progress()`/`focus()` output but leaves `bosses()`/`setup()`/`upgrades()` cache keys unchanged. Risk: medium. Recommend shipping only with that test green.

- [ ] Steps: TDD as above; one commit (`perf(engines): keep boss/setup caches warm across focus changes`).

### Task T2 (optional, perf): don't block the Next-steps first paint on the premium upgrades build

**What and why:** `next.js:493` awaits `progress.focus()`, which (premium + active/needs-input focus) runs a full `upgrades()` build before first paint. The non-optional parts of the focus plan don't need upgrades; only the premium "Optional equipment improvements" line does. Rendering the plan first and loading the optional line asynchronously removes the stall.

**Files:** `src/renderer/views/next.js` (load sequencing), possibly a small split of the focus IPC so the optional line is a second call; `src/main/engines.js` `focus()` only if a split is cleaner.

**Consequences (documented):** changes load sequencing/possibly adds one IPC; must keep the premium gating and freshness exactly as today. Risk: medium. Lower priority than #1–#7.

- [ ] Steps: TDD; one commit (`perf(focus): render the plan before the premium optional line`).

---

## Dependencies between the improvements

- **#1 → #5:** #5's honesty relies on the tier being visible and on tier-aware copy/ordering; land #1 first (tier data is already on the rec, so #5 can proceed in parallel, but shipping #1 first makes #5's badge visible).
- **#4 → #5:** both edit `explain.js` `factLines` and the `now` threading; do #4 first, then #5 extends the same function. Sequential, same files.
- **#3 depends on nothing in 1/2** but shares `playstyle.js` with #1/#2 — do Batch 1 in order (1 → 2 → 3) to avoid conflicts in one file.
- **#6 and #7 both edit `dashboard.js`** — do #6 then #7 (sequential, same file). #7 also touches `next.js`? No — #7 is Dashboard + playstyle; #6 touches `next.js`. #6 and #7 are otherwise independent of Batches 1–2.
- **T1/T2 are independent** of #1–#7 and of each other; schedule after the UI batches.
- No task depends on a main-process data-model change; no task adds an IPC channel (except possibly T2).

## Suggested order and commit breakdown

1. Batch 1: Task 1 → Task 2 → Task 3 (three commits; all in `playstyle.js` + one new component).
2. Batch 2: Task 4 → Task 5 (two commits; `explain.js`/`recommend.js`/`engines.js` + lane blurb).
3. Batch 3: Task 6 → Task 7 (two commits; `dashboard.js`/`next.js`).
4. Deferred (NOT this batch): Task T1 and Task T2 — see "Deferred technical tasks". Do not implement.
5. Whole-branch review, full Vitest, fresh + seeded smoke, manual UX pass; then `finishing-a-development-branch`.

One branch off `work/live-gear` (e.g. `work/advisor-v1-batch`); one commit per task; each commit keeps the suite green.

## Test strategy

- **Unit (shared, pure):** `explain.test.js` and `recommend.test.js` carry #4/#5 (gap lines, cold-start fact-only rule preserved, caution gap copy, the `almost`/`longTerm` lane routing by tier index, `counts.longTerm`, and long-term ordering). These are the highest-value tests because the logic is pure and deterministic.
- **View tests (renderer):** `playstyle.test.js` carries #1 (tier chip), #2 (cap + show-more + state reset), #3 (open-setup/set-focus actions, focus-already state, null-tolerance, on-screen guard). `dashboard.test.js` + a Next-steps test carry #6 (cold-start CTA) and #7 (quick card + naming). `badges.test.js` carries the extracted `tierBadge`.
- **Engine/store tests:** T1's cache-key behaviour (focus change busts progress/focus but not bosses/setup/upgrades).
- **Smoke (`scripts/smoke-profile.mjs` sweep):** opens every view for the empty and seeded profiles; must stay 0 outbound and never throw, with the Advisor rendering cold-start and seeded. Run fresh + seeded.
- **Manual UX pass (per the user's rule "don't assume a feature works because a test is green"):** run the app on the four fixture profiles (early/mid/late main + mid ironman) and walk the Advisor, the new card actions, Discovery/Almost copy, and the Focus cold-start CTA.
- **Full Vitest green** before the whole-branch review.

## Regression risks

- **Tier badge extraction (Task 1):** extracting `tierBadge` out of `bosses.js` could subtly change the Bosses view if the extraction drops a wrapper. Mitigate: the `badges.test.js` + the existing bosses view test must both stay green; the extraction is behaviour-preserving.
- **Expand state (Task 2):** a lane left expanded could leak across account switches or view re-entry. Mitigate: reset in `home()` and on `accountId` change, tested.
- **Card actions (Task 3):** navigating away mid-reject, acting on an off-screen key, or a rejected `setFocus`. Mitigate: `keysOnScreen` guard + null-tolerant handler + tests. Also: loading `account.get()` in `load` adds one cheap IPC — verify it doesn't change the no-account path (still renders the connect pointer).
- **Explain changes (Task 4/5):** existing `explain.test.js` assertions on the generic locked line and the empty unknown card WILL change; they must be updated to the new fact lines (not deleted), and the two hard rules (no taste claim; cold-start fact-only) must still pass. Risk of accidentally emitting a `you`/`guess` line at cold start — guard stays as today (`explainWhy` returns facts only when `cold`).
- **Lane routing (Task 5, Option B):** moving Elite+ `caution` rows into a new `longTerm` lane is a lane-membership change driven only by already-computed `state` + `tier` — readiness is untouched. Risk: a row double-counted across `almost` and `longTerm`, a stale `counts`, or the view not rendering/capping the new lane. Mitigate: recommend tests assert exactly-one-lane membership and `counts.longTerm`; the view test asserts the third lane renders and honours the cap. Existing recommend tests that assumed Elite+ caution rows sit in `almost` must be updated to the new routing (not deleted).
- **Dashboard edits (Task 6/7):** `dashboard.js` is shared by several cards; adding a quick card changes the "Jump to" layout, and the empty-state CTA changes a slot that currently collapses to nothing. Mitigate: sequential edits, tests for both the focus-set and focus-null paths, and a check that the slayer-strip-null case still renders (the focus slot sits next to it).
- **T1 (if taken):** cache correctness — the one change that could ship a stale focus summary. Mitigate: the explicit bust-matrix test; ship only with it green.
- **Across the board:** no readiness requirement is changed, so boss `state` values and the Bosses view are unaffected by design; the smoke sweep + full suite catch any accidental coupling.

## What can be done without a larger architecture change

All seven user-approved improvements (#1–#7) are local, no-architecture changes: they reuse the existing navigation (`navigate` + `openBossPatch`), the existing `account.setFocus` channel, the Reason objects already on the readiness rows, the existing `badge badge-blue`, and the existing `QUICK`/`open-view` Dashboard pattern. No new IPC channel, no new persisted field, no data-model change, no readiness change. The recommendation core and explainer stay pure; the only new input they take is `now` plus row fields already present.

The two technical items (T1, T2) are **deferred out of this batch** (user decision 2026-12-17) and are not implemented here; they remain recorded as separate follow-up proposals. Neither is required for #1–#7.

## Left to the implementer

- Exact N for the lane cap (proposed 12) and the precise "Show all N" / "Show fewer" copy.
- Whether the Focus cold-start CTA links to Next steps or Bosses (proposed Next steps), and the exact one-line copy.
- Whether to extract a shared empty-state helper for Task 6 or inline it (decide by DRY at the two sites).
- The exact long-term caution line wording for Elite+ bosses (fact register, no taste claim).
- Whether `tierBadge` extraction also pulls `wildernessBadge`/`onTaskBadge` (only if co-located cleanly).
- Optional (fold into #6/#7 if cheap): the Dashboard focus "Change" button (`dashboard.js:122`) is wired but opens the Next-steps *list*, not a focus picker — a clearer label (e.g. "Open in Next steps") or pointing it at a real change affordance would remove the one dead-feeling control the review flagged.
