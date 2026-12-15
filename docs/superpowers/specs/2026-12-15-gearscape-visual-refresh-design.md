# GearScape Visual Refresh — Design

**Date:** 2026-12-15
**Status:** approved (owner gave full creative latitude: "frie tøyler … lag det beste")
**Branch:** work/live-gear

## Intent & why

The owner feels the current theme looks "litt off / litt stygt" and wants GearScape to read as modern and professional. Three things were asked for, in the owner's words:

1. A **redesign / modernization** of the look — bolder effects, a more premium feel.
2. **More premade themes** to switch between (the theme system already exists; the owner wants more choices).
3. An **opening animation** every time the app launches — the logo "comes alive" and shows briefly before the app itself appears. ("Det ville vært drit fett.")

The look is the product's first impression and the thing a buyer sees before anything works. A confident launch animation and a richer palette raise the perceived quality of a $7 paid app at almost no functional risk, because every change here is reversible (branch-local, not pushed) and the palette is guarded by an automated AA-contrast test.

## What exists today (so the refresh builds on it, not over it)

- **Token system** (`src/renderer/styles/theme.css`): a dark "steel & gold" identity built from CSS custom properties — surfaces (`--surface-*`), one gold accent with soft/glow forms (`--accent*`), four durations + easings (`--dur-*`, `--ease-*`), a staggered view-entrance system (`--enter-*`), radii, shadows. Thoughtful and AA-tested.
- **Theme switching** (`src/shared/themes.js`, `src/renderer/theme.js`, `themes.css`): `THEMES` lists `default` (free), `ember`, `frost` (premium). Each non-default theme is a palette that overrides the base colours under `:root[data-theme='<id>']`; the derived tokens follow through `var()`. Picker lives in Settings; premium themes gate behind unlock (`isPremiumTheme`, `src/shared/licensing/freeTier.js`).
- **Guard:** `test/renderer/theme.test.js` holds every theme's text to AA (4.5:1) on every surface, checks tokens exist/in order, and checks the stylesheets load nothing the CSP would refuse. Any palette change that breaks contrast fails the suite.
- **Motion** (`src/renderer/styles/motion.css`): the entrance/stagger and press/hover motion, all keyed off the `--dur-*`/`--ease-*`/`--enter-*` tokens. Honors `prefers-reduced-motion`.
- **Shell** (`src/index.html`): `#app` = sidebar + main; no splash element today. The `BrowserWindow` has `backgroundColor: '#0f1117'` and shows immediately (no `ready-to-show` gate, no splash).
- **Logo assets** (`assets/logo-mark.png` 40×40-ish gold hex + steel helmet/sword/shield; `assets/logo-wordmark.png` "GearScape", steel + gold). Imported in `src/renderer/index.js` as webpack URLs, drawn in the sidebar head (`frame.js` `sidebarLogo`).
- **CSP** (`src/index.html`): `script-src 'self'` (no inline scripts — splash logic must live in the bundle), `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: …wiki…` (the PNG logos and inline/data SVG are fine).

## Approaches considered

**For the opening animation:**

- **A separate splash `BrowserWindow`** (frameless, shown before the main window). Rejected: a second window, its own HTML/bundle, and timing/IPC to hand off to the main window — heavy and flash-prone, for no visual gain over an in-page overlay.
- **In-renderer splash overlay (chosen).** A full-screen layer inside the existing page, above `#app`, that animates the logo then fades out to reveal the app. One page, no extra window, no IPC; the window's dark `backgroundColor` already prevents a white flash; it composes with the app's existing staggered entrance (the app rises in as the splash lifts). Driven by the existing bundle (`index.js`), styled by a new stylesheet.

**For "modernize the theme":**

- **Replace the identity** (new palette, new type, new layout). Rejected: the steel-&-gold identity matches the logo and the brand; throwing it out is high-risk taste-gambling while the owner sleeps, and discards the AA-tested token work.
- **Enrich the existing identity (chosen).** Keep steel & gold, but deepen it: richer layered surfaces (a faint vertical gradient on the page ground), stronger but still-tasteful accent glow on the primary button / active nav / focused control, a crisper hairline, and snappier, bolder entrance motion. Plus **more premium themes**. This is a polish pass the AA test keeps honest, not a rewrite.

## The design

### 1. Opening animation (splash)

