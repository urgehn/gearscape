# GearScape 2.0 — Look and motion

How the app looks and what in it moves, and the rules that keep both from getting in the way of reading. It adds nothing to what the app says or does. The stylesheets are `src/renderer/styles/theme.css` (the look) and `src/renderer/styles/motion.css` (everything that moves); the rule for when a view may animate is `src/renderer/motion.js`.

## 1. Identity

The look follows the logo: a near-black ground, steel greys, one warm gold accent and crisp geometric shapes. The avatars, the mark in front of the page title and the mark of an empty state are hexagons, as the frame of the logo is.

- **Depth** comes from layered dark surfaces with borders of one pixel and a faint light from above on what is raised (`--sheen`, `--edge-light`). The edge of a card catches the accent at its upper left corner.
- **Glow** belongs to the accent, in three places and no others: the bar of the active view in the navigation, the primary button, and the position of a switch that is in effect (mode, inventory tab, order of the boss list, chosen wiki setup). Nothing glows behind a picture: the item icons are pixel art with hard outlines, and a light behind every one of them marked none.
- **Only a control answers the pointer.** A button, a position of a switch, an entry of the navigation, a field and a wiki setup of a boss (which is a button) change under it. A row, a tile or a card that cannot be clicked stays as it is: one that rose under the pointer read as "click me", and nothing happened. The one exception is the tint of a row of a long table, which helps the eye across it.
- **Regions** are parted by gradient hairlines, not by full-width borders.
- **Type** is the system's own: `Segoe UI Variable`, then `Segoe UI`, then `system-ui`. Labels of sections are small, upper case, letter-spaced and muted. Counts, levels and prices use tabular digits, so they keep their width when they change. Nothing that is read is smaller than 11 px (`--text-min`).
- **Text** has three grey levels under the primary cream: muted, secondary and primary. Muted is the dimmest that still reads (5 to 1 on a card); secondary stands a visible step above it (1.6 to 1 between the two).
- **State** is never told by colour alone. The state of a boss is a dot and the word (a ring for "Not known"); a freshness chip has a dot that says whether its data is older than a day, next to the age in words; the status of a dataset is a dot and the word.
- **The edge of a control** that is nothing but its edge, an empty check box or radio button, keeps 3 to 1 on every surface (`--line-control`). A field has the stronger of the two lines, and the lighter one under the pointer.
- **Keyboard focus** is a ring of two pixels in the bright accent, two pixels clear of the element. A position of a switch that stands in a track has it inside itself: the track leaves three pixels around a position, so a ring outside lay on the position beside it.

## 2. Tokens

`app.css` holds the base palette and the sizes of the frame. `theme.css` holds, in one `:root` block, everything the look and the motion are built from:

| Group | Tokens |
| --- | --- |
| Surfaces | `--surface-frame`, `--surface-page`, `--surface-raised`, `--surface-card`, `--surface-sunken`, `--surface-item` (the ground of an item's picture: the game's slot brown), `--sheen`, `--edge-light` |
| Lines | `--line`, `--line-strong`, `--line-control`, `--line-faint`, `--hairline`, `--hairline-gold` |
| Accent | `--accent`, `--accent-bright`, `--accent-soft`, `--accent-line`, `--accent-glow`, `--accent-glow-strong` |
| States | `--state-ready`, `--state-caution`, `--state-locked`, `--state-unknown` |
| Radii | `--radius-lg` (cards), `--radius` (rows, controls), `--radius-sm`, `--radius-xs` (tags, marks), `--radius-pill` |
| Shadows | `--shadow-rest`, `--shadow-lift` |
| Motion | `--dur-1` to `--dur-4` (120, 180, 240, 320 ms), `--ease-out`, `--ease-in-out`, `--ease-press`, the stagger of a view that comes in (`--enter-*`), `--loading-delay` |
| Type | `--font-ui`, `--font-display`, `--label-tracking`, `--text-min` |
| Layout | `--gutter-top`, `--gutter-left`, `--gutter-right` (the room around the content), `--control-h`, `--bar-pad`, `--bar-gap`, `--bar-below` (a bar of controls above a list) |

Three colours of the base palette are set anew there, for every view, because text in them did not reach a contrast of 4.5 to 1: `--text-muted` (it was 2.3 to 1 on a card), `--text-secondary` (moved up with it and a step further, so the two stay apart) and `--purple-light`. `theme.css` also draws every check box, radio button and select in the colours of the app. A view that is added later gets all of this without asking for it.

