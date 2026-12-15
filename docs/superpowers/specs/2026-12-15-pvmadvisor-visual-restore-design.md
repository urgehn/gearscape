# PvMAdvisor Visual Restore — Design

**Status:** draft, awaiting approval
**Date:** 2026-12-15
**Branch (proposed):** `design/pvmadvisor-look` off `work/live-gear`

## Intent & why

This project began as **PvMAdvisor 1.4.7** (git commit `559b80a` — "Baseline: PvMAdvisor 1.4.7 before rebuild") and was rebuilt from scratch into the current GearScape account-helper app. The rebuild kept PvMAdvisor's base colour tokens but grew its own component styling, so the two apps no longer look alike. The project lead wants GearScape to look **exactly like PvMAdvisor again** — "absolutt alt av design helt likt," with the Boss Prep view called out as the gold standard — while **keeping every current function** (freemium paywall, RuneLite account detection + sync, datasets, themes, auto-update, FAQ).

So this is a **visual restore**, not a feature change: adopt PvMAdvisor's component design language and apply it to the current views and data.

**Scope clarification (2026-12-15).** The lead confirmed GearScape works almost perfectly today — what it lacks is the *finish/polish* PvMAdvisor has. So this is a polish pass over a near-complete app, not a rewrite: keep today's behaviour, lift each view to PvMAdvisor's visual finish. Three concrete wants:
1. **Auto-update that actually fires, "like p2p monitor"** — check-on-launch, background download, restart prompt, served from GitHub. The code for this is already built (`src/main/autoUpdate.js` + `src/main/update.js`, this session). The one remaining blocker is outside the code: it needs a **public GitHub repo** with the release published (the updater points at `urgehn/gearscape`). Creating/publishing that is the lead's step — Claude never pushes or creates the repo.
2. **The theme** — steel & gold (PvMAdvisor's palette) as the default look, premium themes kept.
3. **Select content/assets from PvMAdvisor** — where it improves the finish and does not fight current functions, port useful assets/data (boss portraits, item/skill icons, richer copy) from baseline `559b80a`.

The exact design source of truth is recoverable from git, no guessing:
- `git show 559b80a:src/index.css` — the full design system (2227 lines).
- `git show 559b80a:src/index.html` — the shell skeleton.
- `git show 559b80a:src/renderer.js` — how each view/component is composed (116 KB).

## Goals

- GearScape's shell and every view read as PvMAdvisor: same sidebar (logo + MENU label + nav + version pill + profile chip), same topbar (breadcrumb + global search), same card/badge/bar/hero/modal language, same Boss Prep layout (boss cards with portraits, requirement badges, gear + inventory grids, mechanics, recommended stats).
- Steel & gold (PvMAdvisor's palette) is the **default** look.
- All current functionality is preserved and keeps working.
- All current test invariants stay green (see Constraints).

## Non-goals / anti-goals

- **No rename now.** The app stays "GearScape" in code, title, assets and the live Gumroad product. Rename to "PvM Advisor" is a separate, later job (it touches the live Gumroad product + owner-hash). Decided with the lead.
- **No new features.** PvMAdvisor had Raids and a Leaflet World Map that current GearScape does not; those are features, not current functions, so they are **out of scope**. The restore applies PvMAdvisor's *look* to the views GearScape already has.
- **Keep the premium themes.** Midnight / Verdant / Rose / Ember / Frost stay selectable in Settings; steel & gold is default. So the ported component CSS must be **token-built**, never hard-coded colours, so every theme still applies and still passes per-theme AA.
- No change to the main-process paywall, IPC surface, data pipeline, or the view contract (`{ id, title, actions, inputs, load, render }`).

## Approaches considered

**A — Wholesale revert to PvMAdvisor's renderer.** Bring back `559b80a`'s `renderer.js` + `index.css` and re-wire current data into it. Rejected: throws away the rebuilt feature set and architecture (paywall, sync, themes, the SafeHtml view contract); enormous regression risk.

**B — Design-layer port (chosen).** Keep the current architecture, views and features. Port PvMAdvisor's component library (its `index.css` classes) into the current stylesheet system as the new look, and adjust each current view's markup to emit PvMAdvisor's class structure. Lower risk, preserves functions, achieves "helt likt" visually.

**C — Token-only tweak.** Only change colours/spacing tokens. Rejected: the divergence is in component structure (cards, bars, hero, grids), not just tokens — a token tweak would not make it look like PvMAdvisor.

Chosen: **B**, built view-by-view with Boss Prep as the reference bar.

## Constraints (hard — current test invariants)

PvMAdvisor's `index.css` uses several things the current test suite forbids. The port must **adapt**, not copy blindly:

- `test/renderer/theme.test.js` forbids `filter:`, `backdrop-filter`, `filter: blur`, and `text-shadow` in any stylesheet. PvMAdvisor uses `backdrop-filter: blur(2px)` (`#modal-overlay`), `filter: drop-shadow(...)` (`.bc-caution-badge`), and `text-shadow` (`.inv-qty`). → Drop or replace with box-shadow / solid treatments.
- CSP-clean: no `url()` / `@import` in stylesheets. PvMAdvisor inlines a search-icon as a `background-image: url("data:...svg")` and loads Leaflet via `@import`/CDN. → Use an inline `<svg>` element for the search icon; no Leaflet (World Map is out of scope).
- `--accent-glow` may appear only on `.btn-primary`, `.btn-primary:hover`, `.setup-seg::after`. The port must not spread it.
- Per-theme AA (4.5:1 text, 3:1 line-controls) across all grounds for every theme: all ported component colours come from tokens, so each theme keeps passing. Any new token gets AA-validated for every theme before it ships.
- CSP `script-src 'self'` — no inline scripts (PvMAdvisor used `onclick=` attributes; current uses `data-action` delegation). Ported markup uses the current `data-action`/`data-input` pattern, never inline handlers.
- Files stay LF; the existing view contract and `html`/`toString` escaping are unchanged.

## Design system to port (from `559b80a:src/index.css`)

Tokens are already shared (`--bg-dark:#0f1117`, `--bg-card:#1a2030`, `--gold:#c89b3c`, `--text-secondary:#8a9ab8`, …). The work is the **component layer**:

- Shell: `#sidebar` (220px, logo block, `.nav-section-label`, `.nav-link`/`.active` with gold left-border, `.sidebar-version` pill, `.sidebar-profile`), `#topbar` (54px, `.page-breadcrumb`, global search), `#content` (24px padding).
- Primitives: `.card`, `.badge-*` (gold/green/blue/red/purple/orange pills), `.btn`/`.btn-primary`/`.btn-sm`, `.section-header`/`.section-title`/`.section-desc`, `.note-box`, `.divider`, loading spinner, `.empty-state`.
- Home: `.home-hero` (gradient + greeting + title + actions), `.dev-status-bar`, `.quick-grid`/`.quick-card`, tips.
- Profile: `.profile-header-card`, `.profile-avatar-big`, `.stats-grid`/`.stat-box`, `.skill-grid-full` (8-col), recommendations.
- Boss Prep (reference): `.boss-grid`/`.boss-card` (+ `.bc-portrait`/`.bc-img`/lock overlay/caution badge/`.bc-req-line`/`.bc-tags`), `.boss-detail` (2-col), `.setup-tabs`, `.gear-layout`/`.gear-slot`, `.inventory-grid`/`.inv-slot` (+ tooltip/qty), `.mechanics-list`/`.mechanic-item` (danger bar), `.mistake-list`, `.boss-rec-stats`, `.unlock-banner`.
- Slayer: `.task-grid`/`.task-card`, `.task-detail-grid`/`.td-stat`, block/skip lists.
- Gear Browser: `.gear-filter-bar`/`.filter-btn` (pill filters), `.items-grid`/`.item-card` (icon, tags, price, pro/con, `.value-bar`/`.value-fill`).
- Upgrade Path: `.roadmap-container`/`.roadmap-phase` (timeline), `.roadmap-dot` (done/current), `.roadmap-item`.
- Weakness bars, difficulty pips, goals/budget/unlocks systems, version/changelog, item modal.

## View mapping (PvMAdvisor look → current view, functions kept)

| PvMAdvisor look | Current view | Notes |
|---|---|---|
| Home (hero + quick cards) | `dashboard` | hero + quick-cards styling over current dashboard data |
| My Profile (profile header + stats + skills) | `account` | profile-header-card + stats-grid + skill-grid-full |
| Boss Prep (reference) | `bosses` (+ `bossSearch`) | boss cards w/ portraits, detail, gear + inventory grids, mechanics |
| Slayer Advisor | `slayer` | task cards + detail + block/skip |
| Gear Browser | `bank` / gear listing | item-card grid + filters + value bars |
| Upgrade Path | `upgrades` / `next` | roadmap timeline |
| (version pill → Patch Notes) | app version + changelog | `.sidebar-version` + changelog list |
| — | `quests`, `skilling`, `settings`, `help` | restyle to the same card/badge/section language |
| Raids, World Map | — | out of scope (not current functions) |

Current rich components (`inventoryGrid.js`, `setupDoll.js`, `bossPortrait.js`, `goalPanel.js`, `skillGrid.js`, `taskCard.js`, …) already exist; the port restyles them to PvMAdvisor's classes rather than rebuilding their logic.

## What's left to the builder

- Exact CSS values come verbatim from `559b80a:src/index.css`, adapted for the Constraints above.
- Where a current view shows data PvMAdvisor didn't (e.g. live sync state, paywall locks), style it in the same language (cards, badges, note-box) — a reasonable match, lead's call during build.
- Per-view visual check against PvMAdvisor using the static shell-render harness (serve over localhost, screenshot) before each view is called done.

## Execution

Large, multi-view job. Proposed: `writing-plans` → `subagent-driven-development` on a new branch `design/pvmadvisor-look`, one task per view/component group, each ending with a visual check + the full targeted test + smoke. Boss Prep first as the reference, then the rest.
