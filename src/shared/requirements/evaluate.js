// Requirements (base spec section 9.1): whether an account meets one, as met, unmet or unknown,
// and the text a requirement is named with in a sentence.
// Unknown is the answer whenever the account data cannot say: a missing section, a quest or an
// area the data does not name, and an item that was not found while one of bank, inventory and
// worn items is not known. Absence is only stated when every place was looked at.

import { caMarkId, diaryMarkId, manualMarkId, sectionValue } from '../account.js';
import { combatLevel } from '../combat.js';
import { formatGp, formatNumber, slugOf } from '../format.js';
import { COINS, PLATINUM_TOKEN } from '../items/owned.js';
import { CA_TIERS, caPoints } from '../progress/combat.js';
import { SKILLS, xpForLevel } from '../skills.js';
import { proofOf } from './proofs.js';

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
// spaces, without a leading "The". '' for what is no text. A name's key is worked out once: the
// goals of an account ask for the state of each quest leaf in a record of some two hundred names
// (the stage 3b part 1 plan, 5.12: a progress build after a new sync within 150 ms). The keys are
// a pure function of the name, so the memo never holds a wrong one; it stops growing at KEY_MEMO.
const KEY_MEMO = 20000;
const keysOfNames = new Map();
export function questKey(name) {
  if (typeof name !== 'string') return '';
  let key = keysOfNames.get(name);
  if (key === undefined) {
    key = tidy(name).replace(/^the /, '');
    if (keysOfNames.size < KEY_MEMO) keysOfNames.set(name, key);
  }
  return key;
}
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
// exact: only the quest of that name counts (a quest with parts, whose parts are named
// "<wanted> - …" and are no other name of it).
// One walk over the record, in its order: the first quest of the name wins, as before.
function questStateIn(quests, wanted, exact = false) {
  if (!isRecord(quests)) return null;
  const prefix = `${wanted} - `;
  let longer = null;
  let longerCount = 0;
  for (const [name, state] of Object.entries(quests)) {
    if (!QUEST_STATES.includes(state)) continue;
    const key = questKey(name);
    if (key === wanted) return state;
    if (!exact && key.startsWith(prefix)) {
      longer = state;
      longerCount += 1;
    }
  }
  return longerCount === 1 ? longer : null;
}

// parts: { [questKey of a quest with parts]: [the game's name of each part] } (the catalogue's
// questParts, D28). → the parts of the quest `wanted`, or null for a quest without parts.
function partsOf(parts, wanted) {
  const named = isRecord(parts) && Object.hasOwn(parts, wanted) ? parts[wanted] : null;
  return Array.isArray(named) && named.length > 0 && named.every(isName) ? named : null;
}

// What the game reported comes first, what the user entered by hand second. null: not known.
// parts: the catalogue's questParts (D28). A quest with parts takes its state from them where the
// sync gives the quest itself none: FINISHED when every part is, NOT_STARTED when every part is,
// IN_PROGRESS otherwise, and not known while one part's state is not known (each part synced,
// else by hand). Without parts the answer is as it always was.
export function findQuestState(account, questName, parts = null) {
  const wanted = questKey(questName);
  if (wanted === '') return null;
  const synced = sectionValue(account, 'quests');
  const ofParts = partsOf(parts, wanted);
  if (ofParts === null) return questStateIn(synced, wanted) ?? questStateIn(account?.manual?.quests, wanted);

  const own = questStateIn(synced, wanted, true);
  if (own !== null) return own;
  const states = ofParts.map((part) => findQuestState(account, part));
  if (states.includes(null)) return null;
  if (states.every((state) => state === 'FINISHED')) return 'FINISHED';
  if (states.every((state) => state === 'NOT_STARTED')) return 'NOT_STARTED';
  return 'IN_PROGRESS';
}

// The keys of the quests with parts (the parents of the catalogue's questParts).
const parentsOf = (parts) => new Set(isRecord(parts) ? Object.keys(parts).filter((key) => partsOf(parts, key) !== null) : []);

// The bounds of the account's quest points worked out from the states of its quests, once per
// account and table of points.
const boundsMade = new WeakMap();

