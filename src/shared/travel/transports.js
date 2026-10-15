// The table of transport methods as the route code reads it (Getting there, D7 to D12; plan
// 5.5): every item of transports.json given its ids, a link or a fairy ring code of a way
// resolved to the method it names, with the destination its part names, and the ids under which
// "I have this" is kept.
//
// A method that is not validated still resolves: it is checked as 'notValidated', so its step is
// never read by its other methods alone (D6, D7). A teleport tablet needs no row: a link to a
// page that ends in "(tablet)" and that the item index knows is an item method of that page,
// except the house tablet, which leads to the house (a link of the row poh:house).

import { entryIds } from '../setup/required.js';

// The row of the fairy rings: a fairy ring code of a way is a use of it (D10).
export const FAIRY_RING_ID = 'system:fairy ring';
const HOUSE_TABLET = 'teleport to house (tablet)';
const TABLET = / \(tablet\)$/i;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const tidy = (text) => text.replace(/_/g, ' ').replace(/#.*$/s, '').replace(/\s+/g, ' ').trim();
// The words of a part as the destinations are compared with them: lower case, one kind of apostrophe.
const plainWords = (text) => (typeof text === 'string' ? text.toLowerCase().replace(/[‘’]/g, "'") : '');
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// → the key a link target is compared by: '_' as a space, without its '#' part, the first letter
// in lower case (the wiki takes the first letter of a title in any case, the others as written);
// null for a target that is none.
export function linkKey(target) {
  if (!isText(target)) return null;
  const title = tidy(target);
  return title === '' ? null : title.charAt(0).toLowerCase() + title.slice(1);
}

// The title of a link as the wiki keeps it: '_' as a space, without its '#' part, a capital first letter.
const titleOf = (target) => {
  const title = tidy(target);
  return title.charAt(0).toUpperCase() + title.slice(1);
};

// Whether a requirement asks for nothing: no requirement, or all of nothing (a connector, D3).
const asksNothing = (req) => req === null || req === undefined || (req.t === 'all' && listOf(req.of).every(asksNothing));
// A minigame teleport is cast from anywhere: one that asks for nothing is a way of its own, not a
// connector that only carries a chain on (review of 2026-10-15, finding 3).
const FROM_ANYWHERE = 'minigame';
const isConnector = (kind, req) => kind !== FROM_ANYWHERE && asksNothing(req);

// req: a requirement of the table. → the requirement as the evaluator reads it: an item leaf as
// { t: 'item', anyOf: [itemId], names }, an unlock without its quoted words; every other leaf as
// it is. say(problem) names an entry that resolves to nothing; empty() is told of a leaf left
// without ids, which makes its owner unusable.
function resolveReq(req, { index, say, empty }) {
  if (!isObject(req)) return req ?? null;
  if (req.t === 'all' || req.t === 'any') return { t: req.t, of: listOf(req.of).map((part) => resolveReq(part, { index, say, empty })) };
  if (req.t === 'item') {
    const names = listOf(req.names).filter(isText);
    const ids = [];
    for (const entry of listOf(req.entries)) {
      const found = entryIds(entry, 'inventory', { index });
      if (found.length === 0) say(`the entry "${entry?.item}" resolves to no item`);
      for (const id of found) if (!ids.includes(id)) ids.push(id);
    }
    if (ids.length === 0) empty(names);
    return { t: 'item', anyOf: ids, names };
  }
  if (req.t === 'unlock') {
    const { quoted: _quoted, ...leaf } = req;
    return { ...leaf };
  }
  return { ...req };
}

// table: transports.json. index: the wiki item index.
// → TransportIndex { methods: Map<id, ResolvedMethod>, byLink: Map<linkKey, id>,
//                    fairyCodes: Map<code, { req: Req|null, validated }>, fairyCodesRead: boolean,
//                    problems: [string], tabletOf(target) → ResolvedMethod|null }
// ResolvedMethod: the row with every item leaf given its ids, `uncharged` as [itemId], the quoted
// words of its unlock leaves dropped, its destinations as { name, words, req, validated }, and
// connector: true when its req asks for nothing. An entry that resolves to nothing is named in
// problems; a leaf left without ids makes its row (or its destination) not validated, and is named.
// tabletOf (as built): the item method of a tablet without a row (D7), or null.
export function buildTransportIndex(table, { index }) {
  const problems = [];
  const methods = new Map();
  const byLink = new Map();
  // Every link of the table in lower case, with the rows that list it in some case: a link the
  // wiki writes in another case than the table (review of 2026-10-15, finding 11).
  const byFolded = new Map();

  for (const row of listOf(table?.methods).filter(isObject)) {
    if (!isText(row.id) || methods.has(row.id)) continue;
    const say = (problem) => problems.push(`${row.id}: ${problem}`);
    let usable = true;
    const req = resolveReq(row.req, {
      index,
      say,
      empty: (names) => {
        usable = false;
        say(`"${names.join('", "')}" resolves to no item, so the row is not checked`);
      },
    });
    const uncharged = [];
    for (const entry of listOf(row.uncharged)) {
      const found = entryIds(entry, 'inventory', { index });
      if (found.length === 0) say(`the uncharged entry "${entry?.item}" resolves to no item`);
      for (const id of found) if (!uncharged.includes(id)) uncharged.push(id);
    }
    const destinations = Array.isArray(row.destinations) ? row.destinations.filter(isObject).map((destination) => {
      let fine = true;
      const dreq = resolveReq(destination.req, {
        index,
        say: (problem) => say(`destination ${destination.name}: ${problem}`),
        empty: (names) => {
          fine = false;
          say(`destination ${destination.name}: "${names.join('", "')}" resolves to no item, so it is not checked`);
        },
      });
      return { name: destination.name, words: listOf(destination.words).filter(isText).map(plainWords), req: dreq, validated: destination.validated === true && fine };
    }) : null;
    const { evidence: _evidence, ...rest } = row;
    methods.set(row.id, {
      ...rest,
      req,
      uncharged,
      destinations,
      validated: row.validated === true && usable,
      connector: isConnector(row.kind, req),
    });
    for (const target of listOf(row.links)) {
      const key = linkKey(target);
      if (key !== null && !byLink.has(key)) byLink.set(key, row.id);
      if (key !== null) {
        const folded = key.toLowerCase();
        if (!byFolded.has(folded)) byFolded.set(folded, new Set());
        byFolded.get(folded).add(row.id);
      }
    }
  }

  const fairyCodes = new Map();
  for (const entry of listOf(table?.fairyCodes).filter(isObject)) {
    if (!isText(entry.code)) continue;
    const say = (problem) => problems.push(`fairy code ${entry.code}: ${problem}`);
    let fine = true;
    const req = resolveReq(entry.req, { index, say, empty: () => { fine = false; } });
    fairyCodes.set(entry.code.toUpperCase(), { req, validated: entry.validated === true && fine });
  }

  // A tablet the table has no row for (D7), made once per title.
  const tablets = new Map();
  function tabletOf(target) {
    if (!isText(target)) return null;
    const title = titleOf(target);
    if (!TABLET.test(title) || title.toLowerCase() === HOUSE_TABLET) return null;
    if (!tablets.has(title)) {
      const ids = index ? entryIds({ item: title }, 'inventory', { index }) : [];
      tablets.set(title, ids.length === 0 ? null : {
        id: `item:${title.toLowerCase()}`,
        kind: 'item',
        name: title,
        links: [title],
        spellbook: null,
        req: { t: 'item', anyOf: ids, names: [title] },
        uncharged: [],
        destinations: null,
        sharedBase: false,
        perPlace: false,
        validated: true,
        connector: false,
        source: null,
      });
    }
    return tablets.get(title);
  }

  // The bullets the table names as no way of their page (`notWays`: { page, starts, why }, review
  // of 2026-10-15, finding 2): a way of that page whose words begin with `starts` (without case).
  const notWays = new Map();
  for (const entry of listOf(table?.notWays).filter((each) => isObject(each) && isText(each.page) && isText(each.starts))) {
    const page = titleOf(entry.page);
    if (!notWays.has(page)) notWays.set(page, []);
    notWays.get(page).push(plainWords(entry.starts.trim()));
  }
  const isNotWay = (page, text) => isText(page) && isText(text) && listOf(notWays.get(titleOf(page))).some((starts) => plainWords(text.trim()).startsWith(starts));

  // The one row a link names only in another case of a letter after the first, or null (none, or
  // two rows that differ only in case, as a spell and its tablet do: there the spelling decides).
  function caseOf(target) {
    const key = linkKey(target);
    const ids = key === null ? null : byFolded.get(key.toLowerCase());
    return ids?.size === 1 ? methods.get([...ids][0]) ?? null : null;
  }

  return { methods, byLink, fairyCodes, fairyCodesRead: isObject(table?.fairyCodesFrom), problems, tabletOf, caseOf, isNotWay };
}

// The first destination of a method that the part names: by a word of the part (as a whole
// word: "scar" is not a part of "scarred"), or by a link target of the part; of several, the one
// the part names first, a destination named by a link alone after any named by its words.
function namedDestination(method, words, links) {
  const text = plainWords(words);
  const targets = new Set(listOf(links).filter(isText).map((target) => plainWords(tidy(target))));
  let best = null;
  method.destinations.forEach((destination, order) => {
    let at = Infinity;
    for (const phrase of destination.words) {
      const found = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(phrase)}(?![a-z0-9])`).exec(text);
      if (found) at = Math.min(at, found.index);
      if (at === Infinity && targets.has(phrase)) at = text.length;
    }
    if (at === Infinity && targets.has(plainWords(destination.name).replace(/^the /, ''))) at = text.length;
    if (at < Infinity && (best === null || at < best.at || (at === best.at && order < best.order))) best = { at, order, destination };
  });
  return best?.destination ?? null;
}

const allOf = (base, more) => (asksNothing(more) ? base : asksNothing(base) ? more : { t: 'all', of: [base, more] });

// A method of a way as the route reads it.
function methodRef(method, { req, code = null, dest = null, check }) {
  return {
    id: method.id,
    name: dest === null ? method.name : `${method.name} to ${dest.name}`,
    kind: method.kind,
    req,
    code,
    dest: dest?.name ?? null,
    runes: method.kind === 'spell',
    uncharged: [...listOf(method.uncharged)],
    connector: isConnector(method.kind, req),
    perPlace: method.perPlace === true,
    check,
  };
}

// tindex: what buildTransportIndex() answered. ref: a Ref of a parsed way (sections.js): a link
// or a fairy ring code. words, links: the plain text (lower case) and the link targets of the
// part the ref stands in.
// → MethodRef { id, name, kind, req, code, dest, runes, uncharged: [itemId], connector, perPlace,
//               check: 'ok'|'notValidated'|'noDestination'|'otherSpelling', link? } | null for a
//               ref that names no method. otherSpelling (review of 2026-10-15 after Q1, finding
//               4): a validated row that the link names only in another case of a later letter,
//               with `link` the link's title as the wiki writes it.
//   A code → the fairy ring row with that code's own requirement; not validated while the page
//   "Fairy rings" is not read, or when the code or the row is not. A link → its row by linkKey,
//   else the item method of a tablet (D7). A row with destinations: the destination the part
//   names adds its requirement and its name ("Ring of shadows to the Stranglewood", D11); with
//   none named, the base requirement where sharedBase, else 'noDestination'. A row or a
//   destination that is not validated → 'notValidated'. connector: the requirement, the
//   destination's included, asks for nothing. perPlace (as built): its unlocks are kept per place.
export function resolveRef(tindex, ref, { words = '', links = [] } = {}) {
  if (!isObject(ref) || !tindex) return null;

  if (ref.kind === 'code') {
    const ring = tindex.methods.get(FAIRY_RING_ID);
    if (!ring || !isText(ref.code)) return null;
    const code = ref.code.toUpperCase();
    const own = tindex.fairyCodes.get(code) ?? null;
    const read = tindex.fairyCodesRead === true;
    const check = !read || !ring.validated || (own !== null && !own.validated) ? 'notValidated' : 'ok';
    return methodRef(ring, { req: own?.req ? allOf(ring.req, own.req) : ring.req, code, check });
  }
  if (ref.kind !== 'link') return null;

  const id = tindex.byLink.get(linkKey(ref.target));
  const method = id === undefined ? tindex.tabletOf?.(ref.target) ?? null : tindex.methods.get(id);
  if (!method) {
    // A link that names one row only in another case of a later letter: the row is meant, very
    // likely through a redirect of the wiki, but that is not checked, so neither is the method.
    // Its check says so, with the link as the wiki writes it (review of 2026-10-15 after Q1,
    // finding 4); a row that is not validated is said as not validated.
    const near = tindex.caseOf?.(ref.target) ?? null;
    if (near === null) return null;
    return near.validated
      ? { ...methodRef(near, { req: near.req, check: 'otherSpelling' }), link: titleOf(ref.target) }
      : methodRef(near, { req: near.req, check: 'notValidated' });
  }
  if (!Array.isArray(method.destinations) || method.destinations.length === 0) {
    return methodRef(method, { req: method.req, check: method.validated ? 'ok' : 'notValidated' });
  }

  const dest = namedDestination(method, words, links);
  if (dest === null) {
    if (!method.validated) return methodRef(method, { req: method.req, check: 'notValidated' });
    return methodRef(method, { req: method.req, check: method.sharedBase ? 'ok' : 'noDestination' });
  }
  return methodRef(method, {
    req: dest.req === null ? method.req : allOf(method.req, dest.req),
    dest,
    check: method.validated && dest.validated ? 'ok' : 'notValidated',
  });
}

// leaf: an unlock leaf of a method's requirement. method: the method it belongs to (a MethodRef
// or a ResolvedMethod). placeKey: the key of the place the way leads to (places.js).
// → the id "I have this" keeps it under: the leaf's id, with '@' and the place key for a method
// whose unlocks are kept per place (the house's portals and its location, D12).
export function unlockId(leaf, method, placeKey) {
  return method?.perPlace === true && isText(placeKey) ? `${leaf.id}@${placeKey}` : leaf.id;
}
