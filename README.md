# GearScape

A desktop helper for Old School RuneScape that turns your own account into
advice: what gear to bring, which setup each boss wants, what your next step is
across Slayer, quests, diaries and Combat Achievements, and what in your bank is
an upgrade over what a setup shows.

GearScape reads the data that the RuneLite [Account Data Exporter](https://runelite.net/plugin-hub/show/account-data-exporter)
plugin writes to disk, matches it against setups curated from the
[OSRS Wiki](https://oldschool.runescape.wiki/), and shows you, from your own
bank and inventory, what to wear and carry.

## Features

- **Boss setups from your own bank.** Every boss shows the gear and the full
  inventory the wiki recommends, built from what you actually own — the
  special-attack weapon, a boost, protection, a teleport, restores and food —
  with the protection prayer to pray and the spellbook to be on.
- **Live gear tracking.** While RuneLite is open, the pieces you already have
  equipped or in your inventory glow across the equipment doll, the setup list
  and the inventory grid, so you can see at a glance what is still missing.
- **Slayer, quests, diaries and Combat Achievements.** Your current task, the
  next quest you can start, the diary tiers within reach, and a sound when you
  finish something.
- **Upgrades.** What in your bank is a step up from the setup you are shown, and
  what you still need to wear it, filterable by combat style.
- **Getting there.** The quickest way to each boss from your own teleports and
  items.

## Installing

Download the latest `GearScape-...-Setup.exe` from the
[Releases](../../releases/latest) page and run it. GearScape tells you when a
newer version is out and links you to the release — it only ever offers, and
never downloads or installs anything on its own.

You also need the **Account Data Exporter** plugin from the RuneLite Plugin Hub,
which writes your account data to disk for GearScape to read. GearScape never
logs in, never touches your RuneLite credentials, and never sends your account
data anywhere.

## Privacy

GearScape talks to only three hosts, all over HTTPS: the OSRS Wiki and the
RuneScape hiscores, to build setups and read levels, and GitHub, to check for a
newer release. It reads the exporter's files from your own machine and keeps
everything else local.

## Building from source

```
npm install
npm start        # run in development
npm test         # the test suite (Vitest)
npm run make     # build the Windows installer into out/make/
```

## License

MIT © sondreholmen
