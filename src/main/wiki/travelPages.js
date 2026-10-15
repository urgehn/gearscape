// Loader of the travel-pages dataset (Getting there, D18): of every page the list of travel
// pages names (src/shared/data/travel-pages.json: the places of the Boss page and of the Slayer
// task tables, Konar's areas, and the monster pages the Slayer view can offer), the section
// about getting there and the LocLine templates, with the page's revision. Nothing else of a
// page is kept: the texts are large, and the app reads only these parts of them.
//
// The first load asks for every text, 50 titles to a request. The dataset is fresh for seven
// days; a load after the first is a revision check of every title, as the gear pages of
// amendment 3.1 are kept up to date, and the text of the pages whose revision changed or that
// are not held. A page whose revision is unchanged keeps what is held. A title the wiki does not
// have is left out. A page stands under the title the wiki answered with, and `asked` lists the
// titles of the list that led to it.
//
// The first load of the list as built (895 titles, after Q1 of the plan: 288 places, 5 more areas
// of Konar's, 604 monster pages) costs 18 requests with text, about 6.3 MB as R3 measured them; a
// week later it costs the 18 requests of the revision check and the text of the pages that
// changed. The app rests between two requests (pauseMs, src/main/index.js), so the download runs
// in the background in about half a minute and never holds the wiki's one lane for long.

import { findTemplates, stripInert } from '../../shared/setup/wikitext.js';
import { transportSection } from '../../shared/travel/sections.js';
import { WIKI_HOST, WikiError, fetchPages } from './api.js';

export const TRAVEL_PAGES_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// The share of the titles that must come with their text or be held unchanged. Far fewer means
// a broken answer, and the last good copy is worth more than that.
export const DEFAULT_LIMITS = Object.freeze({ minShare: 0.6 });

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isTitle = (value) => typeof value === 'string' && value !== '';

// list: travel-pages.json. → [title]: its places, then Konar's areas, then its monster pages,
// each title once, where the list first names it; the order scripts/data/fetch-getting-there.mjs
// asks for them in. A list that is not there names none.
export function travelPageTitles(list) {
  const lists = isObject(list) ? [list.places, list.konarAreas, list.monsterPages] : [];
  return [...new Set(lists.flatMap((titles) => (Array.isArray(titles) ? titles : [])).filter(isTitle))];
}

// page: a page of fetchPages() that came with its text. asked: the titles that led to it.
// → what the dataset keeps of it: { title, asked, revid, timestamp, section, locLines }, with
// section the travel section ({ heading, body }) or null, and locLines the wikitext of each
// {{LocLine}} of the page, in page order, for parseLocLines(). A heading or a template inside a
// comment is none.
export function travelEntry(page, asked) {
  return {
    title: page.title,
    asked: [...asked],
    revid: Number.isInteger(page.revid) ? page.revid : null,
    timestamp: typeof page.timestamp === 'string' ? page.timestamp : null,
    section: transportSection(page.content),
    locLines: findTemplates(stripInert(page.content), 'LocLine').map((line) => line.source),
  };
}

const isSection = (section) => section === null || (isObject(section) && typeof section.heading === 'string' && typeof section.body === 'string');
const isEntry = (entry) => isObject(entry)
  && isTitle(entry.title)
  && Array.isArray(entry.asked)
  && isSection(entry.section)
  && Array.isArray(entry.locLines)
  && entry.locLines.every((line) => typeof line === 'string');

// → Map<asked title, entry> of the pages the previous value holds, each under every title that
// led to it. What cannot be read (nothing, a value from a damaged cache file) holds none.
function heldPages(previous) {
  const held = new Map();
  const pages = isObject(previous) && isObject(previous.pages) ? previous.pages : {};
  for (const entry of Object.values(pages)) {
    if (!isEntry(entry)) continue;
    for (const title of entry.asked.filter(isTitle)) if (!held.has(title)) held.set(title, entry);
  }
  return held;
}

// Whether the text of a title is to be asked for: on a first load always; after it, for a title
// the wiki has whose page is not held, or whose revision or page differs from the one held. A
// revision that is not known on either side cannot show that nothing changed.
function wants(title, held, current) {
  if (current === null) return true;
  const live = current.get(title);
  if (live.missing) return false;
  const kept = held.get(title);
  return !kept || !Number.isInteger(kept.revid) || !Number.isInteger(live.revid) || kept.revid !== live.revid || kept.title !== live.title;
}

