// What the portfolio says in words: where gear is, whether it was seen in use, how far the recording of that has come, and
// why something the player asked for was refused. No line claims more than was seen: gear is "not seen in use", never
// "not used", and what cannot be known says for what reason.
import { dayWords } from '../../../shared/format.js';
import { dayOf, daysBetween } from '../../../shared/portfolio/days.js';
import { PROOF_DAYS, judgedFrom, proofSpread, watchedFrom } from '../../../shared/portfolio/use.js';
import { ICONS } from './icons.js';

export const LOCATION_LABELS = Object.freeze({ bank: 'Bank', inventory: 'Inventory', equipment: 'Worn', storage: 'Storage', manual: 'Added by hand' });
export const labelOf = (labels, key) => (Object.hasOwn(labels, key) ? labels[key] : String(key));

const daysText = (count) => (count === 1 ? '1 day' : `${count} days`);

// "12 Dec", with the year where it is not this one.
export function shortDay(day, today) {
  const words = dayWords(day);
  return day.slice(0, 4) === today.slice(0, 4) ? words.slice(0, -5) : words;
}

export function sinceText(day, today) {
  const days = daysBetween(day, today);
  if (days <= 0) return 'today';
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

// --- the use of an item ---------------------------------------------------------------------------

// What was worn at a reading this old is no longer worn "now" for sure.
const NOW_DAYS = 3;

const SHORT_REASONS = Object.freeze({
  off: ', noting is off',
  stopped: ', nothing seen lately',
  fights: ', too few fights seen',
  spread: ', fights too close together',
  spent: ', it gets used up',
  wilderness: ', a Wilderness item',
  skilling: ', a skilling tool',
  collectible: ", a collector's item",
  plain: ', no combat stats',
});

// Gear GearScape cannot judge, however long it watches.
const BLIND_REASONS = Object.freeze({
  spent: "It gets used up, and GearScape can't see what's loaded in a quiver or a blowpipe.",
  wilderness: "It's made for the Wilderness, and GearScape doesn't look there.",
  skilling: "It's a skilling tool, and GearScape can't tell when you use one of those.",
  collectible: "It's a collector's item, so not wearing it says little.",
  plain: "It has no combat stats, so GearScape can't tell what you keep it for.",
});

const newReason = (use, { today, idleDays }) => (use.first === null ? ', nothing noted yet' : ` until ${shortDay(judgedFrom(use, idleDays), today)}`);

// The last day it was seen in use, and whether it was worn then. Else it lay in the inventory during a fight, and nobody
// saw whether it was used there.
function lastUse({ lastWorn, lastFight }) {
  const wasWorn = lastWorn !== null && (lastFight === null || lastFight <= lastWorn);
  return { day: wasWorn ? lastWorn : lastFight, wasWorn };
}

const PLACES = Object.freeze({
  bank: Object.freeze({ icon: ICONS.bank, said: 'In your bank' }),
  inventory: Object.freeze({ icon: ICONS.carried, said: 'In your inventory' }),
  equipment: Object.freeze({ icon: ICONS.worn, said: 'Worn' }),
  storage: Object.freeze({ icon: ICONS.bank, said: 'In storage' }),
  manual: Object.freeze({ icon: ICONS.bank, said: 'Added by hand' }),
});
const WORN = PLACES.equipment;
const IN_FIGHT = Object.freeze({ icon: ICONS.fight, said: 'Seen in a fight' });

// Where it is, for gear that was not seen in use: worn before all, then the bank.
const placeOf = (locations) => PLACES[['equipment', 'bank', 'inventory', 'storage', 'manual'].find((place) => locations.includes(place))] ?? PLACES.bank;

// use: of an item of the PortfolioView. locations: where the item is. wornOn: the day the worn gear was last read, or null.
// → { icon, said: what the icon stands for, text }
export function useLine(use, { today, idleDays, locations, wornOn }) {
  if (use === null) return { ...placeOf(locations), text: 'Usage unknown, it could not be read' };
  const { state, lacks } = use;
  const { day, wasWorn } = lastUse(use);
  if (state === 'worn') {
    const isNow = wornOn === null || daysBetween(wornOn, today) <= NOW_DAYS;
    return { ...WORN, text: isNow ? 'Worn now' : `Worn at the last sync, ${sinceText(wornOn, today)}` };
  }
  if (state === 'often') return { ...IN_FIGHT, text: 'You often bring it to a fight' };
  if (state === 'recent') return wasWorn ? { ...WORN, text: `Worn ${sinceText(day, today)}` } : { ...IN_FIGHT, text: `With you in a fight ${sinceText(day, today)}` };
  if (state === 'idle') return { ...placeOf(locations), text: `Not seen in use for ${daysText(daysBetween(day ?? watchedFrom(use), today))}` };
  const reason = lacks === 'new' ? newReason(use, { today, idleDays }) : SHORT_REASONS[lacks] ?? '';
  return { ...placeOf(locations), text: `Usage unknown${reason}` };
}

// Why the use of an item is not known, as a whole sentence; null where it is known. The assessment
// (shared/portfolio/advice.js) says the same with premium, and a test holds the two together.
export function useWhy(use, { today, idleDays }) {
  if (use === null) return 'GearScape could not read the days you used your gear.';
  const { state, lacks, first, windowFights } = use;
  if (state !== 'unknown') return null;
  if (Object.hasOwn(BLIND_REASONS, lacks)) return BLIND_REASONS[lacks];
  if (lacks === 'off') return 'Noting which gear you use is turned off.';
  if (lacks === 'new') {
    return first === null
      ? "GearScape hasn't noted anything about its use yet. That starts when you play with RuneLite and GearScape open."
      : `GearScape has seen it since ${shortDay(first, today)}. It can't say more before ${shortDay(judgedFrom(use, idleDays), today)}.`;
  }
  if (lacks === 'stopped') return "GearScape hasn't had a full look at what you wear and carry for over a week.";
  const fought = `You were seen fighting on ${windowFights === 0 ? 'none' : windowFights} of the last ${idleDays} days`;
  return lacks === 'fights'
    ? `${fought}. It takes at least ${PROOF_DAYS}.`
    : `${fought}, but all close together. It takes at least ${proofSpread(idleDays)} days between the first and the last.`;
}

// The day the worn gear of the account was last read, or null.
export const wornDay = ({ sources }) => dayOf(sources.find(({ section }) => section === 'equipment')?.at ?? null);

// Where GearScape did not look for a need. The assessment ends with the same words.
export const SCOPE_TEXT = 'Only bosses and Slayer are looked at, not the Wilderness, skilling, clues or quests.';

// --- the recording --------------------------------------------------------------------------------

// The names of the switches in the settings of Account Data Exporter.
const BLOCKS = Object.freeze({ inventory: 'Inventory', equipment: 'Worn equipment', combat: 'Combat' });
const PROMISE = 'It stays on this computer.';

// What RuneLite shows is written down neither as use nor as a purchase then, whatever the noting is set to.
const otherSaveText = (ironman) =>
  `What RuneLite shows now looks like another save of this name, such as a League. Nothing you ${ironman ? 'use' : 'buy or use'} there is noted, and the bank shown here may be from it.`;

// How far the noting has come: null when all is well, and where the file could not be read, which a notice says.
// → { text, isQuiet: whether there is nothing to do about it, canTurnOn, needsPlugin, canClaim: whether the player can say that the
//     save is the main one, where only GearScape took it for another and not the hiscores }
export function watchLine({ watch, today, hasWorn, ironman }) {
  if (watch === null) return null;
  const { state, since, last, readyOn, leftOut } = watch;
  const line = (text, { isQuiet = false, canTurnOn = false, needsPlugin = false, canClaim = false } = {}) => ({ text, isQuiet, canTurnOn, needsPlugin, canClaim });
  if (watch.otherSave !== false) return line(otherSaveText(ironman), { canClaim: watch.otherSave === 'guessed' });
  if (state === 'off') return line('Noting which gear you use is turned off.', { isQuiet: true, canTurnOn: true });
  const blocks = (leftOut ?? []).map((block) => labelOf(BLOCKS, block));
  if (blocks.length > 0) {
    const names = blocks.length === 1 ? blocks[0] : `${blocks.slice(0, -1).join(', ')} and ${blocks.at(-1)}`;
    return line(`Turn on ${names} in Account Data Exporter, in RuneLite. Without ${blocks.length === 1 ? 'it' : 'them'} GearScape can't note which gear you use.`);
  }
  if (state === 'never') {
    return hasWorn
      ? line('GearScape notes which days you use your gear while RuneLite and GearScape are both open. Nothing is noted yet.', { isQuiet: true })
      : line('To see which gear you use, install Account Data Exporter in RuneLite.', { needsPlugin: true });
  }
  if (state === 'stopped') return line(`GearScape has seen nothing of your gear since ${shortDay(last, today)}. Play with RuneLite and GearScape both open.`);
  if (state !== 'started') return null;
  const began = since === today ? 'GearScape started noting which days you use your gear today.' : `GearScape has noted which days you use your gear since ${shortDay(since, today)}.`;
  return line(`${began} From ${shortDay(readyOn, today)} it can say what you don't seem to use. ${PROMISE}`, { isQuiet: true });
}

// --- what was refused -----------------------------------------------------------------------------

const PROBLEMS = Object.freeze({
  'bad-quantity': 'Type how many as a whole number of 1 or more.',
  'bad-price': 'Type what one cost in gp, 1 or more.',
  'bad-day': 'Type the day like 5 Sep 2026. It can be any from the start of Old School RuneScape up to today.',
  'no-day': 'Type the day, or tick that you don\'t remember it.',
  'no-entry': 'This record is no longer there.',
  'no-item': 'This item is not traded on the Grand Exchange, so no price can be recorded for it.',
  'no-data': 'The list of traded items has not been downloaded yet. Check your connection and try again in a moment.',
  full: 'There is no room for more records. Remove old ones first.',
  'newer-file': 'Your purchases were saved by a newer version of GearScape. Update GearScape to change them.',
  'not-saved': 'It could not be saved on this computer, so nothing was changed. Try again.',
  'not-now': "That can't be changed right now. Log in with RuneLite open, then try again.",
  ironman: 'This is an ironman account now, so there is nothing to record.',
  'other-account': 'Another account is open now, so nothing was changed.',
});
export const problemText = (code) => (Object.hasOwn(PROBLEMS, code) ? PROBLEMS[code] : 'That did not work, and nothing was changed. Try again.');
