# PvMAdvisor Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lift every GearScape view to PvMAdvisor's visual finish — composition, not chrome — while keeping all current behaviour.

**Architecture:** GearScape already descends from PvMAdvisor (`559b80a`) and its shell + shared primitives are already at or ahead of PvMAdvisor. So this is a per-view composition port: adjust each view's render markup to emit the richer PvMAdvisor layout (boss-card tiles, hero, item-card grid, timeline), and add the matching CSS to the existing token-built stylesheets. No new IPC, no data-pipeline change, no view-contract change. Each new fact comes from data the view already loads.

**Tech Stack:** Electron 44, vanilla JS ESM, `html.js` SafeHtml views (`{ id, title, actions, inputs, load, render }`), per-view CSS under `src/renderer/styles/`, Vitest (node env).

**Spec:** `docs/superpowers/specs/2026-12-15-pvmadvisor-visual-restore-design.md`
**Gap analysis (per-file detail, read per task):** `docs/superpowers/specs/2026-12-15-pvmadvisor-gap-analysis.md`

## Global Constraints

- Keep ALL current functionality and behaviour; change only the visual design. No new IPC calls, no view-contract change.
- No `filter:`, `backdrop-filter:`, or `text-shadow:` in any stylesheet (enforced by `test/renderer/theme.test.js`). PvMAdvisor uses some — adapt to `box-shadow` / solid.
- CSP-clean: no `@import` and no external `url()` in CSS; no Leaflet. **Exception:** `data:image/svg+xml,` inline-SVG data-URIs ARE allowed in CSS, and `theme.test.js` (≈L251–257) requires at least one — do NOT remove the existing ones or "clean them up" to inline-only. For NEW icons added in markup, use an inline `<svg>` element.
- Every component colour comes from a CSS token (`var(--...)`); never hard-code a colour. Per-theme AA (4.5:1 text, 3:1 line-controls) must pass for all themes.
- Renderer uses `data-action` / `data-input` delegation with `html.js` (interpolated `${x}` auto-escapes); never inline `onclick=`.
- Steel & gold is the default theme; the premium themes (Ember/Frost/Midnight/Verdant/Rose) stay selectable.
- Do NOT flatten the existing `theme.css` finish (sheen, edge-light, gold corner ring, sliding nav bar, aurora) to match PvMAdvisor's flatter baseline — GearScape is ahead there. Gap-FILL only.
- Global topbar search is OUT of scope (it is new functionality, not polish) unless the lead asks for it.
- LF line endings; small commits; verify with targeted test runs + `npm run smoke` (full parallel vitest is flaky on Windows).

## Review Focus

- **Per-theme AA regression:** a new component colour that passes on steel & gold but fails contrast on Ember/Frost/Midnight/Verdant/Rose. Every task that adds a coloured element adds/extends a `theme.test.js` case over all themes.
- **Invariant leak:** `filter`/`backdrop-filter`/`text-shadow`/`url()` copied verbatim from PvMAdvisor CSS. `theme.test.js` must stay green each task.
- **Functionality regression:** restyled markup drops a `data-action`/`data-input`, a paywall lock, or a loaded datum. Each view task keeps its existing view test green and asserts the actions still render.
- **Responsive / narrow-rail break:** new multi-column grids (boss-card 3-col, quick-grid, item-card grid) collapse correctly at narrow widths and don't break the collapsed sidebar rail.
- **Empty / loading / locked states:** the new compositions still render when data is missing, still loading, or paywall-locked (free tier).
- **No class↔CSS parity test exists.** The only sheet-coverage check is `test/renderer/motion.test.js` ("the stylesheets of the renderer are all loaded by a module") — it verifies every `styles/*.css` is imported, nothing more. A new class with no CSS rule, or a CSS rule for a class no longer emitted, is NOT auto-caught. The per-task visual check PLUS a reviewer eyeballing class↔CSS parity is the real acceptance gate, not a unit test. Note also: `theme.test.js` is not only an invariant guard — it hard-codes structural `styleOf()` assertions on specific current markup that THROW when a rule is deleted, so any task that changes that markup must migrate the matching assertions (called out per task).

