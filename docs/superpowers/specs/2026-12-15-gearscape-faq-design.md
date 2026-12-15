# GearScape in-app FAQ — design

## Intent

Add a small Help/FAQ page inside the app so users can answer their own questions — mostly about the paywall (free vs premium, how to unlock, where the key is) plus updates, the Jagex relationship, refunds, and privacy. It cuts support load and reassures buyers before and after they pay.

## Goals

- A dedicated **Help** view, reachable from the sidebar.
- Ten short questions with plain, human answers (copy below, used verbatim).
- Matches the app's look; collapsed by default so the page reads as a short list, not a wall of text.

## Non-goals / anti-goals

- No dynamic/remote content, no search, no markdown engine — static strings in the view.
- Don't mention the owner-override passphrase (it's a secret backdoor).
- Don't restyle or touch other views.
- Don't make it chatty or marketing-flavoured. If an answer needs more than ~two sentences, it's too long.

## Constraints

- Vanilla JS ESM, `html` tagged template (no framework). Tests are Vitest, node env (no DOM) — assert on the rendered HTML string.
- Reuse the existing view-registration and nav patterns; one new view only.

## Approaches

- **A — plain static list** (question headings + answers, always visible). Simplest, but ten answers stacked is a wall of text, against "less is better."
- **B — native `<details>`/`<summary>` accordion (chosen).** Each question is a `<summary>`; the answer is the body. Collapsed by default, so the page opens as ten short lines; click to expand. Zero state plumbing (the browser owns open/closed), standard HTML, small CSS. Fits "less is better" best.
- **C — reuse `fold.js`.** Rejected: `FOLDS` is a frozen whitelist of fixed reference-folds backed by global session state; ten FAQ entries don't belong there and would bloat it.

Chosen: **B**.

## How it's built (decisions)

- New view `src/renderer/views/help.js`: default-exports `{ id: 'help', ... }` like the other views, renders a titled page of `<details>` blocks from a local array of `{ q, a }`.
- Register in `src/renderer/views/index.js` (`VIEWS`).
- Pin it at the foot of the sidebar next to Settings: add `'help'` to `FOOT_VIEWS` and a question-mark glyph to `VIEW_ICONS`, both in `src/renderer/frame.js`.
- Small CSS for the FAQ `<details>` (its own file under `src/renderer/styles/`, imported by the view), consistent with existing view styles.
- A render test `test/renderer/views/help.test.js`: the view renders, contains each question, the exact Jagex line, and does **not** contain the word "passphrase" or the owner hash.

## FAQ copy (verbatim)

1. **What's free, and what's premium?**
   Free: five bosses (Giant Mole, General Graardor, Dagannoth Rex, Sarachnis, Zulrah), plus progress tracking, skilling, and the dashboard. Premium unlocks every other boss, upgrade paths, getting-there routes, the live-gear glow, and the extra themes.

2. **How do I unlock premium?**
   Buy GearScape on Gumroad — $7, one-time. You'll get a license key. Paste it in Settings and hit Activate.

3. **Where's my license key?**
   In your Gumroad receipt email, and on the download page right after you buy.

4. **Does it work offline?**
   Yes. Once activated it works offline — it only needs to reach the internet about once a month to re-check your key.

5. **Can I use one key on more than one PC?**
   Yes. Paste the same key on each.

6. **It says my key is invalid, or it won't connect.**
   "Invalid" means the key is wrong — check for typos. Anything else is usually a connection hiccup; try again in a minute.

7. **How do updates work?**
   When a new version is out, a bar appears at the top. Click Update now and it downloads, installs and restarts into the new version.

8. **Is this against the rules? Is it tied to Jagex?**
   This content is not endorsed by or affiliated with Jagex. GearScape just reads your RuneLite export to show you plans — it doesn't play the game for you.

9. **Can I get a refund?**
   No refunds — it's a license key. The free version lets you try before you buy.

10. **Where does my data go?**
    It stays on your machine. GearScape reads your RuneLite export locally — it doesn't upload your bank or progress.

## What's left to the builder

- The exact view-module shape and render helpers (copy an existing simple view).
- The question-mark SVG glyph (match the stroke style of the other `VIEW_ICONS`).
- CSS details (spacing, the open/closed marker) to sit with the current theme.
