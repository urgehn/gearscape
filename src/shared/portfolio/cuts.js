// An offer that stood in the Grand Exchange while the character's market changed. Two markets have two sets of prices, so
// the book ends its record at the first look after the change, as it was last seen, and writes down what stands in the slot
// since as a record of its own, first seen at that very moment and not seen to begin. The second holds everything the
// offer has done, the part from before included. Here it is said what counts of the two. Nothing is stored here: a market
// that is put right later gives another answer from the same records.
//
// That a record is the rest of another must have been written down when the cut was made. The stored records alone do
// not prove it: a finished offer that is collected and given again for the same price, seen first with less done and
// filled later, leaves the very same two records, and those are two purchases. In 300 made-up evenings without any
// change of market that happened twelve times (test/shared/portfolio/cuts.test.js).
//
// Pure, and of the stored records and what was written down of them alone.

import { asksTheSame } from './book.js';

// Whether `rest` can be what stands in the slot since `first` was ended there by a change of market: the first is out of its
// slot since exactly the moment the rest was first seen, the rest was not seen to begin, and it is of the same slot, side and
// item with at least as much done and spent. One that had ended cannot have changed since: the rest asks the same and ended
// the same way with the same amount for the same money. The price and the amount of a running offer can be changed in the
// game, so those of a running first say nothing.
// It is needed for a cut, and is not enough for one: see the head of this file.
export function isRestOf(rest, first) {
  if (first.inSlot || first.closedAt !== rest.at || rest.begun) return false;
  if (rest.slot !== first.slot || rest.side !== first.side || rest.itemId !== first.itemId) return false;
  if (first.state === 'running') return rest.done >= first.done && rest.spent >= first.spent;
  return asksTheSame(first, rest) && rest.state === first.state && rest.done === first.done && rest.spent === first.spent;
}

// offers: of a whole book. said: [[id of a rest, id of its first], …], as it was written down when the cuts were made.
// → Map(id of the rest → id of its first), of the pairs whose two records are both there and still look like it. An offer that
// was cut twice is the rest of one and the first of another. A record that is said to be the rest of two, or the first of
// two, is in no pair: both then count in full, which may be too much and is seen, and never too little.
export function cutsOf(offers, said) {
  if (!Array.isArray(offers)) throw new TypeError('cutsOf: expected the offers of a book');
  if (typeof said?.[Symbol.iterator] !== 'function') throw new TypeError('cutsOf: expected the pairs that were written down');
  const pairs = [...said].filter((pair) => Array.isArray(pair) && pair.length === 2);
  if (pairs.length === 0) return new Map();

  const byId = new Map(offers.map((offer) => [offer.id, offer]));
  const fits = ([restId, firstId]) => restId !== firstId && byId.has(restId) && byId.has(firstId) && isRestOf(byId.get(restId), byId.get(firstId));
  const found = [...new Map(pairs.map((pair) => [pair.join('\n'), pair])).values()].filter(fits);
  const [byRest, byFirst] = [Map.groupBy(found, ([rest]) => rest), Map.groupBy(found, ([, first]) => first)];
  return new Map(found.filter(([rest, first]) => byRest.get(rest).length === 1 && byFirst.get(first).length === 1));
}

// The row of the records `first` to `last` of one offer, which count as one. before: the record just before them, whose part is
// not theirs, or null.
function rowOf({ first, last, before, counted }) {
  if (first === last && before === null) return first;
  const row = {
    ...last, id: first.id, at: first.at, begun: first.begun, counted,
    done: last.done - (before?.done ?? 0), spent: last.spent - (before?.spent ?? 0), tax: Math.max(0, last.tax - (before?.tax ?? 0)),
  };
  return row.done > 0 ? row : null;
}

// offers, said: as for cutsOf(). marketOf(offer) → 'main', 'hardcore' or 'unknown': the market of a stored record.
// → what counts of them. Without a cut it is the same array.
//   - Parts next to each other in one known market are one offer, under the id of the first of them and where that one stood.
//   - Any other part stands for what the offer did beyond the part before it. A part in which nothing came gives no row.
//   - A part that was left out takes the next with it, unless that one has an answer of its own. Such a part also stays a row
//     of its own, so that its answer is not lost in another's.
export function joinCuts(offers, said, marketOf) {
  if (typeof marketOf !== 'function') throw new TypeError('joinCuts: marketOf must be a function');
  const cuts = cutsOf(offers, said);
  if (cuts.size === 0) return offers;

  const byId = new Map(offers.map((offer) => [offer.id, offer]));
  const restOf = new Map([...cuts].map(([rest, first]) => [first, byId.get(rest)]));
  const rows = new Map(); // id of a record that was cut → its row, null where it has none of its own
  const close = (part) => {
    for (const id of part.ids) rows.set(id, null);
    rows.set(part.first.id, rowOf(part));
  };

  for (const head of offers) {
    if (cuts.has(head.id) || !restOf.has(head.id)) continue;
    let part = { first: head, last: head, before: null, counted: head.counted, market: marketOf(head), ids: [head.id] };
    for (let rest = restOf.get(head.id); rest !== undefined; rest = restOf.get(rest.id)) {
      const market = marketOf(rest);
      const isOwn = rest.counted !== 'auto' && rest.counted !== part.counted;
      if (!isOwn && market !== 'unknown' && market === part.market) {
        part = { ...part, last: rest, ids: [...part.ids, rest.id] };
        continue;
      }
      close(part);
      const counted = rest.counted === 'auto' && part.counted === 'no' ? 'no' : rest.counted;
      part = { first: rest, last: rest, before: part.last, counted, market, ids: [rest.id] };
    }
    close(part);
  }
  return offers.flatMap((offer) => (rows.has(offer.id) ? rows.get(offer.id) ?? [] : [offer]));
}
