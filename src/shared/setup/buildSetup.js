// The setup of one variant as a view model (amendment 8.2, 8.7, 8.8 and 16.6), and what is
// needed around it: a summary of every variant of an activity for the variant strip and the
// boss list, the variant that is shown first, and the check that a finished setup breaks none
// of the rules of 8.3 step 10 and 18.3.
//
// A setup has two modes. "From my bank" picks one item per slot from the synced bank, with a
// reason; "Recommended" shows the wiki's lists as written, with a tick on what is found. Both
// carry the wiki's inventories and example loadouts of the variant, what a Slayer task asks the
// player to carry and, where the wiki packs no inventory, GearScape's own default list.
//
// The summaries and the bank setup come from the same slot walk (select.js), once without and
// once with its explanations, so a list and the detail behind it cannot disagree.

import { sharedAttribute } from '../bosses/monsters.js';
import { ownedCounts } from '../items/owned.js';
import { describeReq } from '../requirements/evaluate.js';
import { TOOL_GRID } from '../skilling/cells.js';
import { checkSkilling } from '../skilling/check.js';
import { skillNotes } from '../skilling/notes.js';
import { isComposed } from '../skilling/pack.js';
import { withSwaps } from '../skilling/swaps.js';
import { skillRulesOf } from '../skilling/place.js';
import { ATTRIBUTE_WORDS, UNKNOWN_ACTIVITY } from '../slayer/catalogue.js';
import { onlyInWilderness, onlyThere } from '../slayer/onlyWilderness.js';
import { isWildernessMaster, namesWilderness } from '../slayer/taskName.js';
import { hasWord } from './activity.js';
import { protectionOf } from './aggression.js';
import { isOnlyTipped } from './ammunition.js';
import { isModest, listNameOf } from './better.js';
import { checkAmmunition, checkForms, clearForFill, gatesPassed, lessInNothing, ofOtherStyle, styleWorn, throughNone, unlikeUpgraded } from './checkBetter.js';
import { enhancerNoteOf, evaluateCondition, setStatus } from './conditions.js';
import { namedId, tradeOfId } from './context.js';
import { coverageOf, isPartialTable, orderVariants } from './coverage.js';
import { lowersCompared, slotMetric } from './fill.js';
import { WORN_SLOTS } from './gearCell.js';
import { godName, godsAt, isOfGod } from './gods.js';
import { annotateInventory, checkChecklist, checkInventory, checkRequiredLines, genericChecklist, requiredLines } from './inventory.js';
import { tripKind } from './trip.js';
import { checkReason, reason, reasonSentence } from './reasons.js';
import { altRisk, exampleLoadouts, recommendedSlots, showsRisk } from './recommended.js';
import { requiredFor } from './required.js';
import { ORDER_MARGIN, isWearable, keptOf, riskOf, whyNoPrices, withheldFor } from './risk.js';
import { AMMO_STACK, fillCandidates, selectSlots, slotCandidates } from './select.js';
import { passedModest, pastFaults, pastParams } from './pastModest.js';
import { piecesWithoutSet } from './setOfWeapon.js';
import { offeredTabOf, parseTabId, planGrid, qualifyingTable, setTabsOf, setWornGaps, switchesPlanOf, tabId, voidListedNowhere } from './setTabs.js';
import { createRoleBook, itemClass, switchTableOf, voidSwitches } from './switches.js';
import { ammoFits, ammoKindOf, isGrapple, weaponFacts } from './weapons.js';

const MODES = ['bank', 'recommended'];
const COMBAT_CLASSES = ['melee', 'ranged', 'magic'];
// The codes of what a skilling setup wears beside the wiki's list (skilling/place.js).
const SKILL_CODES = ['SKILL_TOOL', 'SKILL_OUTFIT', 'SKILL_ITEM', 'SKILL_WEIGHT', 'SKILL_WARM'];
// The codes that say why a slot holds what it holds. A slot has exactly one of them.
const PRIMARY_CODES = ['WIKI_TOP', 'WIKI_RANK', 'LESSER_FORM', 'WIKI_ABOVE', 'HELD_BETTER', 'AMMO_ABOVE', 'FILL_STAT', 'SPECIAL_MAIN', 'REQUIRED', 'SET_PIECE', 'AMMO_FOR_WEAPON', 'KEEP_EMPTY', ...SKILL_CODES];
// A sentence that tells the user what they have or lack, which a synced bank cannot know.
const SAYS_OWN = /you (?:do not|don['\u2019]t) own/i;
// The source of a variant that is a table of the wiki's general Slayer setup (activity.js).
const GENERIC_SOURCE = 'wikiGeneric';
// The source of the general setup of a skill, which GearScape puts together (activity.js).
const COMPOSED_SOURCE = 'gearscape';
// The word in a label that says a table is written for the Wilderness.
const WILDERNESS_WORDS = ['wilderness'];
// A word of a task's location names a table when it has at least this many letters
// (amendment 11.6): "Catacombs" does, "of" and "Isle" do not.
const PLACE_WORD_LETTERS = 5;
// The zones a boss has of its own, and those a call can carry (callZone() of context.js).
const BOSS_ZONES = ['in', 'approach'];
const CALL_ZONES = ['in', 'approach', 'task'];
// The causes a special-attack weapon is left in the bank for, one RISK_SPECIAL_LEFT each, in
// this order (the Wilderness plan's D19); those whose sentence names the limit.
const LEFT_CAUSES = ['limit', 'order', 'gone', 'unknown'];
const LEFT_WITH_LIMIT = ['limit', 'unknown'];
// The codes only a setup with a risk profile carries (W§7.9). WILDERNESS_TASK is the task's, and
// stands for a Wilderness task whatever is known of its risk (the Wilderness plan's D2).
const RISK_ONLY = /^(?:RISK_|SKIP_RISK_)|^WILDERNESS_BOSS$/;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// Whether the setup of a call is held back in this mode: → withheldFor() of risk.js, or null. That is
// "From my bank" alone, since Recommended is the wiki's list and GearScape picks nothing there; and
// only with a known bank, since a bank that is not known is said first.
const heldBack = (ctx, call, mode) => (mode === 'bank' && ctx.ownership.bankKnown === true ? withheldFor(ctx, call) : null);
// The risk profile of a call (riskProfile() of risk.js, the Wilderness plan's D4), or null.
const profileOf = (call) => (isRecord(call?.risk) ? call.risk : null);
const own = (record, key) => (isRecord(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);
const altsOf = (cells) => listOf(cells).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));

// What the label of a variant asks of the account, each with its text and its answer.
function requirementsOf(ctx, call) {
  return listOf(call.variant?.requires).map((condition) => ({
    condition,
    text: describeReq(condition),
    status: evaluateCondition(condition, ctx, call),
  }));
}

// The variant the account chose for the activity, when it stored one.
const storedChoice = (account, activity) => own(account?.manual?.variantChoice, activity?.id);

// The row of slayer-combat-classes.json for the monsters of an activity: the combat classes
// they can be harmed with, where that is not all three. null for an activity no row names.
function harmOf(ctx, activity) {
  const carried = listOf(activity?.categories).filter(isText).map((category) => category.toLowerCase());
  return listOf(ctx?.combatClasses?.rows).find((row) => isText(row?.category) && carried.includes(row.category.toLowerCase())) ?? null;
}

// The combat class of a general table that cannot harm the monsters of the activity, or null.
// Only a general table is judged: one written for every task (amendment 11.3). A table of the
// wiki's own for the monsters was written knowing what harms them.
function harmlessClass(ctx, variant, activity) {
  if (variant?.source !== GENERIC_SOURCE || !COMBAT_CLASSES.includes(variant.combatClass)) return null;
  const harm = harmOf(ctx, activity);
  return harm !== null && !listOf(harm.classes).includes(variant.combatClass) ? variant.combatClass : null;
}

// What the task says about a table, read from its labels (amendment 11.6): the tab label and
// the style, whole words, in any case. → { forced, avoid, preferred }, as orderVariants() reads them.
//   The general Wilderness table is written for one kind of task. On a task that must be done
//   in the Wilderness it is the table to show (forced); on any other it is the last to show
//   (avoid). A table of the wiki's own that names the Wilderness is written for a fight there
//   and is never avoided. An example loadout of the wiki's own that names it is the setup to
//   show on a task that must be done there (forced): an example has no coverage that could
//   prefer it ("Wilderness slayer cave" of Slayer task/Abyssal demons).
//   A general table of a combat class the monsters cannot be harmed with is avoided as well
//   (slayer-combat-classes.json: melee on an Aviansies task).
//   A table is preferred when its label holds a word of the task's location. A table that
//   names the Wilderness is preferred for the Wilderness alone: on a task that must be done
//   there, or whose location names it. No other word of a place prefers it: the "Slayer" of
//   the Slayer Tower is also a word of the wiki's "Wilderness slayer cave" table.
//   All of it is about the task: a boss fought in the Wilderness on another master's task, or
//   on none, asks nothing of the Wilderness table (call.wildernessTask, not call.wilderness). A
//   Slayer activity whose monsters are fought there alone asks for it whatever the task.
function taskFlags(ctx, variant, call) {
  const labels = [variant.tabLabel, variant.style];
  const forWilderness = hasWord(WILDERNESS_WORDS, labels);
  const general = variant.source === GENERIC_SOURCE && forWilderness;
  const place = call?.task?.location;
  const placeWords = isText(place) ? place.split(/[^\p{L}]+/u).filter((word) => word.length >= PLACE_WORD_LETTERS) : [];
  const wilderness = call?.wildernessTask === true || onlyThere(call?.activity) !== null;
  return {
    forced: wilderness && (general || (variant.kind === 'example' && forWilderness)),
    avoid: (general && !wilderness) || harmlessClass(ctx, variant, call?.activity) !== null,
    preferred: forWilderness ? wilderness || hasWord(WILDERNESS_WORDS, [place]) : hasWord(placeWords, labels),
  };
}

// ctx: the SetupContext. call: the SetupCall; call.variant is not read.
// → [VariantSummary], one per variant of call.activity, in wiki order:
//   { id, page, kind, label, tabLabel, style, source, modest, combatClass, special, partial, forced, avoid,
//     preferred, requires: [{ text, status }], missingRequired: [Reason], coverage, filled, higher, listed,
//     weapon: { name, wikiRow, above? }|null, isDefault }
// source: 'wiki' for a table or an example the wiki wrote for the activity, 'wikiGeneric' for a
// table of its general Slayer setup, 'gearscape' for the general setup of a skill.
// modest: a gear table for modest gear (better.js, isModest()); combatClass: the variant's. Both are what
// a bank past a modest table asks of the tables (pastModest.js).
// partial: the gear table lists only a part of a setup (isPartialTable); false for an example
// loadout. It is a fact of the table, and is known whatever the bank is.
// forced, avoid, preferred: what the account's task says about the table (taskFlags).
// missingRequired: what the task asks of the setup and was not found, as requiredFor() reports
// it for the variant: the blockers its setup shows. [] while the bank is unknown.
// coverage, filled, higher, listed and weapon are null for an example loadout, which has no ranks, and
// for every variant while the bank is unknown or the setups are held back (withheldFor()).
// weapon.wikiRow is null for a weapon the wiki's list does not name; weapon.above names the listed
// weapon the bank holds below it, where it is worn in that one's place (better.js). isDefault marks
// the one variant orderVariants() puts first.
// Recommended reads the same summaries. So where the setups are held back it has the same lists, but it
// opens as with a bank that is not known, on the table the wiki has first, and says nothing of a fit;
// once the prices are there another table can be the one it opens on.
export function summariseVariants(given, call) {
  const ctx = withSwaps(given, call?.activity);
  const bankKnown = ctx.ownership.bankKnown === true;
  const summaries = listOf(call?.activity?.variants).map((variant) => {
    const forVariant = { ...call, variant };
    // Asked once, and handed to the walk: the summary and the setup behind it read one answer.
    const required = requiredFor(ctx, forVariant);
    const summary = {
      id: variant.id,
      page: variant.page,
      kind: variant.kind,
      label: variant.label,
      tabLabel: variant.tabLabel,
      style: variant.style,
      source: [GENERIC_SOURCE, COMPOSED_SOURCE].includes(variant.source) ? variant.source : 'wiki',
      // What a bank past a table for modest gear asks of it (pastModest.js).
      modest: variant.kind === 'table' && isModest(variant),
      combatClass: variant.combatClass ?? null,
      special: variant.special === true,
      partial: variant.kind === 'table' && isPartialTable(Object.keys(variant.gear?.slots ?? {})),
      ...taskFlags(ctx, variant, call),
      requires: requirementsOf(ctx, forVariant).map(({ text, status }) => ({ text, status })),
      missingRequired: required.missing,
      coverage: null,
      filled: null,
      higher: null,
      listed: null,
      weapon: null,
      isDefault: false,
    };
    if (variant.kind !== 'table' || !bankKnown || withheldFor(ctx, forVariant) !== null) return summary;

    const { slots, twoHanded } = selectSlots(ctx, forVariant, { explain: false, required });
    const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot].pick]));
    const weapon = slots.weapon.pick;
    return {
      ...summary,
      ...coverageOf(picks, Object.keys(variant.gear?.slots ?? {}), twoHanded),
      // above: the listed weapon the bank holds below the one worn (better.js), where it is worn above one.
      weapon: weapon === null ? null : { name: weapon.name, wikiRow: weapon.wikiRow, ...(weapon.above ? { above: weapon.above.name } : {}) },
    };
  });

  const [first] = orderVariants(summaries);
  if (first) first.isDefault = true;
  return summaries;
}

// → { variantId, by: 'user'|'default' }: the variant shown when the user names none. The one
// the account stored for the activity, while the wiki still has it; else the first of
// orderVariants(). null for an activity without variants.
// A stored set tab (the set alternative plan, D32; its id of setTabs.js): in bank mode the tab
// itself, { variantId: <tab id>, by: 'user' }, while it is among `tabs`, the tabs the call offers
// (setTabsOf(); "Void with switches" on whichever base it stands now, offeredTabOf()); in
// Recommended, which shows no tab, its base while the wiki still has it. Without
// `tabs` (readiness hands in none), or where the tab is no longer offered, it is no choice and the
// order decides, so a stored tab never makes the boss list judge by its base. mode: 'bank' or
// 'recommended'; any other throws a RangeError.
export function defaultVariantId(activity, summaries, account, { mode = 'bank', tabs = null } = {}) {
  if (!MODES.includes(mode)) throw new RangeError(`defaultVariantId: there is no mode ${JSON.stringify(mode)}`);
  const variants = listOf(activity?.variants);
  if (variants.length === 0) return null;
  const stored = storedChoice(account, activity);
  if (variants.some((variant) => variant.id === stored)) return { variantId: stored, by: 'user' };
  const tab = parseTabId(stored);
  const offered = mode === 'bank' ? offeredTabOf(tabs, stored) : null;
  if (offered !== null) return { variantId: offered.id, by: 'user' };
  if (tab !== null && mode === 'recommended' && variants.some((variant) => variant.id === tab.baseId)) return { variantId: tab.baseId, by: 'user' };
  const [first] = orderVariants(summaries);
  return { variantId: (first ?? variants[0]).id, by: 'default' };
}

// → the id of the variant the boss list judges gear by: the best gear table, whatever the
// account stored. That is a whole setup while the activity has one: orderVariants() puts a
// table that lists only a part of a setup after all of them. An example loadout has no ranks
// to judge by. null without a gear table.
export function readinessVariantId(summaries) {
  return orderVariants(summaries).find((summary) => summary.kind === 'table')?.id ?? null;
}

// → the id of the table that would be shown first if the task said nothing about the tables:
// the order without what is forced and what is preferred. A table the task avoids stays where
// it is: it is no table for this fight.
const forBank = (summaries) => listOf(summaries).map((summary) => ({ ...summary, forced: false, preferred: false }));
function firstForBank(summaries) {
  return orderVariants(forBank(summaries))[0]?.id ?? null;
}
// What the rule of a bank past a modest table changes of that order (pastModest.js): { past, opens } or null.
const passedForBank = (summaries) => passedModest(orderVariants(forBank(summaries), { past: false }));

// Why this variant is the one shown first: VARIANT_USER when the account chose it,
// VARIANT_DEFAULT when it is the gear table that fits the bank best. Nothing where neither is
// true: with an unknown bank the first variant is only the first on the wiki, a variant that
// was asked for by its id is not the one shown first, and a table of which the bank fills no
// slot from the wiki's lists fits it no better than any other ("0 of 11 slots are filled").
// Nothing either where the table leads because of the task (the Wilderness table on a task of
// Krystilia's, a table named after the place) and would not lead for the bank alone.
// mode: the mode of the setup. tab: the set tab the setup is built as (tabOfCall()), or null. The
// setup shown first is read as the engines read it (the set alternative plan, D32), with the tabs
// the call offers (call.tabs): a tab the account chose is the user's (VARIANT_USER), a tab is never
// the default (D18), and a table shown because a stored tab is no longer offered can be.
function variantReasonOf(ctx, call, mode, tab = null) {
  const { activity, variant } = call;
  // The general setup of a skill is the only one it has.
  if (ctx.ownership.bankKnown !== true || isComposed(call)) return null;
  const summaries = call.summaries ?? summariseVariants(ctx, call);
  const shown = defaultVariantId(activity, summaries, ctx.account, { mode, tabs: call.tabs ?? null });
  if (shown?.variantId !== (tab?.id ?? variant.id)) return null;
  if (shown.by === 'user') return reason('VARIANT_USER');
  if (tab !== null) return null;
  const summary = summaries.find((entry) => entry.id === variant.id);
  if (!Number.isInteger(summary?.filled) || !Number.isInteger(summary.listed) || summary.filled === 0) return null;
  if (firstForBank(summaries) !== variant.id) return null;
  const passed = passedForBank(summaries);
  if (passed?.opens.id === variant.id) return reason('VARIANT_PAST', { ...pastParams(passed), ...countParams(summary) });
  // Where another table fills more of its lists, this one is first because of its weapon
  // (8.2), and the sentence says that instead of "fits your synced bank best".
  const fuller = fullerTable(summaries, summary);
  return reason('VARIANT_DEFAULT', { ...countParams(summary), ...(fuller ? { weapon: summary.weapon.name } : {}) });
}

// What a sentence about the count of a summary says: how many of the listed slots are filled from the
// wiki's list, and how many of those with something better (better.js), where any are.
export const countParams = ({ filled, listed, higher }) => ({ filled, listed, ...(higher > 0 ? { higher } : {}) });

// The first table that orderVariants() puts behind `summary` only because of the weapon: one
// that is on the same footing (a whole setup or a part, special or not, avoided or not, unmet
// or not), holds no weapon of its own list where `summary` holds one, and has the higher
// coverage. undefined where there is none: `summary` is then the table the bank fits best
// among its like.
function fullerTable(summaries, summary) {
  if (!Number.isInteger(summary.weapon?.wikiRow)) return undefined;
  const footing = (entry) => [entry.partial === true, entry.special === true, entry.avoid === true, listOf(entry.requires).some((requirement) => requirement?.status === 'unmet')].join();
  return listOf(summaries).find((other) => other.kind === 'table' && other.id !== summary.id && footing(other) === footing(summary)
    && !Number.isInteger(other.weapon?.wikiRow) && (other.coverage ?? 0) > (summary.coverage ?? 0));
}

