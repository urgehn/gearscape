# GearScape "Focus" — design

**Status:** design, awaiting approval. No product code written.
**Author:** Claude (Opus 4.8), from a ChatGPT product proposal verified against the codebase on 2026-12-15.

## Intent and why

GearScape computes, for every boss/quest/diary/unlock, whether the account is ready and what it still needs. But the player has no way to say "this is the one I'm working toward right now." Everything is a flat catalogue of candidates. **Focus** lets the player pick **one** of those targets and see a short, living, fully-derived plan of what to do next for it — reusing data the app can already prove, never a manual to-do list.

The name is **Focus**, not Goals: the engine already calls every candidate a "goal"; Focus is the one the player actively cares about.

## Approach (chosen)

Build Focus as **one thin layer over the existing goal engine and readiness model**, not a new planner.

- The only thing persisted is the player's choice (`manual.focus`, per account).
- The plan, its order and its completion state are **recomputed every sync** from live account data, so it can never drift from bank/quests/levels.
- Every row in the plan opens an **existing** destination (goal detail, Bosses, Setup, Skilling). No new free-floating advice.

Approaches rejected: (a) a new standalone goal/planner subsystem — duplicates the mature engine in `src/shared/progress/goals.js` and would drift from it; (b) persisting the computed plan/steps — would drift from live data and invite manual checkboxes.

## Scope

### V1 targets (valid Focus kinds)
- **Boss prep** — e.g. "Prepare for Vorkath".
- **A specific quest.**
- **A specific Achievement Diary tier.**
- **A specific unlock milestone** (e.g. Slayer helmet), limited to milestones in `data/milestones.json`.

### Non-goals / anti-goals (explicitly out of V1)
- "Learn boss X" as a *completed* state — the app can prove *prepared* (and maybe kill count), not that the player learned the boss. Boss focus ends at **Prepared**, never **Completed**.
- "Farm boss X" — an ongoing wish, no natural end.
- "Earn GP" — a prioritisation lens, not a verifiable plan until the player names an amount and GP data is fresh. Deferred to a later version as a separate intent.
- Multiple active focuses, history, manual ordering, or any user-owned checkboxes.

Deliberately narrow: GearScape stays an honest advisor reading local account data, not a to-do app.

## Global constraints (verified facts the build must honour)

- **Main-authoritative.** Goals are built only in the main process (`engines.js` `buildProgress` ~:1664 → `buildGoals` `goals.js:679`), cached per `progressKey`. The renderer gets them via IPC (`gs:progress:*`, `preload.js`). A FocusPlan that needs leaves/dependencies runs **main-side** (new builder + IPC), not in the renderer.
- **Honest data / freshness.** If critical sources are old, the plan shows the same freshness signal already used elsewhere (`freshnessChip.js` `isStale`/`ageText`/`staleChip`, exported, generic). The plan must not look authoritative on week-old bank data. Note `oldestStale`/`CRITICAL_SECTIONS` in `frame.js:66` is module-private and covers bank/equipment/inventory — export or move to `freshnessChip.js` to reuse; the boss view currently receives only *bank* age, not worn-gear/inventory age.
- **Copy voice.** Short, plain, human, not AI-sounding. Every sentence about the account is a catalogue Reason (`setup/reasons.js`); the view writes only headings and control labels. Any new plan label beyond a heading needs a Reason minted main-side.
- **Paywall unchanged** (see Free/Premium).
- Text files LF; small commits; full Vitest suite green.

## Data model

Focus belongs to the **account**, not global settings (verified: favourite bosses are global `settings.js`; only `manual.*` is per-account — `account.js:114`, `accountStore.js`). Two accounts each keep their own focus.

```js
// account.manual.focus — the ONLY persisted part. null when no focus.
manual.focus = {
  v: 1,
  target:
    | { kind: 'boss',  key: 'vorkath' }          // boss KEY, never a goal id (see below)
    | { kind: 'goal',  goalId: 'quest:dragon-slayer-ii' }   // quest / diary / unlock
    | { kind: 'goal',  goalId: 'unlock:slayer-helmet' },
  setAt: <epoch ms>,
}
```

