// Checks the table of transport methods (src/shared/data/transports.json, Getting there D7 and
// D27) against the whole saved wiki data:
//
//   node scripts/data/validate-transports.mjs --saved <dir>
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout). It builds
// the table's index on the saved item index, reads the travel section of every saved page that
// has one (the strategy and other gear-table pages, the Slayer task pages, and the place and
// monster pages of the dataset travel-pages once they are saved), and resolves every link and
// fairy ring code of every way through the route code's own resolveRef. Problems, each on its own
// line, then "N problems", with exit 1 when there is one:
//   - an entry of the table that resolves to no item;
//   - a row, or a destination of one, that no way of the saved sections names (D7);
//   - an entry of notWays that begins no way, or more than one, of its page's saved section;
//   - a spell whose book or level differs from its row of the infobox_spell bucket, once that is
//     saved (request R1 of the plan's Q1);
//   - the shape of the table and the evidence of D27: every quote on the plain text of its saved
//     page, every leaf of a requirement named in one, validated: true refused with a problem, and a
//     row whose quotes back it all named where it says false.
// Printed without failing: how many ways name a method (all, and by source); the transport-like
// links no row resolves, most often first; the links that name a row only in another case of a
// later letter (read as that row, not checked); the links the rule of tablets takes (D7); the parts of a
// row with destinations that name none; the connectors; and the rows, destinations and codes by
// kind and by validated. Nothing is fetched and nothing is written.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bucketSpellbook, validateTransports } from '../../src/shared/data/validate.js';
import { parseWays, transportSection } from '../../src/shared/travel/sections.js';
import { buildTransportIndex, linkKey, resolveRef } from '../../src/shared/travel/transports.js';
import { readFullTable } from './evidence.mjs';
import { savedData } from './validate-curated.mjs';
import { loadSaved, savedRoot } from './saved.mjs';

const TABLE_FILE = 'transports.json';
const SOURCES = ['strategy', 'task', 'place'];
// A link whose target holds one of these words is like a transport: one no row resolves is listed.
const TRANSPORT_WORDS = [
  'teleport', 'ring', 'necklace', 'amulet', 'tablet', 'fairy', 'spirit tree', 'glider', 'charter', 'minecart', 'canoe', 'boat', 'portal', 'cape',
  'obelisk', 'lever', 'scroll', 'medallion', 'talisman', 'pendant', 'whistle', 'boots', 'legs', 'cloak',
];