// The notes above the slots, in the order the panel shows them (16.6). This is the one place
// that order is written; the panel shows the list as it is. selection: of bank mode; null
// where nothing was picked, which is in Recommended mode, for an example loadout and while the
// bank is unknown.
// Whether the lists of a variant hold an item that works on a Slayer task alone (a Slayer
// helmet, a black mask): only then does it matter to the setup whether the account is on task.
export function listsTaskOnly(ctx, variant) {
  const { conditionIndex } = ctx;
  return conditionIndex !== null && conditionIndex !== undefined && Object.values(variant?.gear?.slots ?? {})
    .some((cells) => altsOf(cells).some((alt) => alt.ref.itemIds.some((id) => conditionIndex.isTaskHeadgear(id))));
}

// What a setup shows below the inventories of its own variant (amendment 16.5), so that an
// inventory the wiki page packs is never out of sight:
//   - the inventories of the page that fit no gear table and belong to no loadout, always;
//   - for a variant that has no inventory of its own, those of the wiki's example loadouts
//     (the other ones, when the variant is an example itself).
// ctx, call: the pair of context.js; call.variant is the variant on screen. mode: as buildSetup.
// carried: the special-attack weapons the setup on screen carries (its result.special in bank
// mode), which the setup's figure counts: what an inventory carries to the Wilderness leaves them
// out (review of the Wilderness work, task 9's double count). worn: the ownedIds of the worn
// picks of the setup on screen ([] where nothing was picked). The two make the role book the
// stand-ins of the inventories come from in bank mode (the set alternative plan, D9 and 5.1).
// → [InventoryResult & { from: string|null }]: from is the label of the example the inventory
//   belongs to, null for one that belongs to none. Each is annotated as an inventory of no
//   variant, with the stand-ins of the setup on screen.
// A "Void with switches" tab (call.tab of the kind switches, in bank mode with a known bank) draws
// a wiki grid as its own first inventory, so below it stand the inventories of the page that fit
// no gear table and belong to no loadout alone, as below a variant with an inventory of its own.
// Below a setup that is held back (heldBack()) there is none: each says what of it the bank holds.
export function otherInventories(given, call, mode, { carried = [], worn = [] } = {}) {
  const ctx = withSwaps(given, call.activity);
  if (heldBack(ctx, call, mode) !== null) return [];
  const forNone = { ...call, variant: null };
  const roles = roleBookOf(ctx, call, mode, { worn, carried });
  const grids = otherGrids(call.activity, call.variant, { own: switchesCall(ctx, call, mode) });
  const trip = grids.length === 0 ? false : { required: requiredFor(ctx, forNone), style: call.variant?.combatClass ?? null };
  return grids.map(({ grid, from }) => ({ ...annotateInventory(grid, ctx, forNone, { mode, special: [], carried, roles, trip }), from }));
}

// Whether a call builds a "Void with switches" tab in this mode: one of the kind switches on a
// table, in bank mode with a known bank (buildSetup() refuses one that the call does not offer).
const switchesCall = (ctx, call, mode) => mode === 'bank' && ctx.ownership.bankKnown === true && call?.variant?.kind === 'table' && call?.tab?.kind === 'switches';

// results: what otherInventories() answered for ctx, call, mode and the same options.
// → [string]: one line per broken rule of checkInventory() ("inventory <n>, …"), and one where
// the results are not those of the grids below the setup; [] for sound results.
export function checkOtherInventories(results, given, call, mode, { carried = [], worn = [] } = {}) {
  const ctx = withSwaps(given, call.activity);
  const grids = heldBack(ctx, call, mode) !== null ? [] : otherGrids(call.activity, call.variant, { own: switchesCall(ctx, call, mode) });
  if (listOf(results).length !== grids.length) return [`${listOf(results).length} other inventories, the pages have ${grids.length}`];
  const forNone = { ...call, variant: null };
  const roles = roleBookOf(ctx, call, mode, { worn, carried });
  const trip = { required: requiredFor(ctx, forNone), style: call.variant?.combatClass ?? null };
  return results.flatMap((result, i) => checkInventory(result, grids[i].grid, ctx, forNone, mode, { carried, roles, trip }).map((problem) => `inventory ${i + 1}, ${problem}`));
}

// The role book of the setup on screen (switches.js), which gives a gear switch of its
// inventories a stand-in from the bank: in bank mode with a known bank alone, from what the setup
// wears and carries; null otherwise, so that nothing stands in.
function roleBookOf(ctx, call, mode, { worn = [], carried = [] } = {}) {
  return mode === 'bank' && ctx.ownership.bankKnown === true ? createRoleBook(ctx, call, { worn, carried, skill: skillRulesOf(ctx, call)?.beside(worn) ?? null }) : null;
}

// slots: the SlotBank of each worn slot of a setup, or nothing. → [itemId]: the ownedIds of its
// worn picks, in the order of the slots.
export const wornIds = (slots) => WORN_SLOTS.map((slot) => slots?.[slot]?.pick?.ownedId).filter(Number.isInteger);

// The grids otherInventories() shows for a variant, each with the label of the example it
// belongs to: the one place that says which inventories stand below a setup. own: the setup
// draws a wiki grid of its own although the variant has none (a "Void with switches" tab).
function otherGrids(activity, variant, { own = false } = {}) {
  const loose = listOf(activity?.extras).map((grid) => ({ grid, from: null }));
  if (own || listOf(variant?.inventories).length > 0) return loose;
  const examples = listOf(activity?.variants).filter((entry) => entry.kind === 'example' && entry.id !== variant?.id);
  return [...loose, ...examples.flatMap((entry) => listOf(entry.inventories).map((grid) => ({ grid, from: entry.label })))];
}

// The grids a setup draws as its own (but for a switches tab): the wiki's of its variant; where the page
// has none at all and the setup carries a tool it cannot wield, one of GearScape's own with the tool. In
// "From my bank" a fight the page gives no inventory for packs one (the full trip, trip.js): borrowed
// from the page, else GearScape's own (tripGrids()).
function ownGrids(call, roles) {
  const grids = listOf(call.variant?.inventories);
  if (grids.length > 0 || otherGrids(call.activity, call.variant).length > 0) return grids;
  if ((roles?.skill?.carried ?? null) !== null) return [TOOL_GRID];
  return roles !== null && tripKind(call) !== null ? tripGrids(call) : grids;
}

// The grid GearScape packs a whole trip in, where the wiki gives none for a setup.
const TRIP_GRID = Object.freeze({ ...TOOL_GRID, label: 'Packed by GearScape', composed: true });
// The words that name each combat class in a label ("Range Role", "Mage/Freezer Role").
const CLASS_WORDS = { melee: ['melee'], ranged: ['ranged', 'range'], magic: ['magic', 'mage'] };
// The page's inventories for a setup that has none (the rulings of part B, 6), in this order: the grid
// whose label holds every word of the setup's ("Learner/Void" for "Learner"); the one named for its
// combat class and no other ("Melee Role" for a melee room of a raid, not Entry Mode's grid with its Void
// helms); those of the first other setup of the same class; those that setups of two classes share,
// which hold for the whole activity (a raid's for its rooms); else GearScape's own. A grid of the
// Wilderness is borrowed only for a fight there: the general Slayer "Ranged" table packs nothing of
// "Ranged (Wilderness Slayer)", whose cannon, antipoison and seed pod are for that place. A borrowed
// grid says so (`borrowed`).
function tripGrids(call) {
  const { activity, variant } = call;
  const there = call.wilderness === true || call.wildernessTask === true || hasWord(WILDERNESS_WORDS, [variant?.label, variant?.tabLabel, variant?.style]);
  const lendable = (each, grid) => there || !hasWord(WILDERNESS_WORDS, [each.label, each.tabLabel, each.style, grid.label]);
  const holding = listOf(activity?.variants)
    .filter((each) => each.id !== variant?.id)
    .map((each) => ({ ...each, inventories: listOf(each.inventories).filter((grid) => lendable(each, grid)) }))
    .filter((each) => each.inventories.length > 0);
  const style = variant?.combatClass ?? null;
  const keyOf = (grid) => JSON.stringify([grid.label, listOf(grid.cells).map((cell) => cell?.raw ?? null)]);
  const grids = [...new Map(holding.flatMap((each) => each.inventories).map((grid) => [keyOf(grid), grid])).values()];
  const wordsOf = (text) => (isText(text) ? text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean) : []);
  const own = wordsOf(variant?.label);
  const named = own.length === 0 ? undefined : grids.find((grid) => own.every((word) => wordsOf(grid.label).includes(word)));
  const others = Object.entries(CLASS_WORDS).filter(([cls]) => cls !== style).flatMap(([, words]) => words);
  const forClass = style === null ? undefined : grids.find((grid) => hasWord(CLASS_WORDS[style], [grid.label]) && !hasWord(others, [grid.label]));
  const same = style === null ? undefined : holding.find((each) => each.combatClass === style);
  const styles = new Map();
  for (const each of holding) {
    for (const grid of each.inventories) styles.set(keyOf(grid), new Set([...(styles.get(keyOf(grid)) ?? []), each.combatClass ?? null]));
  }
  const shared = holding.length === 0 ? [] : holding[0].inventories.filter((grid) => (styles.get(keyOf(grid))?.size ?? 0) >= 2);
  const pick = named ?? forClass;
  const borrowed = pick === undefined ? (same?.inventories ?? shared) : [pick];
  return borrowed.length > 0 ? borrowed.map((grid) => ({ ...grid, borrowed: true })) : [TRIP_GRID];
}

// Whether a setup shows GearScape's default list (amendment 10.5): the variant has no wiki
// inventory, and none of the page is shown below it either; next to the wiki's own the list
// would be noise. Never for a skilling boss: food and a boost for a fight say nothing of
// catching fish, as its tables list tools and no combat gear. Never for a setup that draws a wiki
// grid of its own (own).
function showsChecklist(activity, variant, { own = false } = {}) {
  return !own && activity?.skilling !== true && listOf(variant?.inventories).length === 0 && otherGrids(activity, variant).length === 0;
}

// Whether a slot holds one of these items.
const holds = (slots, slot, ids) => {
  const pick = slots?.[slot]?.pick ?? null;
  return pick !== null && ids.includes(pick.ownedId);
};

// The notes of the rows of required items that a setup shows (the decision table of plan
// task 8), in table order. required: what requiredFor() answered. selection: of bank mode, or
// null where nothing was picked.
// A row that is missing is a blocker and has no note, and a row with something to carry has
// its line (requiredLines). A conditional row says what it would ask for. Of the others: where
// nothing was picked the note says what is needed, since no slot does; where slots were picked,
// a locked slot says it itself, and a row that left its slot or its set to the wiki's order
// says what it recommends when the pick is another item. The note of the row with two ways
// stands on the line of its potion where one was found.
function requiredNotes(required, selection) {
  const slots = selection?.slots ?? null;
  return required.rows.filter((state) => {
    if (state.note === null || state.kind === 'inventory') return false;
    if (state.conditional) return true;
    if (slots === null) return !(state.kind === 'twoWay' && state.potion !== null);
    if (state.lock) return false;
    if (state.kind === 'worn') return !holds(slots, state.slot, state.ids);
    return state.kind === 'set' && state.row.ways[0].pieces.some((piece) => !holds(slots, piece.slot, piece.ids));
  }).map((state) => state.note);
}

// What a setup of a call with a risk profile says it risks (the Wilderness plan's 5.7; W§7.4).
// → SetupResult.risk, null for a call without a profile:
//   { zone, kept, limit, on,               the profile
//     active,                              the rule of W§5.6 ran
//     why: null|'off'|'noPrices'|'noTable'|'recommended'|'example'|'bankUnknown',
//     total: number|null,                  the figure (selection.risk.total)
//     keptItems: [RiskEntry], lost: [RiskEntry], notCounted: [name], gone: [name],
//     leftOut: [{ ref, ownedId, loss, basis, cause }], requiredUnkept: [{ slot, name, gp }] }
// The figure and its lists are those of the selection's summary (summariseRisk() of risk.js):
// with the rule, and with the switch off ('off', D6). Where nothing was picked there is no
// figure and every list is []: in Recommended mode ('recommended', which shows the loss of every
// alternative instead), for an example loadout ('example') and while the bank is not known
// ('bankUnknown'); and without prices or the death table ('noPrices', 'noTable', D28), whatever
// the switch says. A setup that is held back says 'noPrices' too, an example loadout among them, so
// that the panel draws the switch: turned off, it gives the setup.
function riskOfSetup(ctx, call, mode, selection, withheld) {
  const profile = profileOf(call);
  if (profile === null) return null;
  const { zone, kept, limit, on } = profile;
  const empty = { zone, kept, limit, on, active: false, why: null, total: null, keptItems: [], lost: [], notCounted: [], gone: [], leftOut: [], requiredUnkept: [] };
  if (mode === 'recommended') return { ...empty, why: 'recommended' };
  if (ctx.ownership.bankKnown !== true) return { ...empty, why: 'bankUnknown' };
  if (withheld !== null) return { ...empty, why: 'noPrices' };
  const summary = selection?.risk ?? null;
  if (summary === null) return { ...empty, why: 'example' };
  const entry = (each) => ({ ...each, to: Array.isArray(each.to) ? [...each.to] : null });
  return {
    ...empty,
    active: summary.active === true,
    why: summary.why,
    total: summary.total,
    keptItems: listOf(summary.kept).map(entry),
    lost: listOf(summary.lost).map(entry),
    notCounted: [...listOf(summary.notCounted)],
    gone: [...listOf(summary.gone)],
    leftOut: listOf(summary.leftOut).map((each) => ({ ...each, ref: { ...each.ref } })),
    requiredUnkept: listOf(summary.requiredUnkept).map((each) => ({ ...each })),
  };
}

// Whether an activity is a skill or a skilling place, where the notes of the Wilderness speak of a
// place and not of a boss.
const isPlace = (activity) => activity?.kind === 'skilling';

// The note that says where a boss is fought or a skilling place is (WILDERNESS_BOSS, W§6.1): its zone and
// levels from boss-keys.json or skilling.json, with the wiki page they are read from. null for a zone of no boss (a task's),
// and for an activity that carries no levels.
function bossZoneNote(activity, zone) {
  const place = activity?.wilderness;
  if (!BOSS_ZONES.includes(zone) || place?.zone !== zone || !Number.isInteger(place.minLevel)) return null;
  const params = { zone, minLevel: place.minLevel, ...(Number.isInteger(place.maxLevel) ? { maxLevel: place.maxLevel } : {}), ...(isPlace(activity) ? { place: true } : {}) };
  return reason('WILDERNESS_BOSS', params, isText(place.source) ? place.source : undefined);
}

// The Slayer category whose monsters are fought in the Revenant Caves, where a death to one of
// them counts as a kill by a player (the Wilderness spec's evidence D8).
const REVENANTS = 'revenants';
// Whether a call is a task of Krystilia's whose monsters are revenants: the task's own activity,
// or a monster page it offers, by the category its activity carries.
const isRevenantTask = (call) => call?.zone === 'task' && listOf(call?.activity?.categories).some((category) => isText(category) && category.toLowerCase() === REVENANTS);

// What a death to the monster does, where a figure of a kill by a player could be taken for every
// death: at a boss RISK_PVM_DEATH of its zone (a death counts as a kill by a player only after a
// player fought you); on a revenant task RISK_REVENANT_DEATH (a death to a revenant counts as one
// always, review of the built work, finding 4); on any other task nothing (W§3.4). On the way to a
// skilling place nothing either: what is said of the way to a boss is about its instance.
function pvmNotes(call, zone) {
  if (isPlace(call?.activity)) return zone === 'in' ? [reason('RISK_PVM_DEATH', { zone, place: true })] : [];
  if (BOSS_ZONES.includes(zone)) return [reason('RISK_PVM_DEATH', { zone })];
  return isRevenantTask(call) ? [reason('RISK_REVENANT_DEATH')] : [];
}

// What a selection made without prices wears or carries that the death table says is lost for good
// when a player kills you above level 20 Wilderness (riskOf() basis 'gone', which needs no price:
// the rows are of items that cannot be traded). → [name], worn in the order of the slots, then
// carried; [] without a selection.
function goneWithoutPrices(ctx, selection) {
  if (!isRecord(selection) || !isRecord(ctx.deathIndex)) return [];
  const ids = [
    ...WORN_SLOTS.map((slot) => selection.slots?.[slot]?.pick?.ownedId),
    ...listOf(selection.special).map((entry) => entry?.ownedId),
  ].filter(Number.isInteger);
  return ids.filter((id) => riskOf(ctx, id).basis === 'gone').map((id) => ctx.index.nameOf(id));
}

// The notes of a setup with a risk profile after the zone note, in the order of W§6.1 (the
// Wilderness plan's 5.7, with D6, D19, D26 and D28). risk: SetupResult.risk. selection: of bank
// mode, where something was picked.
//   Where the figure was worked out (why null or 'off'): RISK_MODE where the rule ran (with
//   `required`, the items of locked slots worn over the limit and not kept), RISK_MODE_OFF with
//   the switch off; RISK_KEPT_RULE; RISK_TOTAL and RISK_EXCLUDES; RISK_NOT_COUNTED and
//   RISK_GONE_WORN where they name something; RISK_WEAPON_UNKEPT for the weapon (of the role
//   cheapest where the walk wore the listed weapon of least loss with nothing kept), then for each
//   required item not kept; RISK_SPECIAL_LEFT, one per cause; RISK_CHECK_GAME; RISK_SKULL with
//   3 or 4 kept; RISK_PROTECT_ITEM with 4 or 1; RISK_PVM_DEATH at a boss, RISK_REVENANT_DEATH on
//   a task of revenants (pvmNotes()).
//   Without prices or the death table (D28): RISK_MODE_OFF with the switch off, RISK_NO_PRICES
//   where prices are missing, RISK_KEPT_RULE, RISK_CHECK_GAME, pvmNotes(); no figure. Without
//   prices, RISK_GONE_WORN of the form without a figure (figure false) after RISK_KEPT_RULE, where
//   something worn or carried is lost for good: the death table alone says so (review of the
//   Wilderness work, finding 10).
//   A setup that is held back (withheld): RISK_CHECK_GAME and pvmNotes(), which are true whatever is
//   worn. That there are no prices is said where the setup would stand, and what is kept or lost for
//   good is said of a setup, and there is none.
//   Recommended mode and an example loadout: RISK_KEPT_RULE, RISK_CHECK_GAME (W§7.4).
//   The bank not known: nothing more; the setup is blocked.
function riskNotes(ctx, call, risk, selection, withheld) {
  const { zone, kept, limit, on, why } = risk;
  const keptRule = reason('RISK_KEPT_RULE', { setting: kept });
  const checkGame = reason('RISK_CHECK_GAME');
  const pvm = pvmNotes(call, zone);
  if (withheld !== null) return [checkGame, ...pvm];
  if (why === 'recommended' || why === 'example') return [keptRule, checkGame];
  if (why === 'bankUnknown') return [];
  if (why === 'noPrices' || why === 'noTable') {
    const gone = why === 'noPrices' ? goneWithoutPrices(ctx, selection) : [];
    return [
      ...(on ? [] : [reason('RISK_MODE_OFF')]),
      ...(why === 'noPrices' ? [reason('RISK_NO_PRICES', whyNoPrices(ctx) === 'not-downloaded' ? {} : { withheld: true })] : []),
      keptRule,
      ...(gone.length > 0 ? [reason('RISK_GONE_WORN', { items: gone, figure: false })] : []),
      checkGame,
      ...pvm,
    ];
  }

  const required = risk.requiredUnkept.map((entry) => entry.name);
  const notes = [
    risk.active ? reason('RISK_MODE', { kept, limit, ...(required.length > 0 ? { required } : {}) }) : reason('RISK_MODE_OFF'),
    keptRule,
    reason('RISK_TOTAL', { gp: risk.total, kept }),
    reason('RISK_EXCLUDES'),
  ];
  if (risk.notCounted.length > 0) notes.push(reason('RISK_NOT_COUNTED', { items: risk.notCounted }));
  if (risk.gone.length > 0) notes.push(reason('RISK_GONE_WORN', { items: risk.gone }));
  const weapon = selection?.risk?.weaponUnkept ?? null;
  if (weapon !== null) {
    const cheaper = isRecord(weapon.cheaper) ? { cheaper: weapon.cheaper.name, cheaperGp: weapon.cheaper.gp, limit } : {};
    // With nothing kept, the listed weapon of least loss where every one found is over the limit
    // (the stage 3b part 1 plan, D1), or the fill of least loss where no listed one is found and no
    // fill is under the limit (the review of its built work, finding 1).
    const role = ['cheapest', 'cheapestFill'].includes(weapon.role) ? { role: weapon.role, limit } : {};
    notes.push(reason('RISK_WEAPON_UNKEPT', { item: weapon.name, gp: weapon.gp, ...cheaper, ...role }));
  }
  for (const entry of risk.requiredUnkept) notes.push(reason('RISK_WEAPON_UNKEPT', { item: entry.name, gp: entry.gp, role: 'required', limit }));
  for (const cause of LEFT_CAUSES) {
    const items = risk.leftOut.filter((entry) => entry.cause === cause).map((entry) => ctx.index.nameOf(entry.ownedId));
    if (items.length > 0) notes.push(reason('RISK_SPECIAL_LEFT', { items, cause, ...(LEFT_WITH_LIMIT.includes(cause) ? { limit } : {}) }));
  }
  notes.push(checkGame);
  if (kept === 3 || kept === 4) notes.push(reason('RISK_SKULL'));
  if (kept === 4 || kept === 1) notes.push(reason('RISK_PROTECT_ITEM'));
  return [...notes, ...pvm];
}

