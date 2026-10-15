// The Recommended view (amendment 8.7): the lists of one wiki gear table as the wiki wrote
// them, row by row. Nothing is chosen here. Each item gets a tick when the synced bank holds
// it, the price of that one item when it does not, the wiki's notes in full, and the answer to
// each condition the wiki or the condition table puts on it. No price is added to another: the
// first row of every slot costs more than almost any account will spend at once.
//
// The example loadouts of a variant are marked in the same way, and are shown in both modes.

import { describeReq } from '../requirements/evaluate.js';
import { evaluateCondition } from './conditions.js';
import { namedId, refView, tradeOf } from './context.js';
import { lossReason, riskOf } from './risk.js';

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// Whether the alternatives of a call's tables say what they cost to lose (ruling 9; the
// Wilderness plan's 5.7 and D28): a call with a risk profile, whatever its switch says, with
// prices and the death table to work it out by.
export function showsRisk(ctx, call) {
  return isObject(call?.risk) && isObject(ctx?.deathIndex) && ctx.prices !== null && ctx.prices !== undefined;
}

// What an alternative of a Wilderness table costs to lose (D29): of its found copy (a group by
// its found member), else of the item its name names (a group by the item it is shown by, as
// tradeOf() answers for it). id: that item. → { loss, basis, to, plus, keepValue, reason } | null;
// reason is the loss line (lossReason()), null where no sentence is true of it.
export function altRisk(ctx, id) {
  if (!Number.isInteger(id)) return null;
  const risk = riskOf(ctx, id);
  return { loss: risk.loss, basis: risk.basis, to: risk.to === null ? null : [...risk.to], plus: risk.plus, keepValue: risk.keepValue, reason: lossReason(risk, { mode: 'recommended' }) };
}

// Whether the synced bank holds an item the wiki names. → { found: Found|null, owned: boolean }
// Only what can be worn gets a tick: a name that is an item but no equipment ("Trouver
// parchment") is shown as written. Nothing is found while the bank is unknown.
function lookUp(ctx, ref) {
  const { index, ownership } = ctx;
  const found = ownership.bankKnown === true && ref.kind !== 'text' ? ownership.find(ref) : null;
  return { found, owned: found !== null && ref.itemIds.some((id) => index.equipmentFor(id) !== null) };
}

