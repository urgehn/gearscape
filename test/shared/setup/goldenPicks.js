// The picks of bank mode over the thirteen golden pages, in one compact form, so that a change
// that must leave every pick as it is (the set alternative plan, task 5) can be held to a
// snapshot of them. `test/fixtures/sets/golden-picks.json` is that snapshot, written by
// goldenPicks() before the change; select.test.js compares the two.
//
// The file stays importable under plain Node, as data.js is: the snapshot was written by a
// script that imports it.
import { selectSlots } from '../../../src/shared/setup/select.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { GOLDEN, accountWith, activity, bank, callFor, contextFor } from './data.js';

// The banks of stage 2a and the two of the set alternative plan (task 4).
export const PICK_BANKS = Object.freeze(['early', 'mid', 'late', 'edge', 'void', 'sets']);

// One selection as a line: each worn slot as "slot=ownedId:reason" (a slot left empty as
// "slot=-:reason"), then the sets it wears, then the special-attack weapons it carries.
export function picksLine(selection) {
  const slots = WORN_SLOTS.map((slot) => {
    const bankOf = selection.slots[slot];
    return `${slot}=${bankOf.pick?.ownedId ?? '-'}:${bankOf.reason?.code ?? '-'}`;
  });
  const special = selection.special.map((entry) => entry.ownedId).join(',');
  return `${slots.join(' ')} sets=${selection.usedSets.join(',')} special=${special}`;
}

// → { [title]: { [variantId]: { [bank]: line } } }: every variant of every golden page, off task,
// for an account that holds one bank and nothing else, walked without explanations (the picks
// are the same either way).
export function goldenPicks() {
  const contexts = Object.fromEntries(PICK_BANKS.map((name) => [name, contextFor(accountWith({ bank: bank(name) }))]));
  const picks = {};
  for (const title of GOLDEN) {
    const anActivity = activity(title);
    picks[title] = {};
    for (const variant of anActivity.variants) {
      const call = callFor(anActivity, variant);
      picks[title][variant.id] = Object.fromEntries(PICK_BANKS.map((name) => [name, picksLine(selectSlots(contexts[name], call, { explain: false }))]));
    }
  }
  return picks;
}
