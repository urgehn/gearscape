// The table of transport methods (Getting there, D7 to D12, D27; plan 5.2): what each method a
// saved way names needs, in the requirement model the app evaluates, and the validator that
// holds its shape. What is pinned here is what the plan and the saved "Unlockable content" say,
// so a slip of the hand in the table fails here. The evidence of D27 is checked against the
// saved pages by scripts/data/validate-transports.mjs (test/scripts/validateTransports.test.js).
import { describe, expect, it } from 'vitest';
import { bucketSpellbook, validateTransports } from '../../../src/shared/data/validate.js';
import { linkKey } from '../../../src/shared/travel/transports.js';
import { questNames } from '../setup/data.js';
import { fullTable } from './fullTables.js';

// The shipped table ships without its quotes (licensing "2A"); this is the whole table with the
// quotes put back from the evidence sidecar, which the shape and evidence checks need.
const transports = fullTable('transports');
const WIKI = 'https://oldschool.runescape.wiki/w/';

const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const skill = (name, level) => ({ t: 'skill', skill: name, level });
const diary = (area, tier) => ({ t: 'diary', area, tier });
const rowOf = (id) => {
  const found = transports.methods.filter((method) => method.id === id);
  if (found.length !== 1) throw new Error(`${found.length} rows have the id "${id}"`);
  return found[0];
};
const destinationOf = (id, name) => rowOf(id).destinations.find((destination) => destination.name === name);
const check = (table, pages) => validateTransports(table, { questNames: questNames(), ...(pages ? { pages } : {}) });
// A copy of the table with `change` applied to it.
const doctored = (change) => {
  const table = structuredClone(transports);
  change(table);
  return table;
};
// A well formed row of each kind, to doctor.
const plainRow = (more = {}) => ({
  id: 'item:test ring',
  kind: 'item',
  name: 'Test ring',
  links: ['Test ring'],
  spellbook: null,
  req: { t: 'item', entries: [{ item: 'Test ring' }], names: ['Test ring'] },
  uncharged: null,
  destinations: null,
  sharedBase: false,
  perPlace: false,
  validated: true,
  evidence: [],
  source: `${WIKI}Test_ring`,
  ...more,
});
const withRow = (row) => doctored((table) => table.methods.push(row));

