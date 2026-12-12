# GearScape — Upgrades (as built)

## What it is

A page of its own in the rail, under Combat after Slayer: the place `frame.js` kept for it. It answers one question: what should the account get next, for the bosses it can fight, with the bank it has? The answer is a short list of items that GearScape would wear if the bank held them.

- **A row** reads `Occult necklace · Neck · 1.2M`, with "Better than what you have at 23 bosses and for Slayer." under it. The exact price stands under the pointer. No number of damage stands anywhere.
- **Opened**, a row names up to five places, each with the setup, the wiki's choice the item is there, and what the account has there now. "Show all 22" names the rest. Each boss has a **Setup** button. Then follows what it takes to wear the item. An entry to earn has **Open in Next steps** for the goal that gives it.
- **The groups:** "You can buy now" (no dearer than the synced cash), "Worth saving for" in one card under the quiet bands "Up to 1M", "Up to 10M", "Up to 100M" and "Above 100M", "No price known", and "To earn". Where the cash is not known, one list "Gear to go for" keeps the prices. Ten entries stand at first, five in a band, in "No price known" and in "To earn", then "Show more".
- **An ironman** (ironman, hardcore, ultimate, group) gets one list, "Gear to go for", with no price, no cash and no word of buying.
- **Above the list:** the cash and the age of the prices, then one quiet line saying how the list is ordered. **Below it:** one quiet line saying how many items were left out, and why.
- **The other states:** no account (the pointer to get connected), a bank nobody synced ("Bank not known", with how to have it read), wiki data that has not arrived (the notice, and not "nothing was found"), nothing found, and a bank older than a day (its chip).

**Setup** opens the boss in the Bosses view on the table where the item is worn, which need not be the one the account chose: `openBossPatch(accountId, key, variantId)` puts `asked` in the Bosses state. It is asked for while that boss stays open and is never stored. Picking another setup, opening another boss or the list drops it. The boss page opens at its top, and the keyboard focus goes to its setup card (`BOSS_SETUP_ID`), which brings the card into sight. The wiki's general Slayer setup has no Setup button, because no page of the app shows it outside a task.

The engines answer `upgrades(accountId)`, which reaches the page as `window.gearscape.upgrades.get()` over `gs:upgrades:get`.

## How the list is made

`src/shared/upgrades/upgrades.js` (task 6) builds the list:

- **Places:** every boss with a setup that is open to the account and lies outside the Wilderness, plus the wiki's general Slayer setup once. Skilling bosses are not places, and the Dagannoth Kings are one place.
- **Tables:** of each combat style, the whole table that fits the bank best.
- **Candidates:** an item that a table lists above what the bank wears there, or for a slot left empty. The item is put in the bank and the table walked again by the selection of the setups. It counts only where GearScape would then wear it (ruling 1; the dry run's U7). Each entry is measured against the bank as it is now.
- **Score:** how much higher the wiki lists the item than what is worn now, summed over the places. A weapon counts three times.
- **Wear requirements:** an entry whose row in `wear-requirements.json` is unmet or not read is left out and counted. An untradeable item stands only where `milestones.json` has a goal that gives it, and it is counted otherwise.

**In the engine** (`src/main/engines.js`), the list is built when it is first asked for. It yields to the event loop after every place and after every 25 walks. It is kept on the build of the account, so until the bank, the levels or the marks change, under a key made of the fetch of the prices, the account's mode and the three Wilderness settings. A build that fails is not kept. The boss rows it reads are the boss list's own.

Measured on the saved data, with the invented banks:

| Bank | Built first | Took | Longest stretch | Places | Entries |
| --- | --- | --- | --- | --- | --- |
| late | the list itself | 427 ms | 43 ms (in the boss rows) | 40 | 20 |
| late | after the boss list | 213 ms | 18 ms | 40 | 20 |
| early | the list itself | 1,321 ms | 24 ms | 34 | 62 |
| early | after the boss list | 1,148 ms | 18 ms | 34 | 62 |

**Checks.**

- `node scripts/dry-run-upgrades.mjs --saved <folder> --bank <name>` builds the list of every invented bank from the modules of `src/shared` and holds it to U1 to U7. It also holds it to the list the engines make for the page (the fault `app`).
- A smoke run opens the first entry that is better at a boss, presses its Setup and looks for the setup panel on the asked table.
- On the seeded profile, `seededRunProblems` asks the engines for the list and for that boss's setup on the table the entry names.

## What it leaves out

- **Damage.** The order says how much higher the wiki lists an item. It says nothing about damage, and the page says so.
- **A slot filter, a search, and a line of the weakest slots** (ruling 7).
- **Bosses of the Wilderness and skilling places.** The risk mode says what to take into the Wilderness, and the Skilling page covers the skills.
- **Chains.** An item better only than another candidate is not offered for that.
- **Untradeable items without a goal.** They are counted in the line at the foot, not guessed at.
- **Coins under id 617.** The app counts coins (995) and platinum tokens as cash. The invented banks hold their coins under 617, so on a profile built from them the app reads 0 cash. The dry run and the photographs of the page turn 617 into 995.
- **A light theme.** The app has one theme, and the page is drawn in it.