---

## Task 1: Shared primitives + shell gap-fill

**Files:**
- Modify: `src/renderer/styles/app.css`, `src/renderer/styles/theme.css`
- Modify: `src/renderer/components/appVersion.js`
- Test: `test/renderer/theme.test.js`, `test/renderer/components/appVersion.test.js` (or nearest existing)

**Interfaces:**
- Produces: the `.sidebar-version` badge look (`.app-version` + `.sv-dot`), the 4 primitive gap-fills, and the slightly stronger active-nav wash — all consumed visually by later tasks. No JS signature changes.

See gap analysis areas "App shell" and "Shared design primitives" for the exact per-file rules (sv-dot spec, badge padding/border via `--gold-rgb`, the 4 missing primitives, `--accent-soft` nav wash).

- [ ] **Step 1: Write the failing test** — in `appVersion.test.js`, assert `versionLine()` output contains `class="sv-dot"` and keeps `data-action="about"` and `data-short`.
- [ ] **Step 2: Run it, verify it fails** — `npx vitest run test/renderer/components/appVersion.test.js`
- [ ] **Step 3: Implement** the `.sv-dot` span in `appVersion.js` and the badge/dot CSS in `app.css`; raise the active-nav wash via token in `theme.css`; fill the 4 primitive gaps. No hard-coded colours.
- [ ] **Step 4: Run** `npx vitest run test/renderer/components/appVersion.test.js test/renderer/theme.test.js` — expect PASS (incl. all-theme AA + no-filter invariants).
- [ ] **Step 5:** `npm run smoke` → `SMOKE OK`.
- [ ] **Step 6: Commit** `feat: PvMAdvisor version badge + primitive gap-fills`.

## Task 2: Boss Prep — main list

> **Lead decision pending (list layout)** — see "Open decisions" at the foot. PvMAdvisor tile grid vs keep the current compact rows. This task is written for the **tile grid**; if the lead keeps rows, it shrinks to compact-row polish (card hover, portrait, tags) with the SAME preservation rules below.

**Files:**
- Modify: `src/renderer/views/bosses.js`, `src/renderer/components/bossRow.js` (ADD a tile renderer — keep all existing exports), `src/renderer/components/bossPortrait.js`, `src/renderer/styles/bosses.css`, `src/renderer/styles/boss-rows.css`
- Test (migrate): `test/renderer/views/bosses.test.js`, `test/renderer/components/bossRows.test.js`, `test/renderer/views/dashboard.test.js`, `test/renderer/theme.test.js`

**Interfaces:**
- Consumes: boss list data `load()` already returns (unchanged).
- Produces: a `.boss-grid` of `.boss-card` tiles (`.bc-portrait`/`.bc-img`, lock overlay, `.bc-caution-badge`, `.bc-req-line`, `.bc-tags`) for the MAIN bosses list.
- **MUST PRESERVE (hard — verified against code):**
  - `bossRow.js` keeps exporting `bossFacts` and `openButton` (`dashboard.js:18` imports them for the Dashboard ready/favorite rows) plus `compactRow`, `favoriteStar`, `whyOf` (bosses.js:22). Do NOT delete `bossRow.js` or `boss-rows.css`; the Dashboard renders `.boss-row`/`.boss-head`/`.boss-portrait-row`.
  - The exact `bosses.actions`/`bosses.inputs` contract that `bosses.test.js:161` asserts: actions keep `boss-more` and `boss-favorite`; inputs keep the 4. Fold the "why" line INTO the tile with the same `boss-more` expand / `aria-expanded` behaviour — do not drop it.
  - Paywall/free-tier lock classes + `data-action` selection.