// ctx, call: the pair of context.js; the lists are those of call.variant.
// → { [gearSlot]: SlotRecommended }: every list of the gear table, `twoHanded` and `special`
// included, in the order of the table; {} for a variant without a gear table.
//   SlotRecommended { rows: [{ row, text, lead, parts: [{ tiers: [{ alts: [Alt] }] }] }], firstOwned: { row, tier }|null }
//   Alt { ref: RefView, owned, ownedId, ownedName, price, tradeable, notes: [string],
//         conditions: [{ text, status: 'met'|'unmet'|'unknown'|null }],
//         risk: { loss, basis, to, plus, keepValue, reason: Reason|null }|null }
//   ownedName   the name of the held item where it is not the wiki's (a member of a group)
//   price       of an item of which nothing was found: its own, else that of the cheapest traded
//               version of its item page; null for a found one, for a group, for an item without
//               a price and while the bank is unknown
//   tradeable   whether a version of the item's page can be traded (for a group: the item it is
//               shown by); null when not known
//   conditions  each with a short label and its answer; null for a condition on the weapon in
//               hand, which this view does not choose, and for one about the place or about
//               what the monsters are that no data decides
//   firstOwned  the first row, and its tier, whose first part holds a found item that can be
//               worn in the slot
//   risk        for a call with a risk profile (ruling 9, D29), on an alternative of kind item or
//               group, found or not: what it costs to lose (altRisk()) of its found copy (ownedId),
//               else of the item its name names (namedId()). null on one of kind text, which names
//               nothing to lose, on every alternative of a call without a profile, and without
//               prices or the death table (D28).
export function recommendedSlots(ctx, call) {
  const { index, ownership } = ctx;
  const bankKnown = ownership.bankKnown === true;
  const risked = showsRisk(ctx, call);
  const sets = ctx.conditionIndex?.sets ?? {};
  // The wiki lists the item for this very setup, and no weapon is in hand.
  const state = { weapon: null, wikiListed: true };

  function conditionText(condition) {
    const parts = () => listOf(condition.of).map(conditionText);
    switch (condition.t) {
      case 'onTask': return 'on task';
      case 'setComplete': return `full ${sets[condition.set]?.label ?? condition.set} set`;
      case 'withWeapon': return 'with the listed weapon';
      case 'targetAttribute': return `against ${condition.attr} monsters`;
      case 'location': return `in the ${capital(String(condition.area))}`;
      case 'all': return parts().join(' and ');
      case 'any': return parts().join(' or ');
      default: return describeReq(condition);
    }
  }

  // The answer of a condition where no weapon is chosen: what hangs on the weapon alone has
  // none, and is left open only when nothing else decides.
  // Where the boss is fought and what its monsters are is answered only where data says so.
  // That the wiki lists an item for a setup is why it is picked in bank mode; it is no fact
  // about the boss, and "in the Wilderness: yes" next to Zulrah would state one. A place is
  // known only for a call that is known to be in the Wilderness; what a monster is, from its
  // rows of the monster data.
  function statusOf(condition) {
    if (condition.t === 'withWeapon') return null;
    if (condition.t === 'location') {
      return call?.wilderness === true && String(condition.area).toLowerCase() === 'wilderness' ? 'met' : null;
    }
    if (condition.t === 'targetAttribute') {
      const answer = evaluateCondition(condition, ctx, call, { ...state, wikiListed: false });
      return answer === 'unknown' ? null : answer;
    }
    if (condition.t !== 'all' && condition.t !== 'any') return evaluateCondition(condition, ctx, call, state);
    const answers = listOf(condition.of).map(statusOf);
    const [decides, otherwise] = condition.t === 'all' ? ['unmet', 'met'] : ['met', 'unmet'];
    if (answers.includes(decides)) return decides;
    if (answers.includes('unknown')) return 'unknown';
    return answers.includes(null) ? null : otherwise;
  }

  // Whether a line of the condition table about what the monsters are may be shown: only once
  // its row was validated on the item's page (amendment 20.2, the user's ruling on question Q2 of
  // the 3a plan). A row that is not validated still passes an item over in bank mode, in silence.
  function proven(alt, condition) {
    if (condition.source !== 'table' || condition.t !== 'targetAttribute') return true;
    const rows = listOf(alt.ref.itemIds).flatMap((id) => listOf(ctx.conditionIndex?.rowsOf(id)));
    return rows.some((row) => row.validated === true && row.condition?.t === 'targetAttribute' && row.condition.attr === condition.attr);
  }

  // A condition that a note and the condition table both state is one line.
  function conditionsOf(alt) {
    const shown = [];
    for (const condition of alt.conditions) {
      if (condition.t === 'text' || !proven(alt, condition)) continue;
      const text = conditionText(condition);
      if (!shown.some((entry) => entry.text === text)) shown.push({ text, status: statusOf(condition) });
    }
    return shown;
  }

  function altView(alt) {
    const { ref } = alt;
    const { found, owned } = lookUp(ctx, ref);
    // A set item is named as what the bank holds.
    const heldName = owned ? index.nameOf(found.viaSet ?? found.ownedId) : null;
    const trade = tradeOf(ctx, ref);
    const ownedId = owned ? found.ownedId : null;
    return {
      ref: refView(index, ref),
      owned,
      ownedId,
      ownedName: owned && !sameName(heldName, ref.wikiName) ? heldName : null,
      price: bankKnown && found === null ? trade.price : null,
      tradeable: trade.tradeable,
      notes: [...new Set([...alt.notes.map((note) => note.text), ...alt.annotations].filter(isText))],
      conditions: conditionsOf(alt),
      risk: risked && ref.kind !== 'text' ? altRisk(ctx, ownedId ?? namedId(ref)) : null,
    };
  }

  function slotView(cells) {
    let firstOwned = null;
    const rows = cells.map((cell) => {
      const parts = cell.parts.map((part) => ({ tiers: part.tiers.map((tier) => ({ alts: tier.alts.map(altView) })) }));
      // The first part is what is worn; further parts are switches.
      const tier = (cell.parts[0]?.tiers ?? []).findIndex((entry, t) => entry.alts.some((alt, a) => alt.ref.slotOk === true && parts[0].tiers[t].alts[a].owned));
      const earlier = firstOwned !== null && firstOwned.row <= cell.row;
      if (tier !== -1 && !earlier) firstOwned = { row: cell.row, tier: tier + 1 };
      return { row: cell.row, text: cell.text, lead: cell.lead, parts };
    });
    return { rows, firstOwned };
  }

  return Object.fromEntries(Object.entries(call?.variant?.gear?.slots ?? {}).map(([list, cells]) => [list, slotView(cells)]));
}

// ctx, call: the pair of context.js. → the example loadouts of call.variant as the wiki wrote
// them: [{ label, source, worn: { [slot]: { ref: RefView, owned, ownedId, qty } } }]. An example
// has no ranks to choose from: each worn item only gets a tick when the synced bank holds it,
// and none while the bank is unknown.
export function exampleLoadouts(ctx, call) {
  return listOf(call?.variant?.loadouts).map((loadout) => ({
    label: loadout.label,
    source: loadout.source,
    worn: Object.fromEntries(Object.entries(loadout.worn).map(([slot, item]) => {
      const { found, owned } = lookUp(ctx, item.ref);
      return [slot, { ref: refView(ctx.index, item.ref), owned, ownedId: owned ? found.ownedId : null, qty: item.qty ?? null }];
    })),
  }));
}
