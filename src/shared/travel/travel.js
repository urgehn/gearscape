// Where a boss or a Slayer task is, and the ways there for one account (Getting there, D1, D12
// to D17, D19; plan 5.5 and 5.6).
//
// buildTravelShared() holds what the datasets say, once per change of them: the table of
// transport methods as ids, the places of every boss and the LocLines of every monster page, and,
// read when first asked for, the places of a Slayer task and the route of a page. buildTravel()
// holds one subject's places and routes against one account and gives the TravelView the
// renderer draws. A place the account cannot enter is folded with what it misses; a place whose
// access is not known stays in the list and says so. On a Konar task the assigned area decides,
// and the task's other places stand behind one fold. Data that has not arrived is named, and
// never said as "no place" or "no way".

import { evaluateReq } from '../requirements/evaluate.js';
import { reqReason } from '../requirements/reqReason.js';
import { reason } from '../setup/reasons.js';
import { isWildernessMaster, namesWilderness, tidyTaskName } from '../slayer/taskName.js';
import { parseLocLines, parseLocationTables, placeKey } from './places.js';
import { emptyRoute, evaluateRoute, resolveRoute } from './route.js';
import { parseWays, transportSection } from './sections.js';
import { buildTransportIndex } from './transports.js';

const WIKI_PAGES = 'https://oldschool.runescape.wiki/w/';
const BOSS_PREFIX = 'boss:';
const SLAYER_PREFIX = 'slayer:';
// A mode of a raid, by its catalogue name: "Chambers of Xeric: Challenge Mode".
const RAID_MODE = /^(.+): [^:]+ Mode$/;
// The datasets a view of each kind reads, in the order they are named.
const READS = { boss: ['boss-pages', 'gear-tables', 'travel-pages'], task: ['slayer-tasks', 'gear-tables', 'travel-pages'] };
const NO_FACTS = Object.freeze({ amount: null, multicombat: null, cannon: null, safespot: null });

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const entriesOf = (value) => (value instanceof Map ? [...value.values()] : listOf(value));
const isRoute = (found) => isObject(found?.route);

