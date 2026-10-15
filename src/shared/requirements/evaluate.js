// Requirements (base spec section 9.1): whether an account meets one, as met, unmet or unknown,
// and the text a requirement is named with in a sentence.
// Unknown is the answer whenever the account data cannot say: a missing section, a quest or an
// area the data does not name, and an item that was not found while one of bank, inventory and
// worn items is not known. Absence is only stated when every place was looked at.

import { sectionValue } from '../account.js';
import { combatLevel } from '../combat.js';
import { formatGp, slugOf } from '../format.js';
import { COINS, PLATINUM_TOKEN } from '../items/owned.js';
import { SKILLS, xpForLevel } from '../skills.js';

const PLATINUM_TOKEN_GP = 1000;
const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
// In the order a quest moves through them.
const QUEST_STATES = ['NOT_STARTED', 'IN_PROGRESS', 'FINISHED'];
const SKILL_NAMES = new Map(SKILLS.map(({ key, name }) => [key, name]));

const isNumber = (value) => typeof value === 'number' && !Number.isNaN(value);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);

// An own entry of a record read from a file. Names every object has ("constructor") are not entries.
const entry = (record, key) =>
  isRecord(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined;

const threeValued = (answer) => (answer === true ? 'met' : answer === false ? 'unmet' : 'unknown');

// The result for a single requirement. One that is not met, or not known, is its own missing list.
const leaf = (req, status, have = null, xpGap = null) => ({
  status,
  missing: status === 'met' ? [] : [req],
  have,
  xpGap,
});

// Lower case with single spaces: the form in which names from the wiki and from the game are compared.
const tidy = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();
// The one identity of a quest by its name (progress catalogue, QuestEntry.key): lower case, single
// spaces, without a leading "The". '' for what is no text.
export const questKey = (name) => (typeof name === 'string' ? tidy(name).replace(/^the /, '') : '');
const diaryKey = (area) => (typeof area === 'string' ? tidy(area.replace(/&/g, ' and ')).replace(/ diary$/, '') : '');

// Whether two names are one quest, as two wiki pages may write it: equal without regard to
// case, spaces and a leading "The", or one the short form of the other ("Desert Treasure II"
// for "Desert Treasure II - The Fallen Empire"). A name that is none is no quest.
export function sameQuest(a, b) {
  const [one, other] = [questKey(a), questKey(b)];
  if (one === '' || other === '') return false;
  return one === other || one.startsWith(`${other} - `) || other.startsWith(`${one} - `);
}

// The state of the quest `wanted` (a questKey) in one name-to-state record. The wiki shortens
// some names ("Desert Treasure II" for "Desert Treasure II - The Fallen Empire"), so a single
// quest named "<wanted> - …" also counts. Two such quests are a guess, and nothing is returned.
function questStateIn(quests, wanted) {
  if (!isRecord(quests)) return null;
  const known = Object.entries(quests)
    .filter(([, state]) => QUEST_STATES.includes(state))
    .map(([name, state]) => [questKey(name), state]);
  const equal = known.find(([key]) => key === wanted);
  if (equal) return equal[1];
  const longer = known.filter(([key]) => key.startsWith(`${wanted} - `));
  return longer.length === 1 ? longer[0][1] : null;
}

// What the game reported comes first, what the user entered by hand second. null: not known.
export function findQuestState(account, questName) {
  const wanted = questKey(questName);
  if (wanted === '') return null;
  return questStateIn(sectionValue(account, 'quests'), wanted) ?? questStateIn(account?.manual?.quests, wanted);
}

// The four tiers of an area. The wiki writes "Kourend and Kebos Diary" where the game says
// "Kourend & Kebos".
export function findDiary(account, area) {
  const wanted = diaryKey(area);
  const diaries = sectionValue(account, 'diaries');
  if (wanted === '' || !isRecord(diaries)) return null;
  const found = Object.entries(diaries).find(([name]) => diaryKey(name) === wanted);
  return found && isRecord(found[1]) ? found[1] : null;
}

function evaluateSkill(req, account) {
  const stat = SKILL_NAMES.has(req.skill) ? entry(sectionValue(account, 'skills'), req.skill) : undefined;
  const level = stat?.level;
  if (!isNumber(level) || !isNumber(req.level)) return leaf(req, 'unknown');
  if (level >= req.level) return leaf(req, 'met', level);
  return leaf(req, 'unmet', level, isNumber(stat.xp) ? Math.max(0, xpForLevel(req.level) - stat.xp) : null);
}

function evaluateCombat(req, account) {
  const skills = sectionValue(account, 'skills');
  const levels = isRecord(skills)
    ? Object.fromEntries(Object.entries(skills).map(([skill, stat]) => [skill, stat?.level]))
    : null;
  // null while one of the seven combat skills is not known.
  const level = combatLevel(levels);
  if (level === null || !isNumber(req.level)) return leaf(req, 'unknown');
  return leaf(req, level >= req.level ? 'met' : 'unmet', level);
}

// The id under which "I have this" marks a quest as far enough for a partial completion
// (Getting there, D10): 'travel:partial:' and the slug of the quest's name.
export function partialMarkId(quest) {
  return `travel:partial:${slugOf(quest)}`;
}

// A partial completion: the finished quest is met and one not started is unmet. How far a quest
// in progress has come is not synced, so then, and for a quest the data does not name, the
// user's mark answers; without it the answer is not known. A mark never outweighs a quest the
// sync says is not started.
function evaluatePartial(req, account, state) {
  if (state === 'FINISHED') return leaf(req, 'met');
  if (state === 'NOT_STARTED') return leaf(req, 'unmet');
  return leaf(req, entry(account?.manual?.unlocks, partialMarkId(req.quest)) === true ? 'met' : 'unknown');
}

function evaluateQuest(req, account) {
  const state = findQuestState(account, req.quest);
  if (req.state === 'partial') return evaluatePartial(req, account, state);
  if (state === null) return leaf(req, 'unknown');
  // Without a state the finished quest is meant, as in a wiki note that only names a quest.
  const wanted = req.state === 'started' ? 'IN_PROGRESS' : 'FINISHED';
  return leaf(req, QUEST_STATES.indexOf(state) >= QUEST_STATES.indexOf(wanted) ? 'met' : 'unmet');
}

function evaluateDiary(req, account) {
  const tier = typeof req.tier === 'string' ? req.tier.toLowerCase() : '';
  const diary = findDiary(account, req.area);
  return leaf(req, diary && DIARY_TIERS.includes(tier) ? threeValued(diary[tier]) : 'unknown');
}

function evaluateKc(req, ctx) {
  const kc = typeof ctx.kcOf === 'function' ? ctx.kcOf(req.boss) : null;
  if (!isNumber(kc) || !isNumber(req.n)) return leaf(req, 'unknown');
  return leaf(req, kc >= req.n ? 'met' : 'unmet');
}

const countOf = (ctx, id) => (ctx.counts instanceof Map ? ctx.counts.get(id) ?? 0 : 0);

// What not finding something says. Finding is positive knowledge whichever container it was seen
// in; not finding means absence only when bank, inventory and worn items were all looked at.
// With the bank alone the hammer may be in the inventory the app cannot see.
const notFound = (ctx) => (ctx.complete === true ? 'unmet' : 'unknown');

function evaluateItem(req, ctx) {
  const ids = listOf(req.anyOf);
  if (ids.length === 0) return leaf(req, 'unknown');
  return leaf(req, ids.some((id) => countOf(ctx, id) > 0) ? 'met' : notFound(ctx));
}

function evaluateGp(req, ctx) {
  if (!isNumber(req.amount)) return leaf(req, 'unknown');
  const gp = countOf(ctx, COINS) + countOf(ctx, PLATINUM_TOKEN) * PLATINUM_TOKEN_GP;
  return leaf(req, gp >= req.amount ? 'met' : notFound(ctx));
}

// Something only the user can say: true, false, or not answered yet.
const evaluateUnlock = (req, account, id) => leaf(req, threeValued(entry(account?.manual?.unlocks, id)));

function evaluateSlayerTask(req, ctx) {
  return leaf(req, threeValued(typeof ctx.onTaskFor === 'function' ? ctx.onTaskFor(req.monsters) : 'unknown'));
}

// `all` fails with one part that is not met and `any` holds with one that is; next to those an
// unknown part decides nothing. The xp still needed adds up over the parts of `all`; for `any`
// it is that of the cheapest alternative that has one.
function evaluateGroup(req, ctx) {
  const parts = listOf(req.of).map((part) => evaluateReq(part, ctx));
  const has = (status) => parts.some((part) => part.status === status);
  const gaps = parts.map((part) => part.xpGap).filter((gap) => gap !== null);
  const missing = parts.flatMap((part) => part.missing);

  if (req.t === 'all') {
    const status = has('unmet') ? 'unmet' : has('unknown') ? 'unknown' : 'met';
    return { status, missing, have: null, xpGap: gaps.length > 0 ? gaps.reduce((sum, gap) => sum + gap, 0) : null };
  }
  if (has('met')) return { status: 'met', missing: [], have: null, xpGap: null };
  const status = has('unknown') ? 'unknown' : 'unmet';
  return { status, missing, have: null, xpGap: gaps.length > 0 ? Math.min(...gaps) : null };
}

// ctx: { account, counts: Map<itemId, qty>, complete, kcOf(bossKey), onTaskFor(monsters) }.
// Returns { status, missing, have, xpGap }: `missing` lists the single requirements that are not
// met or not known, in order; `have` is the account's level for a single skill or combat
// requirement; `xpGap` the xp still needed where the xp is known.
export function evaluateReq(req, ctx) {
  const context = ctx ?? {};
  const account = context.account ?? null;
  switch (req?.t) {
    case 'skill': return evaluateSkill(req, account);
    case 'combat': return evaluateCombat(req, account);
    case 'quest': return evaluateQuest(req, account);
    case 'diary': return evaluateDiary(req, account);
    case 'kc': return evaluateKc(req, context);
    case 'item': return evaluateItem(req, context);
    case 'gp': return evaluateGp(req, context);
    case 'unlock': return evaluateUnlock(req, account, req.id);
    case 'manual': return evaluateUnlock(req, account, typeof req.text === 'string' ? `manual:${req.text}` : null);
    case 'slayerTask': return evaluateSlayerTask(req, context);
    case 'all':
    case 'any': return evaluateGroup(req, context);
    // 'ca' and 'qp': no data source of this stage says whether a Combat Achievement tier's reward
    // is claimed or how many quest points the account has. Anything else is not a requirement
    // this code knows, and must not pass for one that is met.
    default: return leaf(req, 'unknown');
  }
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const joined = (parts, joiner, none) => (parts.length > 0 ? parts.join(joiner) : none);
const isName = (value) => typeof value === 'string' && value.trim() !== '';

function itemText(req) {
  const names = listOf(req.names).filter(isName);
  if (names.length > 0) return names.join(' or ');
  // No name came with the requirement: the ids at least say which item is meant.
  return joined(listOf(req.anyOf).map((id) => `item ${id}`), ' or ', 'an item');
}

function questText(req) {
  if (req.state === 'started') return `${req.quest} (started)`;
  if (req.state === 'partial') return `${req.quest} (partial completion)`;
  return String(req.quest);
}

function slayerTaskText(req) {
  const monsters = listOf(req.monsters).filter(isName);
  return monsters.length > 0 ? `a Slayer task for ${monsters.join(' or ')}` : 'a Slayer task';
}

function textOf(req) {
  switch (req?.t) {
    case 'skill': return `${SKILL_NAMES.get(req.skill) ?? capital(String(req.skill))} ${req.level}`;
    case 'combat': return `Combat level ${req.level}`;
    case 'qp': return req.points === 1 ? '1 quest point' : `${req.points} quest points`;
    case 'quest': return questText(req);
    case 'diary': return `${capital(String(req.tier))} ${String(req.area).replace(/\s+diary$/i, '')} Diary`;
    case 'ca': return `${req.tier} Combat Achievements`;
    case 'kc': return req.n === 1 ? '1 kill' : `${req.n} kills`;
    case 'item': return itemText(req);
    case 'gp': return `${formatGp(req.amount)} gp`;
    // An unlock of Getting there carries the words a sentence names it by.
    case 'unlock': return isName(req.text) ? req.text : String(req.id);
    case 'slayerTask': return slayerTaskText(req);
    case 'manual': return String(req.text);
    case 'all': return joined(listOf(req.of).map(describeReq), ' and ', 'nothing');
    case 'any': return joined(listOf(req.of).map(describeReq), ' or ', 'nothing');
    default: return '';
  }
}

// The words a requirement is named with: the {text} of REQ_MET, REQ_MISSING, REQ_NOT_FOUND and
// REQ_UNKNOWN.
// Never empty, because a sentence cannot be filled with nothing.
export function describeReq(req) {
  const text = textOf(req);
  return isName(text) ? text : 'an unknown requirement';
}