// What a Slayer task says about the setup, before anything else (amendment 11.3 and 11.6), in
// both modes and whatever the bank:
//   that the table is the wiki's general one, because the wiki has no gear table for the task
//     (VARIANT_GENERIC); for a task GearScape has no data for, that instead, by the name the
//     account holds it under (SLAYER_UNKNOWN_TASK). Neither where it would be false or cannot
//     be said: the wiki has a table of its own for the task one click away (the entry's
//     `ownTable`), or the unknown task is shown without its name;
//   that the task must be done in the Wilderness (WILDERNESS_TASK), by call.wildernessTask: of the
//     form master for a task of Krystilia's, of the form location for one whose location names the
//     Wilderness and whose master is not hers or not known (the stage 3b part 1 plan, D3); a
//     boss's zone says nothing of the task. Without it, why the monsters are fought in the
//     Wilderness alone, where they are (WILDERNESS_ONLY);
//   that the monsters cannot be harmed with the combat class of the table, where it is a general
//     table (CLASS_CANNOT_HARM);
//   the one attribute every monster of the task is known to carry (TASK_ATTRIBUTE). It is said
//     of a task, whose monsters are a whole category; a boss's page is about the boss.
// Elemental weakness is never stated: it differs between the monsters of most categories.
// risk: SetupResult.risk (riskOfSetup()); with it the notes of the Wilderness follow the task's
// own (bossZoneNote(), riskNotes()), in the order of W§6.1.
// → WILDERNESS_TASK of a call whose task must be done in the Wilderness, or null: why it must, by
// the master where she is Krystilia, else by the location that names the Wilderness. null where
// the call's task is no Wilderness task, or names neither.
function wildernessTaskNote(call) {
  if (call?.wildernessTask !== true) return null;
  const { master = null, location = null } = isRecord(call.task) ? call.task : {};
  if (isWildernessMaster(master)) return reason('WILDERNESS_TASK', { master });
  return namesWilderness(location) ? reason('WILDERNESS_TASK', { location }) : null;
}

// Why an activity that is no Wilderness task is in the Wilderness all the same (WILDERNESS_ONLY), or null.
function wildernessOnlyNote(activity) {
  const why = onlyThere(activity);
  return why === null ? null : reason('WILDERNESS_ONLY', { why });
}

function taskNotes(ctx, call, risk, selection, withheld) {
  const { activity, variant } = call;
  const notes = [];
  if (variant.source === GENERIC_SOURCE && activity.id === UNKNOWN_ACTIVITY) {
    if (isText(call.task?.unknownName)) notes.push(reason('SLAYER_UNKNOWN_TASK', { name: call.task.unknownName }));
  } else if (variant.source === GENERIC_SOURCE && activity.slayer?.ownTable !== true && isText(activity.title)) {
    notes.push(reason('VARIANT_GENERIC', { task: activity.title }));
  }
  const taskSaid = wildernessTaskNote(call) ?? wildernessOnlyNote(activity);
  if (taskSaid !== null) notes.push(taskSaid);
  if (risk !== null) {
    const boss = taskSaid !== null ? null : bossZoneNote(activity, risk.zone);
    if (boss !== null) notes.push(boss);
    notes.push(...riskNotes(ctx, call, risk, selection, withheld));
  }
  const harmless = harmlessClass(ctx, variant, activity);
  if (harmless !== null) {
    const { except } = harmOf(ctx, activity);
    notes.push(reason('CLASS_CANNOT_HARM', { cls: harmless, ...(isText(except) ? { except } : {}) }));
  }
  const attribute = activity.kind === 'slayerTask' ? sharedAttribute(ctx.monstersOf(activity)) : null;
  if (attribute !== null && Object.hasOwn(ATTRIBUTE_WORDS, attribute)) notes.push(reason('TASK_ATTRIBUTE', { attr: ATTRIBUTE_WORDS[attribute] }));
  return notes;
}

// tabbed: the notes of a set tab and of the tabs a table is offered with (tabNotes(),
// offeredNotes()), which stand right after the notes of the rows of required items. inventories: the
// InventoryResults of the setup, for what a skilling setup says of its own (skillNotes()). withheld: what
// heldBack() says of the setup. Of one that is held back the notes speak as they do where nothing is
// picked: of the place and the task, and of no item that is worn, included or left out.
function notesOf(ctx, call, mode, selection, required, risk, tabbed = [], inventories = [], withheld = null) {
  const { activity, variant } = call;
  const { ownership, conditionIndex } = ctx;
  const task = call.taskCtx ?? {};
  const bankKnown = ownership.bankKnown === true;
  const ofSkill = skillNotes(ctx, call, inventories, mode === 'bank' ? selection : null, mode === 'bank' && !bankKnown);
  const notes = [...taskNotes(ctx, call, risk, selection, withheld), ...requiredNotes(required, selection), ...tabbed, ...ofSkill];

  for (const { condition, text, status } of requirementsOf(ctx, call)) {
    if (status !== 'met') notes.push(reason('VARIANT_REQUIRES', { requirement: text, status }, condition.sourceUrl));
  }

  // Said only where it changes something: the lists hold an item that works on a task alone.
  const taskOnly = listsTaskOnly(ctx, variant);
  // A task set by hand has no name of its own: it is a task for this activity.
  const taskName = [task.taskName, task.category, activity.title].find(isText);
  // Recommended picks nothing, so its two notes say what is known of the task and nothing of
  // items that are included or left out. Nor does a setup that is held back.
  const wording = mode === 'recommended' || withheld !== null ? { mode: 'recommended' } : {};
  if (task.only === true) {
    // A boss that is fought on no other time, whatever the lists hold: it is why there is no switch.
    notes.push(reason('TASK_ONLY'));
  } else if (taskOnly && task.own !== undefined) {
    // A Slayer category the account is not known to be on; the unknown task has no name to say.
    const name = [task.taskName, task.category].find(isText);
    notes.push(reason('TASK_FOR', { ...(name === undefined ? {} : { task: name }), ...wording }));
  } else if (taskOnly && task.onTask === true && taskName !== undefined) {
    notes.push(reason('ON_TASK', { task: taskName, ...wording }));
  } else if (taskOnly && task.onTask !== true && task.onTask !== false) {
    notes.push(reason('ON_TASK_UNKNOWN', wording));
  }

  // Recommended picks nothing to wear, so it has nothing to say of wearing it.
  if (bankKnown && mode === 'bank' && withheld === null) notes.push(reason('WEAR_NOT_CHECKED'));
  if (variant.multiStyle === true) notes.push(reason('MULTI_STYLE'));

  if (selection) {
    notes.push(...selection.notes);
    const picks = Object.values(selection.slots).map((slot) => slot.pick).filter((pick) => pick !== null);
    const salve = picks.find((pick) => conditionIndex?.isSalve(pick.ownedId));
    const headgear = picks.find((pick) => conditionIndex?.isTaskHeadgear(pick.ownedId));
    if (salve && headgear) notes.push(reason('DOES_NOT_STACK', { a: salve.name, b: headgear.name }));
  }

  // Whatever the bank came from. The sentence words the time by the source: an age for one
  // that dates its data by capture, "last changed" for one that is read from a file.
  const { bankAt, bankSource } = ownership;
  if (bankKnown && bankAt !== null && isText(bankSource)) notes.push(reason('BANK_AGE', { source: bankSource, at: bankAt }));
  // In bank mode an unknown bank stops the setup, and is a blocker. Recommended still shows
  // the wiki's lists: there it is the reason why nothing is ticked.
  if (!bankKnown && mode === 'recommended') notes.push(reason('BANK_UNKNOWN'));
  if (variant.crossCheck === 'bucketMismatch') notes.push(reason('CROSSCHECK_MISMATCH'));
  const page = listOf(activity.wikiPages).find((entry) => entry.title === variant.page);
  if (page?.stale === true && Number.isFinite(page.fetchedAt)) notes.push(reason('PAGE_STALE', { at: page.fetchedAt }));
  return notes;
}

// --- Set tabs (the set alternative plan, 5.4, task 7) -------------------------------------------

const SET_CLASSES = ['melee', 'ranged', 'magic'];
// The clash of a set with a head piece: on a task it takes the head slot from task headgear (D27).
const TASK_HEADGEAR_CLASH = 'taskHeadgear';

// The set tab a call asks for, where the setup is built as one: call.tab in bank mode, with a known
// bank, for a gear table. null otherwise: Recommended and an unknown bank show the base table as
// today. A tab of another base or kind, or of a set the sets table does not hold, is a fault of the
// caller and throws a RangeError.
function tabOfCall(ctx, call, mode) {
  const tab = isRecord(call?.tab) ? call.tab : null;
  if (tab === null || mode !== 'bank' || ctx.ownership.bankKnown !== true || call.variant?.kind !== 'table') return null;
  const known = tab.kind === 'set' ? Object.hasOwn(ctx.conditionIndex?.allSets ?? {}, tab.setId)
    : tab.kind === 'switches' && tab.setId === VOID_SET && Object.hasOwn(ctx.conditionIndex?.allSets ?? {}, VOID_SET);
  if (!known || tab.baseId !== call.variant.id) {
    throw new RangeError(`buildSetup: ${JSON.stringify(tab.id ?? null)} is no tab of ${JSON.stringify(call.variant.id)}`);
  }
  return tab;
}

// The plan of a switches tab (switchesPlanOf() of setTabs.js), which the call must offer on its
// variant: a tab the call does not offer there is a fault of the caller and throws a RangeError.
function planOfCall(ctx, call, summaries) {
  const plan = switchesPlanOf(ctx, call, summaries, createRoleBook(ctx, call));
  if (plan === null || plan.baseId !== call.variant.id) {
    throw new RangeError(`buildSetup: the call offers no Void with switches on ${JSON.stringify(call.variant.id)}`);
  }
  return plan;
}

// The set tabs of call.tabs that are built on the variant on screen, in their order.
const ownTabsOf = (call) => listOf(call?.tabs).filter((tab) => isRecord(tab) && tab.kind === 'set' && tab.baseId === call?.variant?.id);
const setLabelOf = (ctx, setId) => ctx.conditionIndex?.allSets?.[setId]?.label ?? setId;
// The Void set of the sets table, the set of every switches tab.
const VOID_SET = 'void';

// The styles a set tab wears, for SET_EFFECT: of the Void set the class of the helm worn, else the
// table's class where it is one of the three.
function stylesWorn(set, variant, selection) {
  const helm = listOf(set.pieces).find((piece) => isRecord(piece?.byClass));
  const head = selection?.slots?.[helm?.slot]?.pick ?? null;
  const ofHelm = head === null ? null : SET_CLASSES.find((cls) => listOf(helm.byClass[cls]).includes(head.ownedId)) ?? null;
  if (ofHelm !== null) return [ofHelm];
  return SET_CLASSES.includes(variant?.combatClass) ? [variant.combatClass] : [];
}

// SET_EFFECT, each with the page it is quoted from: the line of the sets table for every style, or
// one per style; where every piece of the set's upgrade is worn (both Elite Void pieces), what the
// wiki says the upgrade adds for those styles; and where the tab wears the set's enhancer, what the
// wiki says of the set with it, naming the enhancer.
function effectNotes(set, styles, selection) {
  const line = (label, effect, url, more = {}) => reason('SET_EFFECT', { set: label, effect, ...more }, isText(url) ? url : undefined);
  const linesOf = (label, effect, url) => (isText(effect?.any)
    ? [line(label, effect.any, url)]
    : styles.filter((cls) => isText(effect?.byClass?.[cls])).map((cls) => line(label, effect.byClass[cls], url)));
  const notes = linesOf(set.label, set.effect, set.sourceUrl);
  const { upgrade } = set;
  const worn = (piece) => listOf(piece.ids).includes(selection?.slots?.[piece.slot]?.pick?.ownedId);
  if (isRecord(upgrade) && upgrade.pieces.every(worn)) notes.push(...linesOf(upgrade.label, upgrade.effect, upgrade.sourceUrl));
  const enhancer = Number.isInteger(selection?.enhancer) ? set.enhancer?.names?.[0] : undefined;
  if (isText(enhancer) && isText(set.enhancedEffect)) notes.push(line(set.label, set.enhancedEffect, set.enhancer.sourceUrl, { item: enhancer }));
  return notes;
}

// SET_CHARGE_FIRST: the pieces of the set, and its companion, that the tab wears uncharged (crystal
// armour that is inactive has no bonus). [] where every one is ready.
function chargeNotes(set, selection) {
  const slots = [...listOf(set.pieces).map((piece) => piece.slot), ...(isRecord(set.companion) ? [set.companion.slot] : [])];
  const items = slots.map((slot) => selection?.slots?.[slot])
    .filter((slot) => listOf(slot?.warnings).some((entry) => entry?.code === 'VARIANT_UNCHARGED'))
    .map((slot) => slot.pick.name);
  return items.length === 0 ? [] : [reason('SET_CHARGE_FIRST', { set: set.label, items })];
}

// SET_TASK_HELM (D27): on a task, where the base table's default walk wears task headgear that the
// tab does not, because the set takes the head slot. null otherwise, and where the tab wears a Salve
// amulet, beside which the headgear adds nothing (DOES_NOT_STACK). roles: the role book of the call,
// which holds the default walk.
function taskHelmNote(ctx, call, set, selection, roles) {
  const task = call.taskCtx ?? {};
  if (task.onTask !== true || !listOf(set.clashes).includes(TASK_HEADGEAR_CLASH) || roles === null) return null;
  const base = roles.selectionOf(call.variant);
  const picks = (walk) => WORN_SLOTS.map((slot) => walk?.slots?.[slot]?.pick ?? null).filter((pick) => pick !== null);
  const headgear = picks(base).find((pick) => ctx.conditionIndex?.isTaskHeadgear(pick.ownedId) === true) ?? null;
  if (headgear === null || picks(selection).some((pick) => pick.ownedId === headgear.ownedId || ctx.conditionIndex.isSalve(pick.ownedId))) return null;
  const taskName = [task.taskName, task.category, call.activity?.title].find(isText);
  return taskName === undefined ? null : reason('SET_TASK_HELM', { set: set.label, helmet: headgear.name, task: taskName });
}

// The notes of a set tab, in the order of 5.4: SET_TAB, SET_NO_COMPARE, SET_EFFECT (one per style
// it wears, then what its upgrade and its enhancer add), SET_CHARGE_FIRST, SET_TASK_HELM.
function tabNotes(ctx, call, tab, selection, roles) {
  const set = ctx.conditionIndex.allSets[tab.setId];
  const notes = [reason('SET_TAB', { set: set.label, base: call.variant.label }), reason('SET_NO_COMPARE', { set: set.label })];
  notes.push(...effectNotes(set, stylesWorn(set, call.variant, selection), selection), ...chargeNotes(set, selection));
  const helm = taskHelmNote(ctx, call, set, selection, roles);
  return helm === null ? notes : [...notes, helm];
}

// The notes of a switches tab (the set alternative plan, 5.4, task 8), in the order of 5.4:
// SWITCHES_TAB, SET_NO_COMPARE, one SET_EFFECT per class it wears or carries, SET_TASK_HELM,
// SWITCHES_OVERFLOW where its grid pushes cells or switches below the 28, and one SWITCH_MISSING
// per carried class for which it carries no weapon (switchesMissing()). plan: its SwitchesPlan;
// grid: the first of its inventories, the wiki's grid laid out with the switches.
function switchesNotes(ctx, call, plan, selection, roles, grid, special) {
  const set = ctx.conditionIndex.allSets[VOID_SET];
  const helm = selection?.slots?.head?.pick?.name ?? null;
  const notes = [
    ...(helm === null ? [] : [reason('SWITCHES_TAB', { helm, styles: plan.carried, grid: plan.grid.label })]),
    reason('SET_NO_COMPARE', { set: set.label }),
    ...effectNotes(set, [plan.worn, ...plan.carried], selection),
  ];
  const task = taskHelmNote(ctx, call, set, selection, roles);
  if (task !== null) notes.push(task);
  if (grid?.pushed > 0 || grid?.switchesOver > 0) {
    notes.push(reason('SWITCHES_OVERFLOW', { n: grid.switches, m: grid.pushed, ...(grid.switchesOver > 0 ? { k: grid.switchesOver } : {}) }));
  }
  return [...notes, ...switchesMissing(ctx, call, plan, grid, special)];
}

// SWITCH_MISSING (D25): one per carried class of a switches tab for which its grid draws no weapon
// of the class (a switch, a found cell or a stand-in, each by the item it is drawn as) and the tab
// carries no special-attack weapon of it either, naming the table of the class whose bank walk
// would have given the switch (switchTableOf() of switches.js). No sentence where the activity has
// no table of the class: there is none to name.
function switchesMissing(ctx, call, plan, grid, special) {
  const { index } = ctx;
  const classOf = (id) => {
    const row = Number.isInteger(id) ? index.equipmentFor(id) : null;
    return row?.slot === 'weapon' ? itemClass(row) : null;
  };
  const drawnIdOf = (cell) => {
    if (!(cell?.held > 0)) return null;
    if (isRecord(cell.switchOf)) return cell.switchOf.ownedId;
    if (isRecord(cell.standIn)) return cell.standIn.ownedId;
    return (['substitute', 'placeholder', 'spare', 'trip'].includes(cell.status) ? cell.chosen : cell.heldAs ?? cell.ref)?.id ?? null;
  };
  const carried = [...[...listOf(grid?.cells), ...listOf(grid?.overflow)].map(drawnIdOf), ...listOf(special).map((entry) => entry?.ownedId)].map(classOf);
  return plan.carried.filter((cls) => !carried.includes(cls)).flatMap((cls) => {
    const variant = switchTableOf(ctx, call, cls);
    return variant === null ? [] : [reason('SWITCH_MISSING', { style: cls, variant: variant.label })];
  });
}

