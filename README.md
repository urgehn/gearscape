<p align="center">
  <a href="https://github.com/urgehn/gearscape/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/urgehn/gearscape?style=flat-square&color=d8b45a"></a>
  <a href="https://github.com/urgehn/gearscape/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/urgehn/gearscape/total?style=flat-square&color=4ecfe6"></a>
  <img alt="Windows" src="https://img.shields.io/badge/Windows%2010%2F11-x64-slate?style=flat-square">
</p>

<p align="center">
  <a href="https://github.com/urgehn/gearscape/releases/latest/download/GearScape-Setup.exe"><img alt="Download PvMCore for Windows" src="https://img.shields.io/badge/%E2%AC%87%20Download%20PvMCore-Windows%2010%2F11-d8b45a?style=for-the-badge"></a>
</p>

<p align="center"><sub>One file. Download, run, done. It updates itself after that.</sub></p>

# PvMCore

A Windows app that looks at your Old School RuneScape account and tells you, boss by boss,
whether you're ready and what to bring. It reads what RuneLite already knows about you — your
levels, your kill counts, your bank — and lines that up against the wiki's recommended setup for
each boss. No more tabbing between the wiki, your bank and a spreadsheet to work out if you can
start something.

I built it because I kept doing that by hand. I'd pick a boss, open the wiki, read off the stats
and the gear, then go dig through my bank to see what I actually owned. PvMCore does the
digging. It knows what's in your bank, so when it says a setup is ready, it means ready for
*you*.

It only reads your account data. Nothing is sent to the game, nothing is injected, and it never
touches your login.