// A title as the wiki keeps it: '_' as a space, without its '#' part, single spaces, a capital
// first letter. '' for what is no title.
export function wikiTitle(text) {
  if (!isText(text)) return '';
  const title = text.replace(/_/g, ' ').replace(/#.*$/s, '').replace(/\s+/g, ' ').trim();
  return title.charAt(0).toUpperCase() + title.slice(1);
}

// → the URL of a wiki page, built as the setup panel builds it; null for no page.
export function wikiUrl(page) {
  const title = wikiTitle(page);
  return title === '' ? null : WIKI_PAGES + title.replaceAll(' ', '_').split('/').map(encodeURIComponent).join('/');
}

// A name as an area is compared with a place (D17): tidied as a task name, lower case, without a
// leading "the".
const areaKey = (text) => tidyTaskName(text).toLowerCase().replace(/^the /, '');

// --- What the datasets say -----------------------------------------------------------------------

// input: { bossPage, catalogue, slayer, gearTables, slayerTasks, travelPages, tables, index, quests }
//   bossPage: the rows of parseBossPage(), or null while boss-pages has not arrived (it says only
//   that: the places are the catalogue's); catalogue: the boss entries ([BossEntry] or a Map of
//   them), each with its `places`; slayer: the Slayer catalogue (its entry()); gearTables,
//   slayerTasks, travelPages: the values of those datasets, each null while it has not arrived;
//   tables: { transports, travelPages }; index: the wiki item index; quests (as built): the saved
//   quest names for parseWays and parseLocationTables, or null, so only links are read.
// → TravelShared (as built: what is read of a page or a task is read when first asked for, and kept)
//   { tindex, missing: [datasetName],
//     bosses: Map<bossKey, { key, name, strategyPage, places: [Place]|null }>,
//     monsterPlaces: Map<title, [Place]>,                 the LocLines of every page travel-pages holds
//     ownRoute(title) → { route } | { notHeld: title } | { noSection: title } | null,
//                                                         a gear-table or task page; null: not held
//     placeRoute(page) → { route } | { empty: [code, params] } | { missing: true } | { noPage: true },
//     placeAccess(page) → { req: Req|'unread', text } | null,   what the opening words of the page's
//                                                         section say entering the place takes
//     listed(title) → boolean,                            the list of travel-pages names the title
//     task(category) → { category, rows: [Place], held, monsterPages: [title], own } | null }
//   held: the task page's text is held (or it has none); own: ownRoute() of its task page, else of
//   the page of its special marked own (3a D5). It holds Maps and functions, and stays in the main
//   process.
export function buildTravelShared(input = {}) {
  const { bossPage = null, catalogue = null, slayer = null, gearTables = null, slayerTasks = null, travelPages = null, tables = null, index = null, quests = null } = input ?? {};
  const saved = Array.isArray(quests) ? quests : null;
  const tindex = buildTransportIndex(tables?.transports ?? null, { index });
  const missing = [
    ...(bossPage === null ? ['boss-pages'] : []),
    ...(gearTables === null ? ['gear-tables'] : []),
    ...(slayerTasks === null ? ['slayer-tasks'] : []),
    ...(travelPages === null ? ['travel-pages'] : []),
  ];

  const bosses = new Map();
  for (const boss of entriesOf(catalogue).filter(isObject)) {
    if (!isText(boss.key)) continue;
    bosses.set(boss.key, { key: boss.key, name: boss.name, strategyPage: isText(boss.strategyPage) ? boss.strategyPage : null, places: Array.isArray(boss.places) ? boss.places : null });
  }

  // The pages of the gear tables and the task pages, by their titles.
  const pageEntries = new Map();
  for (const value of [slayerTasks, gearTables]) {
    const pages = isObject(value?.pages) ? value.pages : {};
    for (const [title, entry] of Object.entries(pages)) if (isObject(entry)) pageEntries.set(wikiTitle(title), entry);
  }

  // The travel pages, under their own titles and every title that led to them.
  const travel = new Map();
  for (const entry of Object.values(isObject(travelPages?.pages) ? travelPages.pages : {}).filter(isObject)) {
    for (const title of [entry.title, ...listOf(entry.asked)].map(wikiTitle).filter(Boolean)) if (!travel.has(title)) travel.set(title, entry);
  }
  const titles = new Set(['places', 'konarAreas', 'monsterPages'].flatMap((name) => listOf(tables?.travelPages?.[name])).map(wikiTitle));
  const listed = (title) => titles.has(wikiTitle(title));

  // The LocLines of every page the dataset holds, as places, each place once a page.
  const monsterPlaces = new Map();
  for (const [title, entry] of travel) {
    const places = [];
    for (const line of parseLocLines(listOf(entry.locLines).filter((text) => typeof text === 'string').join('\n'))) {
      const key = placeKey(line);
      if (!places.some((place) => place.key === key)) places.push({ key, page: line.page, label: line.label, levels: line.levels, members: line.members });
    }
    monsterPlaces.set(title, places);
  }

  const routeOfSection = (section, page, checkedAt) => resolveRoute(parseWays(section.body, { quests: saved }), tindex, { page, section: section.heading, checkedAt });

  const owns = new Map();
  function ownRoute(title) {
    const key = wikiTitle(title);
    if (key === '') return null;
    if (!owns.has(key)) {
      const entry = pageEntries.get(key) ?? null;
      let found = null;
      if (entry !== null && typeof entry.content !== 'string') found = { notHeld: key };
      else if (entry !== null) {
        const section = transportSection(entry.content);
        found = section === null ? { noSection: key } : { route: routeOfSection(section, key, Number.isFinite(entry.checkedAt) ? entry.checkedAt : null) };
      }
      owns.set(key, found);
    }
    return owns.get(key);
  }

  const routes = new Map();
  function placeRoute(page) {
    const key = wikiTitle(page);
    if (key === '' || !titles.has(key)) return { noPage: true };
    if (!routes.has(key)) {
      const entry = travel.get(key) ?? null;
      let found;
      if (entry === null) found = travelPages === null ? { missing: true } : { empty: ['ROUTE_PAGE_NOT_HELD', { page: key }] };
      else if (!isObject(entry.section)) found = { empty: ['ROUTE_NO_SECTION', { page: entry.title }] };
      else found = { route: routeOfSection(entry.section, entry.title, Number.isFinite(travelPages?.checkedAt) ? travelPages.checkedAt : null) };
      routes.set(key, found);
    }
    return routes.get(key);
  }

  const tasks = new Map();
  function task(category) {
    const entry = typeof slayer?.entry === 'function' ? slayer.entry(category) : null;
    if (!isObject(entry) || !isText(entry.category)) return null;
    const key = entry.category.toLowerCase();
    if (!tasks.has(key)) {
      const page = isText(entry.taskPage) ? pageEntries.get(wikiTitle(entry.taskPage)) ?? null : null;
      const text = typeof page?.content === 'string' ? page.content : null;
      const monsterPages = listOf(entry.monsterPages).map((each) => each?.page).filter(isText);
      const rows = text === null ? [] : parseLocationTables(text, { monsterPages, quests: saved }).map((row) => ({ key: placeKey(row), ...row }));
      const ownPage = listOf(entry.specials).find((special) => special?.own === true && isText(special.page))?.page ?? null;
      const fromPage = isText(entry.taskPage) ? ownRoute(entry.taskPage) : null;
      tasks.set(key, {
        category: entry.category,
        rows,
        held: !isText(entry.taskPage) || text !== null,
        monsterPages,
        own: isRoute(fromPage) || ownPage === null ? fromPage : ownRoute(ownPage),
        // The pages of the entry's specials (3a D5): a boss's strategy page, a monster's own one.
        specials: listOf(entry.specials).filter((special) => isObject(special) && isText(special.page)).map((special) => ({ kind: special.kind ?? null, page: special.page })),
      });
    }
    return tasks.get(key);
  }

  // What the opening words of a place's own section say entering it takes (review of 2026-10-15
  // after Q1, finding 3: the God Wars Dungeon's "Accessing it requires …"), whichever route the
  // place is shown with. → { req: Req|'unread', text } | null.
  function placeAccess(page) {
    if (!isText(page)) return null;
    const found = placeRoute(page);
    return isRoute(found) && isObject(found.route.access) ? found.route.access : null;
  }

  return { tindex, missing, bosses, monsterPlaces, ownRoute, placeRoute, placeAccess, listed, task };
}

// --- One subject for one account -----------------------------------------------------------------

// The parts of a requirement a line is said for: an `all` opened down to what is no `all`.
const partsOf = (req) => (req?.t === 'all' ? listOf(req.of).flatMap(partsOf) : [req]);

// The lines of a requirement that is not met: one per part of it that is not.
function linesOf(req, ctx) {
  const parts = partsOf(req);
  return parts.filter((part) => evaluateReq(part, ctx).status !== 'met').map((part) => reqReason(part, ctx).reason);
}

// place: a Place (a Boss page line, a row of a task table, a LocLine, an area). own: the route of
// the subject's own page for its first place, else null. missing: the datasets the view found
// missing. → { view: PlaceView, status }: status, the answer of its access, folds the place when
// 'unmet' and keeps it with its lines when 'unknown'.
function placeView(place, shared, ctx, own, missing) {
  // The access of its row's notes and what its own page's section says entering it takes, both.
  const fromPage = typeof shared.placeAccess === 'function' ? shared.placeAccess(place.page) : null;
  const reqs = [place.access, fromPage?.req].filter(isObject);
  const access = reqs.length === 0 ? null : reqs.length === 1 ? reqs[0] : { t: 'all', of: reqs };
  const unreadAccess = fromPage?.req === 'unread' && isText(fromPage.text) ? [fromPage.text] : [];
  const status = access === null ? 'met' : evaluateReq(access, ctx).status;
  const found = isRoute(own) ? own : isText(place.page) ? shared.placeRoute(place.page) : { noPage: true };
  let route = null;
  if (isRoute(found)) route = evaluateRoute(found.route, ctx, { placeKey: place.key });
  else if (found.empty) route = emptyRoute(...found.empty);
  else if (found.missing) missing.add('travel-pages');
  else route = emptyRoute('ROUTE_NO_PAGE', { place: place.label });
  return {
    status,
    view: {
      key: place.key,
      page: isText(place.page) ? place.page : null,
      label: place.label,
      wikiUrl: isText(place.page) ? wikiUrl(place.page) : null,
      facts: isObject(place.facts) ? { ...NO_FACTS, ...place.facts } : { ...NO_FACTS },
      access: access === null || status === 'met' ? [] : linesOf(access, ctx),
      notes: [...listOf(place.notes).filter(isText), ...unreadAccess.filter((text) => !listOf(place.notes).includes(text))].map((text) => reason('PLACE_NOTE', { text })),
      route,
    },
  };
}

// The places of a group in their bands (Q3): those with a suggestion, then the other ones the
// account can enter, each band in the wiki's order.
const banded = (views) => [...views.filter((view) => view.route?.suggested), ...views.filter((view) => !view.route?.suggested)];

// lists: [{ monster, label, places: [Place] }] in the order to show; first: the place that takes
// the subject's own route; owns (review of 2026-10-15 after Q1, finding 7): Map<Place, route>, the
// first place of a monster that has a strategy page of its own, which takes that page's route;
// order: every place shown, in the wiki's order. → { groups, lockedPlaces, lockedReason }: the
// groups without the places that are folded, each folded place once, and the label of their fold.
// A group left empty is none.
function drawn(lists, { shared, ctx, first, own, owns = null, missing, order }) {
  const views = new Map();
  const of = (place) => {
    if (!views.has(place)) views.set(place, placeView(place, shared, ctx, owns?.get(place) ?? (place === first ? own : null), missing));
    return views.get(place);
  };
  const groups = lists.map(({ monster, label, places }) => ({
    monster,
    label,
    places: banded(places.map(of).filter(({ status }) => status !== 'unmet').map(({ view }) => view)),
  })).filter((group) => group.places.length > 0);
  const lockedPlaces = order.filter((place) => views.has(place) && views.get(place).status === 'unmet').map((place) => views.get(place).view);
  return { groups, lockedPlaces, lockedReason: lockedPlaces.length > 0 ? reason('PLACE_LOCKED', { n: lockedPlaces.length }) : null };
}

const missingOf = (kind, shared, missing) => READS[kind].filter((name) => shared.missing.includes(name) || missing.has(name));
const viewWith = (fields) => ({ notes: [], groups: [], elsewhere: null, lockedPlaces: [], lockedReason: null, ...fields });

function bossView(shared, key, ctx, accountId) {
  const boss = shared.bosses.get(key) ?? null;
  const missing = new Set();
  const name = boss?.name ?? key;
  const subject = { kind: 'boss', id: `${BOSS_PREFIX}${key}`, name, monster: null };
  const done = (fields) => ({ accountId, subject, ...viewWith(fields), missing: missingOf('boss', shared, missing) });
  let places = boss?.places ?? null;
  let own = boss?.strategyPage ? shared.ownRoute(boss.strategyPage) : null;

  // A mode of a raid is fought where its base raid is, and reached the same way (D1, D13).
  const base = RAID_MODE.exec(name ?? '')?.[1];
  const baseBoss = base ? [...shared.bosses.values()].find((each) => each.name === base) ?? null : null;
  if (baseBoss !== null) {
    if (Array.isArray(places) && places.length === 0) places = baseBoss.places;
    if (!isRoute(own) && baseBoss.strategyPage) own = shared.ownRoute(baseBoss.strategyPage);
  }

  const list = listOf(places).filter(isObject).map((place) => ({ ...place }));
  if (list.length > 0) {
    const order = list;
    return done(drawn([{ monster: null, label: null, places: list }], { shared, ctx, first: list[0], own: isRoute(own) ? own : null, missing, order }));
  }

  // No place: the boss alone with its own route, or with the page GearScape does not hold.
  const alone = { key: placeKey({ page: null, label: name }), page: null, label: name, notes: [] };
  if (isRoute(own)) return done({ groups: [{ monster: null, label: null, places: [placeView(alone, shared, ctx, own, missing).view] }] });
  // What has not arrived is no "no place".
  const knowsNone = Array.isArray(places) && (own !== null || !shared.missing.includes('gear-tables'));
  const notes = knowsNone ? [reason('PLACE_NONE', { subject: name })] : [];
  if (own?.notHeld) {
    const view = { ...placeView(alone, shared, ctx, null, missing).view, route: emptyRoute('ROUTE_PAGE_NOT_HELD', { page: own.notHeld }) };
    return done({ notes, groups: [{ monster: null, label: null, places: [view] }] });
  }
  return done({ notes });
}

// The places of a task without a table: those of its monster pages' LocLines, merged by place,
// each with the monster pages that list it.
function monsterPagePlaces(shared, monsterPages) {
  const merged = [];
  for (const page of monsterPages) {
    for (const place of shared.monsterPlaces.get(wikiTitle(page)) ?? []) {
      const found = merged.find((each) => each.key === place.key);
      if (found) {
        if (!found.monsters.includes(page)) found.monsters.push(page);
      } else {
        merged.push({ key: place.key, page: place.page, label: place.label, monsters: [page], facts: null, access: null, notes: [] });
      }
    }
  }
  return merged;
}

// places: the task's places in the wiki's order. → the lists of D16 without a picked monster: one
// list where no place is for a monster; else the places of the whole task, then one list per
// monster page a place is for, in the order of the task's monster pages.
function groupedByMonster(places, monsterPages) {
  if (!places.some((place) => listOf(place.monsters).length > 0)) return [{ monster: null, label: null, places }];
  const whole = places.filter((place) => listOf(place.monsters).length === 0);
  const lists = whole.length > 0 ? [{ monster: null, label: null, places: whole }] : [];
  for (const page of monsterPages) {
    const ofPage = places.filter((place) => listOf(place.monsters).includes(page));
    if (ofPage.length > 0) lists.push({ monster: page, label: page, places: ofPage });
  }
  return lists;
}

// A place of a Wilderness task that counts: its label or its page names the Wilderness, by the
// one reading of slayer/taskName.js. Another may lie in it too under a name of its own (the
// Revenant Caves); the fold says only that it does not name it.
const inWilderness = (place) => namesWilderness(`${place.label ?? ''} ${place.page ?? ''}`);

// The words of a route, lower case: its opening words, its ways and its closing notes.
const routeWords = (route) => [route?.intro, ...listOf(route?.ways).map((way) => way.text), ...listOf(route?.notes)].filter(isText).join(' ').toLowerCase().replace(/[‘’]/g, "'");
// A direction or a place word a label's remark opens with: "north of the Graveyard of Shadows".
const BEARING = /^(?:(?:north|south|east|west)(?:-?(?:east|west))?|near|in|inside|outside|beneath|below|above|by)\s+(?:of\s+)?(?:the\s+)?/;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The phrases a place may be named by in words: its label, the label without its remark and the
// remark (with and without its bearing), and its page; of at least four letters.
function phrasesOf(place) {
  const label = String(place.label ?? '').toLowerCase().replace(/[‘’]/g, "'");
  const remarks = [...label.matchAll(/\(([^()]+)\)/g)].map((match) => match[1]);
  const all = [label, label.replace(/\([^()]*\)/g, ' '), ...remarks, ...remarks.map((remark) => remark.trim().replace(BEARING, '')), String(place.page ?? '').toLowerCase()];
  return [...new Set(all.map((phrase) => phrase.replace(/\s+/g, ' ').trim()).filter((phrase) => phrase.length >= 4))];
}
// places: the places shown, in the wiki's order. route: a task's own route. → the first place
// that a phrase of its own, which no other place shares, names in the route's words (Green
// dragon/Strategies names the Graveyard of Shadows, the second row; review of 2026-10-15,
// finding 12); null where none does, and the first place takes the route as before (D1).
function namedPlace(places, route) {
  if (places.length < 2) return null;
  const text = routeWords(route);
  const phrases = places.map(phrasesOf);
  const owners = new Map();
  phrases.forEach((list, i) => list.forEach((phrase) => owners.set(phrase, new Set([...(owners.get(phrase) ?? []), i]))));
  const named = (phrase) => owners.get(phrase).size === 1 && new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(phrase)}(?![a-z0-9])`).test(text);
  const at = phrases.findIndex((list) => list.some(named));
  return at < 0 ? null : places[at];
}

// The route of a monster's own strategy page: a boss of the catalogue of that name, or a special
// of the entry whose page is the monster's ("Vorkath/Strategies"); the first such page whose
// section GearScape holds. → { route } | null.
const STRATEGIES = /\/Strategies$/i;
function strategyRoute(shared, read, monster) {
  const name = wikiTitle(monster);
  const pages = [
    ...[...shared.bosses.values()].filter((each) => wikiTitle(each.name) === name && isText(each.strategyPage)).map((each) => each.strategyPage),
    ...listOf(read?.specials).map((special) => special.page).filter((page) => isText(page) && wikiTitle(page.replace(STRATEGIES, '')) === name),
  ];
  for (const page of new Set(pages)) {
    const found = shared.ownRoute(page);
    if (isRoute(found)) return found;
  }
  return null;
}

// The places of a picked monster (D16): its own rows of the task; else its own page's LocLines,
// each matched to the task's rows by place key (the row giving its facts, access and notes);
// else null.
function pickedPlaces(shared, picked, places, taskRows) {
  const own = places.filter((place) => listOf(place.monsters).includes(picked));
  if (own.length > 0) return own;
  const lines = shared.monsterPlaces.get(wikiTitle(picked)) ?? [];
  if (lines.length === 0) return null;
  return lines.map((line) => {
    const row = taskRows.find((each) => each.key === line.key);
    return { key: line.key, page: line.page, label: line.label, facts: row?.facts ?? null, access: row?.access ?? null, notes: row?.notes ?? [] };
  });
}

function taskView(shared, category, monster, ctx, facts, accountId) {
  const missing = new Set();
  const read = shared.task(category);
  const subject = { kind: 'task', id: `${SLAYER_PREFIX}${String(read?.category ?? category ?? '').toLowerCase()}`, name: read?.category ?? category ?? null, monster: null };
  const done = (fields) => ({ accountId, subject, ...viewWith(fields), missing: missingOf('task', shared, missing) });
  if (read === null) return done({});

  const { rows: taskRows, held, monsterPages, own } = read;
  const fromMonsters = taskRows.length === 0;
  const places = fromMonsters ? monsterPagePlaces(shared, monsterPages) : taskRows;
  if (fromMonsters && shared.missing.includes('travel-pages')) missing.add('travel-pages');
  // Whether the data at hand can say that there is no place: everything it would be read from is here.
  const knowsNone = held && !shared.missing.includes('slayer-tasks') && !shared.missing.includes('travel-pages');
  const ownRoute = isRoute(own) ? own : null;
  const notes = [];

  const picked = isText(monster) && monsterPages.includes(monster) ? monster : null;
  subject.monster = picked;
  let lists;
  if (picked === null) {
    lists = places.length > 0 ? groupedByMonster(places, monsterPages) : [];
  } else {
    const ofPicked = pickedPlaces(shared, picked, places, taskRows);
    if (ofPicked !== null) {
      lists = [{ monster: picked, label: picked, places: ofPicked }];
    } else if (places.length > 0) {
      // What the monster's own page says is not known while travel-pages has not arrived: the
      // dataset is named, and nothing is said of the places (review of 2026-10-15, finding 8).
      // A task without a table has its places from its other monsters' pages, not for the task.
      if (shared.missing.includes('travel-pages')) missing.add('travel-pages');
      else notes.push(reason(fromMonsters ? 'PLACE_FROM_OTHER_MONSTERS' : 'PLACE_TASK_WIDE', { monster: picked }));
      lists = [{ monster: null, label: null, places }];
    } else {
      if (knowsNone) notes.push(reason('PLACE_NONE', { subject: picked }));
      lists = [];
    }
  }
  // What is shown, in the wiki's order: without a pick every place of the task is in a group.
  const shown = picked === null ? places : [...new Set(lists.flatMap((list) => list.places))];
  // The place the task's own section is the route of: the one its words name, else the first.
  const first = (ownRoute === null ? null : namedPlace(shown, ownRoute.route)) ?? (shown.includes(places[0]) ? places[0] : shown[0] ?? null);
  // The first place of a monster that has a strategy page of its own (a boss of the catalogue, a
  // special monster of the entry) takes that page's route, as the boss's own page gives it (D1;
  // review of 2026-10-15 after Q1, finding 7): the place its words name, else the first.
  const owns = new Map();
  for (const list of lists) {
    const route = isText(list.monster) ? strategyRoute(shared, read, list.monster) : null;
    const place = route === null ? null : namedPlace(list.places, route.route) ?? list.places[0] ?? null;
    if (place !== null && !owns.has(place)) owns.set(place, route);
  }
  const ownOf = (place) => owns.get(place) ?? (place === first ? ownRoute : null);

  // Konar's area decides (D17): the places it names (every row of the area: a dungeon and its
  // upper level, review of 2026-10-15, finding 6), the task's other places behind a fold.
  const area = tidyTaskName(facts?.call?.location ?? facts?.location ?? '');
  if (area !== '') {
    const master = tidyTaskName(facts?.call?.master ?? facts?.master ?? '') || null;
    const candidates = shown.length > 0 ? shown : places;
    const page = shared.listed(area) ? area : null;
    const inArea = candidates.filter((place) => areaKey(place.label) === areaKey(area) || (isText(place.page) && areaKey(place.page) === areaKey(area)));
    const assigned = inArea.length > 0 ? inArea : [{ key: placeKey({ page, label: area }), page, label: area, facts: null, access: null, notes: [] }];
    const others = candidates.filter((place) => !assigned.includes(place));
    const main = drawn([{ monster: null, label: null, places: assigned }], { shared, ctx, first: assigned.includes(first) ? first : null, own: ownRoute, owns, missing, order: assigned });
    const rest = others.map((place) => placeView(place, shared, ctx, ownOf(place), missing).view);
    return done({
      notes: [reason('PLACE_ASSIGNED', { area, master }), ...notes],
      groups: main.groups,
      elsewhere: rest.length > 0 ? { places: rest, reason: reason('PLACE_ELSEWHERE', { n: rest.length, area }) } : null,
      lockedPlaces: main.lockedPlaces,
      lockedReason: main.lockedReason,
    });
  }

  // A Wilderness task counts in the Wilderness alone (review of 2026-10-15, finding 5): the
  // places that name the Wilderness stay, the others stand behind one fold that says why. Its note
  // names Krystilia only where the sync names her (the stage 3b part 1 plan, D3); a task with a
  // location took Konar's way above.
  if (facts?.wilderness === true && shown.length > 0) {
    const master = tidyTaskName(facts?.call?.master ?? facts?.master ?? '');
    const kept = lists.map((list) => ({ ...list, places: list.places.filter(inWilderness) }));
    const order = shown.filter(inWilderness);
    const main = drawn(kept, { shared, ctx, first: order.includes(first) ? first : null, own: ownRoute, owns, missing, order });
    const rest = shown.filter((place) => !inWilderness(place)).map((place) => placeView(place, shared, ctx, ownOf(place), missing).view);
    return done({
      notes: [...(isWildernessMaster(master) ? [reason('WILDERNESS_TASK', { master })] : []), ...notes],
      ...main,
      elsewhere: rest.length > 0 ? { places: rest, reason: reason('PLACE_OUTSIDE_WILDERNESS', { n: rest.length }) } : null,
    });
  }

  if (shown.length === 0 && picked === null) {
    // No place: the task alone with its own route, as a boss without one.
    if (ownRoute !== null) {
      const alone = { key: placeKey({ page: null, label: read.category }), page: null, label: read.category, notes: [] };
      return done({ groups: [{ monster: null, label: null, places: [placeView(alone, shared, ctx, ownRoute, missing).view] }] });
    }
    return done({ notes: knowsNone ? [reason('PLACE_NONE', { subject: read.category })] : [] });
  }
  return done({ notes, ...drawn(lists, { shared, ctx, first, own: ownRoute, owns, missing, order: shown }) });
}

// shared: buildTravelShared(). subject: { kind: 'boss', key } | { kind: 'task', category }.
// monster: the monster page picked for a task, or null (one that is no monster page of the task
// is ignored). account: the account on screen. reqCtx: reqContext() of setup/context.js. task:
// the account's TaskFacts (3a) where its task is this category, for Konar's area; else null.
// → TravelView (plan 5.6).
export function buildTravel(shared, { subject, monster = null, account = null, reqCtx, task = null } = {}) {
  const accountId = account?.id ?? null;
  if (subject?.kind === 'boss') return bossView(shared, subject.key, reqCtx, accountId);
  return taskView(shared, subject?.category, monster, reqCtx, task, accountId);
}

// view: a TravelView. → ROUTE_HINT of the first place that has a suggestion (Konar's when
// assigned), with the first open method of each of its steps that is no connector, a fairy
// ring with its code; null without one.
export function travelHint(view) {
  const place = listOf(view?.groups).flatMap((group) => listOf(group.places)).find((each) => each.route?.suggested);
  if (!place) return null;
  const methods = listOf(place.route.suggested.steps)
    .map((step) => listOf(step.methods).find((method) => method.status === 'met' && !method.connector))
    .filter(Boolean)
    .map((method) => (isText(method.code) ? `${method.name} ${method.code}` : method.name));
  return methods.length === 0 ? null : reason('ROUTE_HINT', { methods, place: place.label });
}
