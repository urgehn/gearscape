// Builds src/shared/data/wear-requirements.json: what each item the Upgrades part can offer asks of
// the one who wears it (the stage 3b part 2 plan, 3.4), read from the item's saved wiki page. Run it
// when the pages were saved anew, or when the lists hold another item:
//
//   node scripts/data/build-wear-requirements.mjs --saved <dir> [--out <file>]
//
// <dir> is the stable copy of the saved data; --out defaults to the file in src/shared/data.
// Nothing is fetched. The items are those of the worn lists the app builds for the bosses outside the
// Wilderness and for Hellhounds, as far as one can buy them or a milestone gives them: the titles of
// upgrade-pages.json and the items whose page was saved before. One row stands for a page, with every
// name its item has in the lists ("Abyssal dagger" and "Abyssal dagger (p++)").
//
// A row holds
//   requires   the requirement of the app's model (src/shared/requirements/evaluate.js), null where
//              nothing is asked or the page is silent
//   page, sentence   the wiki page and its own words, as wear-sentences.mjs reads them
//   says       'requirement', 'none' (the page says outright that nothing is needed) or 'nothing' (the
//              page does not speak of it: the sentence is null)
//   note       the page's words on something the model does not hold, where there are any
//   reviewed   whether the row was read against its sentence, one by one and not by the script. A new
//              row and one whose content changed say false: read them, then write true into the table.
//              A run over the same data keeps the true of an unchanged row, so it writes the same file
//              again.
//
// wear-sentences.mjs proposes a row. Where its patterns cannot read the page, or where a second
// sentence asks for more, OVERRIDES below says what the page says, and why. No level and no quest
// stands there without the sentence that names it: validate-curated.mjs holds every row to its page.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCache } from '../../src/main/cache.js';
import { createEngines } from '../../src/main/engines.js';
import { createHttp } from '../../src/main/http.js';
import { DEFAULT_SETTINGS } from '../../src/main/settings.js';
import { createDatasets, datasetDefinitions } from '../../src/main/wiki/index.js';
import { describeReq } from '../../src/shared/requirements/evaluate.js';
import { buildWikiItemIndex, normaliseItemRows } from '../../src/shared/items/wikiIndex.js';
import { fitsList, offeredSlot } from '../../src/shared/upgrades/upgrades.js';
import { offlineNetwork, syntheticAccount } from '../dry-run.mjs';
import { mainGate } from '../main-gate.mjs';
import { readBossKeys } from './build-boss-keys.mjs';
import { stripText, updateSidecar, withEvidence } from './evidence.mjs';
import { loadSaved, savedRoot } from './saved.mjs';
import { datasetValues, readQuestNames, readTravelList, writeDatasetCache } from './seed-cache.mjs';
import { milestoneQuestsOf, readTables, savedData, wearPagesOf } from './validate-curated.mjs';
import { proposeWear } from './wear-sentences.mjs';

const DEFAULT_OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data/wear-requirements.json');

const ABOUT = 'What an item asks of the one who wears it (stage 3b part 2 plan, 3.4), one row for each wiki page of an item the Upgrades part can offer, which quotes that page, or the page of its set where its own is not saved. says is requirement, none (the page says outright that nothing is needed) or nothing (the page does not speak of it); requires is null for the last two. sentence is the page\'s own words, which scripts/data/validate-curated.mjs holds to the saved page. A level to make, to buy, to catch or to charge an item is no requirement to wear it. The app reads only the rows that say reviewed: true. Written by scripts/data/build-wear-requirements.mjs.';

// The lists hold 397 such items today whose page, or the page of whose set, is saved. Far fewer means that the selection broke, and the
// table that is already there is worth more than what would be written.
const MIN_PAGES = 300;

// The pages of items the lists offer that no saved file holds, and of which no saved page of a set or a family
// says what wearing them asks (looked for on 2026-12-12 over every saved text): they get no row until they are
// fetched, and the Upgrades list hides them and counts them (ruling 4). Any other page without a row is a fault.
export const WAITING = [
  'Blade of Saeldor', 'Dragonfire shield', 'Eye of Ayak', 'Rosewood blowpipe', 'Sanguinesti staff', 'Scythe of Vitur', 'Serpentine helm', 'Tome of Earth',
  'Tome of Fire', 'Tome of Water', 'Toxic Staff of the Dead', 'Trident of the Swamp', "Tumeken's shadow", 'Venator bow', 'Warped sceptre',
];

