// What to make of one piece of gear: whether to keep it, look at it again, or think of selling it, with the
// reasons and with what is not known. Pure: the caller brings every fact, and null stands for one that could
// not be had.
//
// Two rules stand over the others. A price that moved is named and decides nothing: a fall is no reason to
// sell. And what is not known is never taken for a no: gear not seen in use, of which something could not be
// checked, is something to look at and not something to sell.

import { dayWords, formatGp } from '../format.js';
import { daysBetween } from './days.js';
import { percentOf } from './trend.js';
import { PROOF_DAYS, judgedFrom, proofSpread, watchedFrom } from './use.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Bought this few days ago, gear has not had its chance yet.
const NEW_DAYS = 14;
// Needed at this many places, it stays however long it was not seen.
const MANY_PLACES = 3;
// A fight this many days ago still speaks for it.
const FOUGHT_DAYS = 90;
// The share lost on selling and buying back that is too much to advise it lightly.
const DEAR = 0.1;
// A sale and a reading of the bank older than this may be out of date.
const OLD_DAYS = 7;
// How many names a sentence holds.
const NAMED = 3;

// What a boss is to the player, in the order it is spoken of.
const WANTED = Object.freeze({ focus: 'your focus', doing: "which you're doing", planned: 'which you plan to do', favourite: 'one of your favourites' });
const BLIND = Object.freeze({
  wilderness: "It's made for the Wilderness, and GearScape doesn't look there.",
  skilling: "It's a skilling tool, and GearScape can't tell when you use one of those.",
  collectible: "It's a collector's item, so not wearing it says little.",
  plain: "It has no combat stats, so GearScape can't tell what you keep it for.",
});
const BLIND_AMMO = "It gets used up, and GearScape can't see what's loaded in a quiver or a blowpipe.";
const SCOPE = 'Only bosses and Slayer are looked at, not the Wilderness, skilling, clues or quests.';

const daysWords = (count) => (count === 1 ? '1 day' : `${count} days`);
const ageWords = (ms) => daysWords(Math.floor(ms / DAY_MS));
const isOld = (ms) => ms > OLD_DAYS * DAY_MS;
const sentence = (clause) => `${clause[0].toUpperCase()}${clause.slice(1)}.`;

// "12 Dec", with the year where it is not this one.
function shortDay(day, today) {
  const words = dayWords(day);
  return day.slice(0, 4) === today.slice(0, 4) ? words.slice(0, -5) : words;
}

