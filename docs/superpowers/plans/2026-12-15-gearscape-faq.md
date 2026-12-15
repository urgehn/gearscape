# GearScape in-app FAQ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a static Help/FAQ view, pinned at the foot of the sidebar next to Settings, answering ten common questions with short, human copy.

**Architecture:** One new view module (`views/help.js`) following the existing view contract (`{ id, title, actions, inputs, load, render }`), rendering a titled page of native `<details>` blocks from a local `{ q, a }` array. Registered in the `VIEWS` list and pinned via `FOOT_VIEWS`, with its own nav icon. No main-process or data changes — `load` returns null, `render` is pure and static.

**Tech Stack:** Vanilla JS ESM, the `html` tagged template (`src/renderer/html.js`), native `<details>`/`<summary>`, Vitest (node env, no DOM — assert on the `toString(...)` of rendered markup).

**Spec:** `docs/superpowers/specs/2026-12-15-gearscape-faq-design.md` — the FAQ copy lives there; use all ten Q&A **verbatim**.

## Global Constraints

- Copy is used **verbatim** from the design doc's "FAQ copy" section. Do not reword, pad, or add items. Voice: short, plain, human.
- Question 8's answer must contain the exact string: `This content is not endorsed by or affiliated with Jagex.`
- The FAQ must **never** mention the owner override: the rendered markup must not contain the word `passphrase` nor the owner hash `91b0a0e7` (prefix).
- Render with the `html` tagged template so `toString` does not escape the whole page as one string (the existing per-view "built with html" test enforces this).
- The view id is `help` (matches `/^[a-z]+$/`); title is `Help`.
- `SAMPLES` keys must stay in the same order as `VIEWS` (an existing invariant test asserts `Object.keys(SAMPLES)` equals `VIEWS.map(v => v.id)`).
- `render` must return markup whose **first character is `<`** (the template opens with the tag right after the backtick, no leading whitespace/newline), per the `/^</` assertion in `test/renderer/views/index.test.js`.
- The `SAMPLES` map, the hard-coded sidebar-order `VIEWS` equality, and the two interactive/timed per-view invariants all live in `test/renderer/views/index.test.js` (not `samples.js`); registering a new view edits that file. Only `FRESH_INSTALL` lives in `samples.js`.
- `help` is the first **static** view (no actions, no timed values); the per-view invariants that assume every view is interactive/timed must exempt it.

## Review Focus

- Owner-override secrecy: the FAQ text must not leak the passphrase or hint at the backdoor — pinned by a test in Task 1 asserting the markup lacks `passphrase`/`91b0a0e7`.
- Jagex disclaimer present verbatim (legal) — pinned by a Task 1 assertion on the exact string.
- Markup safety: `render` returns an `html` value, not a raw string, so `toString` yields real tags — pinned by a Task 1 assertion that the markup contains `<details` (a real tag, not escaped `&lt;details`).
- View-shape contract: `actions` and `inputs` are present as plain objects — otherwise the existing "has the shape of a view module" suite fails for `help`; Task 1's module includes both as `{}`.
- Registry invariants (SAMPLES order, nav icon coverage) stay green — pinned in Task 2 by running the full `views` and `frame` suites.

---

### Task 1: The Help view module (content + render test)

**Files:**
- Create: `src/renderer/views/help.js`
- Create: `src/renderer/styles/help.css`
- Test: `test/renderer/views/help.test.js`

**Interfaces:**
- Consumes: `html` from `src/renderer/html.js`; `toString` (tests) from the same module.
- Produces: default export `help` — `{ id: 'help', title: 'Help', actions: {}, inputs: {}, load(api, state): Promise<null>, render(data, state): SafeHtml }`. Later tasks import this default and reference `help.id === 'help'`.

- [ ] **Step 1: Write the failing test** in `test/renderer/views/help.test.js`

```js
import { describe, expect, it } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import help from '../../../src/renderer/views/help.js';

describe('the Help view', () => {
  const markup = toString(help.render(null, { now: 0 }));

  it('is a static view that needs no data', async () => {
    expect(help.id).toBe('help');
    expect(help.title).toBe('Help');
    expect(help.actions).toEqual({});
    expect(help.inputs).toEqual({});
    expect(await help.load()).toBe(null);
  });

  it('renders real markup built with html', () => {
    expect(markup).toContain('<details');          // a real tag, not escaped
    expect(markup).not.toContain('&lt;details');
  });

  it('answers the paywall questions', () => {
    expect(markup).toContain("What's free, and what's premium?");
    expect(markup).toContain('How do I unlock premium?');
    expect(markup).toContain("Where's my license key?");
    expect(markup).toContain('How do updates work?');
    expect(markup).toContain('Can I get a refund?');
  });

  it('carries the Jagex disclaimer verbatim', () => {
    expect(markup).toContain('This content is not endorsed by or affiliated with Jagex.');
  });

  it('never leaks the owner override', () => {
    expect(markup.toLowerCase()).not.toContain('passphrase');
    expect(markup).not.toContain('91b0a0e7');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/renderer/views/help.test.js`
Expected: FAIL (cannot resolve `src/renderer/views/help.js`).

- [ ] **Step 3: Implement `help.js`**