// unread: the pages of buildWearRequirements() that get no row. waiting: WAITING. → the faults: a page without
// a row that does not wait, and a page that waits for nothing.
export function unreadFaults(unread, waiting = WAITING) {
  return [
    ...unread.filter((page) => !waiting.includes(page)).map((page) => `"${page}" has no row, and its page is not saved: fetch it, or name it among the pages that wait`),
    ...waiting.filter((page) => !unread.includes(page)).map((page) => `"${page}" waits to be fetched, and no item lacks its row for it: take it off the list`),
  ];
}

// The activities whose lists are read besides the bosses.
const ALSO = ['slayer:hellhounds'];

const skill = (name, level) => ({ t: 'skill', skill: name, level });
const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const all = (...of) => ({ t: 'all', of });

// What a page says where the patterns do not read it, by the title of the page. Each entry names only
// the fields it sets; the reason stands above it.
export const OVERRIDES = {
  // The four rings of Desert Treasure II: the sentence asks for a kill, which no level or quest stands
  // beside, and says where it is made. The quest need not be finished, only its boss killed, so it is
  // a part of the quest: met once it is finished, not met before it is begun.
  ...Object.fromEntries([['Bellator ring', 'the Whisperer'], ['Magus ring', 'Duke Sucellus'], ['Ultor ring', 'Vardorvis'], ['Venator ring', 'the Leviathan']].map(([page, boss]) => [page, {
    requires: quest('Desert Treasure II - The Fallen Empire', 'partial'),
    sentence: `The ring requires players to have killed ${boss} at least once to wear, which is done during Desert Treasure II - The Fallen Empire`,
    says: 'requirement',
  }])),
  // Two sentences, one for the level and one for the quest. The quest of the first is how the helm is got.
  'Helm of Neitiznot': {
    requires: all(skill('defence', 55), quest('The Fremennik Isles')),
    sentence: 'The Helm of Neitiznot is a helmet awarded to players upon completing The Fremennik Isles quest and requires a Defence level of 55 to wear. While it is tradeable, players may only equip the helm if they have completed The Fremennik Isles quest.',
  },
  // The quest stands behind the two levels: "as well as having started Dragon Slayer I".
  'Ancient wyvern shield': {
    requires: all(skill('magic', 70), skill('defence', 75), quest('Dragon Slayer I', 'started')),
    sentence: 'The ancient wyvern shield is a magical shield requiring a Magic level of 70 and a Defence level of at least 75 to equip, as well as having started Dragon Slayer I.',
  },
  'Dragonfire ward': {
    requires: all(skill('ranged', 70), skill('defence', 75), quest('Dragon Slayer I', 'started')),
    sentence: 'The dragonfire ward is a ranged shield requiring a Ranged level of 70 and a Defence level of 75 to equip, as well as having started Dragon Slayer I.',
  },
  // The page speaks of what getting them asks, the levels of Recipe for Disaster among it. That is the
  // business of the milestone; once they are there, nothing is asked to put them on.
  'Barrows gloves': {
    requires: null,
    sentence: 'While these gloves lack a Defence requirement, they cannot be acquired at 1 Defence due to the levels required to complete and experience gained from completing the necessary quests to complete Recipe for Disaster.',
    says: 'none',
  },
  // The sentence that asks for the level has no word for wearing. The Barbarian Training before it is what
  // making the hasta needs, and the page asks for none to wield it, unlike that of the Dragon hasta.
  // Its page asks Barbarian Training of whoever makes it, not in so many words of whoever wields it, as the
  // pages of the Dragon hasta and the Dragon hunter lance do: the level stands, and the training is shown in
  // its page's words, until the wiki is read again.
  'Zamorakian hasta': {
    requires: skill('attack', 70),
    sentence: 'Like the Zamorakian spear, the hasta requires an Attack level of 70.',
    says: 'requirement',
    // Its words up to the payment, which an ironman reads no word of (ruling 5).
    note: 'The Zamorakian hasta is a one-handed spear made by taking a Zamorakian spear to Otto Godblessed after completing the Fishing and Smithing parts of the Barbarian Training miniquest',
  },
  // The training of the two gnomes is no quest, so the model does not hold it.
  'Heavy ballista': { note: "Players must also accept both Duke and Daero's training in order to make use of it, unlike the light ballista." },
  // Of one kind of group alone, and of a kill: nothing the page asks of every player.
  'Berserker ring': { note: 'Group Ironmen who do not have individual prestige require at least 1 Dagannoth Rex kill before they are able to wear this item.' },
  // The harpoon's one sentence of it rules out an Attack level, not every need, so the page does not say
  // outright that nothing is needed (ruling 4): it names no requirement, and the sentence goes with the row.
  // Its 33 Hunter is to catch the kebbit.
  'Barb-tail harpoon': {
    requires: null,
    sentence: null,
    says: 'nothing',
    note: 'Its ability to be wielded makes it a more convenient option for early-game players as it saves one inventory space and does not have a minimum Attack level requirement, unlike the highly sought after dragon harpoon.',
  },
  // The pages of the top and the robe are not saved; the page of their set says what wearing them asks, for
  // the elite ones as for the others (ruling 4: the page of the set). Pest Control's points are how they are
  // got, the business of the milestones.
  ...Object.fromEntries(['Void knight top', 'Void knight robe'].map((page) => [page, {
    requires: all(...['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic'].map((name) => skill(name, 42)), skill('prayer', 22)),
    page: 'Void Knight equipment',
    sentence: 'To buy or equip any of the items (besides the seal), a player must have 42 Attack, Strength, Defence, Hitpoints, Ranged, and Magic, along with 22 Prayer.',
    says: 'requirement',
  }])),
  ...Object.fromEntries(['Elite void top', 'Elite void robe'].map((page) => [page, {
    requires: all(...['attack', 'strength', 'defence', 'magic', 'hitpoints', 'ranged'].map((name) => skill(name, 42)), skill('prayer', 22)),
    page: 'Elite Void Knight equipment',
    sentence: 'Like regular Void Knight equipment, Elite Void requires the following skills to be worn: 42 Attack, Strength, Defence, Magic, Hitpoints and Ranged, as well as 22 Prayer.',
    says: 'requirement',
  }])),
  // "No requirements" in other words than the patterns know.
  'Obsidian cape': {
    sentence: 'Due to its lack of requirements and high defensive bonuses, it is a popular choice for players who lack a fire cape or a Cape of Accomplishment.',
    says: 'none',
  },
  'Rock-shell gloves': {
    sentence: "Players don't require any stats or need any quests completed in order to wear the boots or gloves, unlike the other pieces of the Rock-shell armour set.",
    says: 'none',
  },
};