// The notes that speak of the tabs a call offers, only where call.tabs is given, in bank mode with
// a known bank (D20): on a base table, SET_OFFERED, naming its set tabs; on the base of the
// switches tab and on every table a switch of a class it carries could be built on
// (qualifyingTable()), SWITCHES_OFFERED; on every setup without a risk profile, VOID_NOT_LISTED
// where voidListedNowhere() holds (D21).
function offeredNotes(ctx, call, mode, tab, roles) {
  if (mode !== 'bank' || ctx.ownership.bankKnown !== true || !Array.isArray(call.tabs)) return [];
  const notes = [];
  const own = tab === null ? ownTabsOf(call) : [];
  if (own.length > 0) notes.push(reason('SET_OFFERED', { sets: own.map((each) => setLabelOf(ctx, each.setId)), tabs: own.map((each) => each.label) }));
  const offered = switchesOffered(ctx, call, tab);
  if (offered !== null) notes.push(offered);
  if (profileOf(call) === null && isText(call.activity?.title) && voidListedNowhere(ctx, call, roles)) notes.push(reason('VOID_NOT_LISTED', { activity: call.activity.title }));
  return notes;
}

// SWITCHES_OFFERED of a table's setup (no tab) where call.tabs holds a switches tab whose base it
// is, or a class of whose carried classes it qualifies for; null otherwise.
function switchesOffered(ctx, call, tab) {
  const switches = tab !== null ? undefined : listOf(call.tabs).find((each) => isRecord(each) && each.kind === 'switches');
  if (switches === undefined) return null;
  const { variant } = call;
  const carried = listOf(switches.styles).slice(1);
  if (variant?.id !== switches.baseId && !carried.some((cls) => qualifyingTable(ctx.conditionIndex, variant, cls))) return null;
  return reason('SWITCHES_OFFERED', { tab: switches.label, styles: switches.styles, grid: switches.grid });
}

// The SKIP_SET_NOT_USED of a gate set the walk left off names the set tab of the table that wears
// it, where call.tabs offers one (5.7). → the selection, with those reasons named.
function namingTabs(ctx, call, selection, tab) {
  const own = selection === null || tab !== null ? [] : ownTabsOf(call);
  if (own.length === 0) return selection;
  const named = (entry) => {
    if (entry?.reason?.code !== 'SKIP_SET_NOT_USED') return entry;
    const found = own.find((each) => setLabelOf(ctx, each.setId) === entry.reason.params.set);
    return found === undefined ? entry : { ...entry, reason: reason('SKIP_SET_NOT_USED', { ...entry.reason.params, tab: found.label }) };
  };
  const slots = Object.fromEntries(Object.entries(selection.slots).map(([slot, bank]) => [slot, { ...bank, skipped: listOf(bank.skipped).map(named) }]));
  return { ...selection, slots };
}

// ctx: the SetupContext. call: the SetupCall; the setup is that of call.variant.
// mode: 'bank' | 'recommended'; any other throws a RangeError.
// → SetupResult {
//     activityId, variantId, mode,
//     context: { onTask, taskName, ownTask?, bankKnown, bankAt, bankSource },
//                                           ownTask: false or 'unknown', what the account's own task says where
//                                           the setup is for a task it is not known to be on; else left out
//     variantReason: Reason|null,
//     slots: in bank mode { [wornSlot]: SlotBank }, and {} while the bank is unknown;
//            in Recommended { [gearSlot]: SlotRecommended }; {} in both for an example loadout
//     special: [{ ref, owned, ownedId }],   the found special-attack weapons; [] in Recommended
//     loadouts: [{ label, source, worn }],  the example loadouts of the variant, found items marked
//     inventories: [InventoryResult],       its wiki inventories, in page order; one of GearScape's own for
//                                           the general setup of a skill, for a skilling place whose page has
//                                           none, and where a skilling setup carries its tool
//     required: [RequiredLine],             what the task asks the player to carry, shown once
//                                           above the inventories (requiredLines); [] where no
//                                           row asks for anything to carry
//     checklist: Checklist|null,            GearScape's default list (genericChecklist), only
//                                           where the variant has no wiki inventory and none of
//                                           the page is shown below it
//     blockers: [Reason],                   BANK_UNKNOWN, in bank mode; then, in both modes, what
//                                           the task asks for and was not found (MISSING_REQUIRED)
//     notes: [Reason]                       in the order they are shown: what the task says about
//                                           the setup (VARIANT_GENERIC or SLAYER_UNKNOWN_TASK,
//                                           WILDERNESS_TASK or WILDERNESS_BOSS, the risk notes of
//                                           W§6.1, CLASS_CANNOT_HARM, TASK_ATTRIBUTE), what the
//                                           rows of required items ask for (REQUIRED_NOTE), what a
//                                           skilling setup says of its own (skillNotes() of
//                                           skilling/notes.js), then the rest
//     risk: SetupRisk|null                  what a setup taken to the Wilderness risks
//                                           (riskOfSetup()); null exactly for a call without a
//                                           risk profile (W§7.9)
//     withheld?: { code: 'no-price-check', why }  only on a setup that is held back (heldBack())
//     protection?: [GodProtection]          only in the God Wars Dungeon, for a gear table: what is worn, or to be
//                                           worn, for the gods whose followers are there (protectionOf() of aggression.js)
//   }
// A setup that is held back shows nothing to wear or pack: slots {}, special, loadouts and inventories [],
// checklist null. What the task asks for stays, with whether the bank holds it (required, blockers), and so
// do where the place is and the switch of the rule. No other setup has the field withheld.
// With a risk profile a carried special-attack weapon of `special` also has `risk` and
// `reasons` (select.js), Recommended's alternatives their `risk` (recommended.js) and an
// inventory of bank mode its `risk` (inventory.js).
// The rows of required items are asked for once (requiredFor) and the one answer is what the
// slot walk locks by, what the blockers hold, what the lines list and what the notes say.
// The result is plain data. Building it twice from the same context and call gives the same.
//
// A set tab (the set alternative plan, 5.4): call.tab, a TabSummary of setTabsOf() whose base is
// call.variant, which the engines hand in (buildSetup never works the tabs out itself). In bank
// mode with a known bank the setup is the forced walk of the base with the tab's set; variantId is
// the tab's id, and the result gains `tab`: { kind, setId, baseId, label, set: <the set's label> }
// (no other result has the key). Its notes, right after the notes of the rows of required items:
// SET_TAB, SET_NO_COMPARE, SET_EFFECT (one per style it wears), SET_TASK_HELM. Its inventories are
// the base's, with the stand-ins of what the tab wears and carries. In Recommended mode, and while
// the bank is not known, the base is shown as today.
// call.tabs: the TabSummaries the call offers (setTabsOf()), or nothing. Only where it is given,
// in bank mode, does a base table's setup carry SET_OFFERED, the SKIP_SET_NOT_USED of a set its tab
// wears name that tab, and a setup without a risk profile carry VOID_NOT_LISTED (D20, D21).
//
// A "Void with switches" tab (5.4, task 8): call.tab of the kind switches, which the call must
// offer on call.variant (switchesPlanOf(); else a RangeError). It is the forced Void walk of the
// base, and result.tab also holds styles ([worn, ...carried]), helm (the name of the helm worn) and
// grid (the label of the wiki's grid it draws). Its first inventory is that grid, with the switches
// GearScape adds (voidSwitches()) laid out in its 28 (annotateInventory() with `switches`); the
// base's own other inventories follow. Its notes: SWITCHES_TAB, SET_NO_COMPARE, one SET_EFFECT per
// class it wears or carries, SET_TASK_HELM, SWITCHES_OVERFLOW, SWITCH_MISSING. With call.tabs, its
// base and every table a switch of a carried class could be built on carry SWITCHES_OFFERED.
export function buildSetup(given, call, mode) {
  if (!MODES.includes(mode)) throw new RangeError(`buildSetup: there is no mode ${JSON.stringify(mode)}`);
  const ctx = withSwaps(given, call.activity);
  const { activity, variant } = call;
  const { ownership } = ctx;
  const task = call.taskCtx ?? {};
  const bankKnown = ownership.bankKnown === true;
  const required = requiredFor(ctx, call);
  const tab = tabOfCall(ctx, call, mode);
  const withheld = heldBack(ctx, call, mode);
  // Held back or not, a call with a risk profile has no set tab (D19).
  if (withheld !== null && tab !== null) throw new RangeError('buildSetup: no set tab is built for a call with a risk profile');
  // A switches tab: the plan the call offers, read with the summaries of the call (D23, D24).
  const summaries = tab?.kind === 'switches' ? call.summaries ?? summariseVariants(ctx, call) : null;
  const plan = tab?.kind === 'switches' ? planOfCall(ctx, call, summaries) : null;
  const force = tab === null ? {} : { force: { setId: tab.setId, pieceFallback: true } };
  const walked = mode === 'bank' && bankKnown && variant.kind === 'table' && withheld === null ? selectSlots(ctx, call, { explain: true, required, ...force }) : null;
  const selection = namingTabs(ctx, call, walked, tab);
  const special = selection?.special ?? [];
  const risk = riskOfSetup(ctx, call, mode, selection, withheld);
  const protection = withheld !== null ? null : protectionOf(ctx, call, mode, { required, slots: selection?.slots, swaps: selection?.swaps });
  // The stand-ins of its inventories come from what the setup wears and carries (5.1).
  const worn = wornIds(selection?.slots);
  const roles = withheld === null ? roleBookOf(ctx, call, mode, { worn, carried: special }) : null;
  const ofVariant = (each) => annotateInventory(each, ctx, call, { mode, special, roles, trip: { required } });
  // A switches tab draws the plan's grid first, with the switches GearScape adds laid out in its 28
  // (D25, D26), then the base's own other inventories.
  const grid = plan === null ? null : planGrid(activity, plan);
  const own = plan === null && withheld === null ? ownGrids(call, roles) : [];
  const inventories = plan === null ? own.map(ofVariant) : [
    annotateInventory(grid, ctx, call, { mode, special, roles, switches: { cells: voidSwitches(ctx, { ...call, summaries }, plan, roles, grid), worn } }),
    ...listOf(variant.inventories).filter((each) => each !== grid).map(ofVariant),
  ];
  const ofTab = tab === null ? [] : plan === null ? tabNotes(ctx, call, tab, selection, roles) : switchesNotes(ctx, { ...call, summaries }, plan, selection, roles, inventories[0], special);
  const tabbed = [...ofTab, ...offeredNotes(ctx, call, mode, tab, roles)];
  const ofSwitches = plan === null ? {} : { styles: [plan.worn, ...plan.carried], helm: selection?.slots?.head?.pick?.name ?? null, grid: plan.grid.label };

  return {
    activityId: activity.id,
    variantId: tab === null ? variant.id : tab.id,
    mode,
    ...(tab === null ? {} : { tab: { kind: tab.kind, setId: tab.setId, baseId: tab.baseId, label: tab.label, set: setLabelOf(ctx, tab.setId), ...ofSwitches } }),
    context: {
      onTask: task.onTask === true || task.onTask === false ? task.onTask : 'unknown',
      taskName: isText(task.taskName) ? task.taskName : null,
      ...(task.own === undefined ? {} : { ownTask: task.own }),
      bankKnown,
      bankAt: ownership.bankAt,
      bankSource: ownership.bankSource,
    },
    variantReason: variantReasonOf(ctx, call, mode, tab),
    slots: mode === 'recommended' ? recommendedSlots(ctx, call) : selection?.slots ?? {},
    special,
    loadouts: withheld === null ? exampleLoadouts(ctx, call) : [],
    inventories,
    required: requiredLines(ctx, call, { required }),
    checklist: withheld === null && showsChecklist(activity, variant, { own: plan !== null || own.length > 0 }) ? genericChecklist(ctx, call) : null,
    blockers: [...(bankKnown || mode !== 'bank' ? [] : [reason('BANK_UNKNOWN')]), ...required.missing],
    notes: notesOf(ctx, call, mode, selection, required, risk, tabbed, inventories, withheld),
    risk,
    ...(withheld === null ? {} : { withheld }),
    ...(protection === null ? {} : { protection }),
  };
}

// Every reason a result holds, each with the place it stands in.
function reasonsOf(result) {
  const placed = [];
  const add = (where, entry) => {
    if (entry !== null && entry !== undefined) placed.push([where, entry]);
  };
  add('variant reason', result.variantReason);
  listOf(result.blockers).forEach((entry) => add('blockers', entry));
  listOf(result.notes).forEach((entry) => add('notes', entry));
  for (const [name, slot] of Object.entries(result.slots ?? {})) {
    add(name, slot.reason);
    listOf(slot.details).forEach((entry) => add(`${name} details`, entry));
    listOf(slot.warnings).forEach((entry) => add(`${name} warnings`, entry));
    listOf(slot.skipped).forEach((entry) => add(`${name} skipped`, entry.reason));
    add(`${name} alternative`, slot.alternative?.reason);
    // What an alternative of Recommended costs to lose.
    altsOf(slot.rows).forEach((alt) => add(`${name} row`, alt?.risk?.reason));
  }
  // What a carried special-attack weapon risks.
  listOf(result.special).forEach((entry, i) => listOf(entry?.reasons).forEach((each) => add(`special ${i + 1}`, each)));
  listOf(result.inventories).forEach((inventory, i) => {
    const where = `inventory ${i + 1}`;
    for (const cell of [...listOf(inventory.cells), ...listOf(inventory.overflow)]) {
      add(where, cell?.reason);
      add(where, cell?.warning);
    }
    listOf(inventory.lines).forEach((line) => add(`${where} lines`, line.reason));
    add(`${where} rune pouch`, inventory.runePouch?.reason);
    listOf(inventory.risk?.notes).forEach((entry) => add(`${where} risk`, entry));
  });
  listOf(result.required).forEach((line) => listOf(line?.reasons).forEach((entry) => add('required lines', entry)));
  add('checklist', result.checklist?.heading);
  listOf(result.checklist?.lines).forEach((line) => add('checklist', line?.reason));
  return placed;
}

// The rules of the Recommended lists (18.3): they are the lists of the wiki's table, a tick
// stands only on what is held, and a price only on what was not found.
function checkRecommended(result, ctx, variant, fault) {
  const { ownership } = ctx;
  const bankKnown = ownership.bankKnown === true;
  const lists = variant?.gear?.slots ?? {};
  const shown = result.slots ?? {};
  if (Object.keys(shown).join() !== Object.keys(lists).join()) fault('slots', "the lists are not those of the wiki's table");

  for (const [list, slot] of Object.entries(shown)) {
    const rows = listOf(slot.rows);
    if (rows.length !== listOf(lists[list]).length) fault(list, "the rows are not those of the wiki's list");
    for (const alt of rows.flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)))) {
      const name = alt.ref.wikiName;
      if (alt.owned && !(bankKnown && ownership.qty(alt.ownedId) > 0)) fault(list, `${name} is ticked and is not held`);
      if (alt.price !== null && (alt.owned || !bankKnown || !(alt.price > 0))) fault(list, `${name} has a price it should not have`);
    }
  }
}

