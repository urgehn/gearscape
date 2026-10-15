// The wiki's ways of getting somewhere with their methods and their steps, and held against an
// account (Getting there, plan 5.5 and 5.6, D2 to D6, D8 to D11). The ways are those of the
// fixture pages and, where no fixture way has the shape a test needs, a few lines written here.
// The table is the shipped one, validated against the pages of Q1 (2026-10-15); where a test needs
// a row that is not validated, or a table that has not read the fairy ring codes, it says so and
// doctors a copy.
import { describe, expect, it } from 'vitest';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { partialMarkId } from '../../../src/shared/requirements/evaluate.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { SKILL_KEYS, xpForLevel } from '../../../src/shared/skills.js';
import { evaluateRoute, isChoice, resolveRoute } from '../../../src/shared/travel/route.js';
import { parseWays, transportSection } from '../../../src/shared/travel/sections.js';
import { accountWith, bank, questNames } from '../setup/data.js';
import { TRAVEL_IDS, transportTable, travelIndex, travelText, travelTransports } from './data.js';

// --- Routes ---------------------------------------------------------------------------------

const sourceOf = (title, section) => ({ page: title, section: section.heading, checkedAt: null });
// The route of a fixture page, or of wikitext written here, over the table given (the shipped one).
function routeOf(title, table) {
  const section = transportSection(travelText(title));
  return resolveRoute(parseWays(section.body, { quests: questNames() }), travelTransports(table), sourceOf(title, section));
}
function routeOfText(lines, table) {
  const section = transportSection(`==Transportation==\n${lines}\n`);
  return resolveRoute(parseWays(section.body, { quests: questNames() }), travelTransports(table), sourceOf('Test Dungeon', section));
}

// The shipped table with rows marked validated, each destination with them: the copy a test
// uses where the shipped row waits for a page of Q1. top: fields of the table replaced.
function validated(ids, top = {}) {
  const table = structuredClone(transportTable());
  for (const method of table.methods) {
    if (!ids.includes(method.id)) continue;
    method.validated = true;
    for (const destination of method.destinations ?? []) destination.validated = true;
  }
  return { ...table, ...top };
}
const FAIRY_PAGE = { page: 'Fairy rings', revid: 1 };
// The shipped table with rows marked not validated, each destination with them: the copy a test of
// D6 uses for a row the pages of Q1 have validated since. top: fields of the table replaced.
function unvalidated(ids, top = {}) {
  const table = structuredClone(transportTable());
  for (const method of table.methods) {
    if (!ids.includes(method.id)) continue;
    method.validated = false;
    for (const destination of method.destinations ?? []) destination.validated = false;
  }
  return { ...table, ...top };
}
// A table that has not read the page of the fairy ring codes (D10).
const CODES_UNREAD = { fairyCodesFrom: null, fairyCodes: [] };

// The methods of each step of a way: ids, with the destination or code a method carries.
const stepsOf = (way) => way.steps.map((step) => step.methods.map((method) => [method.id, method.dest ?? method.code].filter(Boolean).join(' → ')));

// --- Accounts -------------------------------------------------------------------------------

const skillsAt = (level, overrides = {}) => Object.fromEntries(SKILL_KEYS.map((key) => [key, { level: overrides[key] ?? level, xp: xpForLevel(overrides[key] ?? level), rank: null }]));
const DIARY_AREAS = ['Ardougne', 'Desert', 'Falador', 'Fremennik', 'Kandarin', 'Karamja', 'Kourend & Kebos', 'Lumbridge & Draynor', 'Morytania', 'Varrock', 'Western Provinces', 'Wilderness'];
// Every diary at no tier, but the tiers given ({ Wilderness: 'hard' } is easy to hard done).
const diariesAt = (done = {}) => Object.fromEntries(DIARY_AREAS.map((area) => {
  const upTo = ['easy', 'medium', 'hard', 'elite'].indexOf(done[area] ?? 'none');
  return [area, Object.fromEntries(['easy', 'medium', 'hard', 'elite'].map((tier, i) => [tier, i <= upTo]))];
}));
const items = (...ids) => ids.map((id) => ({ id, qty: 1 }));

// An invented account. quests: name → state; bank: [{ id, qty }] or null (not known). The
// inventory and the worn items are known and empty unless `complete` is false.
function account({ quests = {}, skills = skillsAt(70), diaries = diariesAt(), bank: held = [], manual = {}, complete = true } = {}) {
  return accountWith({
    quests,
    skills,
    diaries,
    bank: held,
    inventory: complete ? [] : null,
    equipment: complete ? [] : null,
    manual,
  });
}
const ctxOf = (subject) => ({ account: subject, counts: ownedCounts(subject), complete: poolComplete(subject), kcOf: () => null, onTaskFor: () => 'unknown' });
const viewOf = (route, subject, placeKey = 'test-dungeon') => evaluateRoute(route, ctxOf(subject), { placeKey });
const marks = (...ids) => ({ unlocks: Object.fromEntries(ids.map((id) => [id, true])) });

// Every way of a view, in the wiki's order, with its status.
const allWays = (view) => [view.suggested, ...view.others, ...view.locked].filter(Boolean).sort((a, b) => a.index - b.index);
const wayAt = (view, index) => allWays(view).find((way) => way.index === index);
const statusOf = (view, index) => wayAt(view, index).status;
const sentence = (line) => reasonSentence(line);
const linesOf = (way) => way.steps.flatMap((step) => step.methods.flatMap((method) => method.lines.map(sentence)));