// --- the items --------------------------------------------------------------------------------

// The names of the items a milestone is had by, at any depth of its requirement.
const namesHad = (have) => [...(have?.names ?? []), ...(have?.of ?? []).flatMap(namesHad)];

// saved: loadSaved()'s answer. → [{ name, page }], every single item of the worn lists that the Upgrades
// list could offer (offeredSlot() and fitsList() of src/shared/upgrades/upgrades.js: no ammunition, and no
// weapon spent as it is used) and that can be traded or that a milestone gives, by the name the lists give
// it and the page the item index gives it, sorted by name. Every part of a cell is read, not only the first
// one the list offers today: a cell the wiki writes anew can put the second first. An item can be traded
// when any version of its page can: the wiki names a Toxic blowpipe by its charged version, and what is
// bought is the empty one (tradeOf() of context.js). The lists are the app's own, built for an invented
// account over the saved data; which items they hold does not hang on the account.
export async function upgradeCandidates(saved, { now = Date.now() } = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'gearscape-wear-requirements-'));
  try {
    const values = await datasetValues(saved, { now });
    await writeDatasetCache(folder, values, now);
    const index = buildWikiItemIndex({ itemRows: values['item-index']?.rows ?? null, equipment: values.equipment, aliases: values.aliases, mapping: values.mapping });
    const datasets = createDatasets({
      http: createHttp({ fetchImpl: offlineNetwork().fetchImpl, userAgent: 'offline' }),
      cache: createCache(folder),
      defs: datasetDefinitions({ travelTitles: readTravelList(), questNames: readQuestNames(), pauseMs: 0 }),
    });
    const account = syntheticAccount('mid', now);
    const engines = createEngines({
      gate: mainGate(datasets),
      store: { get: (id) => (id === account.id ? account : null), setManual: async () => null },
      settings: { get: () => ({ ...DEFAULT_SETTINGS, setupMode: 'recommended' }) },
      tables: { ...readTables(), bossKeys: readBossKeys() },
    });

    const itemRows = normaliseItemRows(saved.itemRows).rows;
    const rowOf = new Map(itemRows.flatMap((row) => row.ids.map((id) => [id, row])));
    const traded = new Set(itemRows.filter((row) => row.tradeable === true).map((row) => row.page));
    const given = new Set(readTables().milestones.rows.flatMap(({ have }) => namesHad(have)).map((name) => name.toLowerCase()));
    const { rows } = await engines.bosses(account.id);
    const activities = [...rows.filter((row) => row.hasSetup && (row.wilderness?.zone ?? null) !== 'in').map((row) => row.activityId), ...ALSO];
    const found = new Map();
    for (const activityId of activities) {
      const first = await engines.setup(account.id, { activityId });
      for (const { id: variantId } of first?.variants ?? []) {
        const view = await engines.setup(account.id, { activityId, variantId });
        for (const [list, { rows: cells }] of Object.entries(view?.result?.slots ?? {})) {
          if (offeredSlot(list) === null) continue;
          for (const { ref } of (cells ?? []).flatMap((cell) => cell.parts ?? []).flatMap((part) => part.tiers ?? []).flatMap((tier) => tier.alts ?? [])) {
            // The view names an item by the id it is shown by, which need not be the version that is worn.
            const item = ref?.kind === 'item' ? rowOf.get(ref.id) : undefined;
            if (item === undefined || !index.idsOfPage(item.page).some((id) => fitsList(index, list, id))) continue;
            if (traded.has(item.page) || given.has(item.page.toLowerCase())) found.set(ref.wikiName, item.page);
          }
        }
      }
    }
    return [...found].map(([name, page]) => ({ name, page })).sort((a, b) => byCodeUnit(a.name, b.name));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

// By code unit, not by the locale of the machine: the file must come out the same everywhere.
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// --- the table --------------------------------------------------------------------------------

const contentOf = ({ requires, page, sentence, says, note = null }) => JSON.stringify([requires, page, sentence, says, note]);

// candidates: [{ name, page }]. pages: Map<title, { title, timestamp, content }> (wearPagesOf), a page also
// under each title the wiki redirected to it. quests: the names of the quests. overrides: OVERRIDES.
// before: the table as it stands, or null.
// → { table, also, unread }: the table; per page the later sentences that ask for something the row
// does not hold, for the person who reads it; and the pages that are not saved, which get no row.
// A row is named by the title the wiki answered with ("Dragon shortsword" for "Dragon sword"), which the
// app finds an item by once the item index takes the new title too. A name stands once however it is
// written ("amethyst dart"). An item whose own page is not saved gets a row where an override quotes
// another saved page: of its set or of its family (ruling 4).
export function buildWearRequirements({ candidates, pages, quests, overrides = OVERRIDES, before = null }) {
  const names = new Map();
  for (const { name, page } of candidates) {
    const known = names.get(page) ?? [];
    if (!known.some((each) => each.toLowerCase() === name.toLowerCase())) names.set(page, [...known, name]);
  }
  const reviewed = new Set((before?.rows ?? []).filter((row) => row.reviewed === true).map(contentOf));
  const readable = (page) => pages.has(page) || pages.has(overrides[page]?.page);
  const unread = [...names.keys()].filter((page) => !readable(page)).sort(byCodeUnit);
  const also = new Map();
  let newest = '';

  const rows = [...names.keys()].filter(readable).sort(byCodeUnit).map((page) => {
    const saved = pages.get(page) ?? null;
    const { also: later, ...proposed } = saved === null ? { also: [], requires: null, sentence: null, says: 'nothing' } : proposeWear(saved.content, { quests });
    const { requires, sentence, says, note, page: quoted } = { page: saved?.title ?? page, ...proposed, ...(overrides[page] ?? {}) };
    if (overrides[page] === undefined && later.length > 0) also.set(page, later);
    const day = (pages.get(quoted)?.timestamp ?? saved?.timestamp ?? '').slice(0, 10);
    if (day > newest) newest = day;
    const row = { names: names.get(page), requires, page: quoted, sentence, says, ...(note === undefined ? {} : { note }) };
    return { ...row, reviewed: reviewed.has(contentOf(row)) };
  });
  // The day of the newest revision a row was read from.
  return { table: { generatedAt: newest, about: ABOUT, rows }, also, unread };
}

// One row to a line, so that a page that changed shows in a diff as its row.
function fileText({ generatedAt, about, rows }) {
  const spaced = (value) => {
    if (Array.isArray(value)) return `[${value.map(spaced).join(', ')}]`;
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    return `{ ${Object.entries(value).map(([key, each]) => `${JSON.stringify(key)}: ${spaced(each)}`).join(', ')} }`;
  };
  return `{\n  "generatedAt": ${JSON.stringify(generatedAt)},\n  "about": ${JSON.stringify(about)},\n  "rows": [\n${rows.map((row) => `    ${spaced(row)}`).join(',\n')}\n  ]\n}\n`;
}

async function main(argv) {
  const root = savedRoot(argv);
  const outAt = argv.indexOf('--out');
  const out = outAt === -1 ? DEFAULT_OUT : argv[outAt + 1];
  if (typeof out !== 'string' || out === '' || out.startsWith('--')) throw new Error('--out needs the file to write');

  const saved = loadSaved(root);
  const pages = wearPagesOf(saved);
  if (pages === null) throw new Error('the lead sections of the upgrade candidates are not saved; nothing written');
  // The file ships stripped of its sentences and notes (licensing "2A"); the reviewed-hash below is
  // taken over the whole row, so the table that is already there is read back with its prose put back
  // from the evidence sidecar (scripts/data/evidence.mjs).
  const before = existsSync(out) ? withEvidence('wear-requirements.json', JSON.parse(readFileSync(out, 'utf8'))) : null;
  const quests = milestoneQuestsOf(savedData(saved), readTables().questNames) ?? [];
  const candidates = await upgradeCandidates(saved);
  const { table, also, unread } = buildWearRequirements({ candidates, pages, quests, before });
  if (table.rows.length < MIN_PAGES) throw new Error(`${table.rows.length} pages read, expected at least ${MIN_PAGES}; nothing written`);
  for (const page of Object.keys(OVERRIDES).filter((title) => !candidates.some((candidate) => candidate.page === title) || unread.includes(title))) console.log(`an override without a row: ${page}`);
  for (const page of unread) console.log(`the page is not saved, so it gets no row: ${page}`);
  const faults = unreadFaults(unread);
  for (const fault of faults) console.error(fault);
  for (const row of table.rows.filter((each) => !each.reviewed)) {
    console.log(`to read: ${row.names.join(', ')} [${row.says}${row.requires === null ? '' : `: ${describeReq(row.requires)}`}] ${row.sentence ?? ''}`);
    for (const sentence of also.get(row.page) ?? []) console.log(`    it also says: ${sentence}`);
  }

  // Write the file without its sentences and notes, and keep the removed prose in the evidence
  // sidecar: the bundle ships no verbatim wiki text (licensing "2A"), the validators read it back.
  const { text, entries } = stripText('wear-requirements.json', fileText(table));
  writeFileSync(path.resolve(out), text);
  updateSidecar('wear-requirements.json', entries, undefined, { builtAt: new Date().toISOString().slice(0, 10) });
  console.log(`${table.rows.length} rows written (prose to the evidence sidecar), ${table.rows.filter((row) => !row.reviewed).length} to read → ${path.resolve(out)}`);
  if (faults.length > 0) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above without writing anything.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
