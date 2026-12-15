# GearScape Focus V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a player pick **one** boss/quest/diary/unlock target per account and see a short, fully-derived, always-live plan of what to do next for it, reusing the existing goal engine and readiness model.

**Architecture:** The only persisted state is the choice (`account.manual.focus`, per account). A pure main-side builder (`buildFocusPlan`) derives the plan every sync from the already-built goals/readiness/leaves. The core plan folds into `NextStepsView.focus` (so the Dashboard one-liner needs no new IPC); a dedicated `api.progress.focus()` carries the full plan including the Premium-only optional-upgrades line. The renderer writes only headings and control labels; every account sentence is a catalogue `Reason`.

**Tech Stack:** Electron, vanilla JS ESM (no framework), `html` tagged-template renderer, Vitest (node env). Main process is authoritative; renderer talks to it over `ipcRenderer.invoke` channels exposed on `window.gearscape` by `src/preload.js`.

**Spec:** `docs/superpowers/specs/2026-12-15-gearscape-focus-design.md` (approved; read it — it carries the data model, derivation rules, and two locked product decisions).

## Global Constraints

- **Main-authoritative.** Any plan logic that reads goals/leaves/dependencies/readiness runs in the main process (a new pure shared builder called from `engines.js`), never in the renderer.
- **Honest data / freshness.** The plan must not look authoritative on week-old critical data; it reuses the shared freshness signal (`staleChip` inputs: `{source, at}` per critical section, staleness decided in the renderer with its live `now`).
- **Copy voice.** Short, plain, human, not AI-sounding. Every sentence about the account is a `Reason` minted in `src/shared/setup/reasons.js`; views write only headings and control labels.
- **Boss focus keys on the boss KEY, never a goal id** (boss goal ids `learn:<key>`/`farm:<key>` are unstable and may vanish; boss focus resolves against the readiness row).
- **Boss focus ends at Prepared, never Completed.** `ready` alone is not proof.
- **Optional-upgrades line is Premium-only.** Everything else in the plan is free.
- **"Waiting on" is folded into Do-next/Needs-answer** — no separate bucket, no new engine state.
- **No checkboxes, no auto-next.** The plan never persists computed steps/completion and never auto-selects a new focus.
- Text files LF; small, frequent commits; the full Vitest suite green at the end of every task.
- **Source fence:** do NOT touch `src/index.html`, `src/renderer/loader.js`, or the splash. Touch `src/renderer/index.js` only if genuinely required, and confirm with the user first. No task in this plan requires `index.js` (actions register on view objects; dispatch already passes `element.dataset`).

## Review Focus

Inputs the spec implies but that a naive task wouldn't test; each has its test pinned to the owning task:

- **A carried stale/vanished focus target** (after an rsn→hash absorb, or a boss/quest removed from a dataset): recompute must treat it as "no focus to act on" — no crash, no delete of the stored choice. → Task 7 (`buildFocusPlan` returns a `gone` state; stored choice untouched) + Task 2 (absorb carries `focus`).
- **A focus whose only remaining work is unknowns** (bank not synced → boss `gear === null`; unanswered quest/diary leaves): must be `needs-input`, never shown as Prepared/complete. → Task 7.
- **A free user focusing a boss**: the optional line must NOT leak paid-boss upgrade data — it shows a quiet Premium note only. → Task 9.
- **A Focus section control whose goal is not in the view's on-screen whitelist**: its mark/questState/open-goal action would be silently ignored. The Focus section's control-bearing goals must be unioned into `listedGoals`/`marksOnScreen`/`questsOnScreen`/`goalsOnScreen`. → Task 11.
- **A null Slayer view on the Dashboard**: `taskPart` renders nothing; the Focus summary slot must still render (not depend on the Slayer strip) and must not reuse the `DASHBOARD_SHOWN`-capped next-steps count. → Task 10.

---

## Data shapes (authoritative for this plan)

```js
// Persisted. account.manual.focus — null when no focus.
focus = { v: 1, target: Target, setAt: <epoch ms> }
Target =
  | { kind: 'boss', key: string }               // boss KEY
  | { kind: 'goal', goalId: string }            // quest:/diary:/unlock: id

// Derived, main-side. engines.focus() returns this; buildFocusPlan() returns it with optional:null.
FocusPlan = {
  target: Target,
  title: string,                                 // boss/goal display title
  state: 'active' | 'needs-input' | 'prepared' | 'completed' | 'gone',
  freshness: { bank: Fresh, equipment: Fresh, inventory: Fresh },  // Fresh = {source,at} | null
  doNext: Step[],        // 0..3
  needsInput: Step[],    // 0..n
  optional: Optional | null,   // null from buildFocusPlan; resolved by engines.focus()
}
Step = {
  id: string,            // the goal id this step opens (or a synthetic 'focus:setup'/'focus:travel')
  kind: 'goal' | 'boss' | 'skill' | 'setup' | 'mark' | 'questState',
  reason: Reason,        // the sentence to show
  goalId?: string,       // for kind 'goal' / 'mark' / 'questState': the goal/leaf it links to
  bossKey?: string,      // for kind 'boss'/'setup'
  skill?: string,        // for kind 'skill'
  control?: { kind:'mark'|'questState', ... } // present on needsInput steps that carry a control
}
Optional =
  | { premium: false, note: Reason }                  // free user: quiet Premium note
  | { premium: true, entries: UpgradeEntry[] }        // up to 3 filtered upgrades
// The dashboard summary projection folded into NextStepsView:
view.focus = { target, title, state, doNextCount: number, freshness } | null
```