// account: an account. ctx: { questPoints: Map<questKey, number>|{ [questKey]: number}, questParts }.
// → { lower, upper } | null (D9, plan 5.6): lower, the points of the quests known FINISHED (synced,
// else by hand; a part by its own state); upper, lower and the points of every quest whose state
// is not known (a quest known NOT_STARTED or IN_PROGRESS adds nothing). upper is Infinity where a
// quest the account names as finished, or with a state that is none of the three, is not in the
// table of points (a quest with parts is not counted itself: its parts are), and where the account
// has neither a quests section nor a state set by hand. null without the table. The section
// questPoints is not read here: where it is there it is the account's count (evaluateReq).
export function questPointBounds(account, ctx) {
  const table = ctx?.questPoints;
  const rows = table instanceof Map ? [...table] : isRecord(table) ? Object.entries(table) : null;
  if (rows === null) return null;
  const cached = isRecord(account) ? boundsMade.get(table)?.get(account) : undefined;
  if (cached !== undefined && cached.parts === (ctx?.questParts ?? null)) return { ...cached.bounds };

  const synced = sectionValue(account, 'quests');
  const manual = account?.manual?.quests;
  let lower = 0;
  let upper = 0;
  let open = !isRecord(synced) && !(isRecord(manual) && Object.keys(manual).length > 0);
  const keys = new Set();
  for (const [key, points] of rows) {
    keys.add(key);
    const state = findQuestState(account, key);
    if (state === 'NOT_STARTED' || state === 'IN_PROGRESS') continue;
    if (!isNumber(points)) open = true;
    else if (state === 'FINISHED') {
      lower += points;
      upper += points;
    } else upper += points;
  }
  // A quest the account names that the table does not hold, by its name or as the short or long
  // form of one it holds.
  const parents = parentsOf(ctx?.questParts);
  const held = (key) => keys.has(key) || parents.has(key) || [...keys].some((other) => key.startsWith(`${other} - `) || other.startsWith(`${key} - `));
  for (const record of [synced, manual]) {
    if (!isRecord(record)) continue;
    for (const [name, state] of Object.entries(record)) {
      if (state !== 'NOT_STARTED' && state !== 'IN_PROGRESS' && !held(questKey(name))) open = true;
    }
  }

  const bounds = { lower, upper: open ? Infinity : upper };
  if (isRecord(account)) {
    if (!boundsMade.has(table)) boundsMade.set(table, new WeakMap());
    boundsMade.get(table).set(account, { parts: ctx?.questParts ?? null, bounds });
  }
  return { ...bounds };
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

// The skills of a sum of levels, each a skill of the game and named once; null for a list that is
// none (fewer than two, or one twice).
function sumSkills(req) {
  const skills = listOf(req.skills);
  return skills.length >= 2 && new Set(skills).size === skills.length && skills.every((skill) => SKILL_NAMES.has(skill)) ? skills : null;
}

// A sum of levels (the review of stage 3b part 1, finding 4: the Warriors' Guild's "combined Attack
// and Strength level of at least 130"): met where the levels of the skills add up to the level;
// `have` the sum. Not known while one of the levels is.
function evaluateSkillSum(req, account) {
  const skills = sumSkills(req);
  const levels = skills === null ? [] : skills.map((skill) => entry(sectionValue(account, 'skills'), skill)?.level);
  if (skills === null || !levels.every(isNumber) || !isNumber(req.level)) return leaf(req, 'unknown');
  const sum = levels.reduce((total, level) => total + level, 0);
  return leaf(req, sum >= req.level ? 'met' : 'unmet', sum);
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

function evaluateQuest(req, account, ctx) {
  const state = findQuestState(account, req.quest, ctx.questParts ?? null);
  if (req.state === 'partial') return evaluatePartial(req, account, state);
  if (state === null) return leaf(req, 'unknown');
  // Without a state the finished quest is meant, as in a wiki note that only names a quest.
  const wanted = req.state === 'started' ? 'IN_PROGRESS' : 'FINISHED';
  return leaf(req, QUEST_STATES.indexOf(state) >= QUEST_STATES.indexOf(wanted) ? 'met' : 'unmet');
}

// Whether the user marked something with "I have this": only true counts.
const marked = (account, id) => typeof id === 'string' && entry(account?.manual?.unlocks, id) === true;
const diaryTierOf = (req) => (typeof req.tier === 'string' ? req.tier.toLowerCase() : '');

// With the diaries section the synced tier answers, as it always did. Without it the tier's mark
// answers met (D8); without the mark it is not known, never unmet.
function evaluateDiary(req, account) {
  const tier = diaryTierOf(req);
  if (!DIARY_TIERS.includes(tier)) return leaf(req, 'unknown');
  if (sectionValue(account, 'diaries') !== null) {
    const diary = findDiary(account, req.area);
    return leaf(req, diary ? threeValued(diary[tier]) : 'unknown');
  }
  return leaf(req, marked(account, diaryMarkId(req.area, tier)) ? 'met' : 'unknown');
}

// The quest points (D9): the section questPoints, where the exporter wrote one, is the account's
// count; else the bounds of questPointBounds(): met at a lower bound that reaches the number, unmet
// where even the upper bound falls short, else not known.
function evaluateQp(req, account, ctx) {
  if (!isNumber(req.points)) return leaf(req, 'unknown');
  const exact = sectionValue(account, 'questPoints');
  if (isRecord(exact) && Number.isInteger(exact.points) && exact.points >= 0) return leaf(req, exact.points >= req.points ? 'met' : 'unmet', exact.points);
  const bounds = questPointBounds(account, ctx);
  if (bounds === null) return leaf(req, 'unknown');
  // The number the account has, only where the two bounds leave one.
  const have = bounds.lower === bounds.upper ? bounds.lower : null;
  if (bounds.lower >= req.points) return leaf(req, 'met', have);
  return leaf(req, bounds.upper < req.points ? 'unmet' : 'unknown', have);
}

// Every quest (the review of stage 3b part 1, finding 5: the Quest point cape's "completed all
// quests (excluding miniquests)", Elite Falador's "Completion of all quests"): every quest point the
// catalogue's table counts, as a leaf of quest points of that total. Not known without the table.
function evaluateAllQuests(req, account, ctx) {
  const table = ctx?.questPoints;
  const points = table instanceof Map ? [...table.values()] : isRecord(table) ? Object.values(table) : [];
  const total = points.filter(isNumber).reduce((sum, each) => sum + each, 0);
  if (total <= 0) return leaf(req, 'unknown');
  return leaf(req, evaluateQp({ t: 'qp', points: total }, account, ctx).status);
}

// A level in any skill (Elite Falador's "level 99 in any skill"): met where one of the skills has
// it, unmet where every skill's level is known and none has it, else not known.
function evaluateAnySkill(req, account) {
  if (!isNumber(req.level)) return leaf(req, 'unknown');
  const skills = sectionValue(account, 'skills');
  const levels = [...SKILL_NAMES.keys()].map((skill) => entry(skills, skill)?.level);
  if (levels.some((level) => isNumber(level) && level >= req.level)) return leaf(req, 'met');
  return leaf(req, levels.every(isNumber) ? 'unmet' : 'unknown');
}

// A Combat Achievement tier as CA_TIERS writes it ("Elite"), null for none of the six.
const caTierOf = (tier) => CA_TIERS.find((name) => typeof tier === 'string' && name.toLowerCase() === tier.trim().toLowerCase()) ?? null;

// The points a tier requires, by the catalogue's tiers (readCaPage); null where not known.
function thresholdOf(caTiers, tier) {
  const found = listOf(caTiers?.tiers).find((row) => caTierOf(row?.name) === tier);
  return isNumber(found?.threshold) ? found.threshold : null;
}

// The highest marked tier at or above `tier` (D8: a tier marked reaches every tier below it).
const markedCaTier = (account, tier) => [...CA_TIERS.slice(CA_TIERS.indexOf(tier))].reverse().find((name) => marked(account, caMarkId(name))) ?? null;

// A Combat Achievement tier (D8): with the section, the account's points against the tier's
// threshold, not known where either is; without it the mark of the tier or of a higher one.
function evaluateCa(req, account, ctx) {
  const tier = caTierOf(req.tier);
  if (tier === null) return leaf(req, 'unknown');
  const section = sectionValue(account, 'ca');
  if (section !== null) {
    const points = caPoints(section, ctx.caTiers ?? null);
    const threshold = thresholdOf(ctx.caTiers, tier);
    if (points === null || threshold === null) return leaf(req, 'unknown');
    return leaf(req, points >= threshold ? 'met' : 'unmet');
  }
  return leaf(req, markedCaTier(account, tier) !== null ? 'met' : 'unknown');
}

// A Slayer reward the exporter names (D8): its value in the section's `unlocks`.
function evaluateSlayerUnlock(req, account) {
  const unlocks = sectionValue(account, 'slayer')?.unlocks;
  if (!isRecord(unlocks) || !isName(req.key)) return leaf(req, 'unknown');
  return leaf(req, threeValued(entry(unlocks, req.key)));
}

function evaluateKc(req, ctx) {
  const kc = typeof ctx.kcOf === 'function' ? ctx.kcOf(req.boss) : null;
  if (!isNumber(kc) || !isNumber(req.n)) return leaf(req, 'unknown');
  return leaf(req, kc >= req.n ? 'met' : 'unmet');
}

// A line in the wiki's words: its mark (D8) answers it, else what proves it (proofs.js), which says
// yes, and no only where the rule is known whole. Not known otherwise.
function evaluateManual(req, account, ctx) {
  if (marked(account, manualMarkId(req.text))) return leaf(req, 'met');
  const proof = proofOf(req.text);
  if (proof === null) return leaf(req, 'unknown');
  const { status } = evaluateReq(proof.req, ctx);
  return leaf(req, status === 'met' || (proof.exact && status === 'unmet') ? status : 'unknown');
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

// ctx: { account, counts: Map<itemId, qty>, complete, kcOf(bossKey), onTaskFor(monsters),
//        questPoints, caTiers, questParts }: the last three the progress catalogue's (D8), each
//        null or left out where it is missing, and the leaves that read them are then not known.
// Returns { status, missing, have, xpGap }: `missing` lists the single requirements that are not
// met or not known, in order; `have` is the account's level for a single skill or combat
// requirement, and its count for quest points; `xpGap` the xp still needed where the xp is known.
export function evaluateReq(req, ctx) {
  const context = ctx ?? {};
  const account = context.account ?? null;
  switch (req?.t) {
    case 'skill': return evaluateSkill(req, account);
    case 'skillSum': return evaluateSkillSum(req, account);
    case 'combat': return evaluateCombat(req, account);
    case 'quest': return evaluateQuest(req, account, context);
    case 'diary': return evaluateDiary(req, account);
    case 'qp': return evaluateQp(req, account, context);
    case 'allQuests': return evaluateAllQuests(req, account, context);
    case 'anySkill': return evaluateAnySkill(req, account);
    case 'ca': return evaluateCa(req, account, context);
    case 'kc': return evaluateKc(req, context);
    case 'item': return evaluateItem(req, context);
    case 'gp': return evaluateGp(req, context);
    case 'unlock': return evaluateUnlock(req, account, req.id);
    case 'manual': return evaluateManual(req, account, context);
    case 'slayerUnlock': return evaluateSlayerUnlock(req, account);
    case 'slayerTask': return evaluateSlayerTask(req, context);
    case 'all':
    case 'any': return evaluateGroup(req, context);
    // Anything else is not a requirement this code knows, and must not pass for one that is met.
    default: return leaf(req, 'unknown');
  }
}

// The mark of "I have this" that answers a single requirement where the sync cannot (D8, plan
// 5.6), as { id, have }: a progress mark of an unlock, the mark of a manual requirement, the mark
// of a partial quest (Getting there's) while the quest is neither finished nor known not started,
// the mark of a diary tier without the diaries section, and that of a Combat Achievement tier
// without the ca section (where a higher tier is marked, its mark, which answers this one too).
// have: the mark is set. null for every other requirement, and where the sync answers.
export function markOf(req, ctx) {
  const account = ctx?.account ?? null;
  const at = (id) => (typeof id === 'string' ? { id, have: marked(account, id) } : null);
  switch (req?.t) {
    case 'unlock': return isName(req.id) && req.id.startsWith('progress:') ? at(req.id) : null;
    case 'manual': {
      // Where the synced account proves the line, there is nothing left to confirm.
      const { status } = evaluateReq(req, ctx);
      const mark = at(manualMarkId(req.text));
      return mark !== null && (mark.have || status === 'unknown') ? mark : null;
    }
    case 'quest': {
      if (req.state !== 'partial') return null;
      const state = findQuestState(account, req.quest, ctx?.questParts ?? null);
      return state === 'FINISHED' || state === 'NOT_STARTED' ? null : at(partialMarkId(req.quest));
    }
    case 'diary': {
      const tier = diaryTierOf(req);
      return sectionValue(account, 'diaries') === null && DIARY_TIERS.includes(tier) ? at(diaryMarkId(req.area, tier)) : null;
    }
    case 'ca': {
      const tier = caTierOf(req.tier);
      if (tier === null || sectionValue(account, 'ca') !== null) return null;
      const higher = markedCaTier(account, tier);
      return higher === null ? at(caMarkId(tier)) : at(caMarkId(higher));
    }
    default: return null;
  }
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const joined = (parts, joiner, none) => (parts.length > 0 ? parts.join(joiner) : none);
// "a, b and c"; "a and b"; "a".
const joinedAnd = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);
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

// A kill count, with the boss's name where it stands outside that boss's own row (the review of
// stage 3b part 1, finding 3): "1 Kalphite Queen kill" in a diary tier, "1 kill" on the row of the
// Kalphite Queen and wherever no name is known.
function kcText(req, { bossName, self } = {}) {
  const kills = req.n === 1 ? 'kill' : 'kills';
  const name = req.boss !== self && typeof bossName === 'function' ? bossName(req.boss) : null;
  return isName(name) ? `${req.n} ${name.trim()} ${kills}` : `${req.n} ${kills}`;
}

function textOf(req, options) {
  switch (req?.t) {
    case 'skill': return `${SKILL_NAMES.get(req.skill) ?? capital(String(req.skill))} ${req.level}`;
    // "Attack and Strength 130 combined".
    case 'skillSum': return `${joinedAnd(listOf(req.skills).map((skill) => SKILL_NAMES.get(skill) ?? capital(String(skill))))} ${req.level} combined`;
    case 'combat': return `Combat level ${req.level}`;
    // A number of quest points the wiki gives as a global the app could not read (plan 5.3, task 4).
    case 'qp': return !isNumber(req.points) ? 'quest points' : req.points === 1 ? '1 quest point' : `${formatNumber(req.points)} quest points`;
    case 'quest': return questText(req);
    case 'allQuests': return 'all quests (excluding miniquests)';
    case 'anySkill': return `level ${req.level} in any skill`;
    case 'diary': return `${capital(String(req.tier))} ${String(req.area).replace(/\s+diary$/i, '')} Diary`;
    case 'ca': return `${caTierOf(req.tier) ?? req.tier} Combat Achievements`;
    case 'kc': return kcText(req, options);
    case 'item': return itemText(req);
    case 'gp': return `${formatGp(req.amount)} gp`;
    // An unlock of Getting there carries the words a sentence names it by.
    case 'unlock': return isName(req.text) ? req.text : String(req.id);
    case 'slayerTask': return slayerTaskText(req);
    // A reward of the Slayer shop, by the shop's name for it ("Malevolent masquerade").
    case 'slayerUnlock': return isName(req.text) ? req.text : isName(req.key) ? req.key : '';
    case 'manual': return String(req.text);
    case 'all': return joined(listOf(req.of).map((part) => describeReq(part, options)), ' and ', 'nothing');
    case 'any': return joined(listOf(req.of).map((part) => describeReq(part, options)), ' or ', 'nothing');
    default: return '';
  }
}

// The words a requirement is named with: the {text} of REQ_MET, REQ_MISSING, REQ_NOT_FOUND and
// REQ_UNKNOWN. options: { bossName(key) → the boss's name or null, self: the key of the boss whose
// own row the requirement stands on }, which a kill count is named by; left out, a kill count says
// only how many. Never empty, because a sentence cannot be filled with nothing.
export function describeReq(req, options = {}) {
  const text = textOf(req, options ?? {});
  return isName(text) ? text : 'an unknown requirement';
}

// The words a choice (`any`) is named with as one requirement (the review of stage 3b part 1,
// finding 2): "A or B" for two alternatives, "one of A, B or C" for more, each alternative by
// describeReq() with the same options. A choice of one alternative is that alternative.
export function describeChoice(req, options = {}) {
  const ways = listOf(req?.of).map((part) => describeReq(part, options));
  if (ways.length < 2) return ways.length === 1 ? ways[0] : describeReq(req, options);
  if (ways.length === 2) return `${ways[0]} or ${ways[1]}`;
  return `one of ${ways.slice(0, -1).join(', ')} or ${ways.at(-1)}`;
}