- **`theme.test.js` edit required:** its `describe('the boss list')` block (L387–460) and the ready-boss tile assertions (L498–505) hard-code `.boss-row`/`.boss-name`/`.boss-readiness`/`.boss-portrait-row` via `styleOf()` (throws on a deleted rule). Rewrite the list-specific assertions to the new tile markup, and KEEP the `.ready-bosses .boss-head`/`.boss-portrait-row` assertions the Dashboard still relies on.

See gap analysis area "Boss Prep" (list portion) for the tile structure and the `filter: drop-shadow` → `box-shadow` adaptation on the caution badge.

- [ ] **Step 1:** Write the new failing assertions in `bosses.test.js`: list render contains `.boss-grid`/`.boss-card`/`.bc-portrait`; a locked boss still renders its lock + `data-action`; a tile still exposes `data-action="boss-more"` with `aria-expanded`. Do NOT change the `actions`/`inputs` equality list (L161) — `boss-more` stays.
- [ ] **Step 2:** Run `npx vitest run test/renderer/views/bosses.test.js` — verify the NEW assertions fail.
- [ ] **Step 3:** Implement the tile grid in `bosses.js` + an additive tile renderer in `bossRow.js` + `bosses.css`; portrait 90px; lock overlay; caution via `box-shadow`; fold the why-line under `boss-more`. Keep every export and the Dashboard row path.
- [ ] **Step 4:** Migrate the `theme.test.js` boss-list block + the `bosses.test.js`/`bossRows.test.js` assertions tied to old list markup (keep Dashboard-shared ones). Run `npx vitest run test/renderer/views/bosses.test.js test/renderer/components/bossRows.test.js test/renderer/views/dashboard.test.js test/renderer/theme.test.js` — PASS.
- [ ] **Step 5:** Visual check (serve + screenshot the list, incl. a locked boss) + reviewer eyeballs class↔CSS parity + `npm run smoke`.
- [ ] **Step 6: Commit** `feat: Boss Prep boss-card tile grid (Dashboard row path preserved)`.

> **Boss Prep detail is split into T3a/T3b/T3c.** The detail is a ~26-change rewrite across `bosses.js` + 7 components + `bosses.css`/`theme.css`/`setup.css` and migrates many assertions in the 2391-line `bosses.test.js` (`.boss-detail-head`, `.boss-levels`, `boss-level-met/short/unknown`, `.boss-readiness`, `.boss-group-title`). One diff is too big to review; each sub-task carries its own test migration. See gap analysis area "Boss Prep" (detail portion) for which current component maps to which PvMAdvisor block.

## Task 3a: Boss Prep detail — title card + rec-stat strip + weaknesses

**Files:**
- Modify: `src/renderer/views/bosses.js`, `src/renderer/components/reqLines.js`, `src/renderer/styles/bosses.css`, `src/renderer/styles/theme.css`
- Test (migrate): `test/renderer/views/bosses.test.js`, `test/renderer/theme.test.js`

**Interfaces:**
- Consumes: selected-boss data `load()` returns + Task 2's grid.
- Produces: boss page head = title card with 72px portrait, a `.boss-rec-stats` strip (`.brs-item` met/unmet), weaknesses in two columns. Keep live-account readiness + all `data-action`/`data-input`.
- `theme.test.js` edit: migrate the detail-head assertions (`.boss-detail-head`, `.boss-levels`, `boss-level-met/short/unknown`) to the new head markup; keep what survives.

- [ ] **Step 1:** Failing test — selected-boss render contains the title card + `.boss-rec-stats`/`.brs-item` + 2-col weaknesses; readiness data still shown.
- [ ] **Step 2:** Run, verify fail.
- [ ] **Step 3:** Implement head + rec-stat strip + weaknesses; tokens only; no `text-shadow`.
- [ ] **Step 4:** Migrate the affected `theme.test.js`/`bosses.test.js` head assertions; run `npx vitest run test/renderer/views/bosses.test.js test/renderer/theme.test.js` — PASS.
- [ ] **Step 5:** Visual check (serve + screenshot a boss head, incl. unmet reqs) + `npm run smoke`.
- [ ] **Step 6: Commit** `feat: Boss Prep detail head + rec-stat strip`.