// result: a SetupResult. ctx, call: what it was built from; call.variant gives the lists, the
// inventories and the combat class the helm of the Void set must match.
// → [string]: one line per broken rule of 8.3 step 10 and 18.3, each beginning with the place
// it is about; [] for a sound setup. A line here is a bug in the selection, never something to
// show the user.
export function checkSetup(result, given, call) {
  const ctx = withSwaps(given, call.activity);
  const { index, ownership, conditionIndex } = ctx;
  const { variant } = call;
  const problems = [];
  const fault = (where, what) => problems.push(`${where}: ${what}`);
  // Rules 1 to 9a are about the picks of bank mode. Recommended has rows, and no pick.
  const slots = result.mode === 'recommended' ? {} : result.slots ?? {};
  // 0. A setup that is held back says why, and no other setup says it; it shows nothing to wear or pack,
  // so that nobody walks into the Wilderness in what was not checked. `required` is no part of that: what
  // the task asks the player to carry is still said, with how many of it the bank holds.
  const held = heldBack(ctx, call, result.mode);
  if (Object.hasOwn(result, 'withheld') !== (held !== null) || (held !== null && (result.withheld?.code !== held.code || result.withheld.why !== held.why))) {
    fault('withheld', `says ${JSON.stringify(result.withheld ?? null)}, and should say ${JSON.stringify(held)}`);
  }
  if (held !== null) {
    const shown = ['slots', 'special', 'inventories', 'loadouts'].filter((key) => Object.keys(result[key] ?? {}).length > 0);
    if (result.checklist !== null && result.checklist !== undefined) shown.push('checklist');
    if (shown.length > 0) fault('withheld', `the setup is held back, and it shows ${shown.join(', ')}`);
  }
  if (result.mode === 'recommended') checkRecommended(result, ctx, variant, fault);
  const picked = Object.entries(slots)
    .filter(([, slot]) => slot.pick !== null && slot.pick !== undefined)
    .map(([name, slot]) => [name, slot.pick]);
  const rowOf = (pick) => index.equipmentFor(pick.ownedId);

  // 1. Every picked id is held, as itself or inside a set item that is.
  const containers = ownedCounts(ctx.account);
  for (const [name, pick] of picked) {
    const found = ownership.find({ itemIds: [pick.ownedId] });
    if (!found || !((containers.get(found.bankId) ?? 0) > 0)) fault(name, `the picked id ${pick.ownedId} is in no synced container`);
  }

  // 2. No shield next to a two-handed weapon.
  const weapon = slots.weapon?.pick ?? null;
  const weaponRow = weapon === null ? null : rowOf(weapon);
  const shield = slots.shield?.pick ?? null;
  if (weaponRow?.isTwoHanded === true && shield !== null) fault('shield', `${shield.name} is picked next to the two-handed ${weapon.name}`);

  // 3. The ammunition is what the weapon fires, or a blessing.
  const ammo = slots.ammo?.pick ?? null;
  const ammoKind = ammo === null ? 'blessing' : ammoKindOf(rowOf(ammo));
  // A skilling table names the grapple a crossbow shoots across a gap.
  const isShot = () => call?.activity?.skilling === true && weaponRow !== null && weaponFacts(weaponRow).takes === 'bolt' && isGrapple(rowOf(ammo));
  if (ammoKind !== 'blessing' && !isShot() && (weaponRow === null || weaponFacts(weaponRow).takes !== ammoKind)) {
    fault('ammo', `${ammo.name} is not what ${weapon?.name ?? 'no weapon'} fires`);
  }

  // 4. No item is in more places than it is held: the worn slots, and the special-attack
  // weapons that are carried next to them.
  const carriedIds = result.mode === 'recommended' ? [] : listOf(result.special).map((entry) => ['special', { ownedId: entry?.ownedId }]);
  for (const [id, uses] of Map.groupBy([...picked, ...carriedIds], ([, pick]) => pick.ownedId)) {
    const held = ownership.qty(id);
    if (uses.length > held) fault(uses.map(([name]) => name).join(' and '), `the id ${id} is picked ${uses.length} times and held ${held} times`);
  }

  // 5. One primary reason per slot, and every reason sound.
  for (const name of Object.keys(slots).length > 0 ? WORN_SLOTS : []) {
    const slot = slots[name];
    if (!slot) {
      fault(name, 'the slot has no entry');
      continue;
    }
    const secondary = [...listOf(slot.details), ...listOf(slot.warnings)];
    const primary = PRIMARY_CODES.includes(slot.reason?.code) && !secondary.some((entry) => PRIMARY_CODES.includes(entry?.code));
    const empty = slot.pick === null;
    if (!primary) fault(name, 'the slot does not have exactly one primary reason');
    else if (empty !== (slot.reason.code === 'KEEP_EMPTY')) fault(name, `the reason ${slot.reason.code} does not fit ${empty ? 'an empty slot' : 'a pick'}`);
  }
  const reasons = reasonsOf(result);
  for (const [where, entry] of reasons) {
    for (const problem of checkReason(entry)) fault(where, problem);
    // 6. No sentence speaks of owning. A reason without a sentence was reported just above.
    let sentence = '';
    try {
      sentence = reasonSentence(entry, { now: 0 });
    } catch {
      continue;
    }
    if (SAYS_OWN.test(sentence)) fault(where, `the sentence of ${entry.code} says what the user owns`);
  }

  // 7a. What is said of the task (the rulings of the full trip, A1 and A2): a setup that is for a task is
  // built as on it; a boss that is only fought on one says so once, and every such setup says nothing
  // of the task of an account that is not known to be on it.
  const taskCtx = call.taskCtx ?? {};
  const forOwn = taskCtx.own === undefined;
  const onlyNotes = listOf(result.notes).filter((note) => note?.code === 'TASK_ONLY').length;
  if (taskCtx.only === true && onlyNotes !== 1) fault('notes', 'the setup is for a task alone, and TASK_ONLY does not stand once');
  if (taskCtx.only !== true && onlyNotes > 0) fault('notes', 'TASK_ONLY stands, and the boss is not only fought on a task');
  if ((taskCtx.only === true || !forOwn) && result.context?.onTask !== true) fault('context', 'the setup is for a task, and is not built as on it');
  for (const { code } of listOf(result.notes).filter((note) => ['ON_TASK', 'ON_TASK_UNKNOWN'].includes(note?.code))) {
    if (taskCtx.only === true) fault('notes', `${code} stands, and the setup is for a task alone`);
    else if (!forOwn) fault('notes', `${code} stands, and the account is not known to be on the task`);
  }
  for (const [where, entry] of forOwn ? [] : reasons) {
    if (entry?.code === 'SKIP_NOT_ON_TASK' && entry.params?.state !== 'setup') fault(where, 'SKIP_NOT_ON_TASK speaks of the task of the account, and the setup is for a task');
  }

  // 12 to 15 and 17 to 19 hold the setup against the rows of required items (below). What they
  // need is worked out here, because rule 7 reads it too.
  const required = requiredFor(ctx, call);
  // With picks the rows are held against the slots; without (Recommended, an unknown bank, an
  // example loadout) against the blockers and the notes alone.
  const picking = result.mode === 'bank' && ownership.bankKnown === true && Object.keys(slots).length > 0;
  const pieceSlots = required.set === null ? [] : required.set.row.ways[0].pieces.map((piece) => piece.slot);
  // The row that locks a slot, or null.
  // In the God Wars Dungeon also what was put on for a god (rule 25 below).
  const swapped = listOf(result.protection).filter((each) => each?.swap).map(({ god, swap }) => ({ slot: swap.slot, lock: true, row: { strength: 'recommended' }, against: `the followers of ${god} around the boss`, ids: [swap.id] }));
  const lockOf = (slot) => [required.worn[slot], swapped.find((state) => state.slot === slot), required.twoWay?.slot === slot ? required.twoWay : null, pieceSlots.includes(slot) ? required.set : null]
    .find((state) => state?.lock === true) ?? null;

  for (const [name, pick] of picked) {
    // 7. Task headgear only on a task, or where a row of required items locks it in: there it
    // is worn for what it protects from. At the Wintertodt it is worn for its warmth.
    if (conditionIndex?.isTaskHeadgear(pick.ownedId) && result.context?.onTask !== true && lockOf(name) === null && slots[name].reason?.code !== 'SKILL_WARM') {
      fault(name, `${pick.name} is picked while the account is not known to be on a task`);
    }
    // 8. A piece of a set only with its set, for the class of the variant.
    const setId = conditionIndex?.setOf(pick.ownedId) ?? null;
    if (setId !== null && !setStatus(conditionIndex.sets[setId], ownership, variant?.combatClass ?? null).complete) {
      fault(name, `${pick.name} is picked while its set (${setId}) is not complete`);
    }
    // 9. Never a broken copy.
    if (pick.ownedVariant === 'broken' || index.versionClass(pick.ownedId) === 'broken') fault(name, `the picked copy of ${pick.name} is broken`);
    // 9a. A fill is not on the slot's own wiki list.
    const lists = (name === 'weapon' ? ['weapon', 'twoHanded'] : [name]).flatMap((list) => variant?.gear?.slots?.[list] ?? []);
    if (slots[name].reason?.code === 'FILL_STAT' && altsOf(lists).some((alt) => alt.ref.itemIds.includes(pick.ownedId))) {
      fault(name, `${pick.name} fills the slot although the wiki's list for it names the item`);
    }
  }

  // 9c. A fill is an item the setup can use, it has what it is said to have the highest of,
  // and no other item the setup can use has more of it: the sentence speaks of those items,
  // not of the whole bank. Ammunition is compared with ammunition of its kind that the weapon fires. Under the
  // Wilderness rule the items the setup can use are those the fill was chosen from (W§6.4): a
  // keeper's and the weapon's among what may be worn at all; with the limit in its sentence,
  // among what costs the limit or less to lose and is not worth so much that the game might keep
  // it in the place of a keeper (W§5.6 step 7).
  const inHand = weapon === null ? null : { id: weapon.ownedId, row: weaponRow };
  const ruled = isRecord(result.risk) && result.risk.active === true;
  const floor = ruled ? Math.min(...listOf(result.risk.keptItems).filter((entry) => entry?.designated === true).map((entry) => entry.keepValue).filter(Number.isFinite)) : Infinity;
  // A fill under the limit lowers none of the first two bonuses of the class it was read for
  // (params.cls; lowersCompared(), review of the built work, finding 11).
  const fillsOf = (name, params) => {
    const riskFilter = !ruled ? null : Number.isFinite(params?.limit) ? 'cheap' : name === 'ammo' ? null : 'wearable';
    const pool = [...fillCandidates(ctx, call, name, inHand, { riskFilter }).entries()];
    const keptOut = (id) => riskFilter === 'cheap' && riskOf(ctx, id).keepValue * ORDER_MARGIN > floor;
    const lowers = (row) => riskFilter === 'cheap' && lowersCompared(row, { cls: params?.cls ?? null, weaponRow }) !== null;
    return pool.filter(([row, id]) => !keptOut(id) && !lowers(row));
  };
  // Under the rule the ammunition a weapon fires is filled from what a stack of AMMO_STACK lets
  // through at the limit; where none does, from those with a price whose stack costs least; where
  // none has a price, from all (the stage 3b part 1 plan, D2). entries: [[row, held id]].
  const fires = isRecord(weaponRow) && weaponFacts(weaponRow).takes !== null;
  const stackPool = (entries) => {
    const priceOf = ([, id]) => tradeOfId(ctx, id).price;
    const priced = entries.filter((entry) => Number.isFinite(priceOf(entry)));
    const free = priced.filter((entry) => priceOf(entry) * AMMO_STACK <= result.risk.limit);
    if (free.length > 0 || priced.length === 0) return free.length > 0 ? free : entries;
    const least = Math.min(...priced.map(priceOf));
    return priced.filter((entry) => priceOf(entry) === least);
  };
  const style = styleWorn(variant, weaponRow);
  for (const [name, pick] of picked) {
    const { code, params } = slots[name].reason ?? {};
    if (code !== 'FILL_STAT' || params?.basis !== 'slotStat') continue;
    const read = slotMetric(params.metric, weaponRow);
    const worn = rowOf(pick);
    const ofKind = fillsOf(name, params).filter(([row]) => name !== 'ammo' || (ammoKindOf(row) === ammoKindOf(worn) && (!fires || ammoFits(row, weaponRow)) && (isOnlyTipped(worn.name) || !isOnlyTipped(row.name))));
    const usable = (name === 'ammo' && ruled && fires ? stackPool(ofKind) : ofKind).map(([row]) => row);
    if (read === null) {
      fault(name, `"${params.metric}" is no bonus a fill is worn for`);
    } else if (!usable.includes(worn)) {
      fault(name, `${pick.name} fills the slot although this setup cannot use it`);
    } else if (read(worn) !== params.value) {
      fault(name, `${pick.name} has a ${params.metric} of ${read(worn)}, not ${params.value}`);
    } else {
      const most = usable.reduce((best, row) => (read(row) > read(best) ? row : best), worn);
      if (read(most) > params.value) {
        fault(name, `${pick.name} is said to have the highest ${params.metric} among what this setup can use (${params.value}), and ${most.name} has ${read(most)}`);
      }
      // 9i. An open slot is filled for the style of the weapon the setup fights with. A skilling setup,
      // or a place whose gear is worn for a fight (activity.training), dresses its open slots for the
      // place's bonus, not for a fighting style, so the check does not apply.
      const other = name === 'ammo' || call?.activity?.skilling === true || call?.activity?.training != null ? null : ofOtherStyle(name, worn, { metric: params.metric, usable, style, weaponRow });
      if (other !== null) fault(name, `${pick.name} ${other}`);
    }
  }

  // 9f. An item worn in the place of a listed one (better.js) is on none of the slot's lists, the one
  // it replaces is on them where the pick says, and held, and the wiki's order of the two is as clear as
  // the sentence says, counted again here. Where it was counted for an item of a higher row, that one is on
  // the list there (throughNone()); where it was counted as what it becomes, it hits like that one
  // (unlikeUpgraded()); where the bonuses chose it, the order says nothing of the two and the bonuses say what
  // the sentence does (lessInNothing()).
  const replaced = {};
  for (const [name, pick] of picked) {
    const why = slots[name].reason;
    // Of ammunition, see 9k.
    if (why?.code === 'AMMO_ABOVE') continue;
    if (pick.above === undefined) {
      if (['WIKI_ABOVE', 'HELD_BETTER'].includes(why?.code)) fault(name, `${pick.name} is said to replace a listed item, and the pick names none`);
      continue;
    }
    const cells = listOf(variant?.gear?.slots?.[name]);
    const names = (alts, id) => alts.some((alt) => alt.ref.itemIds.includes(id));
    const there = cells.filter((cell) => cell.row === pick.above.row).flatMap((cell) => cell.parts.flatMap((part) => listOf(part.tiers[pick.above.tier - 1]?.alts)));
    const like = why?.params?.like;
    const countedId = like === undefined ? pick.ownedId : index.equipmentIdsOfName(like)[0];
    const { shared = 0, aAbove = 0, bAbove = 0 } = ctx.gearOrder?.compare(name, countedId, pick.above.ownedId) ?? {};
    const other = listNameOf(ctx, name, pick.above.ownedId) ?? pick.above.name;
    const byBonus = why?.code === 'HELD_BETTER';
    const byHigher = why?.params?.through !== undefined;
    if ((why?.code !== 'WIKI_ABOVE' && !byBonus) || why.params.other !== other || why.params.row !== pick.above.row) fault(name, `${pick.name} is worn for ${pick.above.name}, and the reason does not say so`);
    else if (!byBonus && !byHigher && (why.params.lists !== aAbove || why.params.shared !== shared)) fault(name, `${pick.name} is said to stand higher in ${why.params.lists} of ${why.params.shared} lists, and it does in ${aAbove} of ${shared}`);
    const placing = aAbove + bAbove;
    if (like !== undefined) for (const what of unlikeUpgraded(ctx, { id: pick.ownedId, like, cls: style, weaponRow, counted: ctx.gearOrder.compare(name, pick.ownedId, pick.above.ownedId) })) fault(name, `${pick.name} is worn for ${pick.above.name} as ${like}, ${what}`);
    if (byBonus) for (const what of lessInNothing(ctx, { slot: name, id: pick.ownedId, instead: pick.above.ownedId, cls: style, weaponRow, said: why.params })) fault(name, `${pick.name} is worn for ${pick.above.name} by its bonuses, ${what}`);
    if (byHigher) for (const what of throughNone(ctx, call, { slot: name, id: pick.ownedId, instead: pick.above.ownedId, place: pick.above, cls: style, said: why.params })) fault(name, `${pick.name} is worn for ${pick.above.name} by what the list places higher, ${what}`);
    if (!byBonus && !byHigher && (placing < 5 || aAbove / placing < 0.9 || aAbove <= shared / 2)) fault(name, `${pick.name} is worn for ${pick.above.name}, which the wiki places below it in ${aAbove} of ${shared} lists alone`);
    if (names(altsOf(cells), pick.ownedId) || !names(there, pick.above.ownedId) || !(ownership.qty(pick.above.ownedId) > 0)) fault(name, `${pick.name} is worn for ${pick.above.name}, and the list does not name the second alone, or it is not held`);
    replaced[name] = pick.above.ownedId;
  }

  // 9g. The same of a fill the wiki's order chose: the item it names is held and usable here too.
  for (const [name, pick] of picked) {
    const { code, params } = slots[name].reason ?? {};
    if (code !== 'FILL_STAT' || params?.basis !== 'slotOrder') continue;
    const other = fillsOf(name, params).find(([, id]) => (listNameOf(ctx, name, id) ?? index.nameOf(id)) === params.other)?.[1] ?? null;
    const counted = other === null ? {} : ctx.gearOrder?.compare(name, pick.ownedId, other) ?? {};
    const { shared = 0, aAbove = 0 } = counted;
    if (other === null) fault(name, `${pick.name} is said to stand above ${params.other}, which this setup cannot use`);
    else if (params.lists !== aAbove || params.shared !== shared) fault(name, `${pick.name} is said to stand above ${params.other} in ${params.lists} of ${params.shared} lists, and it does in ${aAbove} of ${shared}`);
    else if (!clearForFill(counted)) fault(name, `${pick.name} fills the slot for ${params.other}, which the wiki places below it in ${aAbove} of ${shared} lists alone`);
    if (other !== null) replaced[name] = other;
  }

  // 9h. Of either: the conditions of the rule hold, read a second time (checkBetter.js), and as a max cape
  // is in no list of the wiki, the sentence says as which cape it was counted.
  const before = { ...Object.fromEntries(picked.map(([name, pick]) => [name, pick.ownedId])), ...replaced };
  for (const [name, instead] of Object.entries(replaced)) {
    const { pick } = slots[name];
    for (const what of gatesPassed(ctx, call, { slot: name, id: pick.ownedId, instead, place: pick.above ?? null, weaponRow, before })) fault(name, `${pick.name} takes the place of ${index.nameOf(instead)}, ${what}`);
  }
  for (const [name, pick] of picked) {
    const { code, params } = slots[name].reason ?? {};
    if (code !== 'WIKI_ABOVE' && params?.basis !== 'slotOrder') continue;
    const as = listNameOf(ctx, name, pick.ownedId);
    if ((params.as ?? null) !== as) fault(name, as === null ? `the lists know ${pick.name} by its own name, and the reason speaks of ${params.as}` : `the lists know ${pick.name} as ${as}, and the reason does not say so`);
  }

  // 9j. A piece that comes from the bank and not from a list is worn with its whole set and its weapon.
  for (const { slot, what } of piecesWithoutSet(ctx, slots)) fault(slot, what);

  // 9k. A weapon fires what the bank holds for it, or says that it holds nothing (checkAmmunition()).
  for (const [name, what] of checkAmmunition(ctx, call, slots)) fault(name, what);

  // 9l. What stands at a row of the list that does not name it is a form of what the row names (checkForms()).
  for (const [name, what] of checkForms(ctx, call, slots)) fault(name, what);

  // 9d. A weapon fill says that the table lists no weapon exactly when it lists none.
  const weaponWhy = slots.weapon?.reason;
  if (weaponWhy?.code === 'FILL_STAT') {
    const listsWeapon = ['weapon', 'twoHanded'].some((list) => listOf(variant?.gear?.slots?.[list]).length > 0);
    if ((weaponWhy.params?.noList === true) === listsWeapon) {
      fault('weapon', listsWeapon ? 'the fill says the table lists no weapon, and it lists one' : 'the fill speaks of the wiki\'s list, and the table lists no weapon');
    }
  }

  // 9e. A weapon that is called one of the special-attack list is on that list, is on no
  // weapon list, and its sentence says truly whether a listed main weapon was found.
  if (weaponWhy?.code === 'SPECIAL_MAIN' && weapon !== null) {
    const idsOf = (list) => altsOf(variant?.gear?.slots?.[list]).flatMap((alt) => alt.ref.itemIds);
    const main = ['weapon', 'twoHanded'].flatMap((list) => altsOf(variant?.gear?.slots?.[list]));
    const mainFound = main.some((alt) => alt.ref.kind !== 'text' && alt.ref.slotOk === true && ownership.find(alt.ref) !== null);
    if (!idsOf('special').includes(weapon.ownedId)) {
      fault('weapon', `${weapon.name} is called a weapon of the special-attack list, and that list does not name it`);
    } else if (main.some((alt) => alt.ref.itemIds.includes(weapon.ownedId))) {
      fault('weapon', `${weapon.name} is called a weapon of the special-attack list, and a weapon list names it`);
    } else if ((weaponWhy.params?.why === 'noneFound') === mainFound) {
      fault('weapon', `the sentence says ${weaponWhy.params?.why} of the listed main weapons, and ${mainFound ? 'one was found' : 'none was found'}`);
    }
  }

  // 12 to 14, 17 and 18. What a Slayer task asks of the setup (amendment 11.5): every row of
  // required items is locked in, left to the wiki's order with a word about it, or reported as
  // missing, and never two of the three. The blocker of a row with something to carry and of
  // the row with two ways is held here as well; their lines are rules 15 and 19.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // What the result says of a row: its reasons are found by what they name.
  const namesOf = (state) => (state.missing ?? state.note)?.params.anyOf ?? [];
  const saidOf = (state, list, code) => listOf(list).filter((entry) =>
    entry?.code === code && entry.params?.against === state.against && same(entry.params?.anyOf, namesOf(state)));
  const holdsOne = (slot, ids) => {
    const pick = slots[slot]?.pick ?? null;
    return pick !== null && pick !== undefined && ids.includes(pick.ownedId);
  };
  const isRequired = (slot) => slots[slot]?.reason?.code === 'REQUIRED';
  const weaponAsked = required.weapon !== null && !required.weapon.conditional && required.weapon.found.length > 0 ? required.weapon : null;

  for (const state of required.rows) {
    const blockers = saidOf(state, result.blockers, 'MISSING_REQUIRED');
    const notes = saidOf(state, result.notes, 'REQUIRED_NOTE');
    const rule = { worn: 12, inventory: 15, weapon: 17, set: 18, twoWay: 19 }[state.kind];
    const row = `rule ${rule}, the row against ${state.against}`;
    // Missing is said once, among the blockers, and of no row of which something was found.
    if (state.missing !== null && !(blockers.length === 1 && same(blockers[0], state.missing))) {
      fault('blockers', `${row}: nothing of it was found, and its MISSING_REQUIRED does not stand once`);
    } else if (state.missing === null && blockers.length > 0) {
      fault('blockers', `${row}: a MISSING_REQUIRED stands, and the row is not missing`);
    }

    // Whether the row's note stands among the notes, by the decision table of plan task 8.
    let noted = state.note !== null && state.kind !== 'inventory';
    if (noted && !state.conditional && !picking) noted = !(state.kind === 'twoWay' && state.potion !== null);
    if (noted && !state.conditional && picking) noted = false;
    if (picking && !state.conditional) {
      if (state.kind === 'worn' || state.kind === 'twoWay') {
        // 12. A row that locks has its slot: an item of the row, for the row's reason.
        if (state.lock && !(holdsOne(state.slot, state.ids) && isRequired(state.slot))) {
          fault(state.slot, `${row} locks the slot, and it does not hold an item of the row with the reason REQUIRED`);
        }
        // 12a. Of the items of the row that were found, a Slayer helmet comes before a plain one and an
        // imbued helmet before another (the rulings of the full trip, A3). Not under the Wilderness
        // rule, which may wear the one that costs less to lose.
        if (state.lock && !(isRecord(result.risk) && result.risk.active === true)) {
          const rankOf = (id) => (conditionIndex?.isTaskHeadgear(id) !== true ? 0 : index.nameOf(id).endsWith('(i)') ? 2 : 1);
          const pick = slots[state.slot]?.pick ?? null;
          const best = Math.max(0, ...state.found.map((found) => rankOf(found.ownedId)));
          if (pick !== null && rankOf(pick.ownedId) < best) fault(state.slot, `a Slayer helmet${best === 2 ? ' (i)' : ''} was found, and the slot holds ${index.nameOf(pick.ownedId)}`);
        }
        // A row that leaves the slot to the wiki's order says what it recommends when the pick is another item.
        if (state.kind === 'worn' && !state.lock && state.note !== null) noted = !holdsOne(state.slot, state.ids);
      } else if (state.kind === 'set') {
        // 18. A set row that locks has every slot of the set.
        const pieces = state.row.ways[0].pieces;
        for (const piece of state.lock ? pieces : []) {
          if (!(holdsOne(piece.slot, piece.ids) && isRequired(piece.slot))) {
            fault(piece.slot, `${row} locks the set, and the slot does not hold its piece with the reason REQUIRED`);
          }
        }
        if (!state.lock && state.note !== null) noted = pieces.some((piece) => !holdsOne(piece.slot, piece.ids));
      } else if (state.kind === 'weapon') {
        // 17. The weapon is one the row names, or one of its categories with ammunition of the
        // row of the kind it fires; or the row is missing. Never both, never neither.
        const spec = state.weapon;
        const inHand = slots.weapon?.pick ?? null;
        const named = inHand !== null && listOf(spec.ids).includes(inHand.ownedId);
        const fires = inHand !== null && !named && listOf(spec.categories).includes(rowOf(inHand)?.category) ? weaponFacts(rowOf(inHand)).takes : null;
        const fired = slots.ammo?.pick ?? null;
        const loaded = fires !== null && fired !== null && listOf(spec.ammoIds).includes(fired.ownedId) && ammoKindOf(rowOf(fired)) === fires;
        if ((named || loaded) === (blockers.length > 0)) {
          // The ammunition is named where the row asks for some.
          const worn = `${inHand?.name ?? 'no weapon'}${spec.ammoIds === null || fired === null ? '' : ` with ${fired.name}`}`;
          fault('weapon', named || loaded
            ? `${row}: the weapon is one of the row, and the row is reported as missing`
            : `${row}: ${worn} is not what the row asks for, and the row is not reported as missing`);
        }
      }
    }
    if (noted !== (notes.length === 1)) {
      fault('notes', `${row}: its REQUIRED_NOTE ${noted ? 'does not stand once' : 'stands, and the setup says it another way'}`);
    } else if (noted && !same(notes[0], state.note)) {
      fault('notes', `${row}: its REQUIRED_NOTE is not the one the row gives`);
    }
  }
  // Nothing is said of a row the table does not apply to the setup.
  const ofRows = (list, code, own) => listOf(list).filter((entry) => entry?.code === code && !required.rows.some((state) => same(entry, own(state))));
  if (ofRows(result.blockers, 'MISSING_REQUIRED', (state) => state.missing).length > 0) fault('blockers', 'a MISSING_REQUIRED that no row of required items gives');
  if (ofRows(result.notes, 'REQUIRED_NOTE', (state) => state.note).length > 0) fault('notes', 'a REQUIRED_NOTE that no row of required items gives');

  // 25. What is said to be worn for a god is worn, is held and is of a god whose followers are there; a slot of the task stays the task's.
  const gods = godsAt(call.activity);
  if (Object.hasOwn(result, 'protection') !== (gods.length > 0 && variant?.kind === 'table' && held === null)) fault('protection', 'it stands where no followers are, or is missing where they are');
  for (const [i, entry] of listOf(result.protection).entries()) {
    if (entry.god !== godName(gods[i])) fault('protection', `${entry.god} is not the god whose followers are there`);
    if (!picking) continue;
    const wears = Object.entries(slots).filter(([, slot]) => slot.pick && isOfGod(gods[i], rowOf(slot.pick)?.name)).map(([, slot]) => slot.pick.ownedId);
    if (!same([...wears].sort(), entry.covered.map(({ id }) => id).sort())) fault('protection', `${entry.god}: what is said to be worn for it is not what is worn`);
    if (entry.swap !== null && !(wears.includes(entry.swap.id) && isRequired(entry.swap.slot))) fault(entry.swap.slot, `rule 25: ${entry.swap.name} was put on for ${entry.god}, and is not worn for that`);
    if (entry.swap !== null && required.worn[entry.swap.slot]?.lock === true) fault(entry.swap.slot, 'rule 25: the slot is that of the task');
  }
  // 13. REQUIRED stands only on a slot a row locks, or on the weapon and the ammunition a
  // weapon row asks for, and it names what that row is against.
  for (const name of Object.keys(slots).filter(isRequired)) {
    const by = lockOf(name) ?? (weaponAsked !== null && (name === 'weapon' || (name === 'ammo' && weaponAsked.weapon.ammoIds !== null)) ? weaponAsked : null);
    const said = slots[name].reason.params ?? {};
    if (by === null) fault(name, 'rule 13: the reason REQUIRED stands on a slot no row of required items has');
    else if (said.against !== by.against || said.strength !== by.row.strength) fault(name, `rule 13: REQUIRED names ${String(said.against)}, and the row is against ${by.against}`);
  }
  // 14. With the shield locked by a row the weapon takes one hand.
  if (picking && lockOf('shield') !== null && weaponRow?.isTwoHanded === true) {
    fault('weapon', `rule 14: ${weapon.name} is two-handed, and the row against ${lockOf('shield').against} locks the shield`);
  }

  // 15 and 19. What the task asks the player to carry: one line per row with something to
  // carry, saying what the bank holds, and the potion of the row that a shield or a potion
  // meets. Whether such a row is reported as missing was held against the blockers above.
  for (const problem of checkRequiredLines(result.required, ctx, call, { required })) fault('required lines', problem);
  // 19. A potion is said to need a shield only where the setup wears none of the row: with one
  // in the shield slot the warning would send the player looking for what is worn already.
  const warned = listOf(result.required).some((line) => listOf(line?.reasons).some((entry) => entry?.code === 'INV_NEEDS_SHIELD'));
  if (warned && required.twoWay !== null && holdsOne(required.twoWay.slot, required.twoWay.ids)) {
    fault('required lines', `rule 19: a potion is said to need a shield, and the ${required.twoWay.slot} slot holds ${slots[required.twoWay.slot].pick.name}`);
  }

  // 16. GearScape's default list stands only where the setup shows no wiki inventory, its own
  // or another of the page, and there it does stand; never for a skilling boss. It is a list
  // of its own kind: its heading says it is not the wiki's, and its lines are no cells. A setup that is
  // held back shows neither (rule 0).
  const { checklist = null } = result;
  const packed = listOf(variant?.inventories).length + listOf(result.inventories).length;
  const below = otherGrids(call.activity, variant).length;
  if (checklist !== null && packed > 0) fault('checklist', 'rule 16: the default list stands next to a wiki inventory of the variant');
  else if (checklist !== null && below > 0) fault('checklist', 'rule 16: the default list stands above inventories of the wiki page');
  else if (checklist !== null && call.activity?.skilling === true) fault('checklist', 'rule 16: the default list stands in the setup of a skilling boss');
  else if (checklist === null && held === null && showsChecklist(call.activity, variant, { own: isSwitchesResult(ctx, call, result) || listOf(result.inventories).length > 0 })) fault('checklist', 'rule 16: the setup has no wiki inventory and no default list');
  if (checklist !== null) problems.push(...checkChecklist(checklist, ctx, call).map((problem) => `checklist, rule 16, ${problem}`));

  // 9b. Nothing is said to fit a bank that is not known, and the note about the bank names
  // the source the bank came from: the source decides how its time is worded.
  const has = (test) => reasons.some(([, entry]) => test(entry));
  if (isComposed(call) && has((entry) => ['VARIANT_DEFAULT', 'WIKI_TOP', 'WIKI_RANK', 'WIKI_EQUAL_ALT'].includes(entry.code))) {
    fault('notes', 'the general setup of a skill, which GearScape puts together, is said to be an order of the wiki');
  }
  if (result.context?.bankKnown !== true && has((entry) => entry.code === 'VARIANT_DEFAULT')) {
    fault('variant reason', 'VARIANT_DEFAULT while the bank is not known');
  }
  // The two sentences of VARIANT_DEFAULT: "fits your synced bank best" only where no table on
  // the same footing fills more of its lists, and the weapon named is the one that is worn.
  // Neither is said of a table that leads for the task alone: the Wilderness table on a task
  // of Krystilia's, a table named after the place of the task.
  const first = result.variantReason;
  if (['VARIANT_DEFAULT', 'VARIANT_PAST'].includes(first?.code) && result.context?.bankKnown === true) {
    const summaries = call.summaries ?? summariseVariants(ctx, call);
    const own = summaries.find((entry) => entry.id === variant.id);
    // The count of the sentence is that of the slots below it, told apart as they are. Recommended
    // shows no picks: there it is the count of the summary.
    const counts = result.mode === 'bank' && slots
      ? coverageOf(Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot]?.pick ?? null])), Object.keys(variant.gear?.slots ?? {}), weaponRow?.isTwoHanded === true)
      : own;
    const { filled, listed, higher = 0 } = first.params ?? {};
    if (counts && (filled !== counts.filled || listed !== counts.listed || higher !== counts.higher)) {
      fault('variant reason', `says that ${filled} of ${listed} slots are filled from the list, ${higher} of them with something better, and it is ${counts.filled} of ${counts.listed}, ${counts.higher} of them`);
    }
    const fuller = own ? fullerTable(summaries, own) : undefined;
    const passed = passedForBank(summaries);
    if (first.code === 'VARIANT_PAST') {
      for (const what of pastFaults(first.params, passed, variant.id)) fault('variant reason', what);
    } else if (passed?.opens.id === variant.id) {
      fault('variant reason', `said to be shown first for how it fits the bank, and it opens because the bank is past "${passed.past.label}"`);
    } else if (firstForBank(summaries) !== variant.id) {
      fault('variant reason', 'said to be shown first for what the bank holds, and it is first for the task alone');
    } else if (first.params?.weapon === undefined && fuller) {
      fault('variant reason', `said to fit the bank best, and "${fuller.label}" fills more of its lists`);
    } else if (first.params?.weapon !== undefined && first.params.weapon !== own?.weapon?.name) {
      fault('variant reason', `names the weapon ${first.params.weapon}, and the weapon worn is ${own?.weapon?.name ?? 'none'}`);
    } else if (first.params?.weapon !== undefined && !fuller) {
      fault('variant reason', 'names the weapon as what put the table first, and no table fills more of its lists');
    }
  }
  for (const [, entry] of reasons.filter(([, each]) => each.code === 'BANK_AGE')) {
    if (entry.params?.source !== ownership.bankSource) {
      fault('notes', `BANK_AGE names the source ${String(entry.params?.source)}, and the bank came from ${String(ownership.bankSource)}`);
    }
  }

  // 10. Every wiki inventory of the variant: 28 slots in wiki order, and no count above what
  // is held. A worn item of an example loadout is marked only when it is held. A switches tab
  // draws the wiki grid of its plan first, with the switches laid out in it (rule 22 holds the
  // layout), then the variant's own other inventories. A setup that is held back has none of them.
  const worn = result.mode === 'bank' ? wornIds(result.slots) : [];
  const switchesGrid = isSwitchesResult(ctx, call, result) ? gridOfPlan(ctx, call) : null;
  // The stand-ins of the inventories are held to the setup they stand below (the set alternative
  // plan, 5.1): the role book of what it wears and carries.
  const special = result.mode === 'bank' ? listOf(result.special) : [];
  const roles = held === null ? roleBookOf(ctx, call, result.mode, { worn, carried: special }) : null;
  const grids = held !== null ? [] : switchesGrid === null ? ownGrids(call, roles) : [switchesGrid, ...listOf(variant?.inventories).filter((each) => each !== switchesGrid)];
  const inventories = listOf(result.inventories);
  if (held === null && inventories.length !== grids.length) fault('inventories', `${inventories.length} inventories, the variant has ${grids.length}`);
  inventories.slice(0, grids.length).forEach((inventory, i) => {
    const laid = switchesGrid !== null && i === 0 ? { switches: { worn } } : {};
    problems.push(...checkInventory(inventory, grids[i], ctx, call, result.mode, { special, roles, trip: true, ...laid }).map((problem) => `inventory ${i + 1}, ${problem}`));
  });
  for (const loadout of listOf(result.loadouts)) {
    for (const [name, item] of Object.entries(loadout.worn ?? {})) {
      if (item.owned && !(ownership.bankKnown === true && ownership.qty(item.ownedId) > 0)) {
        fault(`loadout ${loadout.label}`, `${item.ref.wikiName} (${name}) is marked and is not held`);
      }
    }
  }

  checkTabs(result, ctx, call, fault);
  checkSkilling(result, roles?.skill ?? null, ctx, call, fault, { below: otherGrids(call.activity, call.variant).length > 0 });
  checkRisk(result, ctx, call, { reasons, required }, problems);
  return problems;
}

