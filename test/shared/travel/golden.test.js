// The golden table of Getting there (plan D28): ways of the saved wiki pages and the status each
// must have for three invented accounts, worked out by hand from the wiki's words and not from
// the code. The route code's own checks re-evaluate what it names, so only statuses fixed by hand
// can see a method it dropped or a chain it read as a choice.
//
// The table, with how each line was worked out, is GOLDEN_WAYS of scripts/dry-run-travel.mjs:
// the dry run holds it against the saved pages through the engines (plan task 8), and this test
// on the fixture pages through the route code alone. One table, so the two cannot drift apart.
//
// Account A ("Test Main"): quests synced, Fairytale II - Cure a Queen, Desert Treasure I, Sins of
// the Father, Regicide and Monkey Madness I not started; no tier of any diary; bank, inventory and worn items known, with no
// item of the table in them. Account B ("Iron Tester"): those quests finished, 70 in every skill,
// the Wilderness Diary done to hard, and found in the bank a Dramen staff, the Ring of shadows,
// Drakan's medallion, Xeric's talisman and Rada's blessing 2, with no mark. "B marked": B with
// every mark its ways offer.
import { describe, expect, it } from 'vitest';
import { GOLDEN_MARKS, GOLDEN_QUESTS, GOLDEN_WAYS } from '../../../scripts/dry-run-travel.mjs';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { SKILL_KEYS, xpForLevel } from '../../../src/shared/skills.js';
import { evaluateRoute, resolveRoute } from '../../../src/shared/travel/route.js';
import { parseWays, transportSection } from '../../../src/shared/travel/sections.js';
import { accountWith, questNames } from '../setup/data.js';
import { TRAVEL_IDS, transportTable, travelText, travelTransports } from './data.js';

const QUESTS = GOLDEN_QUESTS;
const TIERS = ['easy', 'medium', 'hard', 'elite'];
const AREAS = ['Ardougne', 'Desert', 'Falador', 'Fremennik', 'Kandarin', 'Karamja', 'Kourend & Kebos', 'Lumbridge & Draynor', 'Morytania', 'Varrock', 'Western Provinces', 'Wilderness'];
const diaries = (wilderness) => Object.fromEntries(AREAS.map((area) => [area, Object.fromEntries(TIERS.map((tier, i) => [tier, area === 'Wilderness' && i <= TIERS.indexOf(wilderness)]))]));
const skills = (level) => Object.fromEntries(SKILL_KEYS.map((key) => [key, { level, xp: xpForLevel(level), rank: null }]));

// 385: Shark, 995: Coins, 2552: Ring of dueling(8). 28327: Ring of shadows; 22943: Rada's blessing 2.
const A = accountWith({
  quests: Object.fromEntries(QUESTS.map((quest) => [quest, 'NOT_STARTED'])),
  skills: skills(70),
  diaries: diaries('none'),
  bank: [{ id: 385, qty: 100 }, { id: 995, qty: 1000000 }, { id: TRAVEL_IDS.gamesNecklace8, qty: 1 }, { id: 2552, qty: 1 }],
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
const B_MARKED = bOf({ unlocks: Object.fromEntries(GOLDEN_MARKS.map((id) => [id, true])) });
const ACCOUNTS = { A, B, 'B marked': B_MARKED };

// The table (way: the index of the way on its page; byHand: the statuses for A, B and B marked;
// waitsFor and withDefault: the rows a line assumes validated, and the line worked out again with
// their steps not checked, which Q1's default left so). How each line was worked out stands beside
// the table.
const GOLDEN = GOLDEN_WAYS;

const routeOf = (page, tindex) => {
  const section = transportSection(travelText(page));
  return resolveRoute(parseWays(section.body, { quests: questNames() }), tindex, { page, section: section.heading, checkedAt: null });
};
const ctxOf = (subject) => ({ account: subject, counts: ownedCounts(subject), complete: poolComplete(subject), kcOf: () => null, onTaskFor: () => 'unknown' });
const viewOf = (page, subject, tindex) => evaluateRoute(routeOf(page, tindex), ctxOf(subject), { placeKey: 'golden' });
const waysOf = (view) => [view.suggested, ...view.others, ...view.locked].filter(Boolean);
// 'none': the view shows no way of that index.
const statusOf = (view, way) => waysOf(view).find((each) => each.index === way)?.status ?? 'none';

// A row waits when the shipped table leaves it (or, for the fairy ring, its codes) unchecked; since
// the pages of Q1 were saved (2026-10-15) none does.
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
    // The shipped table validates every row the lines wait for: each line is held to its by-hand
    // statuses (the two Barrows lines expected withDefault, not checked for all three, before).
    expect(GOLDEN.flatMap((line) => line.waitsFor ?? []).filter(waits)).toEqual([]);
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