describe('transports.json', () => {
  it('transports: every row is well formed', () => {
    expect(Object.keys(transports)).toEqual(['generatedAt', 'fairyCodesFrom', 'fairyCodes', 'notWays', 'methods']);
    expect(check(transports)).toEqual([]);
    // The codes are read from the page "Fairy ring" (R2 of Q1 asked for "Fairy rings", which
    // redirects there), at the revision that was saved; a code not listed asks for nothing more (D10).
    expect(transports.fairyCodesFrom).toEqual({ page: 'Fairy ring', revid: 15366244 });
    expect(transports.fairyCodes.map((entry) => entry.code)).toEqual([
      'AIS', 'AJP', 'AJQ', 'AKP', 'AKR', 'BIP', 'BJR', 'BJS', 'BLQ', 'CIP', 'CIR', 'CIS', 'CJQ', 'CKQ', 'CLR', 'DIQ', 'DJR', 'DLP', 'DLS',
    ]);
    expect(transports.fairyCodes.every((entry) => entry.validated && entry.evidence.every((quote) => quote.page === 'Fairy ring'))).toBe(true);
  });

  it('transports: a fairy code asks for what its row of the page "Fairy ring" says', () => {
    const codeOf = (name) => transports.fairyCodes.find((entry) => entry.code === name);
    // "Requires completion of the Regicide quest. 76 Agility is needed to jump off the island."
    // (BJS, near Zul-Andra): every way through the code leaves its island, so both are the code's
    // (review of 2026-10-15 after Q1, finding 1).
    expect(codeOf('BJS').req).toEqual({ t: 'all', of: [quest('Regicide'), { t: 'skill', skill: 'agility', level: 76 }] });
    // "Requires completion of the Monkey Madness I quest. In addition, 48 Agility and a Ninja
    // monkey greegree or Kruk monkey greegree are required to exit the agility course" (CLR).
    expect(codeOf('CLR').req).toEqual({
      t: 'all',
      of: [
        quest('Monkey Madness I'),
        { t: 'skill', skill: 'agility', level: 48 },
        { t: 'item', entries: [{ item: 'Ninja monkey greegree' }, { item: 'Kruk monkey greegree' }], names: ['Ninja monkey greegree', 'Kruk monkey greegree'] },
      ],
    });
    // "Requires partial completion of the Holy Grail quest." (BJR, the Fisher Realm)
    expect(codeOf('BJR').req).toEqual(quest('Holy Grail', 'partial'));
    // "The player must have visited Great Kourend at least once to access this fairy ring." (CIS):
    // a one-time unlock the sync cannot see, kept once for the account (D12).
    expect(codeOf('CIS').req).toMatchObject({ t: 'unlock', id: 'travel:great-kourend:visited', text: 'Visited Great Kourend at least once' });
    expect(codeOf('DJR').req.id).toBe('travel:great-kourend:visited');
    // "Requires having travelled to Civitas illa Fortis via Regulus Cento, after completion of
    // Children of the Sun." (AIS, AJP, CKQ)
    expect(codeOf('AJP').req).toEqual({
      t: 'all',
      of: [quest('Children of the Sun'), { t: 'unlock', id: 'travel:varlamore:regulus-cento', text: 'Travelled to Civitas illa Fortis with Regulus Cento', quoted: 'travelled to Civitas illa Fortis via Regulus Cento' }],
    });
    // "Only works if the player has a fairy ring in their house." (DIQ): the house's own ring.
    expect(codeOf('DIQ').req.id).toBe(rowOf('poh:fairy ring').req.of[1].id);
    // "Empty island with a shortcut to enter Mort Myre, requiring level 50 Agility." (BIP): the way
    // off the island is the code's too.
    expect(codeOf('BIP').req).toEqual({ t: 'skill', skill: 'agility', level: 50 });
  });

  it('transports: no two rows share an id or a link', () => {
    const ids = transports.methods.map((method) => method.id);
    const links = transports.methods.flatMap((method) => method.links.map(linkKey));
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(links).size).toBe(links.length);
    // Two links of one row may differ in a letter other than the first: they are two links.
    expect(rowOf('item:wilderness sword').links).toEqual(['Wilderness Sword 4', 'Wilderness sword 4']);
  });

  it('transports: an Ancient spell asks for Desert Treasure I and its level', () => {
    expect(rowOf('spell:annakarl teleport')).toMatchObject({
      kind: 'spell',
      name: 'Annakarl Teleport',
      links: ['Annakarl Teleport'],
      spellbook: 'Ancient',
      req: { t: 'all', of: [quest('Desert Treasure I'), skill('magic', 90)] },
      destinations: null,
      perPlace: false,
      // Its book and level are its row of the infobox_spell bucket (R1: "ancient", 90); the book's
      // quest is quoted from Unlockable content.
      validated: true,
      evidence: [{ page: 'Unlockable content', quote: 'Ancient Magicks||||Desert Treasure I quest' }],
      source: `${WIKI}Annakarl_Teleport`,
    });
    expect(rowOf('spell:kharyrll teleport').req).toEqual({ t: 'all', of: [quest('Desert Treasure I'), skill('magic', 66)] });
    // A spell of the standard book with a quest of its own asks for that quest and no book quest.
    expect(rowOf('spell:trollheim teleport').req).toEqual({ t: 'all', of: [skill('magic', 61), quest("Eadgar's Ruse")] });
    // The page "Standard spellbook" gives Civitas illa Fortis Teleport "Requires completion of
    // Twilight's Promise." (the row had Children of the Sun before the page was saved).
    expect(rowOf('spell:civitas illa fortis teleport').req).toEqual({ t: 'all', of: [skill('magic', 54), quest("Twilight's Promise")] });
    // A Lunar spell asks for Lunar Diplomacy.
    expect(rowOf('spell:catherby teleport').req).toEqual({ t: 'all', of: [quest('Lunar Diplomacy'), skill('magic', 87)] });
    // A standard spell without a quest of its own asks for its level alone (Unlockable content
    // lists no quest for it, the spellbook page no requirement).
    expect(rowOf('spell:falador teleport').req).toEqual({ t: 'all', of: [skill('magic', 37)] });
    // Every spell is validated: the bucket gives its book and level, and a quote every quest.
    const spells = transports.methods.filter((method) => method.kind === 'spell');
    expect(spells).toHaveLength(35);
    expect(spells.every((method) => method.validated === true)).toBe(true);
  });

  it('transports: an Arceuus spell asks for the quests its spellbook page names, and no other', () => {
    // "Players are free to use all teleportation spells upon unlocking the Arceuus spellbook" and
    // "Arceuus spellbook | None" (Unlockable content, Magics): no book quest. Some rows of the page
    // name a quest of their own ("Requires completion of Priest in Peril." for Barrows Teleport).
    expect(rowOf('spell:barrows teleport')).toMatchObject({ spellbook: 'Arceuus', req: { t: 'all', of: [skill('magic', 83), quest('Priest in Peril')] } });
    expect(rowOf('spell:ape atoll teleport (arceuus)').req).toEqual({ t: 'all', of: [skill('magic', 90), quest('Monkey Madness I')] });
    expect(rowOf('spell:battlefront teleport').req).toEqual({ t: 'all', of: [skill('magic', 23)] });
    const quests = Object.fromEntries(transports.methods.filter((each) => each.spellbook === 'Arceuus')
      .map((method) => [method.name, method.req.of.filter((part) => part.t === 'quest').map((part) => part.quest)]));
    expect(quests).toEqual({
      'Barrows Teleport': ['Priest in Peril'],
      'Salve Graveyard Teleport': ['Priest in Peril'],
      'Mind Altar Teleport': [],
      'Battlefront Teleport': [],
      'Ape Atoll Teleport (Arceuus)': ['Monkey Madness I'],
      'Arceuus Home Teleport': [],
      'Arceuus Library Teleport': [],
      "Fenkenstrain's Castle Teleport": ['Priest in Peril'],
      'West Ardougne Teleport': ['Biohazard'],
      'Cemetery Teleport': [],
    });
  });

  it('transports: the fairy ring asks for partial Fairytale II and the staff or the elite Lumbridge & Draynor Diary', () => {
    expect(rowOf('system:fairy ring')).toMatchObject({
      kind: 'system',
      links: ['Fairy ring', 'Fairy rings'],
      req: {
        t: 'all',
        of: [
          quest('Fairytale II - Cure a Queen', 'partial'),
          { t: 'any', of: [diary('Lumbridge & Draynor', 'elite'), { t: 'item', entries: [{ item: 'Dramen staff' }, { item: 'Lunar staff' }], names: ['Dramen staff', 'Lunar staff'] }] },
        ],
      },
      // The staff and the diary stand on the page "Fairy ring" (R2).
      validated: true,
      source: `${WIKI}Fairy_ring`,
    });
    expect(rowOf('system:fairy ring').evidence).toEqual(expect.arrayContaining([
      { page: 'Fairy ring', quote: 'Players can access the fairy ring system from any fairy ring while wielding either a dramen staff or lunar staff.' },
      { page: 'Fairy ring', quote: 'If the elite Lumbridge & Draynor Diary is completed, no staff of either kind is needed.' },
    ]));
  });

  it('transports: the ring of shadows has a destination per tablet, each with its own unlock', () => {
    const ring = rowOf('item:ring of shadows');
    expect(ring.req).toEqual({ t: 'item', entries: [{ item: 'Ring of shadows' }], names: ['Ring of shadows'] });
    expect(ring.uncharged).toEqual([{ item: 'Ring of shadows (uncharged)' }]);
    expect(ring.sharedBase).toBe(false);
    expect(ring.destinations.map((destination) => [destination.name, destination.words, destination.req.id, destination.req.quoted, destination.validated])).toEqual([
      ['the Stranglewood', ['stranglewood'], 'travel:ring-of-shadows:stranglewood', 'Strangled tablet', true],
      ['Ghorrock Dungeon', ['ghorrock'], 'travel:ring-of-shadows:ghorrock', 'Frozen tablet', true],
      ['the Lassar Undercity', ['lassar'], 'travel:ring-of-shadows:lassar', 'Sirenic tablet', true],
      ['the Scar', ['scar'], 'travel:ring-of-shadows:scar', 'Scarred tablet', true],
    ]);
    // "Used all 4 tablets (…) on Ring of shadows": one quote of Unlockable content backs the four.
    for (const destination of ring.destinations) {
      expect(destination.evidence).toEqual([{ page: 'Unlockable content', quote: 'Used all 4 tablets (Frozen tablet, Scarred tablet, Sirenic tablet, Strangled tablet) on Ring of shadows' }]);
    }
  });

  it("transports: Drakan's medallion asks for the Slepey tablet's unlock to Slepe and for Sins of the Father to Darkmeyer", () => {
    expect(destinationOf("item:drakan's medallion", 'Slepe')).toMatchObject({
      words: ['slepe'],
      req: { t: 'unlock', id: 'travel:drakans-medallion:slepe', text: "The Slepey tablet used on Drakan's medallion", quoted: "Used Slepey tablet on Drakan's medallion" },
      validated: true,
    });
    // The medallion's own page (R2): "Darkmeyer (after completion of Sins of the Father)" and "to
    // Castle Drakan (after partial completion of The Blood Moon Rises)".
    expect(destinationOf("item:drakan's medallion", 'Darkmeyer')).toMatchObject({
      req: quest('Sins of the Father'),
      validated: true,
      evidence: [{ page: "Drakan's medallion", quote: 'Darkmeyer (after completion of Sins of the Father)' }],
    });
    expect(destinationOf("item:drakan's medallion", 'Castle Drakan')).toMatchObject({ req: quest('The Blood Moon Rises', 'partial'), validated: true });
    expect(destinationOf("item:drakan's medallion", 'Ver Sinhaza')).toMatchObject({ req: null, validated: true });
    expect(rowOf("item:drakan's medallion").sharedBase).toBe(false);
  });

  it('transports: the spirit tree at Port Sarim asks for 83 Farming and a planted tree, as the page Spirit tree says', () => {
    const tree = rowOf('system:spirit tree');
    // Royal Titans: "Port Sarim [[spirit tree patch]]".
    expect(tree.links).toContain('Spirit tree patch');
    expect(tree.req).toEqual(quest('Tree Gnome Village'));
    expect(tree.validated).toBe(true);
    expect(tree.sharedBase).toBe(false);
    // "Self-grown spirit tree locations (Farming only): … Easternmost part of Port Sarim." and
    // "The Port Sarim spirit tree patch (83 Farming)" (Spirit tree, R2).
    expect(destinationOf('system:spirit tree', 'Port Sarim')).toMatchObject({
      words: ['port sarim'],
      req: { t: 'all', of: [skill('farming', 83), { t: 'unlock', id: 'travel:spirit-tree:port-sarim', text: 'A spirit tree planted at Port Sarim', quoted: 'Easternmost part of Port Sarim' }] },
      validated: true,
      source: `${WIKI}Spirit_tree`,
    });
  });

  it('transports: the destinations the pages of R2 name, with what each needs', () => {
    // The Enchanted lyre: "to be used as a teleport to Rellekka", Waterbirth Island at the hard
    // Fremennik Diary, "the ability to teleport to Jatizso and Neitiznot after completion of the
    // elite Fremennik Diary".
    expect(rowOf('item:enchanted lyre').destinations.map((destination) => [destination.name, destination.req, destination.validated])).toEqual([
      ['Rellekka', null, true],
      ['Waterbirth Island', diary('Fremennik', 'hard'), true],
      ['Jatizso', diary('Fremennik', 'elite'), true],
      ['Neitiznot', diary('Fremennik', 'elite'), true],
    ]);
    // The quetzal's four sites the ways name are "Built" by default (Quetzal Transport System).
    for (const name of ['the Teomat', 'Tal Teklan', 'the Hunter Guild', 'Quetzacalli Gorge']) {
      expect(destinationOf('system:quetzal transport system', name), name).toMatchObject({ req: null, validated: true });
    }
    // The minigame teleport, by its page's table: "Fishing Trawler | 15 Fishing", "Pest Control |
    // 40+ combat level", "Guardians of the Rift | Temple of the Eye completion".
    expect(destinationOf('minigame:minigame teleport', 'the Fishing Trawler').req).toEqual(skill('fishing', 15));
    expect(destinationOf('minigame:minigame teleport', 'Pest Control').req).toEqual({ t: 'combat', level: 40 });
    expect(destinationOf('minigame:minigame teleport', 'the Guardians of the Rift').req).toEqual(quest('Temple of the Eye'));
    // Lithkren on the digsite pendant: Dragon Slayer II and the pendant used on the machinery once.
    expect(destinationOf('item:digsite pendant', 'Lithkren').req).toMatchObject({ t: 'all', of: [quest('Dragon Slayer II'), { t: 'unlock', id: 'travel:digsite-pendant:lithkren' }] });
    // A teleport of the memoirs needs its torn page; the Book of the Dead's page is not saved.
    expect(destinationOf("item:kharedst's memoirs", 'Lunch by the Lancalliums')).toMatchObject({ req: { t: 'unlock', id: 'travel:kharedsts-memoirs:lunch-by-the-lancalliums' }, validated: true });
    expect(destinationOf('item:book of the dead', 'Lunch by the Lancalliums').validated).toBe(false);
  });

  it("transports: the diary rewards' tiers are those the page Transportation gives", () => {
    // "Explorer's ring 2/3/4 | Three teleports per day to cabbage patch near Falador farm …"
    expect(rowOf("item:explorer's ring")).toMatchObject({ req: { entries: [{ item: "Explorer's ring 2" }, { item: "Explorer's ring 3" }, { item: "Explorer's ring 4" }] }, validated: true });
    // "Fremennik sea boots 1, 2, and 3 provide one, three and five daily teleports to Rellekka …"
    expect(rowOf('item:fremennik sea boots')).toMatchObject({ req: { entries: [1, 2, 3, 4].map((n) => ({ item: `Fremennik sea boots ${n}` })) }, validated: true });
    // "Ardougne cloak 1/2/3/4 | Unlimited teleports to the monastery …; Ardougne cloaks 2, 3 and 4
    // can teleport you to the farm north of Ardougne": the farm asks for the second tier or better.
    expect(destinationOf('item:ardougne cloak', 'Ardougne Monastery').req).toBeNull();
    expect(destinationOf('item:ardougne cloak', 'the Ardougne Farm').req).toEqual({ t: 'item', entries: [2, 3, 4].map((n) => ({ item: `Ardougne cloak ${n}` })), names: [2, 3, 4].map((n) => `Ardougne cloak ${n}`) });
    expect(destinationOf('item:desert amulet', 'Nardah').req).toBeNull();
    // The two Ancient tablets no saved page ties to Desert Treasure I stay not validated, and so
    // does the scroll of redirection (D7).
    expect(['item:carrallanger teleport (tablet)', 'item:lassar teleport (tablet)', 'item:scroll of redirection'].map((id) => rowOf(id).validated)).toEqual([false, false, false]);
    // Three connectors no saved page says need nothing (review of 2026-10-15 after Q1, finding 8: a
    // row that needs nothing is validated on a quote too, and the charter ship's page lists
    // destinations with requirements of their own) are not validated either.
    expect(transports.methods.filter((method) => !method.validated).map((method) => method.id)).toEqual([
      'item:carrallanger teleport (tablet)', 'item:lassar teleport (tablet)', 'item:scroll of redirection',
      'system:charter ship', 'system:swamp boaty', 'other:wilderness lever',
    ]);
  });

  it('transports: the house tablet is a link of the house row', () => {
    const house = rowOf('poh:house');
    expect(house.links).toEqual(expect.arrayContaining(['Teleport to House', 'Teleport to house', 'Teleport to house (tablet)', 'Construct. cape']));
    expect(house.req).toMatchObject({ t: 'unlock', id: 'travel:poh:house' });
    // A scroll of redirection ships not validated: what a redirected tablet needs is that tablet's.
    expect(rowOf('item:scroll of redirection')).toMatchObject({ links: ['Scroll of redirection', 'Teleport to house (redirected)'], validated: false });
  });

  it('transports: only the portal and house rows are kept per place', () => {
    expect(transports.methods.filter((method) => method.perPlace).map((method) => method.id)).toEqual(['poh:portal', 'poh:house']);
    // The rest of the house is kept once per account.
    expect(rowOf('poh:jewellery box').req).toMatchObject({ t: 'unlock', id: 'travel:poh:jewellery-box' });
    expect(rowOf('other:mountain guide')).toMatchObject({
      kind: 'other',
      req: { t: 'unlock', id: 'travel:mountain-guide', text: 'Talked to the Mountain Guide at the summit of Mount Quidamortem' },
      validated: true,
    });
  });

  it('transports: a row that asks for nothing is a connector', () => {
    const nothing = { t: 'all', of: [] };
    const connectors = transports.methods.filter((method) => JSON.stringify(method.req) === JSON.stringify(nothing)).map((method) => method.id);
    expect(connectors).toEqual(expect.arrayContaining(['system:lovakengj minecart network', 'system:charter ship', 'system:swamp boaty', 'other:wilderness obelisk']));
    // "Lovakengj Minecart Network | None" (Unlockable content, Transportation).
    expect(rowOf('system:lovakengj minecart network').evidence).toEqual([{ page: 'Unlockable content', quote: 'Lovakengj Minecart Network||||None' }]);
  });
});