// Whether a result is a "Void with switches" tab built as one: of the kind switches, in bank mode
// with a known bank, on a table.
const isSwitchesResult = (ctx, call, result) => result?.tab?.kind === 'switches' && switchesCall(ctx, call, result.mode);
// The wiki grid of the switches tab a call offers on its variant (planGrid()), or null.
function gridOfPlan(ctx, call) {
  const plan = switchesPlanOf(ctx, call, call.summaries ?? summariseVariants(ctx, call), createRoleBook(ctx, call));
  return plan === null || plan.baseId !== call.variant?.id ? null : planGrid(call.activity, plan);
}

// What rule 21 says of each gap setWornGaps() finds in a set tab: the slot and the words.
const GAP_WORDS = {
  weapon: ['weapon', (set) => `no weapon is worn with the ${set.label} set`],
  companion: ['weapon', (set) => `the weapon is no companion of the ${set.label} set`],
  enhancer: [null, (set) => `the enhancer of the ${set.label} set that a note of the table asks for is not worn`],
  ammunition: ['ammo', (set) => `the ammunition slot holds nothing the weapon of the ${set.label} set fires`],
};

// Rules 20 to 24 of checkSetup() (the set alternative plan, 5.4): a set tab, a switches tab, and
// the notes that speak of the tabs a call offers. Each line begins with its place and "rule <n>".
//   20  A result with `tab` comes from a call without a risk profile, in bank mode, with a known
//       bank; its variantId is its tab's id, its base the call's variant, and the tab is among
//       setTabsOf() of the call. A call that asks for a tab there gets one. A tab is never given
//       VARIANT_DEFAULT.
//   21  A set tab wears a weapon, and a found piece of every group of its set (the helm of the
//       weapon's class), each with SET_PIECE; the companion in the weapon slot; a noted enhancer in
//       its slot; and in the ammunition slot what the set's own weapon fires. No setup wears a Void
//       helm of another class than its weapon's.
//   22  A switches tab: checkSwitchesTab(), and the layout of its first inventory (rule 10).
//   23  Where call.tabs is given, a base table's setup in bank mode carries one SET_OFFERED naming
//       exactly its set tabs of call.tabs, and a SKIP_SET_NOT_USED names only one of those; the
//       base of the switches tab and every table a switch of a class it carries could be built on
//       (qualifyingTable()) carry one SWITCHES_OFFERED naming it, and no other setup does; where
//       call.tabs is not given, nothing says anything of a tab.
//   24  VOID_NOT_LISTED stands exactly where call.tabs is given, in bank mode with a known bank and
//       without a risk profile, and voidListedNowhere() holds, naming the activity.
function checkTabs(result, ctx, call, fault) {
  const { ownership, conditionIndex } = ctx;
  const allSets = conditionIndex?.allSets ?? {};
  const { variant } = call;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const tab = isRecord(result.tab) ? result.tab : null;
  const banked = result.mode === 'bank' && ownership.bankKnown === true;
  const notes = listOf(result.notes).filter(isRecord);
  const noted = (code) => notes.filter((entry) => entry.code === code);
  const book = banked ? createRoleBook(ctx, call) : null;
  const slots = result.mode === 'bank' ? result.slots ?? {} : {};

  // 20.
  if (tab === null && banked && variant?.kind === 'table' && isRecord(call.tab)) fault('tab', 'rule 20: the call asks for a set tab, and the setup is none');
  if (tab !== null) {
    let id = null;
    try {
      id = tabId(tab);
    } catch {
      fault('tab', `rule 20: the tab is of no kind, set and base a tab has (${JSON.stringify([tab.kind, tab.setId, tab.baseId])})`);
    }
    if (profileOf(call) !== null) fault('tab', 'rule 20: a set tab stands in a setup with a risk profile');
    if (result.mode !== 'bank') fault('tab', `rule 20: a set tab stands in ${String(result.mode)} mode`);
    if (ownership.bankKnown !== true) fault('tab', 'rule 20: a set tab stands while the bank is not known');
    if (tab.baseId !== variant?.id) fault('tab', `rule 20: the tab is built on ${String(tab.baseId)}, and the setup on ${String(variant?.id)}`);
    if (id !== null && result.variantId !== id) fault('tab', `rule 20: the setup is ${String(result.variantId)}, and its tab ${id}`);
    if (tab.set !== setLabelOf(ctx, tab.setId)) fault('tab', `rule 20: the tab names the set ${String(tab.set)}, and its set is ${String(setLabelOf(ctx, tab.setId))}`);
    // A tab is never the default (D18, D32): the account may have chosen it, nothing else opens it first.
    if (result.variantReason?.code === 'VARIANT_DEFAULT') fault('variant reason', 'rule 20: a set tab is said to be shown first for what the bank holds');
    if (id !== null && banked && profileOf(call) === null) {
      const offered = setTabsOf(ctx, call, call.summaries ?? summariseVariants(ctx, call), book);
      if (!offered.some((each) => each.id === id)) fault('tab', `rule 20: ${id} is not among the tabs the call offers`);
    }
  }

  // 21. The helm of the Void set against the weapon beside it, read here from the sets table and the
  // weapon alone, whatever decided them: on a tab, and on any setup whose default wears the set.
  const helms = listOf(allSets[VOID_SET]?.pieces).find((piece) => isRecord(piece?.byClass))?.byClass ?? {};
  const helmOf = SET_CLASSES.find((cls) => listOf(helms[cls]).includes(slots.head?.pick?.ownedId));
  if (helmOf !== undefined) {
    const inHand = slots.weapon?.pick ?? null;
    const inHandCls = inHand === null ? null : weaponFacts(ctx.index.equipmentFor(inHand.ownedId)).cls;
    if (inHandCls !== helmOf) fault('head', `rule 21: the helm is for ${helmOf}, and the weapon is ${inHand === null ? 'none' : `${inHand.name}, for ${inHandCls}`}`);
  }
  const set = tab?.kind === 'set' && result.mode === 'bank' ? allSets[tab.setId] ?? null : null;
  if (set !== null) {
    const cls = variant?.combatClass ?? null;
    for (const gap of setWornGaps(ctx, slots, set, cls, { noted: enhancerNoteOf(variant, set) !== null })) {
      if (gap.startsWith('piece ')) {
        fault(gap.slice('piece '.length), `rule 21: the slot holds no piece of the ${set.label} set`);
      } else {
        const [slot, words] = GAP_WORDS[gap];
        fault(slot ?? set.enhancer?.slot ?? 'tab', `rule 21: ${words(set)}`);
      }
    }
    for (const piece of listOf(set.pieces)) {
      const why = slots[piece.slot]?.reason;
      if (why?.code !== 'SET_PIECE' || why.params?.set !== set.label) fault(piece.slot, `rule 21: the piece of the ${set.label} set does not stand for its set (SET_PIECE)`);
    }
  }

  // 22.
  if (tab?.kind === 'switches' && isSwitchesResult(ctx, call, result)) checkSwitchesTab(result, ctx, call, book, fault);

  // 23.
  const own = banked && tab === null && Array.isArray(call.tabs) ? ownTabsOf(call) : [];
  const offered = own.length === 0 ? [] : [reason('SET_OFFERED', { sets: own.map((each) => setLabelOf(ctx, each.setId)), tabs: own.map((each) => each.label) })];
  if (!same(noted('SET_OFFERED'), offered)) {
    fault('notes', `rule 23: SET_OFFERED names ${noted('SET_OFFERED').map((entry) => listOf(entry.params?.tabs).join(', ')).join('; ') || 'nothing'}, and the set tabs of this table are ${own.map((each) => each.label).join(', ') || 'none'}`);
  }
  // SWITCHES_OFFERED on the base of the switches tab and on every table a switch of a class it
  // carries could be built on, once; nowhere else, and never on a tab.
  const switchesSaid = noted('SWITCHES_OFFERED');
  const switchesWanted = banked && Array.isArray(call.tabs) ? [switchesOffered(ctx, call, tab)].filter((entry) => entry !== null) : [];
  if (!same(switchesSaid, switchesWanted)) {
    fault('notes', `rule 23: SWITCHES_OFFERED ${switchesSaid.length > 0 ? 'stands' : 'does not stand'}, and ${switchesWanted.length > 0 ? `this table is offered “${switchesWanted[0].params.tab}”` : 'no Void with switches is offered on this table'}`);
  }
  for (const [name, slot] of Object.entries(slots)) {
    for (const entry of listOf(slot?.skipped).map((skip) => skip?.reason).filter((each) => each?.code === 'SKIP_SET_NOT_USED' && each.params?.tab !== undefined)) {
      if (!own.some((each) => each.label === entry.params.tab && setLabelOf(ctx, each.setId) === entry.params.set)) {
        fault(name, `rule 23: SKIP_SET_NOT_USED names the setup ${entry.params.tab}, which is no tab of this table for the ${entry.params.set} set`);
      }
    }
  }

  // 24.
  const voidSaid = noted('VOID_NOT_LISTED');
  const voidHolds = banked && Array.isArray(call.tabs) && profileOf(call) === null && isText(call.activity?.title) && voidListedNowhere(ctx, call, book);
  const voidWanted = voidHolds ? [reason('VOID_NOT_LISTED', { activity: call.activity.title })] : [];
  if (!same(voidSaid, voidWanted)) {
    fault('notes', `rule 24: VOID_NOT_LISTED ${voidSaid.length > 0 ? 'stands' : 'does not stand'}, and ${voidHolds ? 'the Void set is found and listed nowhere where the grids switch three styles' : 'it does not hold here'}`);
  }
}

