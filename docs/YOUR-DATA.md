# Your data

What PvMCore reads, whom it talks to, and what it keeps on your computer. The Help page in the app says the same.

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
