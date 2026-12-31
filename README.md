<p align="center"><img src="assets/logo-wordmark.png" alt="PvMCore" width="392"></p>

<p align="center">
  <b>Which boss you're ready for, what to bring, and what you earn on the Grand Exchange.</b><br>
  A Windows app for Old School RuneScape. It reads what RuneLite already knows about you.
</p>

<p align="center">
  <a href="https://github.com/urgehn/gearscape/releases/download/v2.4.2-beta.18/PvMCore-Setup.exe"><img alt="Download PvMCore for Windows" src="https://img.shields.io/badge/Download%20PvMCore-Windows%2010%2F11-d8b45a?style=for-the-badge"></a>
</p>

<p align="center">
  <a href="https://github.com/urgehn/gearscape/releases"><img alt="Newest version" src="https://img.shields.io/github/v/release/urgehn/gearscape?include_prereleases&style=flat-square&label=newest&color=d8b45a"></a>
  <a href="https://github.com/urgehn/gearscape/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/urgehn/gearscape/total?style=flat-square&color=4ecfe6"></a>
</p>

![Every boss, and whether you're ready for it](docs/screenshots/bosses.png)

## Get started

1. [Download the installer](https://github.com/urgehn/gearscape/releases/download/v2.4.2-beta.18/PvMCore-Setup.exe) and run it. It isn't code-signed, so Windows may warn you: click **More info**, then **Run anyway**.
2. Install **Account Data Exporter** from the [Plugin Hub](https://runelite.net/plugin-hub) in RuneLite, and log in to the game.
3. Open PvMCore. Your account is there. From now on the app updates itself.

## Bosses

Every boss is marked **Ready**, **Caution**, **Locked** or **Not known**, from your own levels, quests and
gear. If something is missing, it says what.

Open one and you get a setup built from your own bank, slot by slot, with what you lack, why each item was
picked and the quickest way there. **Copy to RuneLite** puts it in your gear setups.

![A setup from your own bank](docs/screenshots/boss.png)

## Slayer

PvMCore sees your task, how many are left, your streak and your points, and packs the setup for it.

![A Slayer task with its setup](docs/screenshots/slayer.png)

## Bank

What your gear is worth, what you paid for it, what you earned by selling, and which pieces you haven't used
for a month.

![Your gear, what it's worth and what you paid](docs/screenshots/bank.png)

## GE Trading

PvMCore looks for flips worth your gp and checks each one against its last week. You place the offers in the
game. It sees them through RuneLite and follows each one by itself: how many are bought, how many are left,
and what you made after tax. There's nothing to fill in.

![The trades you have going, and the next opportunity](docs/screenshots/trading.png)

![What you bought and sold, and what you made](docs/screenshots/my-trades.png)

It never trades for you, and what it expects is an estimate, not a promise. It can only follow what happens
while RuneLite and PvMCore are open, or what still stands in a slot when you open them again.

## Free and premium

| Free | Premium, $7 once |
| --- | --- |
| Every boss, and whether you're ready | The boss helper on every boss |
| The boss helper on Giant Mole, General Graardor, Dagannoth Rex, Sarachnis and Zulrah | Upgrades: what in your bank to equip next |
| Slayer, skilling, quests and your account | GE Trading and its alerts (not for ironmen) |
| Bank: what your gear is worth, and what you paid | Bank: price charts, 30-day changes, which bosses need your gear, and alerts when a price moves or valuable gear isn't seen in use |
| | Five more themes |

Buy a key on [Gumroad](https://urge.gumroad.com/l/gearscape) and paste it into Settings. No account, no
subscription.

## Your data stays with you

PvMCore only reads. It sends nothing to the game and never touches your login. What it knows of your account
stays on your computer. Only your character's name leaves it, to look up your levels on the hiscores.
[What it reads, keeps and asks for, in full](docs/YOUR-DATA.md).

## Good to know

PvMCore was called GearScape until 2.4.2-beta.17. This repository and the folder with your data still have
that name.

<details>
<summary>Building from source</summary>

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

</details>

PvMCore is a fan-made tool. It isn't made by, endorsed by, or associated with Jagex, and Old School
RuneScape is a trademark of Jagex Ltd. MIT © sondreholmen