Default-export `{ id: 'help', title: 'Help', actions: {}, inputs: {}, async load() { return null; }, render() { … } }`. Import `'../styles/help.css'` and `html` from `'../html.js'`. Build `render` from a local `const FAQ = [{ q, a }, …]` holding all ten entries **verbatim from the design doc** (questions as the `<summary>`, answer as the body), mapped to `<details><summary>${q}</summary><p>${a}</p></details>`, inside a titled section (e.g. `<section class="faq">` with an `<h1>` or the view's standard heading). Keep every `a` string exactly as the design doc writes it (question 8 includes the Jagex sentence). Follow the markup conventions of an existing simple view (e.g. `views/account.js`) for the page wrapper.

- [ ] **Step 4: Implement `help.css`** with minimal styling for `.faq` and its `<details>` (spacing, a readable open/closed affordance), consistent with the current theme. No layout changes elsewhere.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run test/renderer/views/help.test.js`
Expected: PASS (all cases).

- [ ] **Step 6: Commit**

```bash
git add src/renderer/views/help.js src/renderer/styles/help.css test/renderer/views/help.test.js
git commit -m "feat: add the Help/FAQ view"
```

---

### Task 2: Register the view and pin it in the sidebar foot

**Files:**
- Modify: `src/renderer/views/index.js` (the `VIEWS` array)
- Modify: `src/renderer/frame.js` (`FOOT_VIEWS`, `ICON_PATHS`)
- Modify: `test/renderer/views/index.test.js` (the `SAMPLES` const, the hard-coded `VIEWS` equality, and the two per-view invariants that assume every view is interactive/timed)
- Modify: `test/renderer/views/samples.js` (`FRESH_INSTALL`)
- Modify: `test/renderer/frame.test.js` (icon-coverage assertion)

**Interfaces:**
- Consumes: `help` (default export) from Task 1.
- Produces: `help` present in `VIEWS` (appended last) and in `FOOT_VIEWS`; `ICON_PATHS.help` a question-mark glyph.

- [ ] **Step 1: Register the view** — in `src/renderer/views/index.js`, import `help from './help.js'` and append `help` to the `VIEWS` array (after `settings`).

- [ ] **Step 2: Pin it at the foot + give it an icon** — in `src/renderer/frame.js`, add `'help'` to `FOOT_VIEWS` (so it sits by Settings), and add a `help:` entry to `ICON_PATHS`: a question-mark glyph drawn in the same style as the others (viewBox `0 0 18 18`, stroke paths, no fill). The exact path is the implementer's choice; it must differ from `FALLBACK_ICON`.

- [ ] **Step 3: Register the SAMPLES fixture and the sidebar-order assertion** — both live in `test/renderer/views/index.test.js` (NOT `samples.js`). (a) Append `help: [null]` **last** to the `SAMPLES` const (keeps `Object.keys(SAMPLES)` equal to `VIEWS.map(v => v.id)` in order). (b) Add `['help', 'Help']` as the last entry of the hard-coded array in the "order of the sidebar" test (`expect(VIEWS.map(v => [v.id, v.title])).toEqual([...])`).

- [ ] **Step 4: Exempt the static Help view from the interactive/timed invariants** — two per-view invariants in `test/renderer/views/index.test.js` assume every view has ≥1 action and renders a relative age: `'names only actions that exist'` (asserts `named.length > 0`) and `'measures every age against state.now'` (asserts `aged.length > 0`). Help is static by design, so both would fail. Add `const STATIC_VIEWS = new Set(['help']);` in the `describe.each` block and early-return from each of those two `it` bodies when `STATIC_VIEWS.has(view.id)`, with a comment that a static reference view legitimately has no actions and no ages. Leave the correctness half of each invariant intact for every other view.

- [ ] **Step 5: Align the FRESH_INSTALL fixture** — in `test/renderer/views/samples.js`, add `help: null` to the `FRESH_INSTALL` object (help loads null; keeps the fixture aligned with the registry).

- [ ] **Step 6: Extend the icon-coverage test** — in `test/renderer/frame.test.js`, in the "draws every icon" test, add `'help'` to the first id array (the loop, which also includes `'unknown'`) and to the `icons` array, and change the distinct-count assertion from `toBe(10)` to `toBe(11)`. The help glyph added to `ICON_PATHS` in Step 2 must be distinct from **all ten** existing glyphs (the test builds a Set and asserts its size), not merely different from `FALLBACK_ICON`.

- [ ] **Step 7: Run the affected suites to verify they pass**

Run: `npx vitest run test/renderer/views/index.test.js test/renderer/frame.test.js test/renderer/views/help.test.js`
Expected: PASS — `'has a set of samples for every view'`, the sidebar-order equality, the two exempted invariants, and the per-view "shape of a view module" case for `help`.

- [ ] **Step 8: Run the smoke check** to confirm the app still draws every view (now including Help) and reaches no network.

Run: `npm run smoke`
Expected: `SMOKE OK (...)`, outbound 0.

- [ ] **Step 9: Commit**

```bash
git add src/renderer/views/index.js src/renderer/frame.js test/renderer/views/index.test.js test/renderer/views/samples.js test/renderer/frame.test.js
git commit -m "feat: pin the Help view in the sidebar foot"
```