## Task 3b: Boss Prep detail — unlock banner + mechanics/mistake lists

**Files:**
- Modify: `src/renderer/views/bosses.js`, `src/renderer/components/unlockNudge.js`, `src/renderer/styles/bosses.css`
- Test (migrate): `test/renderer/views/bosses.test.js`, `test/renderer/theme.test.js`

**Interfaces:**
- Produces: a `.unlock-banner` (locked/caution/ready) above the page, and any mechanics/mistake content styled as `.mechanics-list`/`.mechanic-item` (danger bar) + `.mistake-list`. If a boss has no such data, render nothing there — do NOT invent data.
- `theme.test.js` edit: the current `.boss-readiness` assertions (L455–456) are superseded by the unlock-banner; migrate them.

- [ ] **Step 1:** Failing test — render contains `.unlock-banner` with the correct state class; a mechanics list appears only when data exists.
- [ ] **Step 2:** Run, verify fail.
- [ ] **Step 3:** Implement; danger bar via solid colour; tokens only.
- [ ] **Step 4:** Migrate the `theme.test.js` readiness→unlock-banner assertions; run both suites — PASS.
- [ ] **Step 5:** Visual check (locked + ready boss) + `npm run smoke`.
- [ ] **Step 6: Commit** `feat: Boss Prep unlock banner + mechanics lists`.

## Task 3c: Boss Prep detail — setup tabs + 2-col gear + inventory block

**Files:**
- Modify: `src/renderer/views/bosses.js`, `src/renderer/components/setupPanel.js`, `invPanel.js`, `inventoryGrid.js`, `prayerCard.js`, `setupDoll.js`, `gettingThere.js`, `src/renderer/styles/bosses.css`, `src/renderer/styles/setup.css`
- Test (migrate): `test/renderer/views/bosses.test.js`, `test/renderer/theme.test.js`

**Interfaces:**
- Produces: a `.setup-tabs` bar + a 2-col block of gear (`.gear-layout`/`.gear-slot`) and `.inventory-grid`/`.inv-slot` (qty WITHOUT `text-shadow` — solid/outline). Keep live-account gear, setup switches (`data-input`), paywall, and all current setup behaviour.

- [ ] **Step 1:** Failing test — render contains `.setup-tabs`, `.inventory-grid`, `.gear-layout`; setup-switch `data-input` + live-gear path survive.
- [ ] **Step 2:** Run, verify fail.
- [ ] **Step 3:** Implement the 2-col composition across the named components; inventory qty without `text-shadow`.
- [ ] **Step 4:** Migrate affected assertions; run both suites — PASS.
- [ ] **Step 5:** Visual check (serve + screenshot gear+inventory, incl. a locked one) + `npm run smoke`.
- [ ] **Step 6: Commit** `feat: Boss Prep 2-col gear + inventory block`.

## Task 4: Dashboard composition