const listOf = (value) => (Array.isArray(value) ? value : []);
const percent = (part, whole) => (whole === 0 ? 0 : Math.floor((100 * part) / whole));
const titleOf = (target) => {
  const title = target.replace(/_/g, ' ').replace(/#.*$/s, '').replace(/\s+/g, ' ').trim();
  return title.charAt(0).toUpperCase() + title.slice(1);
};

// strategyPages, taskPages, placePages: [{ title, content }] (a page without text is passed over).
// → [{ source: 'strategy'|'task'|'place', title, heading, parsed }]: every page that has a travel
// section (transportSection), with its ways read as the app reads them (parseWays). A page given
// under two sources is read once, under the first.
export function transportSections({ strategyPages = [], taskPages = [], placePages = [], quests = [] } = {}) {
  const seen = new Set();
  const sections = [];
  for (const [source, pages] of [['strategy', strategyPages], ['task', taskPages], ['place', placePages]]) {
    for (const page of listOf(pages)) {
      if (typeof page?.content !== 'string' || seen.has(page.title)) continue;
      seen.add(page.title);
      const section = transportSection(page.content);
      if (section !== null) sections.push({ source, title: page.title, heading: section.heading, parsed: parseWays(section.body, { quests }) });
    }
  }
  return sections;
}

// spellRows: the rows of the infobox_spell bucket. → Map<lower-case spell name, { spellbook,
// level, written }>, a row under its page name and its sub-page name: spellbook as the table
// writes it (bucketSpellbook), level the number of its `json`, or null, written the bucket's own
// word for the book. The first row of a name wins.
export function bucketSpells(spellRows) {
  const spells = new Map();
  for (const row of listOf(spellRows)) {
    let level = null;
    try {
      level = Number(JSON.parse(row?.json)?.level);
    } catch {
      level = null;
    }
    const entry = { spellbook: bucketSpellbook(row?.spellbook), level: Number.isFinite(level) ? level : null, written: row?.spellbook ?? null };
    for (const name of [row?.page_name, row?.page_name_sub]) {
      if (typeof name === 'string' && !spells.has(name.toLowerCase())) spells.set(name.toLowerCase(), entry);
    }
  }
  return spells;
}

// table: transports.json. index: the wiki item index. sections: transportSections(). pages:
// Map<title, wikitext> of the saved pages the quotes stand on. questNames: the saved quest list.
// spellRows: the rows of the infobox_spell bucket, or null while they are not saved.
// → { problems: [string], report }: report holds the figures reportLines() prints.
export function checkTransports({ table, index, sections, pages, questNames, spellRows = null }) {
  const tindex = buildTransportIndex(table, { index });
  const methods = listOf(table?.methods);
  const rowIds = new Set(methods.map((method) => method.id));
  const spells = Array.isArray(spellRows) ? bucketSpells(spellRows) : null;
  const problems = [...tindex.problems, ...validateTransports(table, { questNames, pages, spells })];

  const namedRows = new Set();
  const namedDestinations = new Set();
  const unresolved = new Map();
  const tablets = new Map();
  const nearMisses = new Map();
  const noDestination = [];
  const ways = { all: 0, naming: { all: 0, strategy: 0, task: 0, place: 0 }, bySource: { strategy: 0, task: 0, place: 0 } };
  for (const { source, title, parsed } of sections) {
    for (const way of [...parsed.lead, ...parsed.ways]) {
      ways.all += 1;
      ways.bySource[source] += 1;
      let names = false;
      for (const part of way.parts) {
        const links = part.refs.filter((ref) => ref.kind === 'link').map((ref) => ref.target);
        for (const ref of part.refs) {
          const method = resolveRef(tindex, ref, { words: part.words, links });
          if (method === null) {
            const target = ref.kind === 'link' ? titleOf(ref.target) : null;
            if (target !== null && TRANSPORT_WORDS.some((word) => target.toLowerCase().includes(word))) unresolved.set(target, (unresolved.get(target) ?? 0) + 1);
            continue;
          }
          names = true;
          namedRows.add(method.id);
          // A link that names its row only in another case of a later letter (finding 11 of the review).
          if (ref.kind === 'link' && rowIds.has(method.id) && !tindex.byLink.has(linkKey(ref.target))) {
            const target = titleOf(ref.target);
            nearMisses.set(`${target} → ${method.id}`, (nearMisses.get(`${target} → ${method.id}`) ?? 0) + 1);
          }
          if (method.dest !== null) namedDestinations.add(`${method.id}\u0000${method.dest}`);
          if (!rowIds.has(method.id)) tablets.set(method.name, (tablets.get(method.name) ?? 0) + 1);
          if (method.check === 'noDestination') noDestination.push(`${title}, way ${way.index}: ${method.name}`);
        }
      }
      if (names) {
        ways.naming.all += 1;
        ways.naming[source] += 1;
      }
    }
  }

  for (const method of methods) {
    if (!namedRows.has(method.id)) problems.push(`${method.id}: no way of the saved sections names this row`);
    for (const destination of listOf(method.destinations)) {
      if (!namedDestinations.has(`${method.id}\u0000${destination.name}`)) problems.push(`${method.id}, destination ${destination.name}: no way of the saved sections names this destination`);
    }
  }

  // Each bullet the table names as no way of its page begins exactly one way of the page's saved
  // section (review of 2026-10-15, finding 2).
  for (const entry of listOf(table?.notWays)) {
    const section = sections.find((each) => each.title === entry?.page);
    if (!section) {
      problems.push(`notWays: the page ${entry?.page} has no saved section`);
      continue;
    }
    const begins = [...section.parsed.lead, ...section.parsed.ways].filter((way) => tindex.isNotWay(entry.page, way.text) && way.text.trim().toLowerCase().startsWith(String(entry.starts).trim().toLowerCase()));
    if (begins.length !== 1) problems.push(`notWays: "${entry.starts}" begins ${begins.length} ways of ${entry.page}, not one`);
  }

  // A spell's book and level, against its row of the bucket (R1); the bucket's "normal" book is
  // the table's "Standard" (bucketSpellbook).
  if (spells !== null) {
    for (const method of methods.filter((each) => each.kind === 'spell')) {
      const row = spells.get(String(method.name).toLowerCase());
      if (!row) {
        problems.push(`${method.id}: the bucket has no row of this spell`);
        continue;
      }
      const wanted = listOf(method.req?.of).find((part) => part?.t === 'skill' && part.skill === 'magic')?.level ?? null;
      if (row.spellbook !== method.spellbook) problems.push(`${method.id}: the bucket gives the ${row.written} spellbook, the table ${method.spellbook}`);
      if (Number.isFinite(row.level) && row.level !== wanted) problems.push(`${method.id}: the bucket gives level ${row.level}, the table ${wanted}`);
    }
  }

  const byKind = {};
  const count = (kind, validated) => {
    byKind[kind] ??= { validated: 0, notValidated: 0 };
    byKind[kind][validated ? 'validated' : 'notValidated'] += 1;
  };
  for (const method of methods) {
    count(method.kind, method.validated === true);
    for (const destination of listOf(method.destinations)) count(`${method.kind} destination`, destination.validated === true);
  }
  for (const code of listOf(table?.fairyCodes)) count('fairy code', code.validated === true);

  const report = {
    ways,
    unresolved: [...unresolved].map(([target, n]) => ({ target, count: n })).sort((a, b) => b.count - a.count || (a.target < b.target ? -1 : 1)),
    tablets: [...tablets].map(([name, n]) => ({ name, count: n })).sort((a, b) => (a.name < b.name ? -1 : 1)),
    nearMisses: [...nearMisses].map(([name, n]) => ({ name, count: n })).sort((a, b) => (a.name < b.name ? -1 : 1)),
    noDestination,
    connectors: [...tindex.methods.values()].filter((method) => method.connector).map((method) => method.id),
    byKind,
    fairyCodesRead: tindex.fairyCodesRead,
    rows: methods.length,
    linkKeys: tindex.byLink.size,
  };
  return { problems, report };
}

// report: checkTransports().report. → the lines the script prints: counts first, one
// "<label>: <number>" a line, then the lists of note.
export function reportLines(report) {
  const { ways } = report;
  const lines = [
    `rows: ${report.rows}`,
    ...Object.entries(report.byKind).map(([kind, n]) => `${kind}: ${n.validated} validated, ${n.notValidated} not validated`),
    `fairy codes read: ${report.fairyCodesRead ? 'yes' : 'no (the page Fairy rings is not saved)'}`,
    `ways: ${ways.all}`,
    `ways naming a method: ${ways.naming.all} (${percent(ways.naming.all, ways.all)} %)`,
    ...SOURCES.map((source) => `${source} ways naming a method: ${ways.naming[source]} of ${ways.bySource[source]} (${percent(ways.naming[source], ways.bySource[source])} %)`),
    `connectors: ${report.connectors.length} (${report.connectors.join(', ')})`,
    `links the rule of tablets takes: ${report.tablets.length}`,
    ...report.tablets.map((entry) => `  ${entry.name}: ${entry.count}`),
    `parts of a row with destinations that name none: ${report.noDestination.length}`,
    ...report.noDestination.map((line) => `  ${line}`),
    `transport-like links no row resolves: ${report.unresolved.length}`,
    ...report.unresolved.map((entry) => `  ${entry.target}: ${entry.count}`),
    `links that name a row only in another case (not checked): ${listOf(report.nearMisses).length}`,
    ...listOf(report.nearMisses).map((entry) => `  ${entry.name}: ${entry.count}`),
  ];
  return lines;
}

// → { table, index, sections, pages, questNames, spellRows } of the saved data.
export function savedTransportData(saved) {
  const { index } = savedData(saved);
  const texts = (map) => (map instanceof Map ? [...map.values()].map((page) => ({ title: page.title, content: page.content })) : []);
  // A page held under several titles (the titles the wiki redirected to it) is read once.
  const distinct = (pages) => [...new Map(pages.map((page) => [page.title, page])).values()];
  const strategyPages = texts(saved.pages);
  const taskPages = texts(saved.taskPages);
  const placePages = distinct(texts(saved.travelPageTexts));
  const pages = new Map([
    ['Unlockable content', saved.unlockable],
    ...[...strategyPages, ...taskPages, ...placePages, ...distinct(texts(saved.travelSources))].filter((page) => typeof page.content === 'string').map((page) => [page.title, page.content]),
  ]);
  return {
    // The table ships without its quotes (licensing "2A"); they come back from the evidence sidecar,
    // since validateTransports holds every quote to its saved page.
    table: readFullTable(TABLE_FILE),
    index,
    sections: transportSections({ strategyPages, taskPages, placePages, quests: saved.quests }),
    pages,
    questNames: saved.quests,
    spellRows: saved.spellRows,
  };
}

function main(argv) {
  const data = savedTransportData(loadSaved(savedRoot(argv)));
  const { problems, report } = checkTransports(data);
  for (const line of reportLines(report)) console.log(line);
  if (data.spellRows === null) console.log('spell rows: not saved (request R1), so no book and no level is held against the bucket');
  for (const problem of problems) console.log(problem);
  console.log(`${problems.length} problems`);
  if (problems.length > 0) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