Where `Reason` is `reason(code, params)` from `src/shared/setup/reasons.js`.

---

### Task 1: `manual.focus` persistence default + load/clean

**Files:**
- Modify: `src/shared/account.js` (`emptyAccount` manual literal, ~:114)
- Modify: `src/main/sync/accountStore.js` (`cleanManual` :49; `setManual` :263)
- Test: `test/main/sync/accountStore.test.js`

**Interfaces:**
- Produces: `emptyAccount().manual.focus === null`. `cleanManual(patch)` keeps a structurally-valid `focus` and omits an invalid/missing one. A valid stored `focus` survives `revive`. `setManual` never writes `focus`.

- [ ] **Step 1: Write the failing tests** in `accountStore.test.js`:
  - `cleanManual keeps a well-formed focus and drops a malformed one`: load a store, write an account file whose `manual.focus` is `{ v:1, target:{kind:'boss',key:'vorkath'}, setAt: T0 }`; after reload, `get(id).manual.focus` deep-equals it. Repeat with `focus: { v:2, ... }` (unknown version) → `manual.focus` is `null`. Repeat with `focus: { target:{kind:'goal'} }` (no goalId) → `null`. Repeat with `focus: 'nope'` → `null`.
  - `emptyAccount starts with focus null`: a brand-new account (via `store.apply({rsn})`) has `manual.focus === null`.
  - `setManual never writes focus`: `store.setManual(id, { focus: {v:1,target:{kind:'boss',key:'vorkath'},setAt:T0}, owned:[1] })` → returned account has `manual.focus === null` and `manual.owned` includes 1 (proves patch applied minus focus).