`test/renderer/theme.test.js` measures every text colour on every surface, also where the light from above lies on it, the text of badges, notes and buttons on their own grounds, the edge of an empty check box, and that no font size ends up under 11 px.

## 3. What moves

What moves is `opacity` and `transform`, and never a property that moves the layout. A control also fades its colours (text, ground, edge, glow) over 120 ms when the pointer or the focus changes them: colour moves nothing, and a colour that snaps reads harder than one that settles. Durations are the four tokens, 120 to 320 ms.

- **A view comes in.** Its parts fade in and rise 8 px, one after the other; the rows of a list follow inside it. The place of a part among its siblings is its turn, capped (`min(sibling-index() - 1, …)`), so the last part of a list of any length starts within 300 ms of the first. The tiles of a grid and the rows of a setup come with the card they stand in, as a ripple of at most 100 ms that is over before the card below them is in: a view arrives from its top down.
- **A press** moves a button down a pixel. A wiki setup of a boss rises a pixel under the pointer, and a layer with a lighter edge and a deeper shadow fades in.
- **The active view** is marked by one bar that belongs to the navigation list and slides from the entry that was active to the one that is.
- **A control that was just used** answers: the glow of a position that was chosen grows out of it and what it switched fades in below it; a slot row that was opened lets its details down. Closing a row is immediate: its details are no longer in the page, and nothing that is not there can be animated without animating the layout.
- **While a view loads** it shows blocks in the place of its parts, with a light that runs over them. They stay out of sight for the first 280 ms (`--loading-delay`), so a view that is merely not instant is never preceded by a flash of them.
- **An account that is online** has a dot with a ring that widens and fades three times when the line appears or its number changes; after that the dot is still. The app stands beside a game: nothing in it moves for long without being asked, and the light on a loading block is the only loop.

**Reduced motion.** Windows reports "reduce motion" whenever *Settings › Accessibility › Visual effects › Animation effects* is off, which many players switch off for speed and not because movement troubles them. So what is taken away is movement: nothing rises, slides, grows or is pressed, nothing comes in one after the other, and nothing loops. What only fades keeps doing so, briefly: a view that was gone to fades in as one piece, what a control switched fades in, and the colours of a control fade. The loading blocks keep their wait and are then simply there.

## 4. When a view may come in

A view is written into the page far more often than the user goes to it: again whenever its data changes (a sync status every 20 seconds, a dataset that arrived, new data of the account) and in part while the user types into a search box. None of those writes may animate.

The rule is one state machine, `createMotion` in `src/renderer/motion.js`, between the loader and the one place that writes markup into the page:

1. A navigation begins (the user chose a view, or opened a boss): the machine waits.
2. The loading state is written. It is not the view; nothing is marked.
3. What the navigation loaded is written. For that one write the machine sets the attribute `data-enter` on `#content` **before** the markup is put, so the new elements start under it.
4. Before any other write into the content area or a part of it the mark is taken away: a reload behind the scenes, a reload a handler asked for, a patch. It is also taken away after 700 ms, when the animations are over.

`motion.css` declares every enter animation under `#content[data-enter]` and nowhere else. The control a click acted on is handled the same way with `data-acted`: it is set after the view a handler shows again is written, on the control that carries the same `data-` attributes as the one that was clicked, and never by a reload behind the scenes.

Tests hold the rule in three places (`test/renderer/motion.test.js`): the state machine itself; the machine behind the real loader and writer, wired as `renderer/index.js` wires them (twenty reloads behind the scenes never mark the view; a patch right after a navigation takes the mark away); and the stylesheet (every `enter-…` animation stands under `#content[data-enter]`, every `acted-…` animation under `[data-acted]`, the only others are the loading blocks and the online dot, and only the light on a loading block loops).

## 5. Smoke runs

The steps of a smoke run follow each other within a few milliseconds, faster than the screen is drawn. A view that was never drawn has asked for none of its pictures (they are loaded lazily, when a frame finds them near the viewport) and run none of its animations. While nothing in the page moved, the browser happened to draw a frame right after every write, and a run on the seeded profile always saw its item icons. With animations under way frames come at the pace of the screen, and the same run asked for anything between 0 and 58 pictures: it failed on "no item icon was asked for" by chance.

