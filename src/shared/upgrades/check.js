// The checks of the Upgrades page (the stage 3b part 2 plan, section 8, and ruling 1 of the project lead of
// 2026-12-12): everything the list says is worked out again, from the account, the wiki's tables and the
// setups the engine builds, and not by the functions that made the list. The dry run holds the list of
// every invented bank to them, and the tests a list that was broken by hand.
//
//   U1  nothing offered was found, in any form of it
//   U2  every "wiki choice n" is the row the table gives, for the item and for what is worn
//   U3  what stands under "You can buy now" costs no more than the cash, and what is worth saving for more
//   U4  an ironman reads no price and no word of buying
//   U5  the account meets what wearing the item asks, and the row that says so was read
//   U6  no item loses to what is worn in the wiki's own order
//   U7  with the item in the bank the setup wears it, at every place the list names; without it, it wears
//       what the list says; and what is worn beside a weapon is worn where the setup wields one
//   U8  the counts, the order and the sentences are true of the places they stand for

import { IRON_MODES } from '../account.js';
import { ownedCounts } from '../items/owned.js';
import { evaluateReq } from '../requirements/evaluate.js';
import { reqContext } from '../setup/context.js';
import { reasonSentence } from '../setup/reasons.js';

const SLAYER = /^slayer:/;
const WEAPON_LISTS = ['weapon', 'twoHanded'];
// The groups of Next steps, in their order.
const STEPS = ['now', 'almost', 'later', 'unknown'];
// Trading is no way of an ironman's either.
const OF_BUYING = /\b(buy|buys|buying|bought|price|prices|cost|costs|cash|coins|gp|trade|trades|traded|trading|tradeable)\b/i;
// What no sentence of the page may say. Its one sentence about the order says that damage is no part of it.
const FORBIDDEN = /\b(damage|dps|strongest|you (do not )?own)\b/i;

const listOf = (value) => (Array.isArray(value) ? value : []);
const near = (a, b) => Math.abs(a - b) < 1e-3;

// The rows of a table that name an item in a slot, as the wiki counts them: each list from its top, the
// two-handed weapons in one of their own. first: only where a cell "A + B" names it as A, the wiki's choice;
// B is what one switches to, and is worn now where the bank holds no A.
function rowsNaming(variant, slot, id, { first = false } = {}) {
  const slots = variant?.gear?.slots ?? {};
  return (slot === 'weapon' ? ['weapon', 'twoHanded'] : [slot]).flatMap((list) => listOf(slots[list])
    .filter((cell) => (first ? cell.parts.slice(0, 1) : cell.parts).some((part) => part.tiers.some((tier) => tier.alts.some(({ ref }) => ref.slotOk && listOf(ref.itemIds).includes(id)))))
    .map((cell) => cell.row));
}

// Every sentence of the model with the words that stand over a group.
const sentencesOf = (model) => [
  ...[model.hidden, model.none].filter((each) => each !== null).map(reasonSentence),
  ...model.groups.flatMap((group) => [group.heading, ...group.entries.flatMap((entry) => [entry.reason, entry.wear, entry.step ?? null, ...entry.at.map((each) => each.reason)].filter((each) => each !== null).map(reasonSentence))]),
];