**Files:**
- Modify: `src/renderer/views/dashboard.js`, `src/renderer/styles/dashboard.css` (exists — do NOT create a second sheet; that would fail `motion.test.js`'s sheet-coverage check unless imported)
- Test: `test/renderer/views/dashboard.test.js`, `test/renderer/theme.test.js`

**Interfaces:**
- Consumes: data `dashboard.load()` already returns (unchanged).
- Produces: `.home-hero` (greeting/title/actions) + status strip + `.quick-grid`/`.quick-card` + tip rows, wrapping the existing news/task/favorites/next/ready sections. Keep every `data-action`.
- Dashboard's ready/favorite rows import `bossFacts`/`openButton` from `bossRow.js` and render `.boss-row`/`.boss-head`; Task 2 preserves those, so this task only wraps the existing sections in the hero + quick-grid — it does not touch the row rendering. (Runs AFTER Task 2 so the shared `bossRow.js` is settled.)

See gap analysis area "Dashboard view" — hero, status bar and quick-cards render only from already-loaded data; no new IPC.

- [ ] **Step 1:** Write failing test — asserts dashboard render contains `.home-hero`, `.quick-grid`, and that the existing sections' `data-action`s still appear.
- [ ] **Step 2:** Run, verify fail.
- [ ] **Step 3:** Implement hero + status + quick-grid in `dashboard.js` + CSS. Hero gradient via tokens; no `text-shadow`.
- [ ] **Step 4:** Run `npx vitest run test/renderer/views/dashboard.test.js test/renderer/theme.test.js` — PASS.
- [ ] **Step 5:** Visual check + `npm run smoke`.
- [ ] **Step 6: Commit** `feat: PvMAdvisor-style Dashboard hero + quick-grid`.

## Task 5: Upgrades + Bank + Next finish

**Files:**
- Modify: `src/renderer/views/upgrades.js`, `bank.js`, `next.js`; their styles; `src/renderer/components/itemIcon.js`, `goalPanel.js`/`goalRow.js`
- Test: `test/renderer/views/upgrades.test.js`, `bank.test.js`, `next.test.js`, `theme.test.js`

**Interfaces:**
- Consumes: data each view already loads (unchanged).
- Produces: Bank/gear → `.item-card` grid w/ `.value-bar`/`.value-fill` behind `.filter-btn` pills; Upgrades → vertical `.roadmap`-style timeline per price band; Next → status dot + kind badge on goal rows.

See gap analysis area "Upgrades + Next + Bank/Gear" (CSS-first; small additive spans/classes).

- [ ] **Step 1:** Write failing tests — Bank render contains `.item-card`/`.value-fill`; Upgrades render contains the timeline rail class; Next render contains the status-dot + kind-badge classes; all keep their `data-action`s.
- [ ] **Step 2:** Run, verify fail.
- [ ] **Step 3:** Implement across the three views + CSS. Value-fill gradient via tokens.
- [ ] **Step 4:** Run the three view tests + `theme.test.js` — PASS.
- [ ] **Step 5:** Visual check (serve + screenshot each) + `npm run smoke`.
- [ ] **Step 6: Commit** `feat: item-card grid, value bars, upgrade timeline`.

## Task 6: Account + Slayer small gaps

**Files:**
- Modify: `src/renderer/views/account.js`, `src/renderer/styles/account.css`, `src/renderer/views/slayer.js`, `src/renderer/components/taskCard.js`, `src/renderer/styles/slayer.css`, `theme.css`
- Test: `test/renderer/views/account.test.js`, `slayer.test.js`, `theme.test.js`

**Interfaces:**
- Produces: header-card spacing + three-column stat row with a stat icon (Account); current-task facts row restyled as a stat grid (Slayer). No task catalogue / block-skip (no such data — do not invent). Keep account detection/manual-pick/sync and live-task behaviour.

See gap analysis areas "Account/Profile view" and "Slayer view".

- [ ] **Step 1:** Write failing tests — Account render contains the stat-icon element; Slayer render contains the restyled facts-grid class; both keep their `data-action`/`data-input`.
- [ ] **Step 2:** Run, verify fail.
- [ ] **Step 3:** Implement. CSS/markup only.
- [ ] **Step 4:** Run both view tests + `theme.test.js` — PASS.
- [ ] **Step 5:** Visual check + `npm run smoke`.
- [ ] **Step 6: Commit** `feat: Account stat row + Slayer facts polish`.

## Task 7: Secondary views polish (quests / skilling / settings / help)

**Files:**
- Modify: shared CSS (`app.css`/`theme.css`) + minimal per-view markup in `quests.js`, `skilling.js`, `settings.js`, `help.js` and their components
- Test: `test/renderer/views/quests.test.js`, `skilling.test.js`, `settings.test.js`, `help.test.js`, `theme.test.js`

**Interfaces:**
- Produces: a consistent `.section-header` (22px/800 title + `.section-desc`), card padding/`--radius-lg`, and pill-badge usage applied once in shared CSS so these views match the rest. Settings keeps theme picker + premium gating; Help keeps the FAQ.

See gap analysis area "Secondary views" (five shared polish points; mostly shared CSS, not per-view rewrites).

- [ ] **Step 1:** Write failing test — assert each view renders a `.section-header`/`.section-title`; Settings still renders the theme picker + premium gate; Help still renders the FAQ items.
- [ ] **Step 2:** Run, verify fail.
- [ ] **Step 3:** Implement shared polish + minimal per-view hooks.
- [ ] **Step 4:** Run the four view tests + `theme.test.js` — PASS.
- [ ] **Step 5:** Visual check (serve + screenshot each) + `npm run smoke`.
- [ ] **Step 6: Commit** `feat: consistent section headers + badge polish on secondary views`.

## Task 8: Auto-update UX polish

**Files:**
- Modify: `src/renderer/frame.js` (update banner copy/timing), possibly `src/main/autoUpdate.js`
- Test: `test/renderer/frame.test.js`, `test/main/autoUpdate.test.js`

**Interfaces:**
- Produces: cleaner "immediate, p2p-monitor-like" banner wording + check-on-launch feel. No behaviour change beyond copy/timing. The missing public repo is the lead's step — out of scope here.

See gap analysis area "assets/content + auto-update finish" (UX polish list only).

- [ ] **Step 1:** Write failing test — `frame.test.js` asserts the refined banner copy for the idle/downloading/error states.
- [ ] **Step 2:** Run, verify fail.
- [ ] **Step 3:** Implement the copy/timing polish. Keep the 3-state machine + install flow.
- [ ] **Step 4:** Run `frame.test.js` + `autoUpdate.test.js` — PASS.
- [ ] **Step 5:** `npm run smoke`.
- [ ] **Step 6: Commit** `feat: polish auto-update banner copy`.

---

## Self-review notes

- Spec coverage: auto-update (T8 + the repo blocker noted as lead's step), theme/steel-&-gold default (global constraint + every task uses tokens), content/assets (gap analysis found nothing to port — GearScape is a superset; recorded, no task needed), Boss Prep "perfect" (T2 + T3a/b/c, the centerpiece), all current views polished (T1–T8).
- Order: T1 foundation → **T2 + T3a/T3b/T3c Boss Prep (lead's priority)** → T4 Dashboard → T5 Upgrades/Bank/Next → T6 Account/Slayer → T7 secondary → T8 auto-update.
- **Coupling (corrected after review):** tasks are NOT all independent after T1. T2 touches `bossRow.js`, which the Dashboard (T4) imports, so T2 lands before T4 and must preserve the shared exports + `.boss-row` CSS + the `boss-more` fold. T3a/b/c share `bosses.js` + `bosses.test.js`, so they run in sequence (a/b/c), not in parallel. The remaining view tasks (T5–T8) are independent of each other once T1 is in.
- Each view task gates on its own view test + `theme.test.js` (all-theme AA + invariants, with the migrated structural assertions) + smoke + a visual check. **The visual check + a reviewer eyeballing class↔CSS parity is the real acceptance** — no test enforces that parity.

## Open decisions (lead)

1. **Boss Prep main-list layout (shapes T2).** PvMAdvisor's boss list is a 3-column grid of tall tiles with a 90px portrait. GearScape's current list is a compact one-line-per-boss table across 71 bosses with KC/gear/GP fact columns + an inline expand. The tile grid is prettier (the look the lead admired) but shows far fewer bosses per screen and reflows the fact columns into wrapped chips. No data is lost (chips + kept `boss-more` fold), but scanning all 71 means more scrolling. Options: (a) tile grid, (b) keep compact rows + lighter polish, (c) compact tiles (middle). Pending the lead.
2. **Global topbar search.** PvMAdvisor has one; GearScape does not. It is new functionality (search handler + result list + wiring), not polish, so it is OUT of this plan unless the lead wants it added as a separate task.