So a smoke run counts a view as shown once the page has drawn it. In a smoke run, and in no other, `renderer/index.js` holds the two calls of the loader that show a view, `navigate` and `reload`, until the second frame after them, or for 250 ms where no frame comes (`holdUntilDrawn` and `createDrawn` in `motion.js`). Every step of a smoke run ends in one of the two, so that one line makes each step wait; the steps themselves, the handler context and `smokeSteps` know nothing of it. A run on the seeded profile then asks for the same pictures every time.

## 6. Adding a view or a stylesheet

**How a new view joins the look.** `theme.css` gives the look to the classes that exist; a class it has never heard of stays as flat as its own stylesheet makes it. A new view gets the look in one of two ways:

- It is built from what is there: a `.stack` of `.card`s with `.card-header` and `.card-title`, `.stat-box`es in a `.stats-grid`, `.badge`s, `.chip`s, `.btn`, `.input-full`, `.note-box`, `.data-table`, the heading that runs out in a line (`.slot-title`), the rows of the boss list (`.boss-row` with `.boss-head` and `.boss-name`), the reason lines. Nothing more is needed, and this is the first choice.
- It has classes of its own. A new raised surface (a row, a tile, a box inside the page or a card) is added to the list under "RAISED SURFACES" in `theme.css`; a new label of a section to the list under "SECTION LABELS"; a new track of a switch to the list under "SWITCHES AND TABS", with its inset focus ring.

**How it joins the motion.**

- A view that returns a `.stack` of cards comes in without doing anything.
- A list whose rows should come in one by one, or a grid whose tiles should, is named in `motion.css` next to the ones that are there (`.boss-list`, `.gear-layout`, …). A list that is a direct part of the view's column is also named among those that do not come in as one piece.
- A control that should answer a click needs nothing but its `data-action`: the selector that finds it again is made from its `data-` attributes.

**What a stylesheet may declare.** Tests hold these for every stylesheet in `src/renderer/styles`, also one that is added later:

- No `animation` and no `@keyframes` outside `motion.css`. Animations start by themselves, and they are held to the two marks only while one file declares them all.
- A `transition` names what it fades, and that is a colour (`color`, `background-color`, `border-color`, `box-shadow`), `opacity` or `transform`. A stylesheet of a view may fade the colours of its own controls. `transition: all`, a size or a position is refused, unless a rule for the same selector in a stylesheet that is loaded later answers it.
- New tokens go into the `:root` block of `theme.css`, and every token there is in use.
- No font size under 11 px; no `filter`; nothing remote.

A bar of controls that should stay in sight above a list follows the bar of the boss list (`.boss-bar` in `boss-tools.css` and under "BOSSES" in `theme.css`): `position: sticky` with `top: calc(-1 * var(--gutter-top))`, an opaque ground from edge to edge of the content area, and `scroll-margin-top` on the list, which `ctx.patch(selector, markup, true)` reads to show a list that was written anew from its first row.

## 7. Merge notes

This branch (`ui/boss-search-and-motion`) is merged into a branch that keeps changing. What to know when the two meet:

**What it changes in files that were there.** New files carry almost all of it (`theme.css`, `motion.css`, `boss-tools.css`, `motion.js`, `shortcuts.js`, `views/bossSearch.js` and their tests). In existing files:

- `src/renderer/index.js`: the imports of `motion.js`, `shortcuts.js` and the two stylesheets (the stylesheets last); `createMotion`; one line in the writer (`motion.writing()` before `innerHTML`); `show`, `showLoading` and `showError` of the loader go through the machine; one line after the loader for smoke runs (`holdUntilDrawn`); `patch` takes a third argument; `focus` is new in the handler context; one line each in the click and the input listener; a second `keydown` listener for the search keys. `smokeSteps`, `start` and `navigate` are as they were.
- `src/renderer/views/bosses.js`: `load()` and `smoke()` are as they were; the order and the search are added around them at the end of the file (`loadWithOrder`, `smokeWithSearch`), and the two new actions and the new input stand after the ones that were there. The list has a bar (`.boss-bar`) around the search, the order switch and the filters, whose own lines are unchanged. `shortRow` passes the ladder tier to `rowHead`. `bossRows`, `listView` and `render` take the order.
- `src/renderer/frame.js`: `loadingState` returns blocks instead of a spinner. `src/renderer/styles/app.css`: the spinner is gone. `src/main/settings.js`: the setting `bossSort`.