**Boss focus keys on the boss key, not a goal id.** Verified correction: boss goal ids are **unstable** — `learn:<key>` flips to `farm:<key>` once kc > 0 (`goals.js:462-495`), and the goal vanishes if kc > 0 with no gp/h rate or `entry.hard` isn't an array. A pinned `learn:vorkath` would silently dangle. Store the boss key; resolve either prefix (or none) at plan time.

### Persistence plumbing (these are required — not automatic)
- `emptyAccount().manual` (`account.js:104`) gains `focus: null`.
- `cleanManual` (`accountStore.js:49`) must whitelist `focus` (validating shape/`v`), else it is **silently dropped on every load** (`revive`) and on every `setManual` write. `v:1` is a new convention; nothing reads it yet — keep it for forward-compat, drop an unknown `v`.
- A **dedicated validated setter** `setFocus(accountId, target|null)` + IPC channel (mirror `setUnlock`/`setQuest` at `ipc.js:288-315`, `accountStore.js:278/302`): the `accountId === activeId()` guard, validate the target exists against datasets (boss key / `engines.questKnown` / milestone id / diary area+tier), return the updated manual slice, bump revision, notify via `account-changed`. **Do not** route focus through the open `setManual` patch (it forbids validated fields for this reason).
- **Merge (rsn → hash):** `absorb()` (`accountStore.js:106-124`) rebuilds `manual` from an explicit field list → `focus` is **erased for both** today unless a line is added. Rule: `target.focus ?? shadow.focus` (hash account's choice wins; otherwise carry the rsn choice). A carried stale focus must be tolerated by the recompute (treat vanished/finished target as "no focus", don't crash, don't delete).
- **Account switch** needs no clearing (focus lives in the account file; renderer re-reads on `account-changed`). Any in-memory cache keyed by accountId.

## FocusPlan (derived, main-side)

```
FocusPlan {
  target
  state: 'active' | 'needs-input' | 'ready'/'prepared' | 'completed'
  freshness            // reuse staleChip inputs
  doNext:    [0..3 actionable steps]     // each opens an existing destination
  needsInput:[0..n]    // existing mark / questState controls for unknowns
  optional:  [0..3]    // existing upgrades for this target — PREMIUM-ONLY line
}
```
**"Waiting on" is folded into V1** (user decision): no separate bucket. Blockers that are waiting on something else (e.g. "Requires a suitable Slayer task", a prerequisite goal) surface inside `doNext`/`needsInput`, derived from the existing group `almost` and from unmet `leaf`s that name `leaf.goal` (`goals.js:653`). No new engine state for it.

### Derivation rules
- **Quest / diary / unlock focus:** use the existing `GoalRow` and its requirement leaves directly (`goalRow()` `goals.js:238`, `leavesOf` :89). A hard unmet leaf that names another goal (`leaf.goal`) becomes a step linking to that goal. Completion = the goal's own `done === true`.
- **Boss focus:** use the readiness row (`buildReadiness` `readiness.js`), setup coverage and travel. End state is **Prepared**, derived as: `state === 'ready'` **AND** `unknowns` empty **AND** `gear !== null` **AND** coverage above the thin-coverage threshold already used by commit `2f27373` (reuse it, don't duplicate). Verified correction: `ready` alone is **not** proof — unknown bank leaves `ready` with `gear === null`; skilling bosses have `gear === null`; low coverage is not a caution.
- **Unknown state:** show the existing `mark`/`questState` control; never count as done or not-done.
- **Gear:** exactly one synthetic "Review your setup — bank covers N of M slots" step, never an auto buy-list.
- **Freshness:** reuse the shared signal; the plan is not authoritative on stale critical data.
- **Completed/Prepared screen:** state it plainly ("Preparation complete — no remaining access or setup gap"), offer "Open setup" + "Choose a new focus". **Never auto-select the next focus.**

## UI

- **Dashboard** — a one-line Focus summary ("Your focus — Prepare for Vorkath · 2 verified things to do · Bank data 7d old · [Open plan] [Change]"). Slot: between `taskPart` and `quickPart` (`dashboard.js:300`). There is **no "Slayer card"** — `taskStrip` is a one-line strip that can render nothing (slayer null); the summary must tolerate its absence and must **not** reuse `statusPart`'s next-steps count (capped at 5). Data already on the dashboard via `api.progress.next()` — no new IPC for the summary.
- **Next steps** — a Focus section at the top, reusing `goalRow`, `groupCard`, `pinnedCard` patterns (`next.js:188-218`). **Must** (a) extend `listedGoals()`/`marksOnScreen`/`questsOnScreen`/`goalsOnScreen` (`next.js:92-156`) so the section's controls aren't silently ignored, and (b) use a distinct DOM id prefix (e.g. `focus-…`) to avoid duplicate `data-goal`/id collisions and focus-restore bugs with the group cards.
- **Entry points** — "Set as my focus" on boss / quest / diary / unlock detail pages, calling the new `setFocus` channel.
- Reuse navigation patches: `nextGoalPatch`, `openBossPatch`, `openSkillPatch`.

## Free / Premium

- **Focus is free.** Choosing a focus, the plan, readiness, requirement steps, setup coverage and quest/diary progress are all free (readiness rows are built ungated, `engines.js:818`; locked paid bosses already show readiness + gear coverage free, `bosses.js:562`).
- **The "Optional equipment improvements" line is Premium-only** (user decision). Verified why: the whole Upgrades list is `{ locked: true }` for free users and is account-wide, built over paid bosses (`engines.js:1372`); a free per-boss upgrade line would leak paid-boss data. So in a free Focus, the optional line shows a quiet "Full equipment suggestions are Premium" note; everything else in the plan is free. For Premium, filter upgrades to the target: by boss via `entry.at.some(a => a.activityId === 'boss:<key>')` (goal-filtering only reaches `earn` entries, whose `goalId` is `unlock:<id>`; buy/save entries have `goalId: null`). Multi-boss pages map imperfectly via a label heuristic (`bossOf` `upgrades.js:131`) — acceptable, note it.
- Locked-boss full setup / inventory / routes stay Premium, unchanged. The Focus card explains the lock plainly, never making the plan's free requirements unreadable.

## Left to the plan/builder
- Exact copy strings (minted as Reasons main-side).
- The `doNext` ranking / "0..3 actionable" selection (reuse `rank.js` `stepOrder`/`closest` where possible).
- Whether the FocusPlan is a new `api.focus.plan(accountId)` IPC or an extension of `api.progress.next()`.
- Test fixtures (follow `test/shared/progress/goals.test.js`).

## Reusable foundation (verified)
`buildGoals`/`goalRow`/`leavesOf`/`withLeads` (`goals.js`); `engines.goal` + `gs:progress:goal` IPC; `goalPanel`/`components/goalRow.js` (control, questState, mark); `rankGoals`/`closest`/`stepOrder` (`rank.js`); `accountStore.js` `storeManual`/`setUnlock`/`setQuest`/`cleanManual`/`absorb`; `buildReadiness` + gear coverage; `freshnessChip.js`; `bosses.js` locked-boss pattern + `freeTier.isTasteBoss`; `UpgradeEntry.at[].activityId`/`goalId`.

## Approval point
V1 is approved if these stand (all currently green against the code): name **Focus**; **one** active per account; kinds **boss / quest / diary / unlock** only; plan **fully derived** (no checkboxes, no auto-next); optional-upgrades line **Premium-only**; "Waiting on" **folded into** Do-next/Needs-answer.