// titles:  the titles asked for, each once, in the list's order
// held:    heldPages() of the previous value
// current: the revision check, Map<title, page>, or null on a first load
// fetched: Map<title, page> of the titles asked for with their text
// → { value, answered }: the dataset value { pages, order, checkedAt }, and how many titles came
// with their text or are held unchanged. A page fetched now goes before one held for another
// title that leads to it as well. Nothing that was handed in is changed.
function assemble(titles, { held, current, fetched }, now) {
  const byPage = new Map();
  let answered = 0;
  const place = (title, entry, fresh) => {
    const at = byPage.get(entry.title);
    if (!at) byPage.set(entry.title, { entry, fresh, asked: [title] });
    else {
      at.asked.push(title);
      if (fresh && !at.fresh) Object.assign(at, { entry, fresh });
    }
  };

  for (const title of titles) {
    const kept = held.get(title) ?? null;
    if (fetched.has(title)) {
      const page = fetched.get(title);
      if (page.missing) continue;
      if (typeof page.content === 'string') {
        answered += 1;
        place(title, travelEntry(page, []), true);
      } else if (kept !== null) {
        // The answer came without the text: what is held stays as it was.
        place(title, kept, false);
      }
    } else if (current !== null && !current.get(title).missing && kept !== null) {
      answered += 1;
      place(title, kept, false);
    }
  }

  const pages = [...byPage].map(([title, { entry, asked }]) => [title, {
    title,
    asked,
    revid: Number.isInteger(entry.revid) ? entry.revid : null,
    timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : null,
    section: entry.section,
    locLines: entry.locLines,
  }]);
  // fromEntries defines every key as a property of its own, also a page named "__proto__".
  return { value: { pages: Object.fromEntries(pages), order: [...byPage.keys()], checkedAt: now }, answered };
}

const TITLES_PER_REQUEST = 50;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// The pages of `titles`, 50 to a request as fetchPages() asks for them, with `pause()` before
// each request. → Map<title, page>, as fetchPages() gives it.
async function pagesInTurn(http, titles, options, pause) {
  const pages = new Map();
  for (let from = 0; from < titles.length; from += TITLES_PER_REQUEST) {
    await pause();
    for (const [title, page] of await fetchPages(http, titles.slice(from, from + TITLES_PER_REQUEST), options)) pages.set(title, page);
  }
  return pages;
}

// previous: the last good value, or null. now: the time the pages are checked at. titles: the
// titles of the list (travelPageTitles). pauseMs: how long to rest between two requests of the
// load (0, the default, for none; the app rests, so that a view's own request to the wiki goes
// between two of them and the wiki gets no burst). sleep: (ms) → promise, the clock of the rest.
// limits: DEFAULT_LIMITS, or others for a cut of the pages. → the dataset value. Throws a
// WikiError (kind 'invalid') when too few titles came with their text or are held unchanged,
// which keeps the last good copy.
export async function loadTravelPages(http, { previous = null, now = Date.now(), titles = [], pauseMs = 0, sleep = wait } = {}, limits = DEFAULT_LIMITS) {
  const asked = [...new Set(titles.filter(isTitle))];
  if (asked.length === 0) throw new WikiError('travel-pages: the list of travel pages holds no title');
  let sent = 0;
  const pause = async () => {
    if (sent > 0 && pauseMs > 0) await sleep(pauseMs);
    sent += 1;
  };

  const held = heldPages(previous);
  // With nothing held there is nothing to compare: every text is asked for.
  const current = held.size > 0 ? await pagesInTurn(http, asked, { content: false }, pause) : null;
  const wanted = asked.filter((title) => wants(title, held, current));
  const fetched = wanted.length > 0 ? await pagesInTurn(http, wanted, { content: true }, pause) : new Map();

  const { value, answered } = assemble(asked, { held, current, fetched }, now);
  if (answered < limits.minShare * asked.length) {
    throw new WikiError(`${WIKI_HOST} sent ${answered} of the ${asked.length} travel pages asked for, expected at least ${Math.ceil(limits.minShare * asked.length)}`);
  }
  return value;
}