**What the tests no longer pin in `renderer/index.js`.** The source of that file is read for three things only: that `motion.writing()` stands before `innerHTML` in the writer, that each entry point of the machine is still called, and that `theme.css` and `motion.css` are its last two imports. Everything else is held by behaviour (the loader and the writer behind the machine) and by the smoke run. So these have to be kept by hand when the file is merged:

- `motion.navigated()` is called in `showLoading`, before the loading state is written, and nowhere else.
- Every view and every error is put on screen through `motion.arriving(...)`: `show` passes on `force`, `showError` passes nothing.
- The loading state is written by a navigation only. A banner or any other element that is written outside `#content` is not the machine's business; one inside it is, and goes through the writer like everything else.
- A step that is added to the smoke run needs no waiting of its own as long as it ends in `navigate()` or `ctx.reload()`.

**The new views.** Dashboard and Slayer are added by the stage that follows. Built from the classes that are there they come out themed; their own classes (the task card, the rows of the ready bosses, the banner in `index.html`) need the lists of section 6. One pass over the two views after the merge is planned for that: the raised-surface and label lists, an enter list for the ready bosses, and the banner, which stands outside `#content` and needs the look of a note.

**The order of the ready bosses on the Dashboard.** The plan says "in the order of the list". That is the order the main process sends the rows in (§13.4 of the Setup Advisor design: by state, then ladder tier from Easy to Grandmaster, then name), so the ready bosses stand easiest first. It is not the order of `bossSort`: that setting belongs to the list of the Bosses view, where the user chose it, and a short list of what to fight next reads best from the easiest up. Should the Dashboard follow the Bosses view after all, `sortRows(rows, bossSortOf(settings.bossSort))` of `views/bossSearch.js` gives that order.

## 8. The setup as the wiki draws it

