// The golden table of Getting there (plan D28): ways of the saved wiki pages and the status each
// must have for three invented accounts, worked out by hand from the wiki's words and not from
// the code. The route code's own checks re-evaluate what it names, so only statuses fixed by hand
// can see a method it dropped or a chain it read as a choice.
//
// Account A ("Test Main"): quests synced, Fairytale II - Cure a Queen, Desert Treasure I and Sins
// of the Father not started; no tier of any diary; bank, inventory and worn items known, with no
// item of the table in them. Account B ("Iron Tester"): those quests finished, 70 in every skill,
// the Wilderness Diary done to hard, and found in the bank a Dramen staff, the Ring of shadows,
// Drakan's medallion, Xeric's talisman and Rada's blessing 2, with no mark. "B marked": B with
// every mark its ways offer.
import { describe, expect, it } from 'vitest';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { SKILL_KEYS, xpForLevel } from '../../../src/shared/skills.js';
import { evaluateRoute, resolveRoute } from '../../../src/shared/travel/route.js';
import { parseWays, transportSection } from '../../../src/shared/travel/sections.js';
import { accountWith, questNames } from '../setup/data.js';
import { TRAVEL_IDS, transportTable, travelText, travelTransports } from './data.js';

const QUESTS = ['Fairytale II - Cure a Queen', 'Desert Treasure I', 'Sins of the Father'];
const TIERS = ['easy', 'medium', 'hard', 'elite'];
const AREAS = ['Ardougne', 'Desert', 'Falador', 'Fremennik', 'Kandarin', 'Karamja', 'Kourend & Kebos', 'Lumbridge & Draynor', 'Morytania', 'Varrock', 'Western Provinces', 'Wilderness'];
const diaries = (wilderness) => Object.fromEntries(AREAS.map((area) => [area, Object.fromEntries(TIERS.map((tier, i) => [tier, area === 'Wilderness' && i <= TIERS.indexOf(wilderness)]))]));
const skills = (level) => Object.fromEntries(SKILL_KEYS.map((key) => [key, { level, xp: xpForLevel(level), rank: null }]));

// 385: Shark, 995: Coins. 28327: Ring of shadows; 22943: Rada's blessing 2.
const A = accountWith({
  quests: Object.fromEntries(QUESTS.map((quest) => [quest, 'NOT_STARTED'])),
  skills: skills(70),
  diaries: diaries('none'),
  bank: [{ id: 385, qty: 100 }, { id: 995, qty: 1000000 }],
  inventory: [],
  equipment: [],
});
const bOf = (manual = {}) => ({
  ...accountWith({
    quests: Object.fromEntries(QUESTS.map((quest) => [quest, 'FINISHED'])),
    skills: skills(70),
    diaries: diaries('hard'),
    bank: [TRAVEL_IDS.dramenStaff, 28327, TRAVEL_IDS.drakansMedallion, TRAVEL_IDS.xericsTalisman, 22943].map((id) => ({ id, qty: 1 })),
    inventory: [],
    equipment: [],
    manual,
  }),
  id: 'rsn:iron tester',
  rsn: 'Iron Tester',
});
const B = bOf();
const B_MARKED = bOf({ unlocks: {
  'travel:ring-of-shadows:stranglewood': true,
  'travel:xerics-talisman:xerics-honour': true,
  'travel:mountain-guide': true,
  'travel:drakans-medallion:slepe': true,
} });
const ACCOUNTS = { A, B, 'B marked': B_MARKED };

// The table. way: the index of the way on its page (Vardorvis' first way is 0). byHand: the
// statuses for A, B and B marked, from the wiki's words. waitsFor: the rows the by-hand line
// assumes validated that the shipped table (Q1's default) does not validate; withDefault: the
// line worked out again with their steps not checked (D6). Every by-hand line follows:
// - Vardorvis 1, "Using the ring of shadows to teleport to the Stranglewood Temple entrance.
//   This requires having used the strangled tablet on it": A has no ring (unmet); B has the
//   ring, and the tablet is no sync's to say (not known); marked, met.
// - Vardorvis 3, "Xeric's talisman to teleport to Xeric's Honour, running east to the Mountain
//   Guide and travelling to the base of Mount Quidamortem": the talisman, its Honour teleport
//   and the guide; A has no talisman (unmet); B has it, but neither unlock is known; marked, met.
// - Vardorvis 4, "Rada's blessing to teleport to the Kourend Woodland. From there, … ride the
//   Lovakengj Minecart Network …. Run north-east to the Mountain Guide": a blessing, then the
//   minecart (needs nothing), then the guide; A has no blessing; B has Rada's blessing 2, the
//   guide not known; marked, met.
// - Sarachnis 3, "Spirit tree (player-grown) just south of the dungeon entrance": which tree,
//   and whether it was grown, the words do not say: not checked for anyone.
// - Chaos Elemental 1, "If you have completed the hard Wilderness Diary, you can redirect a
//   Wilderness Obelisk": the diary, then an obelisk (needs nothing); A has no tier; B has hard.
// - Barrows by BKR, "Using the fairy ring code BKR and running south-east until reaching the swamp
//   boaty, then using the travel option": the fairy ring, then the boaty (needs nothing); A has
//   not started Fairytale II; B has finished it and has a Dramen staff.
// - Barrows by Kharyrll, "Kharyrll Teleport (requires completion of Desert Treasure I) to
//   Canifis, … until reaching the swamp boaty, then use the travel option": the spell (Desert
//   Treasure I and 66 Magic), then the boaty; A has not started the quest; B has 70 Magic.
// - Phosani's Nightmare 1, "Teleporting directly to Slepe via Drakan's medallion after unlocking
//   this teleport via Slepey tablet": A has no medallion; B has it, the tablet not known; marked, met.
const GOLDEN = [
  { page: 'Vardorvis/Strategies', way: 0, name: 'Vardorvis 1: the ring of shadows to the Stranglewood', byHand: ['unmet', 'unknown', 'met'] },
  { page: 'Vardorvis/Strategies', way: 2, name: "Vardorvis 3: Xeric's talisman to Xeric's Honour, then the Mountain Guide", byHand: ['unmet', 'unknown', 'met'] },
  { page: 'Vardorvis/Strategies', way: 3, name: "Vardorvis 4: Rada's blessing, then the minecart, then the Mountain Guide", byHand: ['unmet', 'unknown', 'met'] },
  { page: 'Sarachnis/Strategies', way: 2, name: 'Sarachnis 3: a player-grown spirit tree', byHand: ['notChecked', 'notChecked', 'notChecked'] },
  { page: 'Chaos Elemental/Strategies', way: 0, name: 'Chaos Elemental 1: the hard Wilderness Diary, then an obelisk', byHand: ['unmet', 'met', 'met'] },
  {
    page: 'Barrows/Strategies',
    way: 4,
    name: 'Barrows: code BKR, then the swamp boaty',
    byHand: ['unmet', 'met', 'met'],
    // The fairy ring and its codes wait for the page Fairy rings: the ring's step is not
    // checked, the boaty asks nothing, so the way is not checked for all three.
    waitsFor: ['system:fairy ring'],
    withDefault: ['notChecked', 'notChecked', 'notChecked'],
  },
  {
    page: 'Barrows/Strategies',
    way: 5,
    name: 'Barrows: Kharyrll Teleport, then the swamp boaty',
    byHand: ['unmet', 'met', 'met'],
    // Every spell waits for its bucket row: the spell's step is not checked, so is the way.
    waitsFor: ['spell:kharyrll teleport'],
    withDefault: ['notChecked', 'notChecked', 'notChecked'],
  },
  { page: "Phosani's Nightmare/Strategies", way: 0, name: "Phosani's Nightmare 1: Drakan's medallion to Slepe", byHand: ['unmet', 'unknown', 'met'] },
];