**[⬇ Download PvMCore for Windows](https://github.com/urgehn/gearscape/releases/latest/download/GearScape-Setup.exe)** — one installer, about 150 MB. Windows may warn it's from an unknown publisher: click *More info → Run anyway*.

<!-- `releases/latest` resolves to the newest non-prerelease, so beta prereleases never move this download link. This is enforced by the release workflow: betas are always published as prereleases via the release contract (see docs/RELEASING.md). -->

![Boss readiness](docs/screenshots/bosses-grid.png)

## Every boss at a glance

The main view is every boss you can fight, each one marked **Ready**, **Caution**, **Locked** or
**Not known**. Ready means your stats and your gear clear the wiki's own ladder. Caution means
something's close but not quite — a stat a few levels short, a slot you can't fill. Locked means
a requirement you don't meet yet, and it tells you which one: a slayer level, a quest, an item
that isn't in your bank.

Search it, sort it by difficulty or by how ready you are, and star the ones you care about so
they float to the top.

## Connect your account

PvMCore reads the data the RuneLite
[Account Data Exporter](https://runelite.net/plugin-hub/show/account-data-exporter) plugin writes
to disk — your levels, your kill counts, your quests and your bank. Install that plugin from the
RuneLite Plugin Hub, and everything in the app is about *your* account from then on. The setups
it packs come out of the gear you actually own.

![Account overview](docs/screenshots/account.png)

## Boss prep that uses your bank

Open a boss and you get the whole picture: the levels it wants with yours in brackets, the kill
count, and a setup built from your own bank — equipment and inventory, slot by slot, with the
items you're missing called out and the reason each thing was chosen one hover away. It even
works out the quickest way there from the teleports and items you own.

While RuneLite is open, the pieces you already have equipped or in your inventory glow across the
doll and the lists, so what's left to grab is obvious. When it's packed, hit **Copy to RuneLite**
and the loadout lands in your gear setups, ready to go. No typing it out.

![Boss prep](docs/screenshots/bosses-open.png)

## Slayer

On a task, PvMCore reads it off your account — the monster, how many are left, your streak and
points — and packs the setup for it, task-only items included. Same idea as the boss helper,
pointed at whatever you're killing right now.

![Slayer task](docs/screenshots/slayer.png)

## Your bank, valued

It prices everything the wiki has a price for, groups your gear by slot, and tells you what each
piece is worth and where it is — worn, in your bank, in your inventory. Handy for seeing what
you've got sitting around.

It also keeps your books. What you buy and sell on the Grand Exchange while RuneLite and PvMCore are
both open is written down by itself: how many, the price, the tax and the time. Your counts follow
along, so a piece you sold is gone from the list and one you bought is on it, also before you open your
bank. You see what each sale earned after tax, what you earned in all, and what your gear has gained or
lost since you bought it. An offer that's still open counts only for what has gone through.

Copies of the same item bought at different prices count at their average: buy one for 10M and one for
12M, sell one for 13M, and the sale is held against 11M. A sale whose purchase PvMCore doesn't know
says so, and isn't in the sum.

It also notes which days you wear your gear or bring it to a
fight, so a valuable piece it hasn't seen in use for a month stands out. Premium adds how prices
moved over the last 30 days, a price chart for each item, which bosses need it, and a word on
whether to keep it or have another look.

It can only note what it sees: nothing on mobile, and nothing while RuneLite or PvMCore is closed. A
purchase it missed you add by hand. Ironman accounts see value and use, and nothing about buying or
selling.

![Bank](docs/screenshots/bank.png)

![An item in Bank](docs/screenshots/bank-item.png)

## Free and paid

Most of PvMCore is free, and the free part is genuinely useful on its own:

- Connect your account and see every boss's readiness.
- Your account overview and progress, your Slayer task with its setup, and skilling.
- Your bank: what your gear is worth, what you paid for it, and which of it you use.
- The full boss helper on five bosses to try it properly, with the way there: **Giant Mole, General
  Graardor, Dagannoth Rex, Sarachnis and Zulrah**.

The paid version is a one-time **$7** and unlocks:

- The boss helper on every boss, with the way there, and the glow on the gear you already have on you.
- The **Upgrades** view, which tells you what in your bank to equip next for the biggest jump.
- **GE Trading**: what to flip on the Grand Exchange, and alerts. It follows what you buy and sell by
  itself, up to the profit after tax. It isn't shown for ironmen.
- The rest of Bank: how prices moved over 30 days, price charts, which bosses need your gear, what may be
  worth selling, and alerts when a price moves or valuable gear isn't seen in use.
- Five more themes.

Buy a key on [Gumroad](https://urge.gumroad.com/l/gearscape), paste it into Settings, and
that's it — no account, no subscription.

## Updates

PvMCore checks this repo for a newer release on its own and downloads it in the background. When
one's ready, a bar at the top offers **Restart to update** — or just quit, and it installs the next
time you open the app. If GitHub is unreachable the check stays quiet. You can switch between beta
and stable updates in Settings.

## What it reads, and what it doesn't

PvMCore reads RuneLite's files from your own machine and talks to only a few hosts, all
over HTTPS: the [OSRS Wiki](https://oldschool.runescape.wiki), for setups, item data, pictures and
Grand Exchange prices, with premium the earlier prices too; the hiscores, to look up your levels by
your name, those of Hardcore Worlds too for a character that plays or may play there, which are also told
the address of this repository; GitHub, to check for a newer release and as a second source for the wiki's
item data; and Gumroad, to check a license key. It doesn't talk to the game, it never logs in anywhere as you, and
apart from that name your account data never leaves your computer.

From the exporter's file, Bank reads your bank, inventory, worn gear and storage, your Grand Exchange
offers, whether you're in a fight, your world, your experience in total and in each skill, and your saved
setups. Your world and your experience, held against your hiscores or what PvMCore saw before, tell a League or
a beta world apart from your own save. Nothing of another save is counted. When PvMCore can't tell, it says so in
Bank and on the Account page, and you can press "This is my own save" there.
For its notes of your Grand Exchange offers, PvMCore also reads where you are on the map, and keeps only
whether that's on the surface.

From RuneLite's own file of your characters it reads their names and account numbers, kill counts, personal
bests, Slayer task and Quest Helper's copy of your bank. It also looks at whether a character has played another
mode, such as a League, and at when your trades there were made, to see whether the oldest are from before
Hardcore Worlds opened, and keeps only that answer. PvMCore never changes any of these files.

Hardcore Worlds have their own Grand Exchange, so main game prices would be wrong there. PvMCore sees where
you play from your world while you're on the surface of the map, with a list of worlds that comes with the
app. When it can't tell, it asks you, and shows no prices until it knows.

What it keeps about your gear and your offers is in `%APPDATA%\GearScape` on your computer, with a file for
each account:

- `portfolio`: what you paid and sold for, the offers it saw in the Grand Exchange and when, and what you
  marked. It holds 20,000 offers for each account. When it's full, the oldest things you bought and sold
  again go first, and what you earned on them no longer counts.
- `gear-use`: the days you wore a piece or had it in a fight, only the days, never times or places. It also
  has when PvMCore first saw each piece, when it was gone, since when it's been in your bank, the days
  PvMCore could look, and what an alert told you and when. Older versions kept your experience here too. It
  stays, and isn't used any more. You can turn the days off under Limits at the bottom of Bank. With the days
  turned off, only what alerts told you is still noted. What's there already stays.
- `trades`: what you wrote down in GE Trading before PvMCore kept your trades by itself.
- `market`: where each of your characters plays: main game or Hardcore Worlds, from when to when, whether
  PvMCore saw it or you chose it, what you changed, and your last answer. It also has the records you left
  out or answered for: item, price, amount and time, and which two records are one offer that ran while you
  moved. To tell your save from a League or another character, it has your total experience, your experience
  in each skill, the day it was last seen, the same three from before PvMCore counted something it had no
  proof was yours, the names your character had, when, and what you said of them, whether two of your
  accounts turned out to be different players, when you last said that a save was your own, when another save
  was last seen, and which hiscores your levels came from. Last, it has when PvMCore last looked, when a
  damaged file was set aside, and when your computer's clock was wrong. No worlds, places or bank.
- `ge-notes`: every offer PvMCore saw in your Grand Exchange slots, for any item, and when. With each are
  your world, whether you were on the surface of the map, your total experience, the number RuneLite gives
  your account (your name until that's known), PvMCore's version, and whether it took the save for your own
  and what told it so. The world and the map tell which market an offer was in, because Hardcore Worlds have
  their own. The experience tells another save from yours. It writes the same down without an offer too: when
  PvMCore starts or closes, when you log in or change worlds, when you first come to the surface there, and
  about every ten minutes, in a League too, and with the days turned off. PvMCore looks at them once, to
  see whether your character was on Hardcore Worlds earlier. They aren't used for your trades yet.

  An account has one or more files for each month, named after that number or name, and no `.bak` file. They
  stay until you delete them, and there's no limit: it's about 1 KB for an hour with nothing new, and about
  150 bytes for each change. Three hours of trading a day, with a change every minute, come to about 1 MB a
  month. To stop them, turn off "Grand Exchange" in the settings of Account Data Exporter. Bank then stops
  seeing what you buy and sell too. Then log in to each account once: until you do, PvMCore notes that
  account's last offers again each time it starts, also after you deleted the notes.

To delete any of it, close PvMCore, then delete the folder, or an account's files in it and the `.bak`
files beside them. If you delete `market`, PvMCore asks again where you play. Removing an account in
PvMCore leaves these files, so they're back if you show it again.

## Install

1. [Download `GearScape-Setup.exe`](https://github.com/urgehn/gearscape/releases/latest/download/GearScape-Setup.exe) and run it.
2. The installer isn't code-signed, so Windows SmartScreen may warn you. Click **More info**,
   then **Run anyway**.
3. It installs and opens. From then on it updates itself.

PvMCore was called GearScape until 2.4.2-beta.17. This download and the folder with your data still have that name.

You'll also want the **Account Data Exporter** plugin from the RuneLite Plugin Hub — that's what
gives PvMCore your account to read.

## Building from source

```
npm install
npm start        # run in development
npm test         # the test suite (Vitest)
npm run make     # build the Windows installer into out/make/
```

A development run uses the profile of the installed app: its settings, accounts and licence. To keep
the two apart, give it a new or empty folder of its own, as a full path:

```powershell
$env:GEARSCAPE_USER_DATA_DIR = "$env:LOCALAPPDATA\GearScape-Development"
npm start
```

It prints the folders it uses at its start, and does not start where the folder is no safe choice.
An installed build does not look at the variable.

## Not affiliated with Jagex

PvMCore is a fan-made tool. It isn't made by, endorsed by, or associated with Jagex, and Old
School RuneScape is a trademark of Jagex Ltd.

## License

MIT © sondreholmen
