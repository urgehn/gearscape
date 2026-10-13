# GearScape 2.0 — Look and motion

How the app looks and what in it moves, and the rules that keep both from getting in the way of reading. It adds nothing to what the app says or does. The stylesheets are `src/renderer/styles/theme.css` (the look) and `src/renderer/styles/motion.css` (everything that moves); the rule for when a view may animate is `src/renderer/motion.js`.

## 1. Identity

The look follows the logo: a near-black ground, steel greys, one warm gold accent and crisp geometric shapes. The avatars, the mark in front of the page title and the mark of an empty state are hexagons, as the frame of the logo is.

- **Depth** comes from layered dark surfaces with borders of one pixel and a faint light from above on what is raised (`--sheen`, `--edge-light`). The edge of a card catches the accent at its upper left corner.
- **Glow** belongs to the accent, in four places and no others: the bar of the active view in the navigation, the primary button, the position of a switch that is in effect (mode, inventory tab, order of the boss list, chosen wiki setup), and the item a setup picked for a slot.
- **Regions** are parted by gradient hairlines, not by full-width borders.
- **Type** is the system's own: `Segoe UI Variable`, then `Segoe UI`, then `system-ui`. Labels of sections are small, upper case, letter-spaced and muted. Counts, levels and prices use tabular digits, so they keep their width when they change.
- **State** is never told by colour alone. The state of a boss is a dot and the word (a ring for "Not known"); a freshness chip has a dot that says whether its data is older than a day, next to the age in words; the status of a dataset is a dot and the word.

## 2. Tokens

`app.css` holds the base palette and the sizes of the frame. `theme.css` holds, in one `:root` block, everything the look and the motion are built from:

| Group | Tokens |
| --- | --- |
| Surfaces | `--surface-frame`, `--surface-page`, `--surface-raised`, `--surface-card`, `--surface-sunken`, `--sheen`, `--edge-light` |
| Lines | `--line`, `--line-strong`, `--line-faint`, `--hairline`, `--hairline-gold` |
| Accent | `--accent`, `--accent-bright`, `--accent-soft`, `--accent-line`, `--accent-glow`, `--accent-glow-strong` |
| States | `--state-ready`, `--state-caution`, `--state-locked`, `--state-unknown` |
| Radii | `--radius-lg` (cards), `--radius` (rows, controls), `--radius-sm`, `--radius-xs` (tags, marks), `--radius-pill` |
| Shadows | `--shadow-rest`, `--shadow-lift` |
| Motion | `--dur-1` to `--dur-4` (120, 180, 240, 320 ms), `--ease-out`, `--ease-in-out`, `--ease-press`, and the stagger of a view that comes in (`--enter-*`) |
| Type | `--font-ui`, `--font-display`, `--label-tracking` |

Three colours of the base palette are corrected there because text in them did not reach a contrast of 4.5 to 1: `--text-muted` (it was 2.3 to 1 on a card), `--text-secondary` (moved up a little so it stays apart from the muted text) and `--purple-light`. `test/renderer/theme.test.js` measures every text colour on every surface, also where the light from above lies on it, and the text of badges, notes and buttons on their own grounds.

## 3. What moves

Only `opacity` and `transform` are ever animated: no property that moves the layout and no colour. What changes colour under the pointer changes at once, or is a layer of its own whose opacity changes. Durations are the four tokens, 120 to 320 ms. With "reduce motion" set in the system nothing moves and content simply appears.

- **A view comes in.** Its parts fade in and rise 8 px, one after the other; the rows of a list and the tiles of a grid follow inside it. The place of a part among its siblings is its turn, capped (`min(sibling-index() - 1, …)`), so the last part of a list of any length starts within 300 ms of the first.
- **Under the pointer** a row or a tile rises one pixel and a layer with a lighter edge and a deeper shadow fades in. A card is too large to be lifted: its edge lights up.
- **A press** moves a button down a pixel.
- **The active view** is marked by one bar that belongs to the navigation list and slides from the entry that was active to the one that is.
- **A control that was just used** answers: the glow of a position that was chosen grows out of it and what it switched fades in below it; a slot row that was opened lets its details down. Closing a row is immediate: its details are no longer in the page, and nothing that is not there can be animated without animating the layout.
- **While a view loads** it shows blocks in the place of its parts, with a light that runs over them. They stay out of sight for the first 150 ms, so a view that arrives at once is never preceded by a flash of them.
- **An account that is online** has a dot with a ring that widens and fades. It is the one thing that moves without being asked.

## 4. When a view may come in

A view is written into the page far more often than the user goes to it: again whenever its data changes (a sync status every 20 seconds, a dataset that arrived, new data of the account) and in part while the user types into a search box. None of those writes may animate.

The rule is one state machine, `createMotion` in `src/renderer/motion.js`, between the loader and the one place that writes markup into the page:

1. A navigation begins (the user chose a view, or opened a boss): the machine waits.
2. The loading state is written. It is not the view; nothing is marked.
3. What the navigation loaded is written. For that one write the machine sets the attribute `data-enter` on `#content` **before** the markup is put, so the new elements start under it.
4. Before any other write into the content area or a part of it the mark is taken away: a reload behind the scenes, a reload a handler asked for, a patch. It is also taken away after 700 ms, when the animations are over.

`motion.css` declares every enter animation under `#content[data-enter]` and nowhere else. The control a click acted on is handled the same way with `data-acted`: it is set after the view a handler shows again is written, on the control that carries the same `data-` attributes as the one that was clicked, and never by a reload behind the scenes.

Tests hold the rule in three places (`test/renderer/motion.test.js`): the state machine itself; the machine behind the real loader and writer, wired as `renderer/index.js` wires them (twenty reloads behind the scenes never mark the view; a patch right after a navigation takes the mark away); and the stylesheet (every `enter-…` animation stands under `#content[data-enter]`, every `acted-…` animation under `[data-acted]`, and the only others are the loading blocks and the online dot).

## 5. Smoke runs

The steps of a smoke run follow each other within a few milliseconds, faster than the screen is drawn. A view that was never drawn has asked for none of its pictures (they are loaded lazily, when a frame finds them near the viewport) and run none of its animations. While nothing in the page moved, the browser happened to draw a frame right after every write, and a run on the seeded profile always saw its item icons. With animations under way frames come at the pace of the screen, and the same run asked for anything between 0 and 58 pictures: it failed on "no item icon was asked for" by chance.

So a smoke run counts a view as shown once the page has drawn it: `renderer/index.js` waits for the second frame after each navigation and after each reload a smoke step asks for (`createDrawn` in `motion.js`), or for 250 ms where no frame comes. A run on the seeded profile then asks for the same pictures every time. Nothing outside a smoke run waits for a frame.

## 6. Adding a view or a stylesheet

- A view that returns a `.stack` of cards comes in without doing anything.
- A list whose rows should come in one by one, or a grid whose tiles should, is named in `motion.css` next to the ones that are there (`.boss-list`, `.gear-layout`, …). A list that is a direct part of the view's column is also named among those that do not come in as one piece.
- A new stylesheet declares no `animation`, no `@keyframes` and no `transition` of its own: `motion.css` is the one file that animates, and a test fails for a transition it does not replace. New tokens go into the `:root` block of `theme.css`.
- A control that should answer a click needs nothing but its `data-action`: the selector that finds it again is made from its `data-` attributes.