const routeOf = (page, tindex) => {
  const section = transportSection(travelText(page));
  return resolveRoute(parseWays(section.body, { quests: questNames() }), tindex, { page, section: section.heading, checkedAt: null });
};
const ctxOf = (subject) => ({ account: subject, counts: ownedCounts(subject), complete: poolComplete(subject), kcOf: () => null, onTaskFor: () => 'unknown' });
const viewOf = (page, subject, tindex) => evaluateRoute(routeOf(page, tindex), ctxOf(subject), { placeKey: 'golden' });
const waysOf = (view) => [view.suggested, ...view.others, ...view.locked].filter(Boolean);
const statusOf = (view, way) => waysOf(view).find((each) => each.index === way)?.status;

// A row waits for Q1 when the shipped table leaves it (or, for the fairy ring, its codes) unchecked.
const shipped = transportTable();
const waits = (id) => {
  const row = shipped.methods.find((method) => method.id === id);
  if (!row) throw new Error(`transports.json has no row "${id}"`);
  return row.validated !== true || (id === 'system:fairy ring' && shipped.fairyCodesFrom === null);
};
// The shipped table with the rows the lines wait for validated, and the fairy codes read.
function withWaitingValidated() {
  const table = structuredClone(shipped);
  const ids = GOLDEN.flatMap((line) => line.waitsFor ?? []);
  for (const method of table.methods) if (ids.includes(method.id)) method.validated = true;
  return { ...table, fairyCodesFrom: table.fairyCodesFrom ?? { page: 'Fairy rings', revid: 1 } };
}

describe('golden: the ways of D28', () => {
  it('golden: the ways of D28 for two accounts', () => {
    const tindex = travelTransports();
    for (const line of GOLDEN) {
      const waiting = (line.waitsFor ?? []).filter(waits);
      const expected = waiting.length > 0 ? line.withDefault : line.byHand;
      Object.keys(ACCOUNTS).forEach((name, i) => {
        const label = `${line.name}, ${name}${waiting.length > 0 ? ` (not validated: ${waiting.join(', ')})` : ''}`;
        expect(statusOf(viewOf(line.page, ACCOUNTS[name], tindex), line.way), label).toBe(expected[i]);
      });
    }
  });

  it('golden: the lines by hand hold once the rows they wait for are validated', () => {
    const tindex = travelTransports(withWaitingValidated());
    for (const line of GOLDEN) {
      Object.keys(ACCOUNTS).forEach((name, i) => {
        expect(statusOf(viewOf(line.page, ACCOUNTS[name], tindex), line.way), `${line.name}, ${name}`).toBe(line.byHand[i]);
      });
    }
  });

  it('golden: no way of the table is ever suggested for A', () => {
    for (const tindex of [travelTransports(), travelTransports(withWaitingValidated())]) {
      for (const line of GOLDEN) expect(viewOf(line.page, A, tindex).suggested?.index, line.name).not.toBe(line.way);
    }
  });

  it('golden: the accounts are the invented ones the table names', () => {
    expect([A.rsn, B.rsn, B_MARKED.rsn]).toEqual(['Test Main', 'Iron Tester', 'Iron Tester']);
    // The marks are those the ways offer B, and B offers no other on these ways.
    const tindex = travelTransports();
    const offered = new Set(GOLDEN.flatMap((line) => waysOf(viewOf(line.page, B, tindex))
      .filter((way) => way.index === line.way)
      .flatMap((way) => way.steps.flatMap((step) => step.methods.flatMap((method) => method.unlocks.map((unlock) => unlock.id))))));
    expect([...offered].sort()).toEqual(Object.keys(B_MARKED.manual.unlocks).sort());
  });
});