describe('validateTransports', () => {
  it('refuses a table of the wrong shape', () => {
    expect(validateTransports(null, { questNames: [] })).toEqual(['the table is not an object']);
    expect(check({ generatedAt: 'today', fairyCodesFrom: 'Fairy rings', fairyCodes: null, methods: null })).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'fairyCodesFrom must be null or { page, revid }',
      'fairyCodes must be a list',
      'methods must be a list',
    ]);
    expect(check(withRow(plainRow()))).toEqual([]);
  });

  it('notWays: each names a page, the words its bullet begins with and why it is no way', () => {
    const table = withRow(plainRow());
    expect(check({ ...table, notWays: [{ page: 'Zulrah/Strategies', starts: 'The Pool of Refreshment', why: 'A note on restoring.' }] })).toEqual([]);
    expect(check({ ...table, notWays: 'Zulrah' })).toEqual(['notWays must be a list']);
    expect(check({ ...table, notWays: [{ page: 'Zulrah/Strategies', starts: ' ', why: 'x' }, { page: 'Zulrah/Strategies', starts: 'The Pool' }] })).toEqual([
      'notWays 1: must be { page, starts, why }, each words',
      'notWays 2: must be { page, starts, why }, each words',
    ]);
    // The shipped table names Zulrah's two bullets about restoring between kills.
    expect(transports.notWays.map((entry) => [entry.page, entry.starts])).toEqual([
      ['Zulrah/Strategies', 'An Ornate rejuvenation pool in a Player-owned house'],
      ['Zulrah/Strategies', 'The Pool of Refreshment in the Ferox Enclave'],
    ]);
  });

  it('names a row by its id, and refuses an id, a kind, a name, links or a source that are none', () => {
    expect(check(withRow(plainRow({ id: 'Item:Test ring' })))).toEqual(['Item:Test ring: the id is the kind, a colon and lower-case words']);
    expect(check(withRow(plainRow({ kind: 'boat', id: 'boat:test ring' })))).toEqual(['boat:test ring: "boat" is no kind of method']);
    expect(check(withRow(plainRow({ name: ' ' })))).toEqual(['item:test ring: the name is not words']);
    expect(check(withRow(plainRow({ links: [] })))).toEqual(['item:test ring: links must be a list of link targets']);
    expect(check(withRow(plainRow({ source: 'https://example.com/Test_ring' })))).toEqual(['item:test ring: the source is not a page of oldschool.runescape.wiki']);
    expect(check(withRow(plainRow({ validated: 'yes' })))).toEqual(['item:test ring: validated must be true or false']);
  });

  it('refuses two rows with one id, and two rows that share a link, with the first letter in any case', () => {
    expect(check(withRow(plainRow({ id: 'item:games necklace' })))).toEqual(['item:games necklace: the id stands twice']);
    expect(check(withRow(plainRow({ links: ['games_necklace'] })))).toEqual(['item:test ring: the link "games_necklace" is a link of item:games necklace as well']);
  });

  it('a spell names its book, and no other kind does', () => {
    expect(check(withRow(plainRow({ spellbook: 'Ancient' })))).toEqual(['item:test ring: only a spell has a spellbook']);
    expect(check(withRow(plainRow({ id: 'spell:test teleport', kind: 'spell', spellbook: 'Ancient' })))).toEqual([]);
    expect(check(withRow(plainRow({ id: 'spell:test teleport', kind: 'spell', spellbook: null })))).toEqual(['spell:test teleport: a spell names its spellbook: Standard, Ancient, Lunar or Arceuus']);
  });

  it('every requirement is well formed, and every quest asked for is in the quest list', () => {
    const asking = (req) => check(withRow(plainRow({ req })));
    expect(asking({ t: 'item', entries: [], names: ['Test ring'] })).toEqual(['item:test ring: an item requirement lists entries ({ item, except? }) and the names of the items']);
    expect(asking({ t: 'quest', quest: 'Test Quest', state: 'completed' })).toEqual(['item:test ring: the quest "Test Quest" is not in the quest list']);
    expect(asking({ t: 'quest', quest: 'Desert Treasure I', state: 'done' })).toEqual(['item:test ring: a quest requirement names its quest, started, partial or completed']);
    expect(asking({ t: 'all', of: [{ t: 'skill', skill: 'magic', level: 120 }] })).toEqual(['item:test ring: a skill requirement names a skill and a level of 1 to 99']);
    // Nothing at all is a connector's; an empty list inside a requirement is no requirement.
    expect(asking({ t: 'all', of: [] })).toEqual([]);
    expect(asking({ t: 'all', of: [{ t: 'any', of: [] }] })).toEqual(['item:test ring: the requirement any needs a list of requirements']);
    expect(check(withRow(plainRow({ uncharged: [{ item: '' }] })))).toEqual(['item:test ring: uncharged must be null or a list of entries ({ item, except? })']);
  });

  it('an unlock is a travel id without a place, with its words and the words of its evidence', () => {
    const asking = (req) => check(withRow(plainRow({ req })));
    const unlock = (id) => ({ t: 'unlock', id, text: 'Test unlock', quoted: 'test unlock' });
    expect(asking(unlock('travel:test-ring:test-place'))).toEqual([]);
    expect(asking(unlock('manual:test'))).toEqual(['item:test ring: the unlock "manual:test" is no id of Getting there (travel:, lower-case words, no @)']);
    expect(asking(unlock('travel:poh:portal@barrows'))).toEqual(['item:test ring: the unlock "travel:poh:portal@barrows" is no id of Getting there (travel:, lower-case words, no @)']);
    expect(asking(unlock(`travel:${'a'.repeat(200)}`))).toEqual([`item:test ring: the unlock "travel:${'a'.repeat(200)}" is no id of Getting there (travel:, lower-case words, no @)`]);
    expect(asking({ t: 'unlock', id: 'travel:test', text: 'Test unlock' })).toEqual(['item:test ring: an unlock requirement has an id, its words and the words of its evidence (quoted)']);
  });

  it('perPlace only on the portal and house rows, destinations only on a kind other than spell and poh, sharedBase only with destinations', () => {
    expect(check(withRow(plainRow({ perPlace: true })))).toEqual(['item:test ring: only poh:portal and poh:house are kept per place']);
    const destination = { name: 'Test Place', words: ['test place'], req: null, validated: true, evidence: [], source: `${WIKI}Test_place` };
    expect(check(withRow(plainRow({ destinations: [destination] })))).toEqual([]);
    expect(check(withRow(plainRow({ id: 'spell:test teleport', kind: 'spell', spellbook: 'Ancient', destinations: [destination] }))))
      .toEqual(['spell:test teleport: a spell has no destinations']);
    expect(check(withRow(plainRow({ sharedBase: true })))).toEqual(['item:test ring: sharedBase is true only for a row with destinations']);
    expect(check(withRow(plainRow({ destinations: [{ ...destination, words: ['Test Place'] }] })))).toEqual(['item:test ring, destination Test Place: words must be a list of lower-case words']);
    expect(check(withRow(plainRow({ destinations: [{ ...destination, validated: null }] })))).toEqual(['item:test ring, destination Test Place: validated must be true or false']);
  });

  it("a spell's book and Magic level are named by its row of the infobox_spell bucket (D27), and only by a row that gives both", () => {
    // An invented spell of the standard book at level 25 with a quest of its own, and a page that
    // quotes the quest; the level stands on no page, only in the bucket row (R1).
    const pages = new Map([['Test page', 'The Test Teleport is unlocked by the Cook\'s Assistant quest.']]);
    const spell = (more = {}) => plainRow({
      id: 'spell:test teleport',
      kind: 'spell',
      name: 'Test Teleport',
      links: ['Test Teleport'],
      spellbook: 'Standard',
      req: { t: 'all', of: [skill('magic', 25), quest("Cook's Assistant")] },
      evidence: [{ page: 'Test page', quote: "unlocked by the Cook's Assistant quest" }],
      ...more,
    });
    const only = (row, spells) => validateTransports({ ...structuredClone(transports), fairyCodes: [], methods: [row] }, { questNames: questNames(), pages, spells });
    const bucket = (spellbook, level) => new Map([['test teleport', { spellbook, level }]]);
    expect(only(spell(), bucket('Standard', 25))).toEqual([]);
    // Without the bucket, or with a row of another level or book, no quote names the level.
    expect(only(spell(), null)).toEqual(['spell:test teleport: no quote names 25 magic']);
    expect(only(spell(), bucket('Standard', 30))).toEqual(['spell:test teleport: no quote names 25 magic']);
    expect(only(spell(), bucket('Lunar', 25))).toEqual(['spell:test teleport: no quote names 25 magic']);
    // The quest still needs its quote.
    expect(only(spell({ evidence: [] }), bucket('Standard', 25))).toEqual(["spell:test teleport: no quote names Cook's Assistant", 'spell:test teleport: validated: true needs a quote of a saved page, also where it needs nothing']);
    // Backed in full and saying false, it must say true.
    expect(only(spell({ validated: false }), bucket('Standard', 25))).toEqual(['spell:test teleport: every quote holds and names every leaf, so the row must say validated: true']);
    // The bucket names the standard book "normal"; the table "Standard".
    expect([bucketSpellbook('normal'), bucketSpellbook('Ancient'), bucketSpellbook('lunar'), bucketSpellbook('arceuus'), bucketSpellbook('all'), bucketSpellbook(undefined)])
      .toEqual(['Standard', 'Ancient', 'Lunar', 'Arceuus', null, null]);
  });

  it('validated: true needs a quote also where an owner needs nothing, or only what the bucket backs (review finding 8)', () => {
    // Invented rows over a page written here: a boat that needs nothing, a place of it that needs
    // nothing more, a spell whose one leaf its bucket row backs, and an item row (D27: its
    // requirement is the item, so it needs no quote).
    const pages = new Map([['Test page', 'The Test boat needs no quest. |Test Place|||| | The Test Teleport is in the standard spellbook and needs no quest.']]);
    const only = (row, spells = null) => validateTransports({ ...structuredClone(transports), fairyCodes: [], methods: [row] }, { questNames: questNames(), pages, spells });
    const NEEDS = 'validated: true needs a quote of a saved page, also where it needs nothing';
    const boat = (more = {}) => plainRow({ id: 'system:test boat', kind: 'system', name: 'Test boat', links: ['Test boat'], req: { t: 'all', of: [] }, ...more });
    expect(only(boat())).toEqual([`system:test boat: ${NEEDS}`]);
    expect(only(boat({ evidence: [{ page: 'Test page', quote: 'The Test boat needs no quest.' }] }))).toEqual([]);
    // A destination of nothing, without a quote; and with one.
    const place = { name: 'Test Place', words: ['test place'], req: null, validated: true, evidence: [], source: `${WIKI}Test_page` };
    const withPlace = (destination) => boat({ evidence: [{ page: 'Test page', quote: 'The Test boat needs no quest.' }], destinations: [destination] });
    expect(only(withPlace(place))).toEqual([`system:test boat, destination Test Place: ${NEEDS}`]);
    expect(only(withPlace({ ...place, evidence: [{ page: 'Test page', quote: '|Test Place|||| |' }] }))).toEqual([]);
    // A spell whose Magic level its bucket row backs still needs a quote that it needs no quest.
    const spell = (more = {}) => plainRow({ id: 'spell:test teleport', kind: 'spell', name: 'Test Teleport', links: ['Test Teleport'], spellbook: 'Standard', req: { t: 'all', of: [skill('magic', 25)] }, ...more });
    const bucket = new Map([['test teleport', { spellbook: 'Standard', level: 25 }]]);
    expect(only(spell(), bucket)).toEqual([`spell:test teleport: ${NEEDS}`]);
    expect(only(spell({ evidence: [{ page: 'Test page', quote: 'The Test Teleport is in the standard spellbook and needs no quest.' }] }), bucket)).toEqual([]);
    // An item row needs none; a row that says false is not asked for one.
    expect(only(plainRow({ req: { t: 'item', entries: [{ item: 'Ring of shadows' }], names: ['Ring of shadows'] } }))).toEqual([]);
    expect(only(boat({ validated: false }))).toEqual([]);
  });

  it('a combat level is named by the word "combat" and its level (D27)', () => {
    // An invented destination of a minigame teleport that asks for a combat level, as the page
    // Minigame Teleport writes it for Pest Control ("40+ combat level").
    const pages = new Map([['Test page', 'The Test teleport can be cast from anywhere. |Test Minigame||||40+ combat level |']]);
    const row = (quote) => plainRow({
      id: 'minigame:test teleport',
      kind: 'minigame',
      name: 'Test teleport',
      links: ['Test teleport'],
      req: { t: 'all', of: [] },
      evidence: [{ page: 'Test page', quote: 'The Test teleport can be cast from anywhere.' }],
      destinations: [{ name: 'the Test Minigame', words: ['test minigame'], req: { t: 'combat', level: 40 }, validated: true, evidence: [{ page: 'Test page', quote }], source: `${WIKI}Test_page` }],
    });
    const only = (method) => validateTransports({ ...structuredClone(transports), fairyCodes: [], methods: [method] }, { questNames: questNames(), pages });
    expect(only(row('Test Minigame||||40+ combat level'))).toEqual([]);
    expect(only(row('Test Minigame||||40+'))).toEqual(['minigame:test teleport, destination the Test Minigame: no quote names combat level 40']);
  });

  it('a fairy code is three capitals with its own requirement, validation and evidence', () => {
    const code = { code: 'BKR', req: null, validated: false, evidence: [], source: `${WIKI}Fairy_rings` };
    const withCodes = (codes) => doctored((table) => {
      table.fairyCodes = codes;
    });
    expect(check(withCodes([code]))).toEqual([]);
    expect(check(withCodes([{ ...code, code: 'bkr' }]))).toEqual(['fairy code bkr: the code is three capitals']);
    expect(check(withCodes([code, code]))).toEqual(['fairy code BKR: the code stands twice']);
    expect(check(withCodes([{ ...code, req: { t: 'skill', skill: 'agility', level: 50 } }]))).toEqual([]);
  });
});