function listed(names) {
  const shown = names.length > NAMED ? [...names.slice(0, NAMED), `${names.length - NAMED} more`] : names;
  return shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

// The bosses of the player first, those of one kind in the order they came.
const ORDER = Object.keys(WANTED);
const rankOf = ({ wanted }) => (wanted === null ? ORDER.length : ORDER.indexOf(wanted));
const byWanted = (needs) => [...needs].sort((a, b) => rankOf(a) - rankOf(b));

const verbOf = (needs) => (needs.every(({ how }) => how === 'worn') ? 'wear' : needs.every(({ how }) => how === 'brought') ? 'bring' : 'use');
const inSetups = (saved) => `it's in your RuneLite setup${saved.length > 1 ? 's' : ''} ${listed(saved.map((name) => `"${name}"`))}`;
const lossWords = ({ loss }) => `selling it and buying it back would cost you ${percentOf(loss)}`;
const isDear = (sale) => sale !== null && sale.loss !== null && sale.loss > DEAR;

// The last day it was seen in use, and whether it was worn that day. If not, it lay in the inventory during a
// fight. Whether it was used there nobody saw, so the words must not say it was. day: null where none is noted.
function lastUse({ lastWorn, lastFight }) {
  const wasWorn = lastWorn !== null && (lastFight === null || lastFight <= lastWorn);
  return { day: wasWorn ? lastWorn : lastFight, wasWorn };
}

// --- the assessment --------------------------------------------------------------------------------

// → why it stays, or null
function keepLine({ use, boughtDaysAgo, needs }, { idleDays }) {
  if (use.state === 'worn') return 'You had it on when GearScape last looked.';
  if (use.state === 'often') return 'You often bring it to a fight.';
  if (use.state === 'recent') return `You ${lastUse(use).wasWorn ? 'wore it' : 'had it with you in a fight'} within the last ${idleDays} days.`;
  if (boughtDaysAgo !== null && boughtDaysAgo <= NEW_DAYS) return 'You only just bought it.';
  if (needs === null || needs.length === 0) return null;
  const [first] = needs;
  if (first.wanted !== null) return `You'd ${verbOf([first])} it for ${first.name}, ${WANTED[first.wanted]}.`;
  return needs.length >= MANY_PLACES ? `You'd use it at ${needs.length} places.` : null;
}

// → what still speaks for gear that was not seen in use, as the end of a sentence, or null
function callFor({ use, needs, saved, today }) {
  if (needs !== null && needs.length > 0) return `you'd ${verbOf(needs)} it for ${listed(needs.map(({ name }) => name))}`;
  if (saved !== null && saved.length > 0) return inSetups(saved);
  if (use.lastFight !== null && daysBetween(use.lastFight, today) <= FOUGHT_DAYS) return `you had it in a fight on ${shortDay(use.lastFight, today)}`;
  return null;
}

// What is not known, or no longer sure, each as the end of a sentence.
function gapsOf({ use, needs, isRenewing, unchecked, isRecorded, inTrade, sale, bankAgeMs }, { idleDays }) {
  return [
    use.state === 'idle' && use.thin && `GearScape watched only ${use.windowWatched} of the last ${idleDays} days`,
    needs === null && "which bosses need it isn't known yet",
    needs !== null && isRenewing && 'which bosses need it is being checked again',
    unchecked.length > 0 && `${listed(unchecked)} could not be checked`,
    !isRecorded && 'your purchases and marks could not be read',
    inTrade === null && 'My Trades could not be read',
    sale === null && "what a sale brings isn't known",
    sale !== null && sale.loss === null && "what buying it back costs isn't known",
    sale !== null && sale.ageMs === null && "when the last one sold isn't known",
    sale !== null && isOld(sale.ageMs) && `the last one sold ${ageWords(sale.ageMs)} ago`,
    bankAgeMs === null && "when your bank was read isn't known",
    isOld(bankAgeMs) && `your bank was last read ${ageWords(bankAgeMs)} ago`,
  ].filter((gap) => gap !== false);
}

const cannotJudge = ({ spent, blind }) => (spent ? BLIND_AMMO : blind === null ? null : BLIND[blind]);

// Whether there are copies beyond the one that can be worn. Ammunition is used by the hundred. What the spare
// copies are worth decides nothing here: else a fall in price would end the question about them, and what is left
// would be the advice to sell.
const hasSpare = ({ qty, spent }) => !spent && qty > 1;

// The first rule that fits. → { state, line, about? }, `about` where it speaks of some of the copies alone.
function verdictOn(facts, settings) {
  const { price, qty, mark, use, inTrade, sale } = facts;
  if (inTrade === true) return { state: 'trade', line: 'You have an open trade with it, and My Trades follows that.' };
  if (mark !== null && mark.keep) return { state: 'keep', line: 'You marked it "Keep this".' };

  if (hasSpare(facts)) {
    const spare = qty - 1;
    const others = spare === 1 ? 'The other is' : `The other ${spare} are`;
    return { state: 'review', about: spare, line: `You can wear one. ${others} worth ${formatGp(price * spare)}.` };
  }

  const keep = keepLine(facts, settings);
  if (keep !== null) return { state: 'keep', line: keep };
  // Before "too early": more days would not help to judge such gear.
  const blind = cannotJudge(facts);
  if (blind !== null) return { state: 'unknown', line: blind };
  if (use.state !== 'idle') return { state: 'unknown', line: 'Too early to say.' };

  const but = callFor(facts) ?? gapsOf(facts, settings)[0] ?? (isDear(sale) ? lossWords(sale) : null);
  if (but !== null) return { state: 'review', line: `Not seen in use lately, but ${but}.` };
  return { state: 'sell', line: "Not seen in use lately, and GearScape wouldn't pick it for any boss it checked." };
}

// --- the reasons -----------------------------------------------------------------------------------

const pro = (text) => ({ good: true, text });
const con = (text) => ({ good: false, text });
const fact = (text) => ({ good: null, text });

// Every count is the item's own, and begins when it came. Use from before it was gone for a while is told by its
// last day.
function useReason({ use, today }, { idleDays }) {
  const { state, first, fightDays, wornDays } = use;
  const { day, wasWorn } = lastUse(use);
  const lastSeen = day === null ? null : `Last seen ${wasWorn ? 'worn' : 'with you in a fight'} on ${shortDay(day, today)}.`;
  if (state === 'idle') {
    return con(lastSeen === null
      ? `Not seen in use on any of the ${daysWords(use.watchedDays)} GearScape watched since ${shortDay(watchedFrom(use), today)}.`
      : `${lastSeen} GearScape watched ${use.windowWatched} of the last ${idleDays} days.`);
  }
  if (state === 'unknown') return lastSeen === null ? null : fact(lastSeen);
  if (state === 'recent') return pro(lastSeen);
  if (fightDays > 0) return pro(`Seen in a fight on ${daysWords(fightDays)} since ${shortDay(first, today)}.`);
  if (wornDays > 0) return pro(`Seen worn on ${daysWords(wornDays)} since ${shortDay(first, today)}.`);
  return pro(state === 'worn' ? 'Worn at the last sync.' : lastSeen);
}

const boughtWords = (daysAgo) => (daysAgo <= 0 ? 'Bought today.' : daysAgo === 1 ? 'Bought yesterday.' : `Bought ${daysAgo} days ago.`);

// That no boss needed it from a bank that has changed since says nothing: what was better may be gone.
function needReasons({ needs, isRenewing }) {
  if (needs === null || (needs.length === 0 && isRenewing)) return [];
  if (needs.length === 0) return [con("From your bank, GearScape wouldn't pick it for any boss it checked, or for Slayer.")];
  return [['worn', 'wear'], ['brought', 'bring']]
    .map(([how, verb]) => [verb, needs.filter((need) => need.how === how).map(({ name }) => name)])
    .filter(([, names]) => names.length > 0)
    .map(([verb, names]) => pro(`From your bank, GearScape would ${verb} it for ${listed(names)}.`));
}

function saleReasons(sale) {
  if (sale === null) return [];
  const back = sale.buyBack === null ? '' : ` Buying it back costs about ${formatGp(sale.buyBack)}.`;
  return [fact(`Sold now, one brings about ${formatGp(sale.net)} after tax.${back}`), isDear(sale) ? pro(sentence(lossWords(sale))) : null];
}

// How the price moved. It speaks neither for nor against, whichever way it went.
function moveReasons({ bought, month, qty }) {
  const paid = bought !== null && (bought.tone === 'flat'
    ? 'Worth about what you paid, before tax.'
    : `Worth ${formatGp(Math.abs(bought.gp))} ${bought.tone === 'up' ? 'more' : 'less'} than you paid (${percentOf(bought.share)}), before tax.`);
  const moved = month !== null && (month.tone === 'flat'
    ? 'The price is about the same as 30 days ago.'
    : `The price ${month.tone === 'up' ? 'rose' : 'fell'} ${percentOf(month.share)} in 30 days, by ${formatGp(Math.abs(month.gp))}${qty > 1 ? ' each' : ''}.`);
  return [paid, moved].filter((text) => text !== false).map(fact);
}

function reasonsOf(facts, settings) {
  const { qty, inTrade, boughtDaysAgo, saved, sale } = facts;
  // Of gear that is used where GearScape does not look, that nothing was found says nothing against it.
  const weigh = (reason) => (reason?.good === false && cannotJudge(facts) !== null ? fact(reason.text) : reason);
  return [
    inTrade === true ? fact('It is in an open trade in My Trades.') : null,
    hasSpare(facts) ? con(`You have ${qty}, and only one can be worn at a time.`) : null,
    weigh(useReason(facts, settings)),
    boughtDaysAgo !== null && boughtDaysAgo <= NEW_DAYS ? pro(boughtWords(boughtDaysAgo)) : null,
    ...needReasons(facts).map(weigh),
    saved !== null && saved.length > 0 ? pro(sentence(inSetups(saved))) : null,
    ...saleReasons(sale),
    ...moveReasons(facts),
  ].filter((reason) => reason !== null);
}

// --- what is missing -------------------------------------------------------------------------------

// What it takes before the use of the item can be judged, by what useOf() found lacking.
function tooEarly({ use, today }, { idleDays }) {
  const { lacks, first, windowFights } = use;
  if (lacks === 'off') return 'Noting which gear you use is turned off.';
  if (lacks === 'new') {
    return first === null
      ? "GearScape hasn't noted anything about its use yet. That starts when you play with RuneLite and GearScape open."
      : `GearScape has seen it since ${shortDay(first, today)}. It can't say more before ${shortDay(judgedFrom(use, idleDays), today)}.`;
  }
  // Also where the plugin leaves out a part of it every time: the player may well have played.
  if (lacks === 'stopped') return "GearScape hasn't had a full look at what you wear and carry for over a week.";
  const fought = `You were seen fighting on ${windowFights === 0 ? 'none' : windowFights} of the last ${idleDays} days`;
  return lacks === 'fights'
    ? `${fought}. It takes at least ${PROOF_DAYS}.`
    : `${fought}, but all close together. It takes at least ${proofSpread(idleDays)} days between the first and the last.`;
}

// An empty list can mean setups without the item or no setups at all. So it is not held against the item, no more
// than setups that were not read.
function noSetup(saved) {
  if (saved === null) return "Your RuneLite setups weren't read.";
  return saved.length === 0 ? 'GearScape knows of no RuneLite setup with it.' : null;
}

function missingOf(facts, settings) {
  const isEarly = facts.use.state === 'unknown' && cannotJudge(facts) === null;
  return [
    isEarly ? tooEarly(facts, settings) : null,
    ...gapsOf(facts, settings).map(sentence),
    noSetup(facts.saved),
    SCOPE,
  ].filter((text) => text !== null);
}

// facts: { price, qty, spent, blind, mark: { keep, cost }|null, use: of useOf(), boughtDaysAgo, inTrade, isRecorded:
//   whether what the player bought and marked could be read, needs: [{ name, how: 'worn'|'brought', wanted: 'focus'|
//   'doing'|'planned'|'favourite'|null }]|null, one for each place, isRenewing: whether those are of the bank as it was
//   and are being worked out again, unchecked: [name of a boss the player wants], saved: [name of a RuneLite setup that
//   has it]|null, sale: of saleOf()|null, bankAgeMs, bought: of changeOf()|null, month: of moveOf()|null, of one item, today }.
// settings: a bundle of settings.js.
// → null for gear without a price or worth less than minValue, all copies together. Else { state: 'trade'|'keep'|
//   'review'|'sell'|'unknown', about: how many copies it speaks of ('sell' of one alone), line, reasons:
//   [{ good, text }], missing: [text] }. good: true speaks for keeping it, false against, null neither.
export function adviseOn(facts, settings) {
  const { price, qty } = facts;
  if (price === null || qty < 1 || price * qty < settings.minValue) return null;
  const known = { ...facts, needs: facts.needs === null ? null : byWanted(facts.needs) };
  const { state, line, about = qty } = verdictOn(known, settings);
  return { state, about, line, reasons: reasonsOf(known, settings), missing: missingOf(known, settings) };
}