describe('resolveRoute', () => {
  it("route: Cerberus' opening paragraph is the intro, and the Corporeal Beast's one paragraph is its one way", () => {
    const cerberus = routeOf('Cerberus/Strategies');
    // Of the four paragraphs only the last names a method (key master teleports); the three
    // before it, the first of them "Cerberus' Lair can be found in Taverley Dungeon", are the intro.
    expect(cerberus.intro).toMatch(/^Cerberus' Lair can be found in Taverley Dungeon, at the hellhounds' area\./);
    expect(cerberus.ways.map((way) => way.text)).toEqual([expect.stringMatching(/^Alternatively, key master teleports can be used/)]);
    expect(stepsOf(cerberus.ways[0])).toEqual([['item:key master teleport']]);

    const corp = routeOf('Corporeal Beast/Strategies');
    expect(corp.intro).toBeNull();
    expect(corp.ways).toHaveLength(1);
    expect(corp.ways[0]).toMatchObject({ index: 0, heading: null, condition: null });
    expect(corp.ways[0].text).toMatch(/^The Corporeal Beast can be found in a cave/);
    expect(stepsOf(corp.ways[0])).toEqual([['item:games necklace']]);
    expect(corp.source).toEqual({ page: 'Corporeal Beast/Strategies', section: 'Transportation', checkedAt: null });
  });

  it('route: a lead paragraph that names a method comes before the bullets', () => {
    // Royal Titans: the paragraph above the bullets names the giantsoul amulet; it is way 0, and
    // the four bullets are ways 1 to 4.
    const titans = routeOf('Royal Titans/Strategies');
    expect(titans.intro).toBeNull();
    expect(titans.ways.map((way) => way.index)).toEqual([0, 1, 2, 3, 4]);
    expect(titans.ways[0].text).toMatch(/^Players can use the tunnel shortcut/);
    expect(titans.ways[1].text).toMatch(/^The Giantsoul amulet will teleport/);
    // Demonic gorillas: three paragraphs that name no method are the intro, before three bullets.
    const gorillas = routeOf('Demonic gorilla/Strategies');
    expect(gorillas.intro).toMatch(/^The entrance to the Crash Site Cavern .* There are a few ways to get to the Grand Tree\.$/);
    expect(gorillas.ways.map((way) => stepsOf(way))).toEqual([
      [['item:royal seed pod']],
      [['system:spirit tree → the Tree Gnome Stronghold']],
      [['system:gnome glider → Ta Quir Priw']],
    ]);
  });

  it('route: a bullet the table names as no way of its page is a note, and so is words that open a list', () => {
    // Zulrah: the two bullets about restoring between kills, after the paragraph about healing, are
    // no ways there: "The Pool of Refreshment in the Ferox Enclave can be quickly accessed with a
    // Ring of dueling" must never be the way to Zul-Andra (review of 2026-10-15, finding 2).
    const zulrah = routeOf('Zulrah/Strategies');
    expect(zulrah.ways.map((way) => way.text.slice(0, 20))).toEqual(['A Zul-andra teleport', 'The fairy ring (code', 'A Charter ship to Ty']);
    expect(zulrah.notes.map((note) => note.slice(0, 40))).toEqual([
      'An Ornate rejuvenation pool in a Player-',
      'The Pool of Refreshment in the Ferox Enc',
    ]);
    expect(transportTable().notWays.map((entry) => entry.page)).toEqual(['Zulrah/Strategies', 'Zulrah/Strategies']);
    // Only on the page named: the same words elsewhere are a way.
    const elsewhere = routeOfText('* The [[Pool of Refreshment]] in the [[Ferox Enclave]] can be quickly accessed with a [[Ring of dueling]].');
    expect(stepsOf(elsewhere.ways[0])).toEqual([['item:ring of dueling']]);
    // Words that open a list and name no method are no way (the Catacombs' "Alternate forms of
    // transport include:").
    const list = routeOfText('Take a [[Games necklace]] there.\n\nAlternate forms of transport include:\n\n* [[Ring of dueling]]\n* Walking:');
    expect(list.ways.map((way) => way.text)).toEqual(['Take a Games necklace there.', 'Ring of dueling']);
    expect(list.notes).toEqual(['Alternate forms of transport include:', 'Walking:']);
    expect(list.ways.map((way) => way.index)).toEqual([0, 1]);
  });

  it('route: the closing paragraphs of a section are its notes', () => {
    const vardorvis = routeOf('Vardorvis/Strategies');
    expect(vardorvis.notes).toHaveLength(2);
    expect(vardorvis.notes[0]).toMatch(/^During the quest, the player should have unlocked the shortcut/);
    expect(vardorvis.notes[1]).toMatch(/^Note: All routes will require player to traverse the Stranglewood/);
    // The words above the bullets name no method: they are the intro.
    expect(vardorvis.intro).toBe('The quickest methods of reaching the Stranglewood Ritual Site, where Vardorvis resides, are:');
    expect(vardorvis.ways).toHaveLength(4);
  });

  it('isChoice: "or", a slash and a bare list comma offer a choice; chaining words never do', () => {
    expect(isChoice('or')).toBe(true);
    expect(isChoice(', or using a')).toBe(true);
    expect(isChoice('/')).toBe(true);
    expect(isChoice(',')).toBe(true);
    expect(isChoice(', the')).toBe(true);
    expect(isChoice('and')).toBe(false);
    expect(isChoice(', use the')).toBe(false);
    expect(isChoice('to teleport to xeric\'s honour, running east to the')).toBe(false);
    expect(isChoice('or, from there,')).toBe(false);
    expect(isChoice('then or')).toBe(false);
    expect(isChoice('door')).toBe(false);
    expect(isChoice('')).toBe(false);
  });

  it('route: methods joined by or, a slash or a list comma are one step', () => {
    // Barrows' first way: "Casting Barrows Teleport …, which requires 83 Magic, or using a
    // Barrows teleport tablet"; its sub-bullet's portal chamber "or" portal nexus (one row) joins
    // that step as a choice.
    const barrows = routeOf('Barrows/Strategies');
    expect(stepsOf(barrows.ways[0])).toEqual([['spell:barrows teleport', 'item:barrows teleport (tablet)', 'poh:portal']]);
    // Sarachnis: "Kharedst's memoirs/Book of the Dead": one step of two items, each to the teleport the part names.
    const sarachnis = routeOf('Sarachnis/Strategies');
    expect(stepsOf(sarachnis.ways[1])).toEqual([["item:kharedst's memoirs → Lunch by the Lancalliums", 'item:book of the dead → Lunch by the Lancalliums']]);
    // A bare list comma: "A, B, or C".
    const list = routeOfText('* The [[Games necklace]], [[Ring of dueling]], or [[Ring of wealth]] can be used.');
    expect(stepsOf(list.ways[0])).toEqual([['item:games necklace', 'item:ring of dueling', 'item:ring of wealth']]);
  });

  it('route: a join with "then" or "from there" makes two steps even with an "or" in it', () => {
    const then = routeOfText('* Use a [[Games necklace]], then or a [[Ring of dueling]] to arrive.');
    expect(stepsOf(then.ways[0])).toEqual([['item:games necklace'], ['item:ring of dueling']]);
    const there = routeOfText('* Use a [[Games necklace]] or, from there, a [[Ring of dueling]].');
    expect(stepsOf(there.ways[0])).toEqual([['item:games necklace'], ['item:ring of dueling']]);
    // Any other words chain as well: "and" between Games necklace and Wilderness Obelisk (King Black Dragon).
    const kbd = routeOf('King Black Dragon/Strategies');
    expect(stepsOf(kbd.ways[3])[0]).toEqual(['item:games necklace']);
    expect(stepsOf(kbd.ways[3])[1]).toEqual(['other:wilderness obelisk']);
  });

  it('route: numbered steps are steps, and a sub-bullet adds a choice to the first step', () => {
    const route = routeOfText([
      '* Use a [[Games necklace]] to teleport to the Corporeal Beast.',
      '** A [[Ring of dueling]] also works.',
      '*# Then ride the [[Lovakengj Minecart Network]].',
      '*# Talk to the [[Mountain Guide]].',
    ].join('\n'));
    expect(stepsOf(route.ways[0])).toEqual([
      ['item:games necklace', 'item:ring of dueling'],
      ['system:lovakengj minecart network'],
      ['other:mountain guide'],
    ]);
    // A sub-bullet that is a chain itself is read as more steps after the way's (as built): it
    // asks for more, and never opens the way on a part of its chain.
    const chain = routeOfText('* Use a [[Games necklace]].\n** A [[Ring of dueling]], then the [[Mountain Guide]].');
    expect(stepsOf(chain.ways[0])).toEqual([['item:games necklace'], ['item:ring of dueling'], ['other:mountain guide']]);
    // A sub-bullet under a bullet that names no method is the way's first step.
    const first = routeOfText('* Run east from Canifis.\n** Or use a [[Games necklace]].');
    expect(stepsOf(first.ways[0])).toEqual([['item:games necklace']]);
  });

  it('route: alternatives in brackets, a list of commas before an "or", and "can also" are one choice', () => {
    // King Black Dragon: "Ghorrock Teleport (tablet) (portal)": the spell, its tablet or a portal.
    const kbd = routeOf('King Black Dragon/Strategies');
    expect(stepsOf(kbd.ways[2])[0]).toEqual(['spell:ghorrock teleport', 'item:ghorrock teleport (tablet)', 'poh:portal']);
    // "A (…), the B spell, …, or using a C": the words between the first two are no bare comma,
    // and the "or" at the end makes the list one choice; "then" still chains.
    const list = routeOfText('* The [[Games necklace]] (a charge), the [[Barrows Teleport]] spell, or using a [[Barrows teleport (tablet)|tablet]].');
    expect(stepsOf(list.ways[0])).toEqual([['item:games necklace', 'spell:barrows teleport', 'item:barrows teleport (tablet)']]);
    const chained = routeOfText('* The [[Games necklace]], then the [[Lovakengj Minecart Network]], or a [[Ring of dueling]].');
    expect(stepsOf(chained.ways[0])[0]).toEqual(['item:games necklace']);
    // Without an "or" after them, commas with more words chain, as before.
    expect(stepsOf(routeOfText('* A [[Games necklace]] (a charge), the [[Ring of dueling]].').ways[0])).toEqual([['item:games necklace'], ['item:ring of dueling']]);
    // Theatre of Blood: "… run south to Burgh de Rott (can also teleport there immediately with Morytania legs 3)".
    const tob = routeOfText("* Use the [[Minigame Teleport]] to go to [[Shades of Mort'ton (minigame)|Shades of Mort'ton]], run south to [[Burgh de Rott]] (can also teleport there immediately with [[Morytania legs 3]]) and use the boat.");
    expect(stepsOf(tob.ways[0])).toEqual([["minigame:minigame teleport → Shades of Mort'ton", 'item:morytania legs 3']]);
  });

  it('route: a list whose last two methods are joined by "or" is one choice however long its clauses (review finding 6)', () => {
    // The Catacombs of Kourend: "through [[Xeric's talisman]] with the "Xeric's Heart" function,
    // which teleports the player outside the statue of [[King Rada I]], the [[Kourend Castle
    // Teleport]] spell, which requires completion of [[Client of Kourend]], or using a [[Ring of
    // returning]] …": three ways of one step, though the words after the talisman run long.
    const catacombs = routeOf('Catacombs of Kourend');
    expect(catacombs.ways[0].text).toMatch(/^The fastest way to the main entrance is through Xeric's talisman/);
    expect(stepsOf(catacombs.ways[0])).toEqual([["item:xeric's talisman → Xeric's Heart", 'spell:kourend castle teleport', 'unknown:ring of returning']]);
    // An account with Client of Kourend and no talisman: the spell opens the way, and it is the suggestion.
    const view = viewOf(catacombs, account({ quests: { 'Client of Kourend': 'FINISHED' } }), 'catacombs-of-kourend');
    expect(view.suggested.index).toBe(0);
    expect(view.suggested.steps[0].methods.map((method) => [method.id, method.status])).toEqual([
      ["item:xeric's talisman", 'unmet'],
      ['spell:kourend castle teleport', 'met'],
      ['unknown:ring of returning', 'notChecked'],
    ]);
    // A chaining word, or the end of a sentence, between the clauses still chains.
    expect(stepsOf(routeOfText('* The [[Games necklace]] to Burthorpe, which puts you by the bank, then the [[Lovakengj Minecart Network]], or a [[Ring of dueling]].').ways[0])[0]).toEqual(['item:games necklace']);
    expect(stepsOf(routeOfText('* The [[Games necklace]] to Burthorpe. Walk west past the bank, the [[Ring of dueling]], or a [[Barrows teleport (tablet)|tablet]].').ways[0])[0]).toEqual(['item:games necklace']);
  });

  it('route: an alternative that names no row stays in its step, and leaves it not checked', () => {
    // As Taverley Dungeon's "Falador Teleport spell or tablet", with a spell the table has no row of.
    const route = routeOfText('* The [[Senntisten Teleport]] spell or a [[Barrows teleport (tablet)|tablet]].');
    expect(stepsOf(route.ways[0])).toEqual([['unknown:senntisten teleport', 'item:barrows teleport (tablet)']]);
    const [unknown] = route.ways[0].steps[0].methods;
    expect(unknown).toMatchObject({ name: 'Senntisten Teleport', check: 'notValidated', connector: false });
    // Without the tablet the way is not checked, never locked: the spell may be open.
    const without = viewOf(route, account({ skills: skillsAt(99) }));
    expect(without.locked).toEqual([]);
    expect(wayAt(without, 0)).toMatchObject({ status: 'notChecked', reasons: [reason('ROUTE_NOT_VALIDATED', { method: 'Senntisten Teleport' })] });
    // With it the way is open, and suggested.
    const withTablet = viewOf(route, account({ bank: items(TRAVEL_IDS.barrowsTablet) }));
    expect(withTablet.suggested?.index).toBe(0);
    // A link that is like no transport ("[[Varrock]]") and one in a chain are left out, as before.
    expect(stepsOf(routeOfText('* Teleport to [[Varrock]] or use a [[Games necklace]].').ways[0])).toEqual([['item:games necklace']]);
    expect(stepsOf(routeOfText('* Use a [[Games necklace]], then the [[Senntisten Teleport]].').ways[0])).toEqual([['item:games necklace']]);
  });

  it('route: a minigame teleport is a teleport from anywhere, not a connector, so a free one opens its step', () => {
    // Last Man Standing asks for nothing: the minigame teleport opens the step the necklace is in.
    const free = routeOfText('* The [[Minigame Teleport]] to Last Man Standing or a [[Games necklace]].');
    expect(free.ways[0].steps[0].methods.map((method) => [method.id, method.dest, method.connector])).toEqual([
      ['minigame:minigame teleport', 'Last Man Standing', false],
      ['item:games necklace', null, false],
    ]);
    expect(viewOf(free, account()).suggested?.index).toBe(0);
    // Taverley Dungeon: "Burthorpe Games Room Minigame Teleport or games necklace". The Games
    // Room asks for nothing (the page Minigame Teleport lists no requirement for it): open.
    const text = '* The Burthorpe Games Room [[Minigame Teleport]] or a [[Games necklace]].';
    expect(wayAt(viewOf(routeOfText(text), account()), 0).status).toBe('met');
    // A destination that is not validated leaves the way not checked, not locked as "Games
    // necklace: not found".
    const room = viewOf(routeOfText(text, unvalidated(['minigame:minigame teleport'])), account());
    expect(room.locked).toEqual([]);
    expect(wayAt(room, 0).status).toBe('notChecked');
  });

  it('route: a sub-bullet that says its method makes the way more effective adds no step', () => {
    // Callisto: "Having a royal seed pod makes this strategy more effective as this teleport takes
    // the player close to a gnome glider …": the canoe alone is the way.
    const callisto = routeOf('Callisto/Strategies');
    expect(stepsOf(callisto.ways[1])).toEqual([['system:waka canoe']]);
    // A sub-bullet of another kind still joins the way.
    expect(stepsOf(routeOfText('* Use a [[Games necklace]].\n** A [[Ring of dueling]] also works.').ways[0])).toEqual([['item:games necklace', 'item:ring of dueling']]);
  });

  it('route: a fairy ring link next to a code of the ring is the code\'s one method', () => {
    const barrows = routeOf('Barrows/Strategies');
    // "Using the fairy ring code BKR and running south-east until reaching the swamp boaty, then …"
    expect(stepsOf(barrows.ways[4])).toEqual([['system:fairy ring → BKR'], ['system:swamp boaty']]);
    // "Using the fairy ring (code CIR)" (Drakes): the code comes after the link.
    const drakes = routeOf('Slayer task/Drakes');
    expect(stepsOf(drakes.ways[1])).toEqual([['system:fairy ring → CIR']]);
  });

  it('route: a method an earlier way linked and a later way names again without a link is a method there (as built)', () => {
    // Vardorvis' fourth way says "Run north-east to the Mountain Guide" without a link: the way
    // above it linked the Mountain Guide.
    const vardorvis = routeOf('Vardorvis/Strategies');
    expect(stepsOf(vardorvis.ways[3])).toEqual([["item:rada's blessing"], ['system:lovakengj minecart network'], ['other:mountain guide']]);
    // Only a method an earlier way linked: the first way that names it unlinked names nothing.
    const before = routeOfText('* Talk to the Mountain Guide.\n* Use the [[Mountain Guide]].');
    expect(stepsOf(before.ways[0])).toEqual([]);
    expect(stepsOf(before.ways[1])).toEqual([['other:mountain guide']]);
    // A way that names its own method again speaks of that one: Barrows' portal "connected to
    // the Barrows teleport" adds no second spell to the first way.
    expect(stepsOf(routeOf('Barrows/Strategies').ways[0])).toHaveLength(1);
    // A name inside a link's own words is that link, not a second method.
    const inside = routeOfText('* Use the [[Games necklace]].\n* Use the [[Games necklace|games necklace teleport]] again.');
    expect(stepsOf(inside.ways[1])).toEqual([['item:games necklace']]);
  });
});

describe('evaluateRoute', () => {
  it('route: the suggestion is the first open way in the wiki\'s order', () => {
    // Demonic gorillas: way 0 needs a royal seed pod and Monkey Madness II, way 1 Tree Gnome
    // Village (the spirit tree), way 2 The Grand Tree (the glider). With the seed pod not found
    // and both quests finished, way 1 is the first that is open.
    const route = routeOf('Demonic gorilla/Strategies');
    const quests = { 'Tree Gnome Village': 'FINISHED', 'The Grand Tree': 'FINISHED', 'Monkey Madness II': 'FINISHED' };
    const view = viewOf(route, account({ quests }));
    expect(view.suggested.index).toBe(1);
    expect(view.suggestReason).toEqual(reason('ROUTE_SUGGESTED', { before: 1 }));
    expect(view.others.map((way) => way.index)).toEqual([2]);
    expect(view.locked.map((way) => way.index)).toEqual([0]);
    expect(view.lockedReason).toEqual(reason('ROUTE_LOCKED', { n: 1 }));
    // With the seed pod (19564) found the first way is the suggestion, said so.
    const first = viewOf(route, account({ quests, bank: items(19564) }));
    expect(first.suggested.index).toBe(0);
    expect(sentence(first.suggestReason)).toBe('The wiki lists this way first, and your account can use it.');
    expect(first.suggested.text).toEqual(reason('ROUTE_WIKI', { text: route.ways[0].text }));
    expect(linesOf(first.suggested)).toEqual(['Royal seed pod: found in your synced bank.']);
  });

  it('route: every list keeps the wiki\'s order', () => {
    // Barrows with nothing: every way not met is in others or locked, each list in order.
    const view = viewOf(routeOf('Barrows/Strategies'), account({ quests: { "Shades of Mort'ton": 'NOT_STARTED' } }));
    for (const list of [view.others, view.locked]) {
      const order = list.map((way) => way.index);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
    expect([...view.others, ...view.locked].map((way) => way.index).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('route: an Ancient spell without Desert Treasure I is unmet and never suggested', () => {
    // Callisto's first way: "With 90 Magic, players on the Ancient spellbook can use Annakarl
    // Teleport", and below it the tablet. The shipped rows of both wait for Q1 or a quote; here
    // they are validated.
    const table = validated(['spell:annakarl teleport', 'item:annakarl teleport (tablet)']);
    const route = routeOf('Callisto/Strategies', table);
    const subject = account({ quests: { 'Desert Treasure I': 'NOT_STARTED' }, skills: skillsAt(99) });
    const view = viewOf(route, subject);
    expect(statusOf(view, 0)).toBe('unmet');
    expect(view.suggested?.index).not.toBe(0);
    const [spell] = wayAt(view, 0).steps[0].methods;
    expect(spell).toMatchObject({ id: 'spell:annakarl teleport', status: 'unmet', missing: [{ t: 'quest', quest: 'Desert Treasure I', state: 'completed' }] });
    expect(spell.lines.map(sentence)).toEqual(['Missing: Desert Treasure I.']);
    // With the quest the way is open, and says that runes are not checked.
    const open = viewOf(route, account({ quests: { 'Desert Treasure I': 'FINISHED' }, skills: skillsAt(99) }));
    expect(open.suggested.index).toBe(0);
    expect(open.suggested.steps[0].methods[0].lines.map(sentence)).toEqual(['Runes are not checked.']);
  });

  it('route: a fairy ring needs the staff unless the elite Lumbridge & Draynor Diary is done', () => {
    // Vardorvis' second way: "Using fairy ring code BLS". The ring and its codes are checked only
    // once the page Fairy rings is read and the row validated: here both are.
    const table = validated(['system:fairy ring'], { fairyCodesFrom: FAIRY_PAGE });
    const route = routeOf('Vardorvis/Strategies', table);
    const quests = { 'Fairytale II - Cure a Queen': 'FINISHED' };
    const none = viewOf(route, account({ quests }));
    expect(statusOf(none, 1)).toBe('unmet');
    expect(linesOf(wayAt(none, 1))).toEqual(['Missing: Elite Lumbridge & Draynor Diary or Dramen staff or Lunar staff.']);
    expect(statusOf(viewOf(route, account({ quests, bank: items(TRAVEL_IDS.dramenStaff) })), 1)).toBe('met');
    expect(statusOf(viewOf(route, account({ quests, diaries: diariesAt({ 'Lumbridge & Draynor': 'elite' }) })), 1)).toBe('met');
    expect(linesOf(wayAt(viewOf(route, account({ quests, bank: items(TRAVEL_IDS.dramenStaff) })), 1))).toEqual(['Dramen staff or Lunar staff: found in your synced bank.']);
  });

  it('route: a code with a requirement of its own, and the house ring, name only the parts the account lacks (review finding 2)', () => {
    // AJQ needs Death to the Dorgeshuun beside the ring's own requirement, which the table nests
    // as one part (all of [the ring, the code's]); the house ring nests the ring the same way. With
    // Fairytale II finished, no diary tier and no staff, the lines name the staff or the diary and
    // the code's quest (or the house's ring), never the quest the account has finished.
    const route = routeOfText('* Use the fairy ring code {{Fairycode|AJQ}}.\n* The [[Fairy ring (Construction)|fairy ring]] in your house.');
    const quests = { 'Fairytale II - Cure a Queen': 'FINISHED', 'Death to the Dorgeshuun': 'NOT_STARTED' };
    const view = viewOf(route, account({ quests }));
    expect(linesOf(wayAt(view, 0))).toEqual(['Missing: Elite Lumbridge & Draynor Diary or Dramen staff or Lunar staff.', 'Missing: Death to the Dorgeshuun.']);
    expect(statusOf(view, 1)).toBe('unmet');
    expect(linesOf(wayAt(view, 1))).toEqual(['Missing: Elite Lumbridge & Draynor Diary or Dramen staff or Lunar staff.', 'Not known: A fairy ring in your house.']);
    // Without a diaries section the ring's part is not known; the finished quest is still not named.
    const noDiaries = viewOf(route, accountWith({ quests, bank: [], inventory: [], equipment: [] }));
    expect(linesOf(wayAt(noDiaries, 0))).toEqual(['Not known: Elite Lumbridge & Draynor Diary or Dramen staff or Lunar staff.', 'Missing: Death to the Dorgeshuun.']);
    for (const line of [...linesOf(wayAt(view, 0)), ...linesOf(wayAt(view, 1)), ...linesOf(wayAt(noDiaries, 0))]) expect(line).not.toMatch(/Fairytale II/);
  });

  it('route: a partial quest in progress makes the fairy ring unknown with I have this, and its mark makes it met', () => {
    const table = validated(['system:fairy ring'], { fairyCodesFrom: FAIRY_PAGE });
    const route = routeOf('Vardorvis/Strategies', table);
    const quest = 'Fairytale II - Cure a Queen';
    const mark = partialMarkId(quest);
    const inProgress = viewOf(route, account({ quests: { [quest]: 'IN_PROGRESS' }, bank: items(TRAVEL_IDS.dramenStaff) }));
    const ring = wayAt(inProgress, 1).steps[0].methods[0];
    expect(ring.status).toBe('unknown');
    expect(ring.unlocks).toEqual([{ id: mark, text: `${quest} (partial completion)`, have: null }]);
    expect(ring.lines.map(sentence)).toEqual([`Not known: ${quest} (partial completion).`]);
    expect(inProgress.others.map((way) => way.index)).toContain(1);

    const markedView = viewOf(route, account({ quests: { [quest]: 'IN_PROGRESS' }, bank: items(TRAVEL_IDS.dramenStaff), manual: marks(mark) }));
    const open = wayAt(markedView, 1).steps[0].methods[0];
    expect(open.status).toBe('met');
    expect(open.unlocks).toEqual([{ id: mark, text: `${quest} (partial completion)`, have: true }]);
    expect(open.lines.map(sentence)).toEqual([`${quest} (partial completion): you said you have this.`, 'Dramen staff or Lunar staff: found in your synced bank.']);
    // Finished, the quest asks for no mark.
    const finished = wayAt(viewOf(route, account({ quests: { [quest]: 'FINISHED' }, bank: items(TRAVEL_IDS.dramenStaff) })), 1).steps[0].methods[0];
    expect(finished.unlocks).toEqual([]);
  });

  it('route: an unknown way is never suggested and never folded as locked', () => {
    // Vardorvis with the ring of shadows found and no mark: its first way is not known.
    const view = viewOf(routeOf('Vardorvis/Strategies'), account({ bank: items(28327) }));
    expect(statusOf(view, 0)).toBe('unknown');
    expect(view.suggested).toBeNull();
    expect(view.locked.map((way) => way.index)).not.toContain(0);
    expect(view.others.map((way) => way.index)).toContain(0);
    expect(view.suggestReason).toEqual(reason('ROUTE_NONE_OPEN'));
  });

  it('route: with the bank not known an item way is unknown, not "not found"', () => {
    const route = routeOf('Corporeal Beast/Strategies');
    const unknown = viewOf(route, account({ bank: null }));
    expect(statusOf(unknown, 0)).toBe('unknown');
    expect(linesOf(wayAt(unknown, 0))).toEqual(['Not known: Games necklace.']);
    // With bank, inventory and worn items known and none of it there, it is "not found".
    const known = viewOf(route, account());
    expect(statusOf(known, 0)).toBe('unmet');
    expect(linesOf(wayAt(known, 0))).toEqual(['Games necklace: not found in your synced bank.']);
    // A bank known beside an inventory that is not: still not known.
    expect(statusOf(viewOf(route, account({ complete: false })), 0)).toBe('unknown');
  });

  it('route: without a quests section a spell with a quest is unknown and stays in Other ways', () => {
    const table = validated(['spell:kharyrll teleport']);
    const route = routeOf('Barrows/Strategies', table);
    const subject = accountWith({ skills: skillsAt(99), bank: [], inventory: [], equipment: [] });
    const view = viewOf(route, subject);
    // Way 5: Kharyrll Teleport (Desert Treasure I and 66 Magic), then the swamp boaty.
    expect(statusOf(view, 5)).toBe('unknown');
    expect(view.others.map((way) => way.index)).toContain(5);
    expect(view.locked.map((way) => way.index)).not.toContain(5);
    expect(wayAt(view, 5).steps[0].methods[0].lines.map(sentence)).toEqual(['Not known: Desert Treasure I.']);
  });

  it('route: an uncharged glory alone is unmet with VARIANT_UNCHARGED', () => {
    const route = routeOfText('* Use an [[Amulet of glory]] to teleport to Edgeville.');
    // 1704 is the Amulet of glory without charges.
    const view = viewOf(route, account({ bank: items(1704) }));
    const [glory] = wayAt(view, 0).steps[0].methods;
    expect(glory.status).toBe('unmet');
    expect(glory.lines).toEqual([reason('VARIANT_UNCHARGED', { item: 'Amulet of glory', version: 'uncharged' })]);
    expect(sentence(glory.lines[0])).toBe('Your Amulet of glory is uncharged. Make it ready before use.');
    // A charged one (1712, four charges) opens it.
    expect(statusOf(viewOf(route, account({ bank: items(1704, 1712) })), 0)).toBe('met');
  });

  it("route: Barrows' Kharyrll way needs Kharyrll Teleport, and the swamp boaty alone does not open it", () => {
    const route = routeOf('Barrows/Strategies', validated(['spell:kharyrll teleport']));
    expect(stepsOf(route.ways[5])).toEqual([['spell:kharyrll teleport'], ['system:swamp boaty']]);
    expect(statusOf(viewOf(route, account({ quests: { 'Desert Treasure I': 'NOT_STARTED' } })), 5)).toBe('unmet');
    expect(statusOf(viewOf(route, account({ quests: { 'Desert Treasure I': 'FINISHED' }, skills: skillsAt(65) })), 5)).toBe('unmet');
    expect(statusOf(viewOf(route, account({ quests: { 'Desert Treasure I': 'FINISHED' }, skills: skillsAt(66) })), 5)).toBe('met');
  });

  it("route: Barrows' BKR way needs the fairy ring", () => {
    const route = routeOf('Barrows/Strategies', validated(['system:fairy ring'], { fairyCodesFrom: FAIRY_PAGE }));
    expect(statusOf(viewOf(route, account({ quests: { 'Fairytale II - Cure a Queen': 'NOT_STARTED' } })), 4)).toBe('unmet');
    expect(statusOf(viewOf(route, account({ quests: { 'Fairytale II - Cure a Queen': 'FINISHED' }, bank: items(TRAVEL_IDS.dramenStaff) })), 4)).toBe('met');
  });

  it("route: Vardorvis' ways 3 and 4 need the talisman and the blessing, and the minecart opens neither", () => {
    const route = routeOf('Vardorvis/Strategies');
    expect(stepsOf(route.ways[2])).toEqual([["item:xeric's talisman → Xeric's Honour"], ['other:mountain guide']]);
    const view = viewOf(route, account({ manual: marks('travel:mountain-guide', 'travel:xerics-talisman:xerics-honour') }));
    expect(statusOf(view, 2)).toBe('unmet');
    expect(statusOf(view, 3)).toBe('unmet');
    expect(linesOf(wayAt(view, 3))).toEqual(["Rada's blessing: not found in your synced bank.", 'Talked to the Mountain Guide at the summit of Mount Quidamortem: you said you have this.']);
    // 22943: Rada's blessing 2.
    expect(statusOf(viewOf(route, account({ bank: items(22943), manual: marks('travel:mountain-guide') })), 3)).toBe('met');
  });

  it('route: a way of connectors only is not checked with ROUTE_ONLY_CONNECTORS', () => {
    const route = routeOfText('* Ride the [[Lovakengj Minecart Network]], then a [[Charter ship]].');
    const view = viewOf(route, account());
    expect(statusOf(view, 0)).toBe('notChecked');
    expect(wayAt(view, 0).reasons).toEqual([reason('ROUTE_ONLY_CONNECTORS', { methods: ['Lovakengj Minecart Network', 'Charter ship'] })]);
    expect(view.suggested).toBeNull();
  });

  it('route: the ring of shadows to the Stranglewood, found and not marked, is unknown with I have this and never suggested', () => {
    const route = routeOf('Vardorvis/Strategies');
    const view = viewOf(route, account({ bank: items(28327) }));
    const ring = wayAt(view, 0).steps[0].methods[0];
    expect(ring).toMatchObject({ id: 'item:ring of shadows', name: 'Ring of shadows to the Stranglewood', status: 'unknown', connector: false });
    expect(ring.unlocks).toEqual([{ id: 'travel:ring-of-shadows:stranglewood', text: 'The strangled tablet used on the ring of shadows', have: null }]);
    expect(ring.lines.map(sentence)).toEqual(['Not known: The strangled tablet used on the ring of shadows.']);
    expect(view.suggested).toBeNull();
    // Marked, it is the suggestion.
    const marked = viewOf(route, account({ bank: items(28327), manual: marks('travel:ring-of-shadows:stranglewood') }));
    expect(marked.suggested.index).toBe(0);
    expect(linesOf(marked.suggested)).toEqual(['Ring of shadows: found in your synced bank.', 'The strangled tablet used on the ring of shadows: you said you have this.']);
  });

  it("route: Drakan's medallion to Slepe, found and not marked, is unknown with I have this and never suggested", () => {
    const route = routeOf("Phosani's Nightmare/Strategies");
    const view = viewOf(route, account({ bank: items(TRAVEL_IDS.drakansMedallion) }));
    const medallion = wayAt(view, 0).steps[0].methods[0];
    expect(medallion).toMatchObject({ name: "Drakan's medallion to Slepe", status: 'unknown' });
    expect(medallion.unlocks).toEqual([{ id: 'travel:drakans-medallion:slepe', text: "The Slepey tablet used on Drakan's medallion", have: null }]);
    expect(view.suggested?.index).not.toBe(0);
    expect(view.locked.map((way) => way.index)).not.toContain(0);
  });

  it('route: one mark of the ring of shadows opens one destination only', () => {
    const route = routeOfText('* Use the [[ring of shadows]] to teleport to the Stranglewood.\n* Use the [[ring of shadows]] to teleport to Ghorrock Dungeon.');
    const view = viewOf(route, account({ bank: items(28327), manual: marks('travel:ring-of-shadows:stranglewood') }));
    expect(statusOf(view, 0)).toBe('met');
    expect(statusOf(view, 1)).toBe('unknown');
    expect(wayAt(view, 1).steps[0].methods[0].unlocks).toEqual([{ id: 'travel:ring-of-shadows:ghorrock', text: 'The frozen tablet used on the ring of shadows', have: null }]);
  });

  it("route: Sarachnis' player-grown spirit tree names no destination and is not checked", () => {
    const view = viewOf(routeOf('Sarachnis/Strategies'), account({ quests: { 'Tree Gnome Village': 'FINISHED' } }));
    expect(statusOf(view, 2)).toBe('notChecked');
    expect(wayAt(view, 2).reasons).toEqual([reason('ROUTE_NO_DESTINATION', { method: 'Spirit tree' })]);
    expect(wayAt(view, 2).steps[0].methods[0]).toMatchObject({ status: 'notChecked', lines: [], unlocks: [] });
  });

  it('route: a way not checked says which cause holds: a destination the table lacks, or a spelling of a link (review finding 4)', () => {
    // A destination the words name that no destination of the row is: the place is named, and the
    // wiki is not said to name none.
    const assault = wayAt(viewOf(routeOfText('* Use the [[Minigame Teleport]] to [[Barbarian Assault]] and run west.'), account()), 0);
    expect(assault.status).toBe('notChecked');
    expect(assault.reasons).toEqual([reason('ROUTE_UNKNOWN_DESTINATION', { method: 'Minigame Teleport', place: 'Barbarian Assault' })]);
    expect(sentence(assault.reasons[0])).toBe('GearScape does not know Barbarian Assault as a destination of Minigame Teleport, so this way is not checked.');
    // The words after a method, linked or not, up to a mark or a joining word.
    const crash = wayAt(viewOf(routeOfText('* A [[Gnome glider]] teleport to Lemanto Andra, then run east.'), account()), 0);
    expect(crash.reasons).toEqual([reason('ROUTE_UNKNOWN_DESTINATION', { method: 'Gnome glider', place: 'Lemanto Andra' })]);
    // Words that say no place after the method: GearScape cannot tell which destination is meant.
    const none = wayAt(viewOf(routeOfText('* Use a [[Gnome glider]] and run north.'), account()), 0);
    expect(none.reasons).toEqual([reason('ROUTE_NO_DESTINATION', { method: 'Gnome glider' })]);
    expect(sentence(none.reasons[0])).toBe('GearScape cannot tell which destination of Gnome glider this way uses, so it is not checked.');
    // Slayer Tower's "[[Kharyrll teleport]]": the row is validated, only the link's spelling is not checked.
    const spelling = wayAt(viewOf(routeOfText('* Cast [[Kharyrll teleport]] to Canifis and run west.'), account()), 0);
    expect(spelling.status).toBe('notChecked');
    expect(spelling.reasons).toEqual([reason('ROUTE_OTHER_SPELLING', { method: 'Kharyrll Teleport', link: 'Kharyrll teleport' })]);
    expect(sentence(spelling.reasons[0])).toBe('The wiki links Kharyrll teleport here; GearScape has not checked that it is the page of Kharyrll Teleport, so this way is not checked.');
    // A row that is not validated, linked in another spelling, is said as not validated.
    const both = wayAt(viewOf(routeOfText('* Cast [[Kharyrll teleport]] to Canifis.', unvalidated(['spell:kharyrll teleport'])), account()), 0);
    expect(both.reasons).toEqual([reason('ROUTE_NOT_VALIDATED', { method: 'Kharyrll Teleport' })]);
  });

  it('route: the destinations the place pages name, Soul Wars and the Feldip Hills of the glider and the spirit tree (review finding 4)', () => {
    // Isle of Souls Dungeon: "players can use a Minigame Teleport to Soul Wars": a free teleport.
    const souls = routeOf('Isle of Souls Dungeon');
    const soulWars = souls.ways.find((way) => /Minigame Teleport to Soul Wars/.test(way.text));
    expect(stepsOf(soulWars)).toEqual([['minigame:minigame teleport → Soul Wars']]);
    expect(statusOf(viewOf(souls, account()), soulWars.index)).toBe('met');
    // Corsair Cove Dungeon: "Spirit tree teleport to Feldip Hills": the tree of Tree Gnome Village.
    const corsair = routeOf('Corsair Cove Dungeon');
    const tree = corsair.ways.find((way) => /^Spirit tree teleport to Feldip Hills/.test(way.text));
    expect(stepsOf(tree)).toEqual([['system:spirit tree → Feldip Hills']]);
    expect(statusOf(viewOf(corsair, account({ quests: { 'Tree Gnome Village': 'FINISHED' } })), tree.index)).toBe('met');
    expect(statusOf(viewOf(corsair, account({ quests: { 'Tree Gnome Village': 'NOT_STARTED' } })), tree.index)).toBe('unmet');
    // Ogre Enclave: "a gnome glider in the Feldip Hills": Lemantolly Undri, of One Small Favour.
    const ogres = routeOf('Ogre Enclave');
    const glider = ogres.ways.find((way) => /gnome glider in the Feldip Hills/.test(way.text));
    expect(stepsOf(glider)).toEqual([['system:gnome glider → Lemantolly Undri']]);
    const quests = { 'The Grand Tree': 'FINISHED', 'One Small Favour': 'FINISHED' };
    expect(statusOf(viewOf(ogres, account({ quests })), glider.index)).toBe('met');
    expect(statusOf(viewOf(ogres, account({ quests: { ...quests, 'One Small Favour': 'NOT_STARTED' } })), glider.index)).toBe('unmet');
  });

  it('route: a row not validated keeps its step not checked with ROUTE_NOT_VALIDATED', () => {
    // Kharyrll Teleport not validated: its way is not checked for an account without Desert
    // Treasure I as for one with it; the swamp boaty decides nothing.
    const route = routeOf('Barrows/Strategies', unvalidated(['spell:kharyrll teleport']));
    for (const state of ['NOT_STARTED', 'FINISHED']) {
      const way = wayAt(viewOf(route, account({ quests: { 'Desert Treasure I': state } })), 5);
      expect(way.status, state).toBe('notChecked');
      expect(way.reasons).toEqual([reason('ROUTE_NOT_VALIDATED', { method: 'Kharyrll Teleport' })]);
    }
    // Two methods of one step, neither validated: the step is not checked.
    const sarachnis = routeOf('Sarachnis/Strategies', unvalidated(["item:kharedst's memoirs", 'item:book of the dead']));
    const both = viewOf(sarachnis, account({ bank: items(25818) }));
    expect(wayAt(both, 1).steps[0].methods.map((method) => method.status)).toEqual(['notChecked', 'notChecked']);
  });

  it('route: a code without the page Fairy rings is not checked', () => {
    // The ring validated, its codes not read: a code is not checked, the ring by its link is.
    const table = validated(['system:fairy ring'], CODES_UNREAD);
    const quests = { 'Fairytale II - Cure a Queen': 'FINISHED' };
    const subject = account({ quests, bank: items(TRAVEL_IDS.dramenStaff) });
    const vardorvis = wayAt(viewOf(routeOf('Vardorvis/Strategies', table), subject), 1);
    expect(vardorvis.status).toBe('notChecked');
    expect(vardorvis.reasons).toEqual([reason('ROUTE_NOT_VALIDATED', { method: 'Fairy ring' })]);
    expect(vardorvis.steps[0].methods[0]).toMatchObject({ id: 'system:fairy ring', code: 'BLS', status: 'notChecked' });
    const link = routeOfText('* Use the [[fairy ring]] south of the dungeon.', table);
    expect(statusOf(viewOf(link, subject), 0)).toBe('met');
  });

  it('route: Chaos Elemental without the hard Wilderness Diary is not suggested, and with it the way is met', () => {
    const route = routeOf('Chaos Elemental/Strategies');
    expect(route.ways[0].condition).toEqual({ t: 'diary', area: 'Wilderness', tier: 'hard' });
    const without = viewOf(route, account({ diaries: diariesAt({ Wilderness: 'medium' }) }));
    expect(statusOf(without, 0)).toBe('unmet');
    expect(wayAt(without, 0).condition).toEqual(reason('REQ_MISSING', { text: 'Hard Wilderness Diary' }));
    expect(without.suggested?.index).not.toBe(0);
    const withIt = viewOf(route, account({ diaries: diariesAt({ Wilderness: 'hard' }) }));
    expect(withIt.suggested.index).toBe(0);
    expect(withIt.suggested.condition).toBeNull();
    // Without the diaries section the condition is not known.
    expect(statusOf(viewOf(route, accountWith({ bank: [], inventory: [], equipment: [] })), 0)).toBe('unknown');
  });

  it('route: an opening condition it cannot read makes the way not checked', () => {
    const route = routeOfText('* After the completion of [[Recipe for Disaster]] or [[Monkey Madness II]], use a [[Games necklace]].');
    expect(route.ways[0].condition).toBe('unread');
    const way = wayAt(viewOf(route, account({ bank: items(TRAVEL_IDS.gamesNecklace8) })), 0);
    expect(way.status).toBe('notChecked');
    expect(way.reasons).toEqual([reason('ROUTE_CONDITION_NOT_READ')]);
  });

  it('route: "which requires 83 Magic" inside the sentence does not hide the tablet', () => {
    const route = routeOf('Barrows/Strategies', validated(['spell:barrows teleport']));
    const view = viewOf(route, account({ skills: skillsAt(50), bank: items(TRAVEL_IDS.barrowsTablet) }));
    expect(view.suggested.index).toBe(0);
    expect(view.suggested.steps[0].methods.map((method) => [method.id, method.status])).toEqual([
      ['spell:barrows teleport', 'unmet'],
      ['item:barrows teleport (tablet)', 'met'],
      ['poh:portal', 'unknown'],
    ]);
  });

  it('route: a level a way of one method requires is a condition of the way (review finding 3)', () => {
    // As Scabarites' AKP: "It requires 62 Agility to cross the river shortcut." The code AKP needs
    // the start of Beneath Cursed Sands beside the ring.
    const line = '* Fairy ring code {{Fairycode|AKP}} is south of Sophanem. It requires 62 [[Agility]] to cross the river shortcut.';
    const route = routeOfText(line);
    expect(route.ways[0].applied).toEqual([{ t: 'skill', skill: 'agility', level: 62 }]);
    const quests = { 'Fairytale II - Cure a Queen': 'FINISHED', 'Beneath Cursed Sands': 'FINISHED' };
    const low = viewOf(route, account({ quests, skills: skillsAt(45), bank: items(TRAVEL_IDS.dramenStaff) }));
    expect(statusOf(low, 0)).toBe('unmet');
    expect(sentence(wayAt(low, 0).condition)).toBe('Missing: Agility 62. You have 45.');
    const high = viewOf(route, account({ quests, skills: skillsAt(70), bank: items(TRAVEL_IDS.dramenStaff) }));
    expect(high.suggested.index).toBe(0);
    expect(high.suggested.condition).toBeNull();
    expect(high.suggestReason).toEqual(reason('ROUTE_SUGGESTED', { before: 0 }));
    // What a method asks already says nothing new: Barrows' "which requires 83 Magic" is the spell's.
    expect(routeOf('Barrows/Strategies').ways[0].applied).toEqual([]);
  });

  it('route: a suggested way whose words hold a requirement GearScape does not read says so (review finding 3)', () => {
    // Two methods: the level may be one alternative's, so it is not read, and the suggestion says
    // the account can use the way only as far as GearScape checks it.
    const route = routeOfText('* Break a [[Barrows teleport (tablet)|tablet]] or a [[Games necklace]], then use the shortcut that requires 70 [[Agility]].');
    expect(route.ways[0]).toMatchObject({ applied: [], unread: true });
    const view = viewOf(route, account({ skills: skillsAt(50), bank: items(TRAVEL_IDS.barrowsTablet) }));
    expect(view.suggested.index).toBe(0);
    expect(view.suggestReason).toEqual(reason('ROUTE_SUGGESTED', { before: 0, unread: true }));
    expect(sentence(view.suggestReason)).toBe("The wiki lists this way first, and your account can use it as far as GearScape checks it. The wiki's words below name a requirement GearScape does not check.");
    expect(view.suggested).not.toHaveProperty('unreadWords');
    // A sentence of a choice keeps a one-method way's level unread too, as do words that are no list.
    expect(routeOfText('* Break a [[Barrows teleport (tablet)|tablet]], then climb the wall (requires 70 [[Agility]]) or walk around.').ways[0]).toMatchObject({ applied: [], unread: true });
    expect(routeOfText('* Break a [[Barrows teleport (tablet)|tablet]]; the cave requires a [[spade]].').ways[0]).toMatchObject({ applied: [], unread: true });
  });

  it('route: a way that names no method is notChecked with ROUTE_NOT_CHECKED', () => {
    const way = wayAt(viewOf(routeOf('Barrows/Strategies'), account()), 8);
    expect(way.text).toEqual(reason('ROUTE_WIKI', { text: 'Run east from Canifis, then south through the swamp. Turn east at the northmost hunter spot, loop around to the other nearby hunter spot, then run south-west to the swamp exit.' }));
    expect(way.status).toBe('notChecked');
    expect(way.reasons).toEqual([reason('ROUTE_NOT_CHECKED')]);
    expect(way.steps).toEqual([]);
  });

  it('route: a marked house portal is met with ROUTE_MARKED, and only for its place', () => {
    const route = routeOfText('* A [[Portal chamber|portal]] in your house to the dungeon.');
    const subject = account({ manual: marks('travel:poh:portal@test-dungeon') });
    const here = wayAt(viewOf(route, subject, 'test-dungeon'), 0);
    expect(here.status).toBe('met');
    expect(here.steps[0].methods[0].lines).toEqual([reason('ROUTE_MARKED', { text: 'A portal in your house to this place' })]);
    expect(here.steps[0].methods[0].unlocks).toEqual([{ id: 'travel:poh:portal@test-dungeon', text: 'A portal in your house to this place', have: true }]);
    const elsewhere = wayAt(viewOf(route, subject, 'slayer-tower'), 0);
    expect(elsewhere.status).toBe('unknown');
    expect(elsewhere.steps[0].methods[0].unlocks).toEqual([{ id: 'travel:poh:portal@slayer-tower', text: 'A portal in your house to this place', have: null }]);
  });

  it('route: a marked jewellery box is met at every place', () => {
    const route = routeOfText('* The [[Achievement gallery#Jewellery box|jewellery box]] of your house.');
    const subject = account({ manual: marks('travel:poh:jewellery-box') });
    for (const key of ['test-dungeon', 'slayer-tower']) {
      expect(statusOf(viewOf(route, subject, key), 0), key).toBe('met');
    }
    expect(statusOf(viewOf(route, account(), 'slayer-tower'), 0)).toBe('unknown');
  });

  it('route: an open spell says that runes are not checked', () => {
    const route = routeOf('Slayer task/Drakes', validated(['spell:battlefront teleport']));
    const view = viewOf(route, account({ skills: skillsAt(30) }));
    const spell = wayAt(view, 2).steps[0].methods[0];
    expect(spell).toMatchObject({ id: 'spell:battlefront teleport', status: 'met', lines: [reason('ROUTE_RUNES')] });
  });

  it('route: Barrows with the mid bank', () => {
    // Worked out by hand from the fixture page and the shipped table (validated against the pages
    // of Q1), for an account with the mid bank (inventory and worn items known and empty), 70 in
    // every skill, every diary at no tier, and a quests section that holds Shades of Mort'ton
    // finished alone (every other quest not known). The mid bank holds no transport of these
    // ways: an Amulet of glory(1), an Explorer's ring 2 and house tablets.
    //  0 Barrows Teleport (83 Magic, Priest in Peril: 70 is short, unmet) or the tablet (not found:
    //    unmet) or a house portal (not known) → one step, not known → unknown, with I have this.
    //  1 Mort'ton teleport: the item index of the tests has no such item → not validated.
    //  2 Minigame Teleport to Shades of Mort'ton: the quest is finished → met: the suggestion, with
    //    two ways listed before it.
    //  3 Morytania legs 3 or 4: neither is found → unmet, locked. (The item index of the tests
    //    holds both since the death table names them, Wilderness plan task 3; before, it held
    //    neither and the way was not validated.)
    //  4 The fairy ring BKR, then the swamp boaty: the ring needs a Dramen or Lunar staff or the
    //    elite Lumbridge & Draynor Diary; none is found and no tier is done → unmet, locked.
    //  5 Kharyrll Teleport (66 Magic, met; Desert Treasure I not known), then the swamp boaty →
    //    unknown.
    //  6 "At 50 Agility" (met at 70), the code BIP → the ring, unmet as in 4 → locked.
    //  7 Drakan's medallion to Ver Sinhaza: not found → unmet, locked.
    //  8 Running from Canifis names no method → not checked.
    const subject = account({ quests: { "Shades of Mort'ton": 'FINISHED' }, bank: bank('mid') });
    const view = viewOf(routeOf('Barrows/Strategies'), subject, 'barrows');
    const brief = (way) => [way.index, way.status, way.reasons.map(sentence)];

    expect(sentence(view.intro)).toBe('There are several different methods for travelling to Barrows. The best options, ordered from fast to slow, are:');
    expect(view.notes).toEqual([]);
    expect(view.source).toEqual({ page: 'Barrows/Strategies', section: 'Transportation', checkedAt: null });
    expect(brief(view.suggested)).toEqual([2, 'met', []]);
    expect(stepsOf(view.suggested)).toEqual([["minigame:minigame teleport"]]);
    expect(view.suggested.steps[0].methods[0]).toMatchObject({ name: "Minigame Teleport to Shades of Mort'ton", status: 'met', lines: [], unlocks: [] });
    expect(sentence(view.suggestReason)).toBe("The first way on the wiki's list that your account can use. The 2 ways listed before it are not known to be open to your account.");
    expect(view.others.map(brief)).toEqual([
      [0, 'unknown', []],
      [1, 'notChecked', ["GearScape has not checked what Mort'ton teleport needs against the wiki."]],
      [5, 'unknown', []],
      [8, 'notChecked', ['GearScape does not know what this way uses, so it is not checked.']],
    ]);
    expect(view.others[0].steps[0].methods.map((method) => [method.id, method.status])).toEqual([
      ['spell:barrows teleport', 'unmet'],
      ['item:barrows teleport (tablet)', 'unmet'],
      ['poh:portal', 'unknown'],
    ]);
    expect(view.others[0].steps[0].methods[2].unlocks).toEqual([{ id: 'travel:poh:portal@barrows', text: 'A portal in your house to this place', have: null }]);
    expect(view.others[0].steps[0].methods[2].lines.map(sentence)).toEqual(['Not known: A portal in your house to this place.']);
    expect(view.locked.map(brief)).toEqual([[3, 'unmet', []], [4, 'unmet', []], [6, 'unmet', []], [7, 'unmet', []]]);
    expect(linesOf(view.locked[0])).toEqual(['Morytania legs 3: not found in your synced bank.', 'Morytania legs 4: not found in your synced bank.']);
    expect(view.locked[1].steps[0].methods[0]).toMatchObject({ id: 'system:fairy ring', code: 'BKR', status: 'unmet' });
    expect(linesOf(view.locked[3])).toEqual(["Drakan's medallion: not found in your synced bank."]);
    expect(sentence(view.lockedReason)).toBe('4 more ways need unlocks.');
    expect(view.empty).toBeNull();
  });

  it('route: no way open gives ROUTE_NONE_OPEN', () => {
    const view = viewOf(routeOf('Corporeal Beast/Strategies'), account());
    expect(view.suggested).toBeNull();
    expect(view.suggestReason).toEqual(reason('ROUTE_NONE_OPEN'));
    expect(view.locked.map((way) => way.index)).toEqual([0]);
    expect(view.empty).toBeNull();
  });

  it('route: where every way is not checked the gap is GearScape\'s own, and ROUTE_NONE_CHECKED says so', () => {
    // A tablet the shipped table leaves not validated (no saved page ties it to Desert Treasure I),
    // and a way that names no method.
    const route = routeOfText('*A [[Lassar teleport (tablet)|Lassar tablet]] to the mountain.\n*Walk east from the bank.');
    const view = viewOf(route, account({ skills: skillsAt(99) }));
    expect(allWays(view).map((way) => way.status)).toEqual(['notChecked', 'notChecked']);
    expect(view.suggested).toBeNull();
    expect(view.suggestReason).toEqual(reason('ROUTE_NONE_CHECKED'));
    expect(view.suggestReason.provenance).toBe('RULE');
    // One way not known to be open to the account, or locked for it: the account's own words again.
    const unknown = viewOf(routeOfText('*A [[Lassar teleport (tablet)|Lassar tablet]] to the mountain.\n*Break a [[Barrows teleport (tablet)|tablet]].'), account({ skills: skillsAt(99), bank: null }));
    expect(allWays(unknown).map((way) => way.status)).toEqual(['notChecked', 'unknown']);
    expect(unknown.suggestReason).toEqual(reason('ROUTE_NONE_OPEN'));
  });

  it('route: a section of which no way is read says so, not that no way is open', () => {
    // The Wilderness page writes its ways as a table: nothing of it is read.
    const route = routeOfText('{| class="wikitable"\n! Teleport !! Level\n|-\n| [[Games necklace]] || 30\n|}');
    expect(route.ways).toEqual([]);
    const view = viewOf(route, account());
    expect(view.suggested).toBeNull();
    expect(view.suggestReason).toEqual(reason('ROUTE_NOT_READ', { page: 'Test Dungeon' }));
    expect(view.empty).toBeNull();
  });
});