// model: from buildUpgrades(). The rest is what it is held to: ctx, the SetupContext of the account; wear,
// the table wear-requirements.json; activityOf: (activityId) → the Activity, or null; setupOf:
// (activityId, variantId, id|null) → { [slot]: ownedId|null } (or a promise of it), what the engine wears
// in that setup with the item in the bank, or as the bank is.
// → a promise of [string]: one line per fault, "U7: …", [] for a list that is sound.
export async function checkUpgrades(model, { ctx, wear, activityOf, setupOf }) {
  const faults = [];
  const fault = (check, what) => faults.push(`${check}: ${what}`);
  const counts = ownedCounts(ctx.account);
  const iron = IRON_MODES.includes(ctx.account?.mode);
  const reviewed = listOf(wear?.rows).filter((row) => row.reviewed === true);
  const rows = new Map(reviewed.flatMap((row) => row.names.map((name) => [name, row])));
  // The row of an item's page, where the lists name it as no row does.
  const ofPage = (id) => reviewed.find((row) => typeof row.page === 'string' && row.page.toLowerCase() === String(ctx.index.row(id)?.page ?? '').toLowerCase()) ?? null;
  const asked = reqContext(ctx, null);
  const seen = new Set();

  for (const group of model.groups) {
    if (group.entries.length === 0) fault('U8', `the group "${group.heading}" is empty`);
    for (const [k, entry] of group.entries.entries()) {
      const { id, name, slot } = entry;

      // U1. A set from the Grand Exchange is its pieces.
      const held = [...new Set([id, ...ctx.index.family(id)])].find((each) => counts.has(each) || [...(ctx.sets ?? [])].some(([set, pieces]) => counts.has(set) && pieces.includes(each)));
      if (held !== undefined) fault('U1', `${name} is offered and was found (item ${held})`);

      // U3.
      if (['buy', 'save'].includes(group.key) && (!Number.isFinite(entry.price) || !Number.isFinite(model.gp))) fault('U3', `${name} stands under "${group.heading}" with the price ${entry.price} and the cash ${model.gp}`);
      else if (group.key === 'buy' && entry.price > model.gp) fault('U3', `${name} costs ${entry.price}, and the account has ${model.gp}`);
      else if (group.key === 'save' && (entry.price <= model.gp || (group.upTo !== null && entry.price > group.upTo))) fault('U3', `${name} costs ${entry.price}, with ${model.gp} in cash, in the band up to ${group.upTo}`);

      // U5.
      const row = rows.get(name) ?? [...rows].find(([other]) => other.toLowerCase() === name.toLowerCase())?.[1] ?? ofPage(id);
      const status = row === null ? 'unread' : row.requires === null ? 'met' : evaluateReq(row.requires, asked).status;
      if (status !== 'met') fault('U5', `what ${name} asks to be worn is ${status}`);
      if (entry.wear === null) fault('U5', `${name} does not say what it asks to be worn`);

      const what = (at) => `${name} at ${at.name}, ${at.setup}`;
      for (const at of entry.at) {
        const variant = listOf(activityOf(at.activityId)?.variants).find((each) => each.id === at.variantId) ?? null;

        // U2. Of what is worn now any row that names it: a row may be closed to the account.
        const own = rowsNaming(variant, slot, id, { first: true });
        if (!own.includes(at.row)) fault('U2', `${what(at)} is wiki choice ${at.row}, and the table names it on ${own.join(', ') || 'no row'}`);
        if (at.current !== null) {
          const others = rowsNaming(variant, slot, at.current.id);
          if (at.from === null ? others.some((each) => each <= at.row) : !others.includes(at.from)) fault('U2', `${what(at)}: ${at.current.name} is wiki choice ${at.from}, and the table names it on ${others.join(', ') || 'no row'}`);
        } else if (at.from !== null) fault('U2', `${what(at)}: nothing is worn, and it is wiki choice ${at.from}`);
        const { params } = at.reason;
        if (params.row !== at.row || (params.was ?? null) !== at.from || (params.current ?? null) !== (at.current?.name ?? null) || params.boss !== at.name || params.setup !== at.setup) fault('U2', `${what(at)}: the sentence says "${reasonSentence(at.reason)}"`);

        // U6.
        if (at.from !== null && at.from <= at.row) fault('U6', `${what(at)} is choice ${at.row}, and ${at.current?.name} choice ${at.from}`);
        if (at.from === null && at.current !== null) {
          const order = slot === 'weapon' ? ctx.weaponOrder?.compare(id, at.current.id) : ctx.gearOrder?.compare(slot, id, at.current.id);
          if (order && order.bAbove > order.aAbove) fault('U6', `${what(at)}: ${order.bAbove} lists of the wiki place ${at.current.name} above it, and ${order.aAbove} below`);
        }

        // U7.
        if (variant === null) { fault('U7', `${what(at)}: there is no such setup`); continue; }
        const [now, then] = [await setupOf(at.activityId, at.variantId, null), await setupOf(at.activityId, at.variantId, id)];
        if (then[slot] !== id) fault('U7', `${what(at)} is not worn with it in the bank: ${ctx.index.equipmentFor(then[slot])?.name ?? 'nothing'} is`);
        if ((now[slot] ?? null) !== (at.current?.id ?? null)) fault('U7', `${what(at)}: ${at.current?.name ?? 'nothing'} is said to be worn, and ${ctx.index.equipmentFor(now[slot])?.name ?? 'nothing'} is`);
        if (slot !== 'weapon' && (then.weapon ?? null) === null && Object.keys(variant.gear?.slots ?? {}).some((list) => WEAPON_LISTS.includes(list))) fault('U7', `${what(at)} is worn where no weapon is`);
      }

      // U8.
      const places = new Set(entry.at.map((at) => at.activityId));
      const bosses = [...places].filter((each) => !SLAYER.test(each)).length;
      if (places.size !== entry.at.length) fault('U8', `${name} names a place twice`);
      if (entry.bosses !== bosses || entry.slayer !== (bosses < places.size)) fault('U8', `${name} counts ${entry.bosses} bosses, and names ${bosses}`);
      if ((entry.reason.params.n ?? 0) !== bosses || (entry.reason.params.slayer === true) !== entry.slayer) fault('U8', `${name} says "${reasonSentence(entry.reason)}", and names ${bosses} bosses`);
      if (!near(entry.score, entry.at.reduce((sum, at) => sum + at.gain, 0)) || entry.at.some((at) => !(at.gain > 0))) fault('U8', `${name} has the score ${entry.score}, which its places do not give`);
      // The items to earn stand by the group of Next steps their goal is in (earnInSteps()), and by the score within it.
      const stepOf = (each) => (each.step ?? null) === null ? STEPS.length : STEPS.indexOf(each.step.params?.step);
      if ((entry.step ?? null) !== null && group.key !== 'earn') fault('U8', `${name} says where a goal stands, and is no item to earn`);
      if (k > 0 && stepOf(entry) < stepOf(group.entries[k - 1])) fault('U8', `${name} stands below ${group.entries[k - 1].name}, whose goal stands later in Next steps`);
      else if (k > 0 && stepOf(entry) === stepOf(group.entries[k - 1]) && entry.score > group.entries[k - 1].score) fault('U8', `${name} stands below ${group.entries[k - 1].name}, which scores less`);
      const page = ctx.index.row(id)?.page ?? name;
      if (seen.has(page)) fault('U8', `${name} is offered twice`);
      seen.add(page);
    }
  }

  // U4, and the words of U8.
  const sentences = sentencesOf(model);
  if (model.ironman !== iron) fault('U4', `the account is ${iron ? 'an ironman' : 'no ironman'}, and the list is made for the other`);
  if (iron) {
    if (model.gp !== null) fault('U4', `the cash ${model.gp} is told to an ironman`);
    for (const entry of model.groups.flatMap((group) => group.entries)) if (entry.price !== null) fault('U4', `${entry.name} has the price ${entry.price}`);
    for (const sentence of sentences) if (OF_BUYING.test(sentence)) fault('U4', `"${sentence}" speaks of buying`);
  }
  for (const sentence of sentences) if (FORBIDDEN.test(sentence)) fault('U8', `"${sentence}" says what no sentence of the page may say`);
  return faults;
}
