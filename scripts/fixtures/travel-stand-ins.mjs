// Pages written for the tests of Getting there, under invented titles, in the shapes the wiki's
// pages have (Getting there plan, section 2.2). scripts/fixtures/cut-travel-fixtures.mjs writes
// them into test/fixtures/travel/ in place of the pages question Q1 of the plan would save, for as
// long as those are not saved: the user has not agreed to the requests yet. Nothing here is
// copied from the wiki, and nothing is account data. The links name real places and transports,
// so the readers and the table of transports can be tested on them; the pages themselves, and
// every title that begins with "Test" or "Testmonster", are made up.
//
// Each page is { title, content }; the cutter gives it a page id, a revision id and a time.

// The time every stand-in claims as its revision.
export const STAND_IN_TIMESTAMP = '2026-10-15T00:00:00Z';

// Place pages, as the travel sections of Fremennik Slayer Dungeon, Kalphite Lair and the other
// place pages read in planning are written: an opening paragraph that says where the entrance
// is, bullets that open with a method's link, a fairy ring code, "(Fastest method)", a sub-bullet
// with the means of reaching the bullet's start, a condition at the start of a bullet, a closing
// paragraph; a section of paragraphs only; a section with headings of its own.
export const PLACE_PAGES = Object.freeze([
  {
    title: 'Test Dungeon',
    content: `{{Infobox Location
|name = Test Dungeon
|members = Yes
}}
The '''Test Dungeon''' is a dungeon written for the tests of GearScape. It is home to [[Testmonster]]s and [[Baby testmonster]]s.

==Transportation==
The entrance to the Test Dungeon is east of [[Rellekka]], across the bridge over the river.
{{Map|2445,3425|caption=The entrance}}

* [[Fairy ring]] - A quick way to reach the dungeon is the fairy ring code {{Fairycode|AJR}}, a short run west of the entrance. (Fastest method)
* [[Games necklace]] to the [[Barbarian Outpost]], then run north along the coast.
** The [[Rellekka teleport|Rellekka home teleport]], [[Enchanted lyre]], or [[Fremennik sea boots]] can be used to quickly reach Rellekka.
* At 50 [[Agility]], players can use the shortcut over the cliff.<ref>Only from the north side.</ref>
* Run east from [[Rellekka]].

All routes end at the same door, which needs no key.

==Monsters==
* [[Testmonster]]
* [[Baby testmonster]]
`,
  },
  {
    title: 'Test Cave',
    content: `The '''Test Cave''' is a cave written for the tests of GearScape.

==Getting there==
The Test Cave lies beneath the [[Test Tower]], and its entrance is a hole in the tower's cellar.

The fastest way is the [[Spirit tree]] to the [[Tree Gnome Stronghold|Gnome stronghold]], then a short walk south.

Players can also use a [[Test ring]] to teleport to the cave entrance directly, or a [[Varrock teleport (tablet)|Varrock teleport tablet]] and run west.

==History==
The cave was dug in the tests of 2026.
`,
  },
  {
    title: 'Test Tower',
    content: `The '''Test Tower''' is a tower written for the tests of GearScape.

==Travel==
===Teleports===
* Casting [[Varrock Teleport]], which requires 25 [[Magic]], or using a [[Varrock teleport (tablet)|Varrock teleport tablet]].
* With 90 [[Magic]], players on the [[Ancient spellbook]] can use [[Annakarl Teleport]] and run south.
* [[Ring of dueling]] to the [[Ferox Enclave]], then the [[Test transport system]] to the tower.

===Walking===
* Run north from [[Varrock]].

==Floors==
The tower has three floors.
`,
  },
]);

// Monster pages, as the "Locations" section of a monster page is written: {{LocLine}}
// templates between the head and the foot of the table, one with a link and a remark after it,
// one without a link.
export const MONSTER_PAGES = Object.freeze([
  {
    title: 'Testmonster',
    content: `{{Infobox Monster
|name = Testmonster
|combat = 80
|slaylvl = 40
|cat = Testmonsters
}}
A '''Testmonster''' is a monster written for the tests of GearScape.

==Locations==
{{LocTableHead}}
{{LocLine
|name = Testmonster
|location = [[Test Dungeon]]
|levels = 80
|members = Yes
|mapID = 0
|plane = 0
|x:2445,y:3425
|x:2446,y:3426
}}
{{LocLine
|name = Testmonster
|location = [[Test Cave]] (lower level)
|levels = 80
|members = Yes
|mapID = 0
|plane = 0
|x:2500,y:3500
}}
{{LocTableBottom}}

==Drops==
Bones.
`,
  },
  {
    title: 'Baby testmonster',
    content: `{{Infobox Monster
|name = Baby testmonster
|combat = 20
|cat = Testmonsters
}}
A '''Baby testmonster''' is a small monster written for the tests of GearScape.

==Locations==
{{LocTableHead}}
{{LocLine
|name = Baby testmonster
|location = [[Test Tower]]
|levels = 20
|members = Yes
|mapID = 0
|plane = 1
|x:3200,y:3400
}}
{{LocLine
|name = Baby testmonster
|location = A field north of the tests
|levels = 20
|members = No
|mapID = 0
|plane = 0
|x:3210,y:3480
}}
{{LocTableBottom}}
`,
  },
]);

// Rows of the infobox_spell bucket in the fields R1 selects. The book is a value the wiki
// uses; the shape of `json` is a guess until the bucket is saved.
export const SPELL_ROWS = Object.freeze([
  { page_name: 'Test Teleport', page_name_sub: 'Test Teleport', spellbook: 'Standard', json: '{"level":25}' },
  { page_name: 'Test Ancient Teleport', page_name_sub: 'Test Ancient Teleport', spellbook: 'Ancient', json: '{"level":90}' },
]);

// Pages that say what a transport needs, beside the saved page "Unlockable content": an item
// with a teleport per destination and an unlock of its own, a system with destinations, and a
// Slayer master whose table names her areas in a column "Locations".
export const SOURCE_PAGES = Object.freeze([
  {
    title: 'Test ring',
    content: `{{Infobox Item
|name = Test ring
|members = Yes
}}
The '''Test ring''' is a ring written for the tests of GearScape. While it holds charges, it can teleport the wearer to three places.

==Teleports==
{| class="wikitable"
! Destination !! Requirement
|-
| [[Test Dungeon]] || None
|-
| [[Test Cave]] || Using a [[test tablet]] on the ring
|-
| [[Test Tower]] || Completion of [[Priest in Peril]]
|}

==Charges==
A Test ring (uncharged) cannot teleport. It is charged with [[Test tablet]]s.
`,
  },
  {
    title: 'Test transport system',
    content: `The '''Test transport system''' is a network of carts written for the tests of GearScape. Using it requires completion of [[Tree Gnome Village]].

==Destinations==
{| class="wikitable"
! Destination !! Requirements
|-
| [[Ferox Enclave]] || None
|-
| [[Test Tower]] || 83 [[Farming]] and a cart planted at the tower
|}
`,
  },
  {
    title: 'Test slayer master',
    content: `The '''Test slayer master''' is a Slayer master written for the tests of GearScape. Kills count only in the area she assigns.

==Slayer assignments==
{| class="wikitable sortable"
! Monster !! Amount !! Locations !! Weight
|-
| [[Testmonster]]s || 40–60 || [[Test Dungeon]]<br/>[[Test Cave]] || 9
|-
| [[Baby testmonster]]s || 20–30 || [[Test Tower]] || 6
|}
`,
  },
]);