- A `#splash` overlay is added to `src/index.html` as the last child of `<body>` (over `#app`), holding the logo **mark** and **wordmark** (same assets as the sidebar). It starts visible; the page paints it immediately on the window's dark ground, so there is no blank/white flash.
- **Sequence** (~1.8 s total, tuned in build against the live preview):
  1. **Mark in** (~0 – 520 ms): scales from ~0.82→1 and fades 0→1 on `--ease-out`, with an accent glow that blooms then settles.
  2. **Light sweep** (~260 – 900 ms): a soft diagonal highlight passes once across the mark (a masked gradient), the "comes alive" beat.
  3. **Wordmark in** (~520 – 900 ms): fades and rises ~10px into place beneath the mark.
  4. **Hold** (~900 – 1300 ms).
  5. **Lift out** (~1300 – 1800 ms): the whole splash fades to 0 and scales up ~1.03; as it clears, the app underneath runs its normal staggered entrance, so the two read as one motion. The element is then removed from the DOM.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no scale/sweep/stagger — the logo appears at rest, holds briefly, and the splash cross-fades out. Still a moment, no movement.
- **Smoke run** (`window.gearscape.smoke`): the splash is removed instantly (no delay, no animation) so the view-sweep smoke check is unaffected and reaches no network.
- **Driver:** a small `splash` module invoked from `index.js` at startup; it adds a state class, listens for the final animation's end (with a timeout fallback so a missed event can never strand the overlay), then removes `#splash`. No inline script (CSP). CSS lives in a new `src/renderer/styles/splash.css`, imported like the other sheets.
- **Never blocks interaction:** the app boots and becomes usable underneath; the splash is purely visual and `pointer-events: none` once lifting. If anything throws, the overlay is removed and the app is unaffected.

### 2. More premade themes

Add premium themes to `THEMES`, each a palette override in `themes.css`, each automatically held to AA by the existing test. Proposed set (final names/values tuned in build against the AA test + preview):

- **Midnight** — deep indigo ground, violet accent.
- **Verdant** — cool slate ground, emerald accent.
- **Crimson** — near-black charcoal, warm red accent.

All new themes are **premium** (added to `PREMIUM_THEMES`), consistent with ember/frost — more reason to unlock, default stays free. The Settings picker already lists `THEMES` and gates premium ones.

### 3. Identity polish (conservative, AA-guarded)

Within the existing tokens, applied so the AA test stays green:

- A faint vertical gradient on the page ground for depth (top slightly lighter), instead of a flat fill.
- A slightly stronger, cleaner accent glow on the **primary button**, **active nav item**, and **focused control**, plus a subtle gradient sheen on the primary button.
- Crisper hairlines / edge-light on raised surfaces.
- Bolder, snappier entrance: nudge `--enter-rise` and the easing so cards settle with a touch more presence (kept subtle; honors reduced-motion).

Each of these is a token/rule tweak, verified in a throwaway **styleguide preview** (a static HTML page using the real tokens + sample components, rendered in the browser pane) so the choices are seen, not guessed, then applied to the real CSS and checked against `theme.test.js`.

## Non-goals / anti-goals

- No new window, no IPC, no change to how the main window is created (beyond nothing — splash is in-page).
- No identity change: still steel & gold; the logo is unchanged.
- No layout restructure; no new dependencies.
- The splash must never trap the user, never delay a smoke run, never break the CSP, and never run before the app is usable underneath.
- No change that drops any theme below AA (the test enforces it).

## Verification

- `theme.test.js` stays green (tokens present/in order, every theme AA, CSP-clean) — this is the hard gate for all palette/theme work.
- New unit tests: the splash driver removes the overlay (and removes it instantly under the smoke flag); `THEMES`/`PREMIUM_THEMES` include the new ids and the picker gates them.
- Full `npx vitest run` green; `npm run smoke` reports `SMOKE OK`, outbound 0 (the splash must not regress the smoke sweep).
- A styleguide preview rendered in the browser pane to eyeball palette + splash timing before committing.

## Left to the builder

Exact animation timings/easings and the sweep's look; the final hex values and names of the three new themes (tuned against AA + preview); the precise magnitude of the identity-polish tweaks. All constrained by: AA test green, CSP unchanged, reduced-motion honored, smoke unaffected.