The branch `ui/setup-doll` draws a setup the way the wiki's strategy pages do, and makes the boss list compact. Its parts are new files: `components/setupDoll.js` (the equipment panel, the side with the details of an opened slot, the wiki's examples and inventories below), `components/invPanel.js` (an inventory as the wiki's grid with the rune pouch), `components/tipCard.js` (the card of an item), `components/bossRow.js` (a row of the boss list), `components/slotIcon.js` (the wiki's pictures of the game's empty slots), `renderer/tooltips.js` (when a card is shown and where, and what the events of the page do to it), `renderer/roving.js` (a panel is one stop of the Tab key), and the stylesheets `doll.css`, `boss-rows.css` and `provenance.css`.

- **The panel.** The eleven worn slots stand where the game puts them (`DOLL_SLOTS`), joined by thin lines drawn in the stylesheet from the middle of one slot to the middle of the next. The slots, the cells of an inventory and the runes stand on `--surface-item`, the warm grey-brown of the game's slots that the wiki copies: the sprites have black outlines drawn for it, and on the app's navy a dark item lost its edge. An empty slot shows the wiki's picture of the game's empty slot, faint. Marks in the corners say without words what is on the card in words: found, the rank of a lower choice that was found, or not found (Recommended and the wiki's examples), a warning, an estimate, a required item. The legend beside the panel names the marks it shows and the four shapes of a sentence's source. The switch "Full list" (`state.details`) shows the full list of slot rows as before; "Details" stays the word of the button of a slot row and of a boss without a setup.
- **The layout.** The equipment, the inventory and the side with the details stand in a grid. Where the panel is narrower than 940 px (a window of about 1,200 px and less) the side goes under the equipment, beside the inventory, so an opened slot shows its details next to it; the details of a slot that was just opened are scrolled into sight (`data-reveal`, read in `setActed` of `renderer/index.js`). The warnings and what the wiki lists past the 28 take the width of the grid and never widen it. The wiki's other examples and the other inventories of its page stand in one row below that wraps (`.doll-below`).
- **The card.** Every item with a card carries `data-tip`, the id of its card, and `aria-describedby` with the same id; the card is a `popover="manual"` written with the view. `renderer/index.js` hands the pointer, the focus, a press, Escape, a scroll and every write into the content area to `tipWiring`, which asks `createTips` what to do; `placeTip` puts the card beside the whole panel of its item (`TIP_PANEL`: the equipment, an inventory grid, the rune pouch, the facts of a boss row), level with the item, so the next item the pointer goes to is never under it; only where the window leaves no room beside the panel does it stand beside the item itself. A card whose item is written anew goes with it. A card says the catalogue's sentences as `quietReasonLine` draws them. A Recommended card lists six rows of the wiki's list and three items of a row, each with the answer to its conditions, what was found for it and a mark where the wiki writes a note; the rest is counted and is in the details of the slot.
- **The keyboard.** The equipment and each inventory with its pouch are one stop of the Tab key (`data-rove`, the stop has tabindex 0 and the other items -1); the arrow keys, Home and End move inside (`roveKey`), and the focus on an item shows its card. Escape closes it; leaving the item by the keyboard ends that quiet as leaving it by the pointer does.
- **Pictures.** An item icon is drawn at its own size (`object-fit: scale-down`), with nearest-neighbour scaling also at a display scale of 125 or 150 % (smooth scaling blurred the outlines). Behind it stands its initials (`item-initials`), shown when the wiki cannot deliver the picture (`img.item-icon.is-missing`); an item without a file name gets the initials at once, in a slot, a cell of an inventory and a tile of the Bank view alike. A rune shows an amount only where the wiki gives one (`qty` of the rune; `need` stays 1 for the count). The Bank view puts the picture of the game's empty slot before the name of each section.
- **Motion.** The slots of the panel and the cells of an inventory ripple in with their card (`.doll > *`, `.inv-pack > *`). What the switch "Full list" changed fades in under it, and the details of a slot that was opened fade in (`.slot-card:has([data-acted][aria-expanded="true"])`).
- **Portraits.** Every one of the 71 bosses has a picture (`image` of the catalogue entry and of the row of the list). It is the picture the wiki's page "Boss" shows on its row (`image` of a row of `parseBossPage`: the first picture of the cell under the second column of the header "Boss"; `[[:File:…]]` is a link to the file's page and no picture), unless the row of `boss-keys.json` has a `portrait` of its own. A row of the catalogue takes the picture of the first of its `bossPageNames` the page shows one for (Barrows Chests shows Ahrim, Lunar Chests the Blood Moon). The table gives a `portrait` where the page has no picture of the boss or not its own: the second boss of a row that names two (Callisto, Vet'ion and Venenatis their own pictures, Phosani's Nightmare "The Nightmare.png", as her own page does), the six raids, which the page lists by their rooms (the boss of the last room as the page shows it there: Great Olm, Verzik Vitur, Tumeken's Warden; the raid's row names the page Boss as a source), the Kraken (the page shows the Slayer monster Cave kraken) and Wintertodt (the page shows "Howling Snow Storm.gif"; the portrait is the wiki's still icon of the boss). A portrait is a `.png` or `.jpg` (`validateBossKeys`). The picture of one boss is never given to another. `components/bossPortrait.js` draws it on a quiet dark tile of a fixed size (`boss-portrait.css`: 32 px at the start of a row of the list, 64 px in the head of a boss), `object-fit: contain`, loaded lazily. The tile is decoration in every state (`aria-hidden="true"`, the picture's `alt` empty): the name stands next to it in the row and in the head, and a screen reader reads it once. The wiki's pictures are renders of a thousand pixels and more, so the tile asks for MediaWiki's copy at twice its width, `/images/thumb/<file>/<width>px-<file>` (`wikiThumbUrl`); should that not be served, the picture asks once for the file itself (`data-full`, `pictureFailed` in `itemIcon.js`), and where that fails too the tile shows the boss's initials, as the box of an item does. A boss without a picture shows them at once ("Theatre of Blood" is TB: "of" and "the" are left out), and so does a GIF: MediaWiki's copies of one loop (24 frames for Wintertodt's), which reduced motion does not stop, and nothing loops but the light of a loading block.
- **The boss list.** A row is compact: the portrait, the name, the state, the tags (the ladder tier), the facts (kill count, gear with the weapon's picture, the guide's rate, each with its sentence on a card) and the buttons. A boss that is not ready says why on a second line: the reason of its state, then every blocker and every unknown, each once (§13.4 of the Setup Advisor design), starting where the name does (the tile and the gap of the line). The rest is behind the row's "more" control. The wide line needs 928 px and the head of a row is the window less 306 px, so up to a window of 1,240 px the facts go onto a second grid line (`@media (max-width: 1240px)`; `bossRows.test.js` holds the sum against the stylesheets).

**Merge notes.** A trial merge with `rebuild/account-helper` at `3c29f60` (`git merge-tree`) conflicts in `components/setupPanel.js` and `views/bosses.js`. On purpose: the body of the panel is now one line, `${details ? listBody(view, panelState) : setupDoll(...)}`, so a block the other branch adds among the old lines of the full list cannot slip into one of the two presentations without a conflict. How to resolve the two, and what the Slayer view needs:

- `setupPanel.js`, the end of `setupPanel()`: what the task asks the player to bring belongs to both presentations, above the inventories. In the full list it stays where the other branch put it, after what to carry; above the doll it stands before the equipment and the inventory, which stand side by side. The default list of GearScape takes the place of an inventory the wiki does not have: in the full list where `inventoryBlock` stood, and after the doll, which draws no inventory column without an inventory.

  ```js
  const inventories = listOf(result.inventories);
  …
      ${notesOf(view, panelState, line)}
      ${
        details
          ? listBody(view, panelState)
          : html`${requiredBlock(result, now)}${setupDoll(view, panelState, dollParts(result, now))}${inventories.length === 0 ? checklistBlock(result.checklist, now) : ''}`
      }
  ```

  and in `listBody` `${requiredBlock(result, state.now)}` after `carryBlock(result)`, and `${inventories.length > 0 ? inventoryBlock(inventories, state) : checklistBlock(view.result.checklist, state.now)}` in the place of `inventoryBlock(inventories, state)`. The constants of both sides stay. `notesOf` keeps its third argument (`line`); the other branch's condition on `view.activity?.kind === 'boss'` merges by itself.
- Tests that meet the other presentation: `slayer.test.js` (its `PANEL` is `'<div class="setup-panel'`, as the doll adds a class; its list of actions has `setup-details` after `setup-variant`), `bosses.test.js` (`panelState` carries `details: false`; the "On task" badge stands in `boss-tags` after the tier), `setupDoll.test.js` (the reasons of a view include `result.required` and `result.checklist`, which the panel now shows), `setupPanel.test.js` (an item icon is followed by its initials, `<span class="item-initials" aria-hidden="true">…</span>`), and a new one: the required lines and the default list show in the doll as in the full list. This resolution was tried on the trial merge of `3c29f60` outside both branches: 107 test files, 4,688 tests green.
- `views/slayer.js`: its `setup-toggle` accepts `GEAR_SLOTS` (from `shared/setup/gearCell.js`) instead of `WORN_SLOTS`, since the doll opens the lists of the two-handed and the special-attack weapons as slots of their own; it gets the action `'setup-details'(ctx) { ctx.state.setupDetails = ctx.state.setupDetails !== true; return ctx.reload(); }`; and its call of `setupPanel` passes `details: state.setupDetails === true` in the panel state. Without these the switch "Full list" and the two slots below the doll do nothing there, without an error.
- `views/bosses.js`: `rowHead`, `fullRow` and `shortRow` are gone. A row is `listRow`, with `rowBadges` and `rowActions`; what is behind its control is `rowMore`; `bossLines` takes the way a line is drawn. The other branch's `onTaskBadge(row)` goes into `rowBadges`, inside `<span class="boss-tags">` after the tier: the tags share one column of the line and wrap there (`boss-rows.css`), so the badge does not push the row onto a second grid line. `openBossPatch` and `listNotices` come over as the other branch has them. `readiness.js` gives the weapon of a row the wiki file of its picture (`gear.weapon.image`). The head of a boss puts `bossPortrait(row.name, row.image, 'head')` between "All bosses" and the title; the title keeps the state badge directly behind it, where the dot of the state is drawn (`.boss-title + .badge`).
- The portraits: `bossPage.js` adds `image` to each row of the page, `catalogue.js` adds `image` to each entry (last of its fields) and `engines.js` to each row of the list (after `name`); tests that list the fields of the three meet them. `boss-keys.json` has the field `portrait` on every row, between `hardOverride` and `source` (four lines from `slayerTaskName`, which the other branch changes on the rows of Artio and Calvar'ion), and the six raid rows name the page Boss among their sources; `validate.js` knows the field (`BOSS_ROW_FIELDS`), and a row the other branch adds needs it. A row the Dashboard draws of a ready boss carries `image` too and can show the portrait with `bossPortrait(row.name, row.image)` next to the name, which the tile does not say.
- `wikitext.js`: `linkPiece` reads the namespace before it takes a leading colon off, so `[[:File:…]]` is a link.
- `renderer/index.js` merges without a conflict. The tip wiring stands before the writer, and the writer calls `tips.writing(element)` after `motion.writing()`.
- `shared/setup/inventory.js` adds `qty` to each rune of a pouch; nothing else reads the rune's fields by position.