- [ ] **Step 2: Run to verify they fail** — `npx vitest run test/main/sync/accountStore.test.js` → FAIL (focus undefined / dropped / written).
- [ ] **Step 3: Implement.**
  - In `src/shared/account.js` `emptyAccount`, add `focus: null` to the `manual` literal.
  - In `accountStore.js`, add a module-local validator `function cleanFocus(value)` → the value if it is `{ v:1, target:(({kind:'boss', key:string-nonempty}) | ({kind:'goal', goalId:string-nonempty})), setAt:Number.isFinite }`, else `null`. (Pure structural check only — NO dataset lookup here.) In `cleanManual`, add: `if (isPlainObject(patch) && 'focus' in patch) { const f = cleanFocus(patch.focus); if (f) clean.focus = f; }` — i.e. a valid focus is kept, an invalid/absent one is omitted (so `revive`'s `Object.assign` leaves the `emptyAccount` default `null` in place).
  - In `setManual`, after `delete clean.unlocks;` add `delete clean.focus;` (focus writes only through `setFocus`, mirroring unlocks).
- [ ] **Step 4: Run to verify they pass** — same command → PASS. Then run the whole suite: `npx vitest run` → green.
- [ ] **Step 5: Commit** — `feat: persist a per-account focus choice`.

---

### Task 2: `setFocus` store setter + absorb merge rule

**Files:**
- Modify: `src/main/sync/accountStore.js` (`absorb` :106-124; new `setFocus`; export in the returned object :334)
- Test: `test/main/sync/accountStore.test.js`

**Interfaces:**
- Consumes: Task 1 `cleanFocus`.
- Produces: `store.setFocus(id, target|null) → Promise<Account|null>`. `null` when the store holds no such account; same object when already as asked; otherwise a new account one revision later with `manual.focus = target===null ? null : { v:1, target, setAt: now() }`. Throws `TypeError` for a malformed non-null target (shape only). `absorb` carries `focus = target.focus ?? shadow.focus` (hash account wins).

- [ ] **Step 1: Write the failing tests:**
  - `setFocus stores and clears a boss focus`: `await store.apply({accountHash:HASH, rsn:'X'})`; `const a = await store.setFocus(HASH, {kind:'boss',key:'vorkath'})`; expect `a.manual.focus` deep-equals `{v:1,target:{kind:'boss',key:'vorkath'},setAt:T0}` and `a.revision` bumped; the file on disk matches. Then `setFocus(HASH, null)` → `manual.focus === null`.
  - `setFocus no-ops when already set`: calling twice with the same target returns the same object the second time (identity `===`), no revision bump.
  - `setFocus throws on a malformed target`: `await expect(store.setFocus(HASH, {kind:'boss'})).rejects.toThrow(TypeError)`; nothing stored.
  - `setFocus returns null for an unknown account`: `expect(await store.setFocus('rsn:nobody', null)).toBeNull()`.
  - `absorb carries focus, hash account wins`: create an `rsn:` account with a focus (via a file with `manual.focus` set, or apply+setFocus on the rsn id), and a hash account with its own focus; `store.apply({accountHash:HASH, rsn:<same name>})` triggers absorb; the merged account's `manual.focus` equals the hash account's. Repeat with the hash account having `focus:null` → the rsn account's focus is carried.
- [ ] **Step 2: Run to verify fail** → `setFocus is not a function` etc.
- [ ] **Step 3: Implement.**
  - Add `async function setFocus(id, target)` modelled on `setUnlock`/`setQuest`: validate shape via a guard that rejects a non-null target failing `cleanFocus({v:1,target,setAt:0})` (reuse `cleanFocus` on a trial object, or a dedicated `isFocusTarget(target)` helper) with `throw new TypeError('setFocus: expected a focus target or null')`; `const existing = accounts.get(id); if (!existing) return null;`; compute `next = target === null ? null : { v:1, target, setAt: now() }`; if `JSON`-equal to `existing.manual.focus` return `existing`; else `return storeManual(existing, { ...existing.manual, focus: next });`.
  - In `absorb`, add to the rebuilt `manual` object: `focus: account.manual.focus ?? shadow.manual.focus,`.
  - Add `setFocus` to the returned object at the bottom of `createAccountStore`.
- [ ] **Step 4: Run to verify pass**; then `npx vitest run` green.
- [ ] **Step 5: Commit** — `feat: add a validated setFocus store setter and carry focus on merge`.

---

### Task 3: setFocus IPC channel + target-exists validation + preload

**Files:**
- Modify: `src/main/ipc.js` (`CHANNELS` :17-56; new handler near :315; `isFocusTarget` validator near the other `is*` validators ~:140-183)
- Modify: `src/main/engines.js` (new `focusTargetKnown`; export in the engines object)
- Modify: `src/preload.js` (`api.account` object :28-40)
- Test: `test/main/ipc.test.js`, and engine test in `test/main/engines.test.js` if present (else fold the `focusTargetKnown` check into the ipc test with a fake engines).

**Interfaces:**
- Consumes: Task 2 `store.setFocus`.
- Produces: channel `accountSetFocus: 'gs:account:setFocus'`; handler accepts `{ accountId, target }`, validates shape (`isFocusTarget`), guards `accountId === activeId()` (else `null`), checks existence via `await engines.focusTargetKnown(accountId, target)` (null target = always ok), then `store.setFocus`, returns `account === null ? null : account.manual.focus`. `engines.focusTargetKnown(accountId, target) → Promise<boolean>`: `progressFor(accountId)` then boss → `made.rows.some(r => r.bossKey === target.key)`; goal → `made.goals.some(g => g.id === target.goalId)`; `null` found → `false`. `api.account.setFocus(target, accountId)` on preload.

- [ ] **Step 1: Write the failing tests** in `ipc.test.js` (mirror the `setUnlock`/`setQuest` handler tests already there):
  - handler returns `null` when `accountId !== activeId()` (nothing stored).
  - handler throws/`check`-rejects on a malformed `target`.
  - handler returns `null` when `focusTargetKnown` resolves `false` (unknown boss key / goal id); store not called.
  - handler returns the account's `manual.focus` when `focusTargetKnown` is `true` and store stored it. Use a fake `engines` with `focusTargetKnown` stubbed and a fake `store.setFocus` returning an account, as the existing tests stub collaborators.
  - a `null` target is accepted without calling `focusTargetKnown` (clearing is always allowed) and clears.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.**
  - `CHANNELS.accountSetFocus = 'gs:account:setFocus'`.
  - `isFocusTarget(value)` near the other validators: `value === null || ({kind:'boss',key:nonempty-string}) || ({kind:'goal',goalId:string passing isGoalId})`.
  - Handler (async), mirror `accountSetQuest` exactly: `check(isPlainObject(asked), channel, 'an object')`; `const { accountId, target } = asked`; `check(isAccountId(accountId), ...)`; `check(isFocusTarget(target), channel, 'a focus target or null')`; `if (accountId !== activeId()) return null;`; `if (target !== null && (await engines.focusTargetKnown(target)) !== true) return null;`; `const account = await store.setFocus(accountId, target); return account === null ? null : account.manual.focus;`.
  - `async function focusTargetKnown(accountId, target)`: `const found = await progressFor(accountId); if (found === null) return false;` boss → `return found.made.rows.some(r => r.bossKey === target.key);` goal → `return found.made.goals.some(g => g.id === target.goalId);`. The handler calls `engines.focusTargetKnown(accountId, target)` only for a non-null target.
  - preload: in the `account:` object add `setFocus: (target, accountId) => ipcRenderer.invoke(CHANNELS.accountSetFocus, { accountId, target })`.
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green.
- [ ] **Step 5: Commit** — `feat: validate and route the focus choice over IPC`.

---

### Task 4: extract the thin-gear threshold to shared

**Files:**
- Modify: `src/shared/bosses/readiness.js` (new exported `isThinGear`)
- Modify: `src/renderer/components/bossRow.js` (use `isThinGear` in place of the inline `low`)
- Test: `test/shared/bosses/readiness.test.js` (create a focused test block if the file lacks one for this)

**Interfaces:**
- Produces: `isThinGear(gear) → boolean`: `true` iff `gear` is an object with integer `filled`/`listed`, `listed > 0`, and `filled / listed < 0.5`; `false` otherwise (incl. `gear === null`).

- [ ] **Step 1: Write the failing test** in `readiness.test.js`:
  - `isThinGear is true below half coverage, false at/above, false for null`: `isThinGear({filled:3,listed:11})===true`; `isThinGear({filled:6,listed:11})===false` (6/11 ≥ .5? 0.545 → false); `isThinGear({filled:5,listed:11})===true` (0.4545); `isThinGear(null)===false`; `isThinGear({filled:0,listed:0})===false`.
- [ ] **Step 2: Run to verify fail** — `isThinGear is not exported`.
- [ ] **Step 3: Implement** `export function isThinGear(gear)` in `readiness.js` with the exact predicate above. In `bossRow.js`, import it and replace the local `const low = gear.listed > 0 && gear.filled / gear.listed < 0.5;` with `const low = isThinGear(gear);` (keep the surrounding `Number.isInteger` guard that already wraps the block; `isThinGear` repeats the integer check so the behaviour is identical).
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green (the existing `bossRow` thin-coverage test must still pass unchanged).
- [ ] **Step 5: Commit** — `refactor: share the thin-gear-coverage threshold`.

---

### Task 5: share the oldest-stale-critical-section helper

**Files:**
- Modify: `src/renderer/components/freshnessChip.js` (new exported `CRITICAL_SECTIONS`, `oldestStale`)
- Modify: `src/renderer/frame.js` (import them; drop the local copies; adjust the call site :104)
- Test: `test/renderer/components/freshnessChip.test.js` (create if absent)

**Interfaces:**
- Produces: `CRITICAL_SECTIONS = [['bank','Bank'],['equipment','Worn gear'],['inventory','Inventory']]`; `oldestStale(sections, now) → { label, source, at } | null` where `sections` is a map `name → { source, at, ... } | undefined` (e.g. `account.sections`, or a `FocusPlan.freshness` map). Returns the stalest (smallest `at`) critical section older than a day, else `null`.

- [ ] **Step 1: Write the failing test** in `freshnessChip.test.js`:
  - `oldestStale picks the stalest critical section older than a day`: with `now = T`, `sections = { bank:{source:'exporter',at:T-2*DAY}, equipment:{source:'exporter',at:T-5*DAY}, inventory:{source:'exporter',at:T-1*HOUR} }` → returns `{ label:'Worn gear', source:'exporter', at:T-5*DAY }`.
  - `oldestStale returns null when nothing critical is stale`: all `at` within a day → `null`. Also `oldestStale(null, T) === null`.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.** Move `CRITICAL_SECTIONS` and `oldestStale` into `freshnessChip.js`, re-signatured to take a `sections` map (not an `account`) and to return `{ label, source, at }` (read `section.source`/`section.at`). Export both. In `frame.js`, import `CRITICAL_SECTIONS, oldestStale` from `./components/freshnessChip.js`, delete the local definitions, and change the call at ~:104 to `const stale = oldestStale(account?.sections ?? null, now);` and use `stale.source`/`stale.at` (the existing code already reads `stale.label` and `stale.section.source/at` → update to `stale.source`/`stale.at`).
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green (frame.js topbar tests must still pass — verify the status line text is unchanged).
- [ ] **Step 5: Commit** — `refactor: share the stale-critical-section helper`.

---

### Task 6: Focus reason sentences

**Files:**
- Modify: `src/shared/setup/reasons.js` (`CATALOGUE` :698-1504; `NUMBER_FORMATS` :1520 for numeric params)
- Test: `test/shared/setup/reasons.test.js`

**Interfaces:**
- Produces new `CATALOGUE` codes (provenance/severity/params/template per the existing `code: [prov, sev, req, opt, sentence]` shape). Copy is short, plain, human:
  - `FOCUS_SETUP_COVERAGE: ['ACCOUNT','info','filled listed','', 'Your synced bank covers {filled} of {listed} setup slots.']` + `NUMBER_FORMATS` entry `FOCUS_SETUP_COVERAGE: { filled: formatNumber, listed: formatNumber }`.
  - `FOCUS_PREPARED: ['RULE','info','','', 'Preparation complete — no remaining access or setup gap.']`
  - `FOCUS_COMPLETED: ['RULE','info','','', 'Done.']`
  - `FOCUS_OPTIONAL_PREMIUM: ['RULE','info','','', 'Full equipment suggestions are part of GearScape Premium.']`
  - `FOCUS_GONE: ['RULE','info','','', 'This focus is no longer available. Choose a new one.']`
  - `FOCUS_REVIEW_SETUP: ['RULE','info','','', 'Review your setup for this boss.']` (label for the synthetic setup step when coverage is unknown).

- [ ] **Step 1: Write the failing test** in `reasons.test.js` (mirror existing reason tests): `reasonSentence(reason('FOCUS_SETUP_COVERAGE', { filled:5, listed:11 }))` equals `'Your synced bank covers 5 of 11 setup slots.'`; each of the no-param codes renders its fixed sentence.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** the catalogue entries and the `NUMBER_FORMATS` entry.
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green.
- [ ] **Step 5: Commit** — `feat: add the focus-plan reason sentences`.

---

### Task 7: `buildFocusPlan` core builder (pure, shared)

**Files:**
- Create: `src/shared/progress/focus.js`
- Test: `test/shared/progress/focus.test.js` (fixtures in the style of `test/shared/progress/goalData.js`)

**Interfaces:**
- Consumes: GoalRow shape (`goals.js`), readiness row shape (`readiness.js`), `isThinGear` (Task 4), `stepOrder`/`closest` (`rank.js`), reason codes (Task 6), goal-id helpers (`questGoalId`/`diaryGoalId`/`unlock:<id>`).
- Produces: `buildFocusPlan(focus, ctx) → FocusPlan | null`.
  - `focus` = `account.manual.focus` (null → return `null`, "no focus").
  - `ctx = { goals, rows, ranked, freshness, bossActivityId }` where `goals` = all GoalRows, `rows` = readiness rows, `ranked` = `rankGoals(goals)`, `freshness` = `{ bank, equipment, inventory }` each `{source,at}|null`.
  - Returns a `FocusPlan` with `optional: null` (optional is resolved later by `engines.focus`).

Derivation rules (exact):
- **Resolve the target.**
  - `kind:'goal'` → `goal = goals.find(g => g.id === target.goalId)`. If not found → `{ target, title: '', state:'gone', freshness, doNext:[], needsInput:[], optional:null }`.
  - `kind:'boss'` → `row = rows.find(r => r.bossKey === target.key)`. If not found → `state:'gone'` (as above). `title` = the boss name if the readiness row carries one else the key; prefer a matching goal's `title` (`goals.find(g => g.id === 'learn:'+key || g.id === 'farm:'+key)?.title`).
- **State.**
  - goal: `goal.done === true` → `'completed'`. Else if every remaining actionable item is an unknown (no hard unmet leaf; at least one unknown leaf/control) → `'needs-input'`. Else `'active'`.
  - boss: `row.state === 'ready' && row.unknowns.length === 0 && row.gear !== null && !isThinGear(row.gear)` → `'prepared'`. Else if `row.unknowns.length > 0 && row.blockers.length === 0 && row.cautions.length === 0` → `'needs-input'`. Else `'active'`.
- **doNext (0..3), ordered.**
  - goal: from `goal.leaves` filtered to `!leaf.soft && leaf.status === 'unmet'`. A leaf that names another goal (`leaf.goal != null`) → `Step{ id: leaf.goal, kind:'goal', goalId: leaf.goal, reason: <the leaf's reason/words> }`. A leaf with no named goal → `Step{ id: goal.id, kind:'goal', goalId: goal.id, reason: <leaf words> }`. Order by: leaves that name a goal that is in `ranked` group `now` first, then `almost`, then the rest (reuse the goal's group via a lookup into `ranked`); cap at 3.
  - boss: build in this order, cap at 3 — (1) each `row.blockers[i]` → `Step{ id: bossActivityId(key), kind:'boss', bossKey:key, reason: blocker }`; (2) if gear coverage is known and thin, one synthetic `Step{ id:'focus:setup', kind:'setup', bossKey:key, reason: reason('FOCUS_SETUP_COVERAGE', { filled: row.gear.filled, listed: row.gear.listed }) }`; if `row.gear === null` instead one `Step{ id:'focus:setup', kind:'setup', bossKey:key, reason: reason('FOCUS_REVIEW_SETUP') }`; (3) each `row.cautions[i]` → a `kind:'boss'` step. **Exactly one** setup step, never an auto buy-list.
- **needsInput (0..n).**
  - goal: leaves with `leaf.status === 'unknown'` and a control (`leaf.mark` or a questState control) → `Step{ id: goal.id, kind: control.kind, goalId: goal.id, reason: <leaf words>, control }`. Also the goal's own `control` if `goal.control` is a mark/questState (the goal-level unknown).
  - boss: each `row.unknowns[i]` → `Step{ id: bossActivityId(key), kind:'boss', bossKey:key, reason: unknown }` (unknowns on a boss are not user-answerable marks; they point at the boss page). If a boss unknown corresponds to a requirement leaf with a mark control, prefer the mark step.
- **freshness** = `ctx.freshness` verbatim.
- **Prepared/Completed screen** carries no doNext/needsInput steps; the view shows the state sentence + the "choose a new focus" control (rendered by the view, not here).

- [ ] **Step 1: Write the failing tests** in `focus.test.js` with hand-built fixtures:
  - returns `null` for `focus === null`.
  - `gone` state for a goal id not in `goals`, and for a boss key not in `rows`; the returned object keeps `target` and empty step arrays.
  - goal focus: a quest goal with one hard unmet leaf naming another goal → `state:'active'`, `doNext[0].kind==='goal'`, `doNext[0].goalId` is the named goal, length 1, `needsInput` empty.
  - goal focus completed: `goal.done===true` → `state:'completed'`, `doNext` empty.
  - goal focus needs-input: only an unknown mark leaf → `state:'needs-input'`, `needsInput` has a `kind:'mark'` step with `control`, `doNext` empty.
  - boss focus prepared: a readiness row `state:'ready'`, `unknowns:[]`, `gear:{filled:10,listed:11,...}` → `state:'prepared'`, `doNext` empty.
  - boss focus active with thin gear: `state:'ready'`, `unknowns:[]`, `gear:{filled:3,listed:11}` → `state:'active'` and `doNext` contains exactly one `kind:'setup'` step whose `reason` renders `'Your synced bank covers 3 of 11 setup slots.'`.
  - boss focus gear unknown: `gear:null`, `unknowns:[<one>]`, no blockers/cautions → `state:'needs-input'`, doNext has one `kind:'setup'` review step.
  - boss focus with blockers → `state:'active'`, doNext starts with a `kind:'boss'` blocker step; at most 3 steps total.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** `buildFocusPlan`. Keep it pure (no engine/IPC imports; only `rank.js`, `readiness.js` `isThinGear`, `reasons.js`). Use `leafWords(leaf)` / the leaf's own `reason` for sentences where available (don't mint new sentences for existing leaves).
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green.
- [ ] **Step 5: Commit** — `feat: derive the focus plan from goals and readiness`.

---

### Task 8: wire the core plan into the progress build + NextStepsView summary

**Files:**
- Modify: `src/main/engines.js` (`buildProgress` :1664-1688 → attach `made.focusPlan`; `nextStepsView` :1632-1657 → add `focus` summary; the `buildProgress` return JSDoc :1662)
- Test: `test/main/engines.test.js` (or the existing progress/next engine test — find where `progress()`/`nextStepsView` is covered)

**Interfaces:**
- Consumes: Task 7 `buildFocusPlan`, Task 5 critical-section names.
- Produces: `made.focusPlan = buildFocusPlan(account.manual.focus, { goals, rows, ranked, freshness, bossActivityId })` (or `null`). `nextStepsView(...)` gains `focus: made.focusPlan === null ? null : { target, title, state, doNextCount: plan.doNext.length, freshness: plan.freshness }`. To give `nextStepsView` the plan, pass it through (e.g. `nextStepsView(account, ranked, missing, focusPlan)`).

- [ ] **Step 1: Write the failing test:** build a progress view for an account whose `manual.focus` targets a present goal; assert `view.focus` is non-null with the expected `target`, `state`, and `doNextCount`; and for an account with `manual.focus === null`, `view.focus === null`. (Model on the existing `progress()`/`nextStepsView` engine test setup.)
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.** In `buildProgress`, after `const listed = ...`, compute `const freshness = Object.fromEntries(['bank','equipment','inventory'].map((name) => { const s = account.sections?.[name]; return [name, s ? { source: s.source ?? null, at: s.at ?? null } : null]; }));` then `const focusPlan = buildFocusPlan(account.manual?.focus ?? null, { goals, rows, ranked, freshness, bossActivityId });` add `focusPlan` to the returned object and pass it into `nextStepsView`. In `nextStepsView`, add the `focus` summary field. Update the `buildProgress` return JSDoc to list `focusPlan`.
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green. If any existing `nextStepsView`/`progress` test does a whole-object `toEqual`, update it to include `focus`.
- [ ] **Step 5: Commit** — `feat: carry the focus summary on the next-steps view`.

---

### Task 9: `engines.focus()` with the Premium optional line + IPC + preload

**Files:**
- Modify: `src/main/engines.js` (new `focus(accountId)`; export it; it resolves `optional`)
- Modify: `src/main/ipc.js` (`CHANNELS.progressFocus = 'gs:progress:focus'`; handler mirroring `progressNext`)
- Modify: `src/preload.js` (`api.progress.focus`)
- Test: `test/main/engines.test.js` + `test/main/ipc.test.js`

**Interfaces:**
- Consumes: Task 8 `made.focusPlan`, `made` upgrades path, `isUnlocked`, `bossActivityId`.
- Produces: `engines.focus(accountId) → Promise<FocusPlan | null>` = `made.focusPlan` with `optional` resolved: when `made.focusPlan === null` return `null`; when `isUnlocked() === false` set `optional = { premium:false, note: reason('FOCUS_OPTIONAL_PREMIUM') }`; else build/reuse the upgrades model and filter to the target — boss: `entries` from the model where `entry.at.some(a => a.activityId === bossActivityId(target.key))`; goal: where `entry.goalId === target.goalId`; take the top 3 by the model's existing order → `optional = { premium:true, entries }`. If the target state is `'prepared'`/`'completed'`/`'gone'`, `optional = null` (no upgrades on a finished/invalid focus). Channel `progressFocus`; `api.progress.focus()` no-arg.

- [ ] **Step 1: Write the failing tests:**
  - engine: free account (`isUnlocked:()=>false`) with a boss focus → `focus()` returns a plan whose `optional.premium === false` and `optional.note` renders the Premium sentence; no upgrade entries present.
  - engine: premium account with a boss focus whose upgrades model has entries at `boss:<key>` → `optional.premium === true`, `optional.entries.length <= 3`, every entry is for that boss.
  - engine: `focus()` of an account with `manual.focus===null` → `null`.
  - ipc: `progressFocus` handler returns `engines.focus(activeId())` and `null` when no active account (mirror the `progressNext` test).
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.** `async function focus(accountId)`: `const found = await progressFor(accountId); if (found === null) return null; const plan = found.made.focusPlan; if (plan === null) return null;` resolve `optional` as above (reuse the existing `upgrades(accountId)` result; it already returns `{locked:true}` for free — but we gate on `isUnlocked()` directly and only call the upgrade build when unlocked). Cache the resolved plan on `found.made` (e.g. `made.focusResolved`) keyed like `details` so repeated calls are cheap. Add `focus` to the engines return object. In `ipc.js`, add the channel and a handler `[CHANNELS.progressFocus]() { const id = activeId(); return id === null ? null : engines.focus(id); }`. In `preload.js`, add `focus: call(CHANNELS.progressFocus)` to the `progress:` object.
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green.
- [ ] **Step 5: Commit** — `feat: resolve the optional-upgrade line for the focus plan`.

---

### Task 10: Dashboard one-line Focus summary

**Files:**
- Modify: `src/renderer/views/dashboard.js` (new `focusPart`; insert at the slot between `taskPart` and `quickPart`, :300/:301)
- Test: `test/renderer/views/dashboard.test.js`

**Interfaces:**
- Consumes: `view.focus` from `api.progress.next()` (already loaded in `dashboard.load` as `data.next`). The dashboard already has `nextGoalPatch` imported (:28).
- Produces: `focusPart(data, accountId, now) → html|''`. Renders nothing (`''`) when `data.next` is for another account or `data.next.focus` is null. Otherwise a one-line strip: the title, a verified-things-to-do count = `focus.doNextCount` (NOT `firstSteps(next).length`), a freshness chip for the stalest critical section (via `oldestStale(focus.freshness, now)` + `staleChip`), and `[Open plan]` + `[Change]` controls. For `state==='prepared'`/`'completed'`/`'gone'`, show the state sentence instead of a count.

- [ ] **Step 1: Write the failing test:** render `dashboard` with `data.next.focus = { target:{kind:'boss',key:'vorkath'}, title:'Vorkath', state:'active', doNextCount:2, freshness:{bank:{source:'exporter',at:now-7*DAY},equipment:null,inventory:null} }`; assert the output contains the title, "2" and a step word, and a stale "Bank" chip; and with `data.next.focus = null` and a null slayer view, `focusPart` returns `''` while the rest of the dashboard still renders.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** `focusPart`. Use `oldestStale` + `staleChip` from `../components/freshnessChip.js` (Task 5). Open-plan navigates to Next steps (`ctx.navigate('next', ...)` via a `data-action`), Change sets focus/opens the focus UI — for V1 both just navigate to the Next-steps page where the Focus section lives (the actual set/clear controls live there and on the detail pages). Insert `${focusPart(data, accountId, state.now)}` between the `taskPart(...)` and `quickPart()` lines in `render`'s template. Register any new `data-action` on the dashboard view object's `actions` (navigate to `next`), mirroring an existing dashboard action.
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green.
- [ ] **Step 5: Commit** — `feat: show the focus summary on the dashboard`.

---

### Task 11: Next-steps Focus section + on-screen whitelist extension

**Files:**
- Modify: `src/renderer/views/next.js` (`load` :359 add `api.progress.focus()`; `listedGoals`/`marksOnScreen`/`questsOnScreen`/`goalsOnScreen` :92-162; `listView` :220 add the section; new render helpers; new actions `set-focus`/`clear-focus` on the view object)
- Test: `test/renderer/views/next.test.js`

**Interfaces:**
- Consumes: `api.progress.focus()` → `data.focus` (full FocusPlan); `nextGoalPatch`, `openBossPatch`, `openSkillPatch`; `goalRow(goal, now, {ids})`; `staleChip`/`oldestStale`.
- Produces: a Focus `<section>` at the top of `listView` (before `pinnedCard`) with a distinct `focus-` DOM id prefix; the plan's control-bearing steps unioned into the four on-screen sets so their controls are honoured.

Key correctness requirement (Review Focus): the Focus section's steps that carry a control or open a goal must be reachable by `marksOnScreen`/`questsOnScreen`/`goalsOnScreen`/`listedGoals`. Implement a helper `focusStepGoals(data)` → the list of pseudo-goal rows the Focus section renders that carry `control`/`id`, and union it into each of the four functions (they currently read `listedGoals(data?.next, state)`; change them to also append `focusStepGoals(data)`), keeping `data.detail` behaviour unchanged (when a detail page is open, those functions already switch to the detail goal — leave that path untouched).

- [ ] **Step 1: Write the failing tests** in `next.test.js`:
  - with `data.focus` = a boss plan with one `needsInput` mark step, the rendered list contains a Focus section with a `focus-` prefixed id, and `marksOnScreen(data, state)` includes that step's mark id (proving the control is not silently ignored).
  - `goalsOnScreen` includes a Focus `doNext` goal step's goal id, so `open-goal` works from the Focus section.
  - the Focus section uses ids disjoint from `next-goal-*`/`next-group-*` (assert no id collision: e.g. the section id is `next-focus`/rows `focus-goal-*`).
  - with `data.focus.state==='prepared'`, the section shows the prepared sentence and a "Choose a new focus" control, no step rows.
  - with `data.focus === null`, no Focus section renders.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.**
  - In `load`, add `api.progress.focus()` to the parallel loads → `data.focus`.
  - Add `focusStepGoals(data)` returning the Focus steps rendered as goal-row-compatible records (each with `id`, `title`/`reason`, and `control` where present). Union it into `listedGoals`, `marksOnScreen`, `questsOnScreen`, `goalsOnScreen` (only on the list path, i.e. when no detail is open).
  - Add `focusCard(data, state)`: a `<section class="card next-focus" id="next-focus">` with heading; doNext/needsInput rows via `goalRow(step, now, { ids: { name: 'focus-goal-'+i, control: 'focus-control-'+i } })`; the optional line (`data.focus.optional`): premium note sentence when `{premium:false}`, else up to 3 upgrade entries (reuse the existing upgrade-entry rendering component if one exists, else a minimal list); a freshness chip; for `prepared`/`completed`/`gone` states the state sentence + a `data-action="clear-focus"` "Choose a new focus" button and an "Open setup" link for prepared.
  - Render `focusCard` at the top of `listView` (before `pinnedCard`).
  - Add view actions: `set-focus` (dataset carries `{target...}` — actually set-focus is driven from detail pages in Task 12; here add `clear-focus` → `await ctx.api.account.setFocus(null); await ctx.reload();`) and wire doNext goal/boss/skill rows to the existing `open-goal`/`goal-boss`/`goal-skill` actions via `data-goal`/`data-boss`/`data-skill` (reuse, do not duplicate navigation).
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green.
- [ ] **Step 5: Commit** — `feat: add the focus section to next steps`.

---

### Task 12: "Set as my focus" entry points

**Files:**
- Modify: `src/renderer/components/goalPanel.js` (`goalPageHead` `before` slot — reached via `headActions(detail)` in `next.js:239`) OR `src/renderer/views/next.js` `headActions` — add the button for quest/diary/unlock/boss-via-goal pages
- Modify: `src/renderer/views/bosses.js` (`detail` :559 — inject into `<span class="boss-head-actions">` :569; add the `set-focus` action :~859 area)
- Modify: `src/renderer/views/next.js` (add the `set-focus` action to the view object)
- Test: `test/renderer/views/next.test.js`, `test/renderer/views/bosses.test.js`

**Interfaces:**
- Consumes: `api.account.setFocus(target, accountId)`.
- Produces: a "Set as my focus" button on each detail page. The button's target: on a goal detail (quest/diary/unlock) `{kind:'goal', goalId: detail.goal.id}`; on a boss page (either the Bosses `detail` or a boss opened via goalPanel) `{kind:'boss', key: <boss key>}` — boss uses the KEY, never the `learn:`/`farm:` goal id. The button reflects current focus (label "Set as my focus" vs a disabled/"Your focus" state when already focused — read from `data.next?.focus?.target` where available, else just offer "Set as my focus").

- [ ] **Step 1: Write the failing tests:**
  - `next.test.js`: a quest goal detail page renders a `data-action="set-focus"` control whose `data-goal` equals the goal id; the `set-focus` action calls `api.account.setFocus({kind:'goal', goalId}, accountId)` then reloads (assert via a fake `api`).
  - `next.test.js`: a boss goal detail page's set-focus control carries the boss KEY (`data-boss-key`), not the `learn:`/`farm:` id, and the action calls `setFocus({kind:'boss', key}, accountId)`.
  - `bosses.test.js`: the Bosses `detail` header renders a `set-focus` control with the boss key; its action calls `setFocus({kind:'boss', key}, accountId)` then reloads.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.**
  - Path A (goal/boss-via-goal): in `next.js` `headActions(detail)` (currently only emits Open-in-Bosses/Slayer for boss/slayer kinds), add a "Set as my focus" button for all focusable kinds (`quest`/`diary`/`unlock`/`bossLearn`/`bossFarm`). For boss kinds emit `data-boss-key="${bossKeyOf(detail.panel)}"` and no `data-goal`; for the others emit `data-goal="${detail.goal.id}"`. Add the `set-focus` action to the `next.js` view object: read the dataset, build the target (`data-boss-key` → `{kind:'boss',key}` else `{kind:'goal',goalId:data.goal}`), `await ctx.api.account.setFocus(target, detail.accountId)`, `await ctx.reload()`, then `focusFirst`.
  - Path B (Bosses view): in `bosses.js` `detail`, add a "Set as my focus" button into `<span class="boss-head-actions">` carrying `data-action="set-focus" data-boss-key="${row.key}"`; add a `set-focus` action to the bosses view object mirroring `boss-favorite` (`:859`) — build `{kind:'boss', key: dataset.bossKey}`, `await ctx.api.account.setFocus(target, data.list.accountId)`, `await ctx.reload()`.
  - Labels only in the view; no account sentences here.
- [ ] **Step 4: Run to verify pass**; `npx vitest run` green.
- [ ] **Step 5: Commit** — `feat: set a focus from boss, quest, diary and unlock pages`.

---

## Final verification (not a task; run before declaring done)

- `npx vitest run` — full suite green (the project's standard is the whole parallel suite passing).
- Launch the app (see the `run` skill) and manually confirm: set a focus from a boss page → the Dashboard one-liner and the Next-steps Focus section appear; a free account focusing a boss shows the Premium note on the optional line only; stale bank data shows the freshness chip; clearing the focus removes both surfaces.
- Do NOT merge to main or publish a release unless the user asks.