// Rule 22 of checkSetup() (the set alternative plan, 5.4, task 8): a "Void with switches" tab, each
// line beginning with its place and "rule 22". The layout of its first inventory and its switches
// (held, drawn as themselves, in no more places than held with what the tab wears and carries) are
// held by checkInventory() under rule 10 ("inventory 1, …: rule 22: …"). Here: the call offers the
// tab on this table; it wears the gloves, a top, a robe and the helm of the class worn, each with
// SET_PIECE; its first inventory is the plan's grid; its tab names the classes, the helm and the
// grid; each switch is of a carried class, a weapon of its class where the wiki's grid has no weapon
// switch of it, and an ammunition or a shield beside a weapon switch of its class; and its notes
// carry SWITCHES_TAB and SET_NO_COMPARE once, SWITCHES_OVERFLOW exactly where its first inventory
// pushes cells or switches below the 28, with those counts, and SWITCH_MISSING exactly for the
// carried classes it carries no weapon for.
function checkSwitchesTab(result, ctx, call, book, fault) {
  const { index } = ctx;
  const line = (where, what) => fault(where, `rule 22: ${what}`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const summaries = call.summaries ?? summariseVariants(ctx, call);
  const plan = switchesPlanOf(ctx, call, summaries, book);
  if (plan === null || plan.baseId !== call.variant?.id) {
    line('tab', 'the call offers no Void with switches on this table');
    return;
  }
  const voidSet = ctx.conditionIndex.allSets[VOID_SET];
  const slots = result.slots ?? {};
  for (const gap of setWornGaps(ctx, slots, voidSet, plan.worn)) line(gap.replace(/^piece /, ''), `the slot holds no piece of the ${voidSet.label} set for ${plan.worn}`);
  for (const piece of listOf(voidSet.pieces)) {
    const why = slots[piece.slot]?.reason;
    if (why?.code !== 'SET_PIECE' || why.params?.set !== voidSet.label) line(piece.slot, `the piece of the ${voidSet.label} set does not stand for its set (SET_PIECE)`);
  }
  const grid = planGrid(call.activity, plan);
  const first = listOf(result.inventories)[0] ?? null;
  if (first?.label !== grid?.label || !Number.isInteger(first?.switches)) line('inventories', `the first inventory is ${first?.label ?? 'none'}, and the wiki's grid of the tab is ${grid?.label}`);
  const helm = slots.head?.pick?.name ?? null;
  const styles = [plan.worn, ...plan.carried];
  if (!same([result.tab.styles, result.tab.helm, result.tab.grid], [styles, helm, grid?.label])) {
    line('tab', `the tab names ${JSON.stringify([result.tab.styles, result.tab.helm, result.tab.grid])}, and wears and carries ${JSON.stringify([styles, helm, grid?.label])}`);
  }

  // Each switch, against the plan and the wiki's grid.
  const views = [...listOf(first?.cells), ...listOf(first?.overflow)].filter((view) => isRecord(view?.switchOf));
  const wikiCells = [...listOf(grid?.cells), ...listOf(grid?.overflow)].filter((cell) => cell?.kind === 'item' && isRecord(cell.ref));
  const hasWeapon = (cls) => wikiCells.some((cell) => {
    const role = book.roleOf(cell.ref);
    return role?.kind === 'gear' && role.slot === 'weapon' && role.cls === cls;
  });
  for (const view of views) {
    const { cls, part, ownedId } = view.switchOf;
    const where = `switch ${index.nameOf(ownedId) ?? String(ownedId)}`;
    const row = index.equipmentFor(ownedId);
    if (!plan.carried.includes(cls)) line(where, `the switch is for ${cls}, which the tab does not carry`);
    else if (part === 'weapon' && hasWeapon(cls)) line(where, `the switch is for ${cls}, and the wiki's inventory has a ${cls} weapon switch`);
    else if (part !== 'weapon' && !views.some((other) => other.switchOf.cls === cls && other.switchOf.part === 'weapon')) line(where, `the ${part} of no weapon switch for ${cls}`);
    if (part === 'weapon' && (row?.slot !== 'weapon' || itemClass(row) !== cls)) line(where, `the weapon switch for ${cls} is no ${cls} weapon`);
  }

  // Its notes.
  const notes = listOf(result.notes).filter(isRecord);
  const noted = (code) => notes.filter((entry) => entry.code === code);
  const said = helm === null ? [] : [{ helm, styles: plan.carried, grid: plan.grid.label }];
  if (!same(noted('SWITCHES_TAB').map((entry) => entry.params), said)) line('notes', 'SWITCHES_TAB does not stand once naming the helm worn, the classes carried and the grid');
  if (noted('SET_NO_COMPARE').length !== 1) line('notes', 'SET_NO_COMPARE does not stand once');
  const pushes = first?.pushed > 0 || first?.switchesOver > 0;
  const counts = pushes ? [{ n: first.switches, m: first.pushed, ...(first.switchesOver > 0 ? { k: first.switchesOver } : {}) }] : [];
  if (!same(noted('SWITCHES_OVERFLOW').map((entry) => entry.params), counts)) {
    line('notes', `SWITCHES_OVERFLOW ${noted('SWITCHES_OVERFLOW').length > 0 ? 'stands' : 'does not stand'}, and ${pushes ? `the grid pushes ${first.pushed} cells and ${first.switchesOver} switches below the 28` : 'everything fits in the 28'}`);
  }
  const missing = switchesMissing(ctx, { ...call, summaries }, plan, first, result.special);
  if (!same(noted('SWITCH_MISSING'), missing)) {
    line('notes', `SWITCH_MISSING names ${noted('SWITCH_MISSING').map((entry) => entry.params?.style).join(', ') || 'nothing'}, and the tab carries no weapon for ${missing.map((entry) => entry.params.style).join(', ') || 'none of its classes'}`);
  }
}

// The Wilderness lines of checkSetup() (W§7.9; the Wilderness plan's 5.7), each beginning
// "risk <n>:", n the number of the invariant of W§7.9; "risk off" for the lines of the switch
// off, "risk zone" for those of every setup, "risk table" for a profile without the death table,
// "risk rows" for the alternatives of Recommended.
//   Every setup: risk stands exactly where the call has a profile, and is that profile's; a
//   profile is for the call's own zone; call.wilderness is true exactly in the zone 'in' or
//   'task'; WILDERNESS_TASK stands only on a Wilderness task, of the form master only for
//   Krystilia and of the form location only for a place that names the Wilderness; without risk no RISK_, SKIP_RISK_
//   or WILDERNESS_BOSS code stands anywhere. With risk, `why` is what the context and the mode
//   make it, and RISK_TOTAL never stands without RISK_EXCLUDES and RISK_CHECK_GAME (9).
//   Without a figure (why 'noPrices', 'noTable', 'recommended', 'example', 'bankUnknown', D28):
//   no RISK_TOTAL, no total, no kept items, and no pick that says what it risks (6). On a setup that
//   is held back (heldBack()) why is 'noPrices', an example loadout among them, and RISK_NO_PRICES,
//   RISK_KEPT_RULE and RISK_GONE_WORN, which speak of a setup, do not stand (6).
//   With the rule (active) invariants 1 to 10, the lines of 3 and 8 excusing an item of a slot a
//   row of required items locks, over the limit and not kept, exactly when RISK_WEAPON_UNKEPT of
//   the form required (or RISK_GONE_WORN) names it and no candidate of its slot is wearable and
//   cheap (D26). Since the stage 3b part 1 plan (5.1): 3 holds the ammunition a weapon fires to the
//   limit for a stack of AMMO_STACK (checkStack()), and 8 holds the weapon with nothing kept to the
//   walk's own answer (checkNothingKept()). With the switch off ('off') 4, 6 and 9, nothing designated, RISK_MODE_OFF, and
//   what is lost for good named in RISK_GONE_WORN.
//   Recommended: every alternative of kind item or group says what its found copy, else the item
//   its name names, costs to lose; one of kind text says nothing (D29).
function checkRisk(result, ctx, call, { reasons, required }, problems) {
  const { index, ownership, conditionIndex } = ctx;
  const line = (label, what) => problems.push(`risk ${label}: ${what}`);
  const profile = profileOf(call);
  const risk = isRecord(result.risk) ? result.risk : null;
  const notes = listOf(result.notes).filter(isRecord);
  const noted = (code) => notes.filter((entry) => entry.code === code);
  const has = (code) => noted(code).length > 0;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // Every setup.
  const zone = call?.zone ?? null;
  if ((call?.wilderness === true) !== (zone === 'in' || zone === 'task')) line('zone', `the call says wilderness ${String(call?.wilderness)} in the zone ${String(zone)}`);
  if (has('WILDERNESS_TASK') && call?.wildernessTask !== true) line('zone', 'WILDERNESS_TASK stands, and the task is no Wilderness task');
  // Of the form master only for Krystilia, of the form location only for a place that names the
  // Wilderness and a task that is not hers (the stage 3b part 1 plan, D3).
  for (const entry of noted('WILDERNESS_TASK')) {
    const { master, location } = isRecord(entry.params) ? entry.params : {};
    if (master !== undefined && !isWildernessMaster(master)) line('zone', `WILDERNESS_TASK says ${String(master)} assigned the task, who is not Krystilia`);
    if (master === undefined && !namesWilderness(location)) line('zone', `WILDERNESS_TASK says the task is for ${String(location)}, which names no Wilderness`);
    if (master === undefined && isWildernessMaster(call?.task?.master)) line('zone', "WILDERNESS_TASK of the form location stands on a task of Krystilia's");
  }
  // Monsters that are fought there alone say so, where the task does not.
  const only = onlyInWilderness(ctx.monstersOf(call?.activity), call?.activity?.categories);
  if (call?.activity?.kind !== 'boss' && only !== null) {
    if (zone !== 'task') line('zone', 'the monsters are fought in the Wilderness alone, and the call is not in it');
    if (!has('WILDERNESS_TASK') && !noted('WILDERNESS_ONLY').some((entry) => entry.params?.why === only)) line('zone', 'the monsters are fought in the Wilderness alone, and no note says so');
  } else if (has('WILDERNESS_ONLY')) line('zone', 'WILDERNESS_ONLY stands, and the monsters are fought elsewhere too');
  if (profile !== null && (!CALL_ZONES.includes(zone) || profile.zone !== zone)) line('zone', `the profile is for the zone ${String(profile.zone)}, and the call is in ${String(zone)}`);
  if (risk === null || profile === null) {
    if (risk === null && profile !== null) line('zone', 'the call has a risk profile, and the setup says nothing of what it risks');
    if (risk !== null && profile === null) line('zone', 'the setup says what it risks, and the call has no risk profile');
    for (const [where, entry] of reasons) {
      if (RISK_ONLY.test(entry?.code ?? '')) line('zone', `${where}: ${entry.code} stands in a setup without risk`);
    }
    return;
  }
  for (const key of ['zone', 'kept', 'limit', 'on']) {
    if (risk[key] !== profile[key]) line('zone', `the setup's ${key} is ${String(risk[key])}, and the profile's ${String(profile[key])}`);
  }
  if (!isRecord(ctx.deathIndex)) line('table', 'the call has a risk profile, and there is no death table to read it with');

  const bankKnown = ownership.bankKnown === true;
  const held = heldBack(ctx, call, result.mode) !== null;
  const expected = result.mode === 'recommended' ? 'recommended'
    : !bankKnown ? 'bankUnknown'
      : held ? 'noPrices'
        : call.variant?.kind !== 'table' ? 'example'
          : !isRecord(ctx.deathIndex) ? 'noTable'
            : ctx.prices === null || ctx.prices === undefined ? 'noPrices'
              : profile.on === true ? null : 'off';
  if (risk.why !== expected) line(expected === 'noTable' || risk.why === 'noTable' ? 'table' : 'zone', `why is ${String(risk.why)}, and should be ${String(expected)}`);
  if (risk.active !== (expected === null)) line('zone', `active is ${String(risk.active)}, and the rule ${expected === null ? 'ran' : 'did not run'}`);
  // What a death to the monster does stands where something was picked or could have been: on a
  // task of revenants RISK_REVENANT_DEATH, and on no other (review of the built work, finding 4).
  const deathSaid = !['recommended', 'example', 'bankUnknown'].includes(expected);
  if (has('RISK_REVENANT_DEATH') !== (deathSaid && isRevenantTask(call))) {
    line('zone', `RISK_REVENANT_DEATH ${has('RISK_REVENANT_DEATH') ? 'stands' : 'does not stand'}, and the call is ${isRevenantTask(call) ? '' : 'not '}a task of revenants`);
  }
  // 9, for every setup with risk.
  if (has('RISK_TOTAL') && !(has('RISK_EXCLUDES') && has('RISK_CHECK_GAME'))) line(9, 'RISK_TOTAL stands without RISK_EXCLUDES and RISK_CHECK_GAME');
  // Where nothing was picked, or neither prices nor the death table were there, no figure (D28).
  const picking = result.mode === 'bank' && bankKnown && call.variant?.kind === 'table';
  if (has('RISK_MODE_OFF') !== (picking && profile.on === false)) line('off', `RISK_MODE_OFF ${has('RISK_MODE_OFF') ? 'stands' : 'does not stand'}, and the switch is ${profile.on ? 'on' : 'off'}`);
  if (held && has('RISK_KEPT_RULE')) line(6, 'RISK_KEPT_RULE stands, and the setup is held back');
  if (has('RISK_NO_PRICES') !== (picking && !held && expected === 'noPrices')) line(6, `RISK_NO_PRICES ${has('RISK_NO_PRICES') ? 'stands' : 'does not stand'}, and why is ${String(expected)}`);
  if (has('RISK_MODE') !== (expected === null)) line(8, `RISK_MODE ${has('RISK_MODE') ? 'stands' : 'does not stand'}, and the rule ${expected === null ? 'ran' : 'did not run'}`);
  if (result.mode === 'recommended') checkRiskRows(result, ctx, call, line);
  if (expected !== null && expected !== 'off') {
    const lists = ['keptItems', 'lost', 'notCounted', 'gone', 'leftOut', 'requiredUnkept'].filter((key) => listOf(risk[key]).length > 0);
    if (risk.total !== null || has('RISK_TOTAL')) line(6, `why is ${String(expected)}, and a figure stands`);
    if (lists.length > 0) line(6, `why is ${String(expected)}, and ${lists.join(', ')} ${lists.length === 1 ? 'is' : 'are'} not empty`);
    for (const slot of WORN_SLOTS) {
      const pick = result.mode === 'bank' ? result.slots?.[slot]?.pick : null;
      if (isRecord(pick) && pick.risk !== null && pick.risk !== undefined) line(6, `${slot}: ${pick.name} says what it risks, and why is ${String(expected)}`);
    }
    // Without prices, what is worn or carried and lost for good is named by the death table alone,
    // in the form without a figure; nowhere else without a figure (review, finding 10).
    const goneNow = expected === 'noPrices' && picking ? goneWithoutPrices(ctx, { slots: result.slots, special: result.special }) : [];
    const goneSaid = noted('RISK_GONE_WORN');
    if (!same(goneSaid, goneNow.length > 0 ? [reason('RISK_GONE_WORN', { items: goneNow, figure: false })] : [])) {
      line(6, `RISK_GONE_WORN names ${goneSaid.map((entry) => listOf(entry.params?.items).join(', ')).join('; ') || 'nothing'}, and what is lost for good without a figure is ${goneNow.join(', ') || 'nothing'}`);
    }
    return;
  }

  const slots = result.slots ?? {};
  const { kept, limit } = risk;
  const active = expected === null;
  const weapon = slots.weapon?.pick ?? null;
  const weaponRow = isRecord(weapon) ? index.equipmentFor(weapon.ownedId) : null;
  // Ammunition a weapon fires is a stack of unknown size, in no figure (D20).
  const fired = weaponRow !== null && weaponFacts(weaponRow).takes !== null;
  const isRequired = (place) => place !== 'special' && slots[place]?.reason?.code === 'REQUIRED';
  const items = [];
  for (const slot of WORN_SLOTS) {
    const pick = slots[slot]?.pick;
    if (!isRecord(pick)) continue;
    if (slot === 'ammo' && fired) {
      if (pick.risk !== null && pick.risk !== undefined) line(6, `ammo: ${pick.name} is what the weapon fires, and it says what it risks`);
      // 3. Held against the limit by the price of a stack (the stage 3b part 1 plan, 5.1).
      if (active) checkStack(ctx, call, slots.ammo, limit, required, line);
      continue;
    }
    items.push({ place: slot, ownedId: pick.ownedId, shown: pick.risk ?? null, details: listOf(slots[slot].details) });
  }
  if (isRecord(slots.weapon?.tool)) items.push({ place: 'tool', ownedId: slots.weapon.tool.ownedId, shown: slots.weapon.tool.risk ?? null, details: [] });
  listOf(result.special).filter(isRecord).forEach((entry) => items.push({ place: 'special', ownedId: entry.ownedId, shown: entry.risk ?? null, details: listOf(entry.reasons) }));
  for (const item of items) {
    item.name = index.nameOf(item.ownedId);
    item.risk = riskOf(ctx, item.ownedId);
    item.where = item.place === 'special' ? `special ${item.name}` : item.place;
    const { shown } = item;
    if (!isRecord(shown) || shown.loss !== item.risk.loss || shown.basis !== item.risk.basis || shown.keepValue !== item.risk.keepValue) {
      line(6, `${item.where}: ${item.name} says it risks ${isRecord(shown) ? `${shown.loss} (${shown.basis})` : 'nothing'}, and riskOf gives ${item.risk.loss} (${item.risk.basis})`);
    }
  }
  const keyOf = (entry) => `${entry?.place}#${entry?.ownedId}`;
  const keptKeys = listOf(risk.keptItems).map(keyOf);
  const isKept = (item) => keptKeys.includes(keyOf(item));
  const outside = items.filter((item) => !isKept(item));
  const designated = items.filter((item) => item.shown?.designated === true);
  const unkeptNames = noted('RISK_WEAPON_UNKEPT').filter((entry) => entry.params?.role === 'required').map((entry) => entry.params?.item);
  const goneNames = listOf(noted('RISK_GONE_WORN')[0]?.params?.items);
  // D26: an item of a locked slot worn over the limit and not kept, as its row needs, said so,
  // where no candidate of its slot is wearable and cheap.
  const excused = (item) => isRequired(item.place) && !isKept(item)
    && (unkeptNames.includes(item.name) || goneNames.includes(item.name))
    && !slotCandidates(ctx, call, item.place, { required }).some((candidate) => candidate.cheap);

  // 4. The kept items are the game's, by keep value and the tie rule; every designated item is one.
  const ofGame = keptOf(items.map((item) => ({ place: item.place, ownedId: item.ownedId, keepValue: item.risk.keepValue, loss: item.risk.loss, alwaysLost: item.risk.alwaysLost })), kept).map(keyOf);
  // What the game never keeps says so (review of the built work, finding 7).
  for (const item of items.filter((each) => each.risk.alwaysLost === true)) {
    if (!item.details.some((entry) => entry?.code === 'RISK_ALWAYS_LOST')) line(4, `${item.where}: ${item.name} is always lost, and RISK_ALWAYS_LOST does not say so`);
  }
  if (!same(keptKeys, ofGame)) line(4, `the kept items are ${keptKeys.join(', ') || 'none'}, and the game keeps ${ofGame.join(', ') || 'none'}`);
  for (const item of designated) {
    if (!isKept(item)) line(4, `${item.where}: ${item.name} is meant to be kept, and is not among the kept items`);
  }
  const keptDesignated = listOf(risk.keptItems).filter((entry) => entry?.designated === true).map(keyOf);
  if (!same(keptDesignated, designated.filter(isKept).map(keyOf).sort((a, b) => keptKeys.indexOf(a) - keptKeys.indexOf(b)))) {
    line(4, 'the kept items say other items are meant to be kept than the picks do');
  }

  // 6. The figure is the sum of the known losses of what is not kept; what has none is named.
  const known = (item) => Number.isFinite(item.risk.loss);
  const total = outside.filter(known).reduce((sum, item) => sum + item.risk.loss, 0);
  if (risk.total !== total) line(6, `the figure is ${String(risk.total)}, and what is lost and has a loss comes to ${total}`);
  const unknownNames = outside.filter((item) => !known(item) && item.risk.basis !== 'gone').map((item) => item.name);
  if (!same(risk.notCounted, unknownNames)) line(6, `the items not counted are ${listOf(risk.notCounted).join(', ') || 'none'}, and should be ${unknownNames.join(', ') || 'none'}`);
  if (!same(listOf(risk.lost).map(keyOf), outside.map(keyOf))) line(6, 'the items lost are not those that are not kept');
  const totals = noted('RISK_TOTAL');
  if (totals.length !== 1 || totals[0].params?.gp !== risk.total || totals[0].params?.kept !== kept) line(6, 'RISK_TOTAL does not stand once with the figure and the setting');
  const notCountedNote = noted('RISK_NOT_COUNTED');
  if (!same(notCountedNote.map((entry) => entry.params?.items), unknownNames.length > 0 ? [unknownNames] : [])) line(6, 'RISK_NOT_COUNTED does not name exactly the items not counted');

  // 1 and the switch off: what is lost for good and not kept is named in RISK_GONE_WORN, and in no figure.
  const gone = outside.filter((item) => item.risk.basis === 'gone').map((item) => item.name);
  const goneLabel = active ? 1 : 'off';
  if (!same(risk.gone, gone)) line(goneLabel, `the items lost for good are ${listOf(risk.gone).join(', ') || 'none'}, and should be ${gone.join(', ') || 'none'}`);
  if (!same(noted('RISK_GONE_WORN').map((entry) => entry.params?.items), gone.length > 0 ? [gone] : [])) line(goneLabel, 'RISK_GONE_WORN does not name exactly what is worn, lost for good and not kept');

  if (!active) {
    // The switch off: nothing is meant to be kept.
    if (designated.length > 0 || keptDesignated.length > 0) line('off', `the switch is off, and ${[...designated.map((item) => item.name)].join(', ') || 'a kept item'} is meant to be kept`);
    if (listOf(risk.leftOut).length > 0 || listOf(risk.requiredUnkept).length > 0 || has('RISK_WEAPON_UNKEPT')) line('off', 'the switch is off, and the setup says what the rule left out');
    return;
  }

  for (const item of items) {
    // 1. Nothing lost for good, but in a slot a row of required items locks.
    if (item.risk.basis === 'gone' && !isRequired(item.place)) line(1, `${item.where}: ${item.name} is worn, and the wiki says it is lost for good`);
    // 2. Nothing of an unknown loss that the game values over the limit, or not at all.
    if (item.risk.basis !== 'gone' && !isWearable(item.risk, limit)) line(2, `${item.where}: ${item.name} has no known loss, and the game values it at ${String(item.risk.keepValue)}`);
    // 3. Kept, or the limit or less, but the weapon, a tool carried in its stead and an excused required item.
    if (!['weapon', 'tool'].includes(item.place) && !isKept(item) && !(item.risk.limitValue <= limit) && !excused(item)) {
      line(3, `${item.where}: ${item.name} costs ${String(item.risk.limitValue)} gp to lose, more than the limit of ${limit} gp, and is not kept`);
    }
    // 7. No piece of a set, but of a set a row of required items locks.
    if (item.place !== 'special' && (conditionIndex?.setOf(item.ownedId) ?? null) !== null && !isRequired(item.place)) {
      line(7, `${item.where}: ${item.name} is a piece of a set`);
    }
    // 9. A keeper that converts says by what the game is taken to rank it.
    if (item.shown?.designated === true && item.risk.basis === 'converted' && item.risk.assumed && !item.details.some((entry) => entry?.code === 'RISK_ASSUMED_VALUE')) {
      line(9, `${item.where}: ${item.name} is meant to be kept by the price of what it turns into, and RISK_ASSUMED_VALUE does not stand`);
    }
  }

  // 5. Nothing outside the kept items is worth more than 80% of the cheapest designated one, but
  // the weapon and what a row of required items locks.
  const floorOf = Math.min(...listOf(risk.keptItems).filter((entry) => entry?.designated === true).map((entry) => entry.keepValue).filter(Number.isFinite));
  for (const item of outside) {
    if (['weapon', 'tool'].includes(item.place) || isRequired(item.place) || !Number.isFinite(item.risk.keepValue)) continue;
    if (item.risk.keepValue * ORDER_MARGIN > floorOf) line(5, `${item.where}: ${item.name} is worth ${item.risk.keepValue}, nearly as much as the cheapest item meant to be kept (${floorOf})`);
  }

  // 8. At most `kept` items over the limit, the weapon and each excused required item besides,
  // each named by RISK_WEAPON_UNKEPT; and that sentence only where it is true.
  const over = items.filter((item) => !(item.risk.limitValue <= limit));
  const weaponItem = items.find((item) => item.place === 'weapon') ?? items.find((item) => item.place === 'tool') ?? null;
  const weaponNotes = noted('RISK_WEAPON_UNKEPT').filter((entry) => entry.params?.role === undefined || ['cheapest', 'cheapestFill'].includes(entry.params?.role));
  const weaponUnkept = weaponItem !== null && !isKept(weaponItem) && over.includes(weaponItem);
  if (weaponUnkept !== (weaponNotes.length === 1 && weaponNotes[0].params?.item === weaponItem?.name) || weaponNotes.length > 1) {
    line(8, weaponUnkept ? `${weaponItem.name} is worn over the limit and not kept, and RISK_WEAPON_UNKEPT does not name it` : 'RISK_WEAPON_UNKEPT names the weapon, and it is kept or under the limit');
  }
  if (kept === 0 && weaponUnkept && weaponItem.place === 'weapon') checkNothingKept(ctx, call, weaponItem, weaponNotes[0] ?? null, required, line);
  if (kept !== 0 && weaponNotes.some((entry) => ['cheapest', 'cheapestFill'].includes(entry.params?.role))) line(8, `RISK_WEAPON_UNKEPT of the role ${weaponNotes.find((entry) => entry.params?.role !== undefined).params.role} stands, and something is kept`);
  const counted = over.filter((item) => !(item === weaponItem && weaponUnkept) && !excused(item));
  if (counted.length > kept) line(8, `${counted.length} items cost more than the limit of ${limit} gp to lose (${counted.map((item) => item.name).join(', ')}), and ${kept} are kept`);
  for (const name of unkeptNames) {
    const item = items.find((each) => each.name === name && isRequired(each.place));
    if (!item || isKept(item) || !over.includes(item)) line(8, `RISK_WEAPON_UNKEPT names ${String(name)} as needed and not kept, and it is not worn so`);
  }
  if (!same(listOf(risk.requiredUnkept).map((entry) => entry?.name), unkeptNames)) line(8, 'the required items not kept are not those RISK_WEAPON_UNKEPT names');

  // 10. A slot emptied for the limit has no candidate that is wearable and cheap and that the
  // order check of step 7 lets through: one worth nearly as much as a keeper is passed over with
  // SKIP_RISK_ORDER, and may leave the slot empty.
  for (const slot of WORN_SLOTS) {
    const entry = slots[slot];
    if (entry?.pick !== null || entry?.reason?.code !== 'KEEP_EMPTY' || entry.reason.params?.why !== 'riskLimit') continue;
    const cheap = slotCandidates(ctx, call, slot, { required })
      .filter((candidate) => candidate.cheap && !(riskOf(ctx, candidate.ownedId).keepValue * ORDER_MARGIN > floorOf));
    if (cheap.length > 0) line(10, `${slot}: the slot is empty for the limit, and ${cheap.map((candidate) => candidate.name).join(', ')} could be worn under it`);
  }
}

// Invariant 3 of checkRisk() for the ammunition a weapon fires (the stage 3b part 1 plan, 5.1, D2):
// a stack of AMMO_STACK costs the limit or less at its price; or RISK_AMMO with `over` names it, no
// candidate of the kind found is within the limit, and none with a price costs less; or it has no
// price, RISK_AMMO_NO_PRICE names it, and no candidate of the kind found has one. The candidates are
// those of the walk (slotCandidates()): the listed copies of the kind, else the fills of it.
// ammo: the SlotBank of the ammunition slot, with a pick.
function checkStack(ctx, call, ammo, limit, required, line) {
  const { pick } = ammo;
  const each = tradeOfId(ctx, pick.ownedId).price;
  const warnings = listOf(ammo.warnings).filter(isRecord);
  const names = (list) => list.map((candidate) => candidate.name).join(', ');
  const others = slotCandidates(ctx, call, 'ammo', { required }).filter((candidate) => candidate.ownedId !== pick.ownedId);
  if (!Number.isFinite(each)) {
    if (!warnings.some((entry) => entry.code === 'RISK_AMMO_NO_PRICE' && entry.params?.item === pick.name)) line(3, `ammo: ${pick.name} has no price, and RISK_AMMO_NO_PRICE does not say so`);
    const priced = others.filter((candidate) => candidate.priced);
    if (priced.length > 0) line(3, `ammo: ${pick.name} has no price, and ${names(priced)} found has one`);
    return;
  }
  if (each * AMMO_STACK <= limit) return;
  const said = warnings.some((entry) => entry.code === 'RISK_AMMO' && entry.params?.item === pick.name && entry.params?.over === true);
  if (!said) line(3, `ammo: ${AMMO_STACK} of ${pick.name} cost about ${each * AMMO_STACK} gp, more than the limit of ${limit} gp, and RISK_AMMO does not say that none found costs less`);
  const within = others.filter((candidate) => candidate.cheap);
  if (within.length > 0) line(3, `ammo: ${AMMO_STACK} of ${pick.name} cost about ${each * AMMO_STACK} gp, and ${names(within)} found cost the limit or less`);
  const less = others.filter((candidate) => candidate.priced && tradeOfId(ctx, candidate.ownedId).price < each);
  if (within.length === 0 && less.length > 0) line(3, `ammo: ${AMMO_STACK} of ${pick.name} cost about ${each * AMMO_STACK} gp, and ${names(less)} found cost less`);
}

// Invariant 8 of checkRisk() for the weapon with nothing kept (the stage 3b part 1 plan, 5.1, D1),
// worn over the limit: excused only as the walk wears it. Where a listed weapon is found, none of
// them costs the limit or less, none costs less to lose, and RISK_WEAPON_UNKEPT is of the role
// cheapest; where none is found, no fill among what is cheap exists, and a fill is worn as the one
// of least loss of those that compete, with RISK_WEAPON_UNKEPT of the role cheapestFill (the review
// of the built work, finding 1). weaponItem: the worn weapon with its risk. note: the
// RISK_WEAPON_UNKEPT that names it.
function checkNothingKept(ctx, call, weaponItem, note, required, line) {
  const candidates = slotCandidates(ctx, call, 'weapon', { required });
  const listed = candidates.filter((candidate) => candidate.listed);
  const names = (list) => list.map((candidate) => candidate.name).join(', ');
  const worn = `${weaponItem.name} is worn over the limit with nothing kept`;
  const cheap = candidates.filter((candidate) => candidate.cheap && candidate.ownedId !== weaponItem.ownedId);
  if (cheap.length > 0) line(8, `${worn}, and ${names(cheap)} found ${cheap.length === 1 ? 'costs' : 'cost'} the limit or less to lose`);
  const role = note?.params?.role ?? null;
  if (listed.length > 0) {
    if (role !== 'cheapest') line(8, `${worn} while a weapon of the wiki's list is found, and RISK_WEAPON_UNKEPT is not of the role cheapest`);
    const lossOf = (id) => riskOf(ctx, id).loss;
    const less = listed.filter((candidate) => Number.isFinite(lossOf(candidate.ownedId)) && lossOf(candidate.ownedId) < weaponItem.risk.loss);
    if (less.length > 0) line(8, `${worn}, and ${names(less)} of the wiki's list found ${less.length === 1 ? 'costs' : 'cost'} less to lose`);
  } else if (role === 'cheapest') {
    line(8, `RISK_WEAPON_UNKEPT says ${weaponItem.name} costs least of the wiki's list found, and none of it is found`);
  } else if (role === 'cheapestFill') {
    const lossOf = (id) => riskOf(ctx, id).loss;
    const less = candidates.filter((candidate) => Number.isFinite(lossOf(candidate.ownedId)) && lossOf(candidate.ownedId) < weaponItem.risk.loss);
    if (less.length > 0) line(8, `${worn}, and ${names(less)} found that this setup can use ${less.length === 1 ? 'costs' : 'cost'} less to lose`);
    if (!candidates.some((candidate) => candidate.ownedId === weaponItem.ownedId)) line(8, `RISK_WEAPON_UNKEPT says ${weaponItem.name} costs least of the weapons this setup can use, and it is none of them`);
  } else if (candidates.some((candidate) => !candidate.listed && !candidate.cheap)) {
    line(8, `${worn} as a fill, and RISK_WEAPON_UNKEPT is not of the role cheapestFill`);
  }
}

// "risk rows" of checkRisk(): every alternative of a Wilderness table in Recommended mode says
// what it costs to lose, found or not (ruling 9, D29), as altRisk() of its found copy, else of the
// item its name names; one of kind text, and every one without prices or the death table, nothing.
function checkRiskRows(result, ctx, call, line) {
  const shows = showsRisk(ctx, call);
  for (const [list, cells] of Object.entries(call.variant?.gear?.slots ?? {})) {
    const rows = listOf(result.slots?.[list]?.rows);
    listOf(cells).forEach((cell, r) => cell.parts.forEach((part, p) => part.tiers.forEach((tier, t) => tier.alts.forEach((alt, a) => {
      const shown = rows[r]?.parts?.[p]?.tiers?.[t]?.alts?.[a];
      // A row that is not the wiki's is reported by checkRecommended().
      if (!isRecord(shown)) return;
      const name = alt.ref.wikiName;
      if (!shows || alt.ref.kind === 'text') {
        if (shown.risk !== null && shown.risk !== undefined) line('rows', `${list}: ${name} says what it costs to lose, and ${alt.ref.kind === 'text' ? 'it names no item' : 'there is nothing to work it out by'}`);
        return;
      }
      const want = altRisk(ctx, shown.ownedId ?? namedId(alt.ref));
      if (JSON.stringify(shown.risk ?? null) !== JSON.stringify(want)) line('rows', `${list}: ${name} says it costs ${shown.risk ? `${shown.risk.loss} (${shown.risk.basis})` : 'nothing'} to lose, and should say ${want ? `${want.loss} (${want.basis})` : 'nothing'}`);
    }))));
  }
}
