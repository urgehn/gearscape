import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { caMarkId, diaryMarkId } from '../../../src/shared/account.js';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { questPointsOf, readQuestList } from '../../../src/shared/progress/quests.js';
import {
  describeReq, evaluateReq, findDiary, findQuestState, markOf, partialMarkId, questKey, questPointBounds, sameQuest,
} from '../../../src/shared/requirements/evaluate.js';
import { questEnum, questListHtml } from '../progress/data.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { SKILL_KEYS, xpForLevel } from '../../../src/shared/skills.js';

const AT = 1_800_000_000_000;
const section = (value, source = 'exporter') => ({ value, at: AT, source });

const HAMMER = 2347;
const DRAGON_WARHAMMER = 13576;
const COINS = 995;
const PLATINUM_TOKEN = 13204;

// An invented account. `sections` maps a section name to its value; `manual` overrides manual fields.
function account(sections = {}, manual = {}) {
  return {
    id: '4081562397412265031',
    rsn: 'Test Main',
    mode: 'main',
    modeSource: null,
    sections: Object.fromEntries(Object.entries(sections).map(([name, value]) => [name, section(value)])),
    manual: { owned: [], unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {}, ...manual },
    revision: 1,
    updatedAt: AT,
  };
}

// The requirement context the setup code builds: the counts and the completeness come from the
// account itself, the two lookups answer "not known" unless a test replaces them.
function contextOf(subject, extra = {}) {
  return {
    account: subject,
    counts: ownedCounts(subject),
    complete: poolComplete(subject),
    kcOf: () => null,
    onTaskFor: () => 'unknown',
    ...extra,
  };
}

const evaluate = (req, subject, extra) => evaluateReq(req, contextOf(subject, extra));
const statusOf = (req, subject, extra) => evaluate(req, subject, extra).status;

// Every skill at one level, with the xp that level starts at.
const skillsAt = (level, overrides = {}) => ({
  ...Object.fromEntries(SKILL_KEYS.map((key) => [key, { level, xp: xpForLevel(level), rank: null }])),
  ...overrides,
});

const items = (...list) => ({ items: list.map(([id, qty]) => ({ id, qty })) });

describe('evaluateReq', () => {
  it('skill met, unmet with have, unknown without the section, unknown for a skill the section lacks', () => {
    const req = { t: 'skill', skill: 'slayer', level: 85 };
    const skills = skillsAt(70, { slayer: { level: 87, xp: xpForLevel(87), rank: null } });

    expect(evaluate(req, account({ skills }))).toEqual({ status: 'met', missing: [], have: 87, xpGap: null });
    expect(evaluate({ ...req, level: 87 }, account({ skills })).status).toBe('met');
    expect(evaluate({ ...req, level: 88 }, account({ skills }))).toMatchObject({ status: 'unmet', have: 87 });
    expect(evaluate(req, account())).toEqual({ status: 'unknown', missing: [req], have: null, xpGap: null });

    const { slayer: _slayer, ...withoutSlayer } = skills;
    expect(evaluate(req, account({ skills: withoutSlayer }))).toEqual({ status: 'unknown', missing: [req], have: null, xpGap: null });
  });

  it('a skill level that is not a number is unknown, never level 0', () => {
    const req = { t: 'skill', skill: 'slayer', level: 1 };

    for (const level of [null, undefined, '87', Number.NaN]) {
      const skills = skillsAt(70, { slayer: { level, xp: null, rank: null } });

      expect(statusOf(req, account({ skills })), String(level)).toBe('unknown');
    }
  });

  it('a skill that is not one of the 24 is unknown', () => {
    const skills = { ...skillsAt(70), overall: { level: 1700, xp: 1, rank: 1 } };

    expect(statusOf({ t: 'skill', skill: 'overall', level: 1500 }, account({ skills }))).toBe('unknown');
    expect(statusOf({ t: 'skill', skill: 'constructor', level: 1 }, account({ skills }))).toBe('unknown');
    expect(statusOf({ t: 'skill', skill: 'Slayer', level: 1 }, account({ skills }))).toBe('unknown');
  });

  it('combat is unknown while one of the seven skills is', () => {
    const req = { t: 'combat', level: 70 };
    // 0.25 * (70 + 70 + 35) + 0.325 * (70 + 70) = 43.75 + 45.5 = 89.25, so level 89.
    const skills = skillsAt(70);

    expect(evaluate(req, account({ skills }))).toEqual({ status: 'met', missing: [], have: 89, xpGap: null });
    expect(evaluate({ t: 'combat', level: 90 }, account({ skills }))).toMatchObject({ status: 'unmet', have: 89 });
    expect(statusOf({ t: 'combat', level: 89 }, account({ skills }))).toBe('met');

    for (const skill of ['attack', 'strength', 'defence', 'hitpoints', 'prayer', 'ranged', 'magic']) {
      const { [skill]: _dropped, ...rest } = skills;

      expect(evaluate(req, account({ skills: rest })), skill).toEqual({ status: 'unknown', missing: [req], have: null, xpGap: null });
    }
    expect(statusOf(req, account())).toBe('unknown');
  });

  // The review of stage 3b part 1, finding 4: the Warriors' Guild's "combined Attack and Strength
  // level of at least 130", which the sync answers from its levels.
  it('evaluate: a sum of levels is met where the levels add up to it, with the sum as have, and not known while one level is', () => {
    const req = { t: 'skillSum', skills: ['attack', 'strength'], level: 130 };
    const at = (attack, strength) => account({ skills: skillsAt(50, { attack: { level: attack, xp: xpForLevel(attack), rank: null }, strength: { level: strength, xp: xpForLevel(strength), rank: null } }) });

    // 80 + 80 = 160; 60 + 60 = 120, 10 short; 70 + 60 = 130 exactly.
    expect(evaluate(req, at(80, 80))).toEqual({ status: 'met', missing: [], have: 160, xpGap: null });
    expect(evaluate(req, at(60, 60))).toEqual({ status: 'unmet', missing: [req], have: 120, xpGap: null });
    expect(statusOf(req, at(70, 60))).toBe('met');
    const { strength: _strength, ...withoutStrength } = skillsAt(80);
    expect(statusOf(req, account({ skills: withoutStrength }))).toBe('unknown');
    expect(statusOf(req, account())).toBe('unknown');
    // A sum of one skill, or of a skill that is none of the 24, is no sum the evaluator answers.
    expect(statusOf({ ...req, skills: ['attack'] }, at(80, 80))).toBe('unknown');
    expect(statusOf({ ...req, skills: ['attack', 'attack'] }, at(80, 80))).toBe('unknown');
    expect(statusOf({ ...req, skills: ['attack', 'overall'] }, at(80, 80))).toBe('unknown');

    // The rule as the milestones write it: 99 in either skill, or the sum.
    const guild = { t: 'any', of: [{ t: 'skill', skill: 'attack', level: 99 }, { t: 'skill', skill: 'strength', level: 99 }, req] };
    expect(statusOf(guild, at(80, 80))).toBe('met');
    expect(statusOf(guild, at(60, 60))).toBe('unmet');
    expect(statusOf(guild, at(99, 1))).toBe('met');
  });

  // Finding 5: Elite Falador's "level 99 in any skill".
  it('evaluate: a level in any skill is met by one skill at it, unmet where every level is known and short, else not known', () => {
    const req = { t: 'anySkill', level: 99 };
    expect(evaluate(req, account({ skills: skillsAt(80, { fishing: { level: 99, xp: xpForLevel(99), rank: null } }) }))).toEqual({ status: 'met', missing: [], have: null, xpGap: null });
    expect(statusOf(req, account({ skills: skillsAt(98) }))).toBe('unmet');
    const { fishing: _fishing, ...withoutFishing } = skillsAt(98);
    expect(statusOf(req, account({ skills: withoutFishing }))).toBe('unknown');
    expect(statusOf(req, account())).toBe('unknown');
  });

  it('a finished quest meets completed; a quest in progress meets started only', () => {
    const quests = { 'Dragon Slayer II': 'FINISHED', 'Monkey Madness II': 'IN_PROGRESS', 'Song of the Elves': 'NOT_STARTED' };
    const subject = account({ quests });
    const quest = (name, state) => ({ t: 'quest', quest: name, state });

    expect(statusOf(quest('Dragon Slayer II', 'completed'), subject)).toBe('met');
    expect(statusOf(quest('Dragon Slayer II', 'started'), subject)).toBe('met');
    expect(statusOf(quest('Monkey Madness II', 'completed'), subject)).toBe('unmet');
    expect(statusOf(quest('Monkey Madness II', 'started'), subject)).toBe('met');
    expect(statusOf(quest('Song of the Elves', 'completed'), subject)).toBe('unmet');
    expect(statusOf(quest('Song of the Elves', 'started'), subject)).toBe('unmet');
  });

  it('a partial quest is met when finished and unmet when not started; in progress or not known it is unknown, and met with its mark', () => {
    const name = 'Fairytale II - Cure a Queen';
    const req = { t: 'quest', quest: name, state: 'partial' };
    const marked = { unlocks: { 'travel:partial:fairytale-ii-cure-a-queen': true } };
    const withState = (state, manual = {}) => account({ quests: { [name]: state, 'Dragon Slayer II': 'FINISHED' } }, manual);

    expect(partialMarkId(name)).toBe('travel:partial:fairytale-ii-cure-a-queen');
    expect(evaluate(req, withState('FINISHED'))).toEqual({ status: 'met', missing: [], have: null, xpGap: null });
    expect(evaluate(req, withState('NOT_STARTED'))).toEqual({ status: 'unmet', missing: [req], have: null, xpGap: null });
    // How far a quest in progress has come is not synced: the mark of "I have this" answers it.
    expect(evaluate(req, withState('IN_PROGRESS'))).toEqual({ status: 'unknown', missing: [req], have: null, xpGap: null });
    expect(statusOf(req, withState('IN_PROGRESS', marked))).toBe('met');
    // A quest the section does not list, and an account without the section.
    expect(statusOf(req, account({ quests: { 'Dragon Slayer II': 'FINISHED' } }))).toBe('unknown');
    expect(statusOf(req, account({ quests: { 'Dragon Slayer II': 'FINISHED' } }, marked))).toBe('met');
    expect(statusOf(req, account())).toBe('unknown');
    expect(statusOf(req, account({}, marked))).toBe('met');
    // The quest by the short name the wiki may write.
    expect(statusOf({ ...req, quest: 'Fairytale II' }, account({ quests: { [name]: 'FINISHED' } }))).toBe('met');
  });

  it('a mark does not make a quest that is not started met', () => {
    const name = 'Fairytale II - Cure a Queen';
    const req = { t: 'quest', quest: name, state: 'partial' };
    const mark = (value) => ({ unlocks: { [partialMarkId(name)]: value } });

    expect(statusOf(req, account({ quests: { [name]: 'NOT_STARTED' } }, mark(true)))).toBe('unmet');
    // Only true is a mark; nothing stores false, and anything else is no answer.
    expect(statusOf(req, account({ quests: { [name]: 'IN_PROGRESS' } }, mark(false)))).toBe('unknown');
    expect(statusOf(req, account({ quests: { [name]: 'IN_PROGRESS' } }, mark('yes')))).toBe('unknown');
    // The mark of one quest says nothing of another.
    expect(statusOf({ ...req, quest: 'Twilight\'s Promise' }, account({}, mark(true)))).toBe('unknown');
  });

  it('an unlock with text is answered by its id, as before', () => {
    const req = { t: 'unlock', id: 'travel:drakans-medallion:slepe', text: "the Slepe teleport of Drakan's medallion" };

    expect(statusOf(req, account())).toBe('unknown');
    expect(statusOf(req, account({}, { unlocks: { 'travel:drakans-medallion:slepe': true } }))).toBe('met');
    // The words are no key.
    expect(statusOf(req, account({}, { unlocks: { [req.text]: true } }))).toBe('unknown');
  });

  it('a quest requirement without a state asks for the finished quest', () => {
    const subject = account({ quests: { 'Dragon Slayer II': 'FINISHED', 'Monkey Madness II': 'IN_PROGRESS' } });

    expect(statusOf({ t: 'quest', quest: 'Dragon Slayer II' }, subject)).toBe('met');
    expect(statusOf({ t: 'quest', quest: 'Monkey Madness II' }, subject)).toBe('unmet');
  });

  it('a quest the section does not list is unknown, not unmet', () => {
    const req = { t: 'quest', quest: 'Sins of the Father', state: 'completed' };

    expect(evaluate(req, account({ quests: { 'Dragon Slayer II': 'FINISHED' } }))).toEqual({
      status: 'unknown',
      missing: [req],
      have: null,
      xpGap: null,
    });
    expect(statusOf(req, account())).toBe('unknown');
    expect(statusOf({ ...req, state: 'started' }, account({ quests: {} }))).toBe('unknown');
  });

  it('diary by area and tier; "Kourend and Kebos" matches "Kourend & Kebos"', () => {
    const diaries = {
      'Kourend & Kebos': { easy: true, medium: true, hard: true, elite: false },
      Ardougne: { easy: true, medium: false, hard: false, elite: false },
    };
    const subject = account({ diaries });
    const diary = (area, tier) => ({ t: 'diary', area, tier });

    expect(statusOf(diary('Kourend and Kebos', 'hard'), subject)).toBe('met');
    expect(statusOf(diary('Kourend & Kebos', 'elite'), subject)).toBe('unmet');
    expect(statusOf(diary('Ardougne', 'easy'), subject)).toBe('met');
    expect(statusOf(diary('Ardougne Diary', 'Medium'), subject)).toBe('unmet');
    // An area or a tier the section does not have says nothing.
    expect(statusOf(diary('Varrock', 'easy'), subject)).toBe('unknown');
    expect(statusOf(diary('Ardougne', 'master'), subject)).toBe('unknown');
    expect(statusOf(diary('Ardougne', 'constructor'), subject)).toBe('unknown');
    expect(statusOf(diary('Ardougne', 'easy'), account())).toBe('unknown');
  });

  it('an item that is held is met, whatever else is known', () => {
    const req = { t: 'item', anyOf: [HAMMER, DRAGON_WARHAMMER], names: ['Hammer', 'Dragon warhammer'] };

    // Bank only.
    expect(evaluate(req, account({ bank: items([DRAGON_WARHAMMER, 1]) }))).toEqual({ status: 'met', missing: [], have: null, xpGap: null });
    // No bank, the item in the inventory.
    expect(statusOf(req, account({ inventory: items([HAMMER, 1]) }))).toBe('met');
    expect(statusOf(req, account({ equipment: items([DRAGON_WARHAMMER, 1]) }))).toBe('met');
    expect(statusOf(req, account({ storage: items([HAMMER, 1]) }))).toBe('met');
    // Marked as owned by hand, with no container known at all.
    expect(statusOf(req, account({}, { owned: [HAMMER] }))).toBe('met');
  });

  it('an item that is not found is unknown unless bank, inventory and worn items are all known', () => {
    const req = { t: 'item', anyOf: [HAMMER, DRAGON_WARHAMMER], names: ['Hammer', 'Dragon warhammer'] };
    const other = items([4151, 1]);

    // Bank only, as Quest Helper delivers it: the hammer may be in the inventory.
    const bankOnly = account({ bank: other });
    expect(contextOf(bankOnly).complete).toBe(false);
    expect(evaluate(req, bankOnly)).toEqual({ status: 'unknown', missing: [req], have: null, xpGap: null });
    expect(statusOf(req, account({ bank: other, inventory: other }))).toBe('unknown');

    // All three known.
    const all = account({ bank: other, inventory: items(), equipment: items() });
    expect(contextOf(all).complete).toBe(true);
    expect(evaluate(req, all)).toEqual({ status: 'unmet', missing: [req], have: null, xpGap: null });

    // No container at all.
    expect(statusOf(req, account())).toBe('unknown');

    // A requirement that names no item cannot be looked up, even in a complete pool.
    expect(statusOf({ t: 'item', anyOf: [], names: ['Mystery key'] }, all)).toBe('unknown');
    expect(statusOf({ t: 'item', names: ['Mystery key'] }, all)).toBe('unknown');
  });

  it('an item counts only with a quantity above 0, and only when complete is exactly true', () => {
    const req = { t: 'item', anyOf: [HAMMER], names: ['Hammer'] };
    const subject = account({ bank: items([4151, 1]), inventory: items(), equipment: items() });

    expect(statusOf(req, subject, { counts: new Map([[HAMMER, 0]]) })).toBe('unmet');
    expect(statusOf(req, subject, { complete: 'yes' })).toBe('unknown');
    expect(statusOf(req, subject, { complete: undefined })).toBe('unknown');
    expect(statusOf(req, subject, { counts: undefined })).toBe('unmet');
    expect(statusOf(req, subject, { counts: undefined, complete: false })).toBe('unknown');
  });

  it('gp follows the same rule', () => {
    const req = { t: 'gp', amount: 100000 };
    const known = (bank) => account({ bank, inventory: items(), equipment: items() });

    // Enough coins, whatever else is known.
    expect(evaluate(req, account({ bank: items([COINS, 100000]) }))).toEqual({ status: 'met', missing: [], have: null, xpGap: null });
    // Short, with every container known.
    expect(evaluate(req, known(items([COINS, 99999])))).toEqual({ status: 'unmet', missing: [req], have: null, xpGap: null });
    // Short, with the bank alone.
    expect(statusOf(req, account({ bank: items([COINS, 99999]) }))).toBe('unknown');
    expect(statusOf(req, account())).toBe('unknown');
    // A platinum token counts 1,000: 99 tokens and 1,000 coins make 100,000.
    expect(statusOf(req, known(items([PLATINUM_TOKEN, 99], [COINS, 1000])))).toBe('met');
    expect(statusOf(req, known(items([PLATINUM_TOKEN, 99], [COINS, 999])))).toBe('unmet');
    // Coins in the bank and in the inventory add up.
    expect(statusOf(req, account({ bank: items([COINS, 60000]), inventory: items([COINS, 40000]) }))).toBe('met');
  });

  it("kc and slayerTask use the callbacks; null and 'unknown' are unknown", () => {
    const kc = { t: 'kc', boss: 'obor', n: 1 };
    const asked = [];
    const kcOf = (count) => (boss) => {
      asked.push(boss);
      return count;
    };

    expect(statusOf(kc, account(), { kcOf: kcOf(1) })).toBe('met');
    expect(statusOf(kc, account(), { kcOf: kcOf(0) })).toBe('unmet');
    expect(evaluate(kc, account(), { kcOf: kcOf(null) })).toEqual({ status: 'unknown', missing: [kc], have: null, xpGap: null });
    expect(statusOf({ ...kc, n: 50 }, account(), { kcOf: kcOf(49) })).toBe('unmet');
    expect(asked).toEqual(['obor', 'obor', 'obor', 'obor']);

    const task = { t: 'slayerTask', monsters: ['Cerberus', 'Hellhound'] };
    const seen = [];
    const onTaskFor = (answer) => (monsters) => {
      seen.push(monsters);
      return answer;
    };

    expect(statusOf(task, account(), { onTaskFor: onTaskFor(true) })).toBe('met');
    expect(statusOf(task, account(), { onTaskFor: onTaskFor(false) })).toBe('unmet');
    expect(statusOf(task, account(), { onTaskFor: onTaskFor('unknown') })).toBe('unknown');
    expect(statusOf(task, account(), { onTaskFor: onTaskFor(undefined) })).toBe('unknown');
    expect(seen[0]).toEqual(['Cerberus', 'Hellhound']);
  });

  it('a context without the two lookups answers unknown for them', () => {
    const ctx = { account: account(), counts: new Map(), complete: false };

    expect(evaluateReq({ t: 'kc', boss: 'obor', n: 1 }, ctx).status).toBe('unknown');
    expect(evaluateReq({ t: 'slayerTask', monsters: ['Cerberus'] }, ctx).status).toBe('unknown');
  });

  it('unlock is what the user said, and unknown until then', () => {
    const req = { t: 'unlock', id: 'slayer:bossTasks' };

    expect(statusOf(req, account({}, { unlocks: { 'slayer:bossTasks': true } }))).toBe('met');
    expect(statusOf(req, account({}, { unlocks: { 'slayer:bossTasks': false } }))).toBe('unmet');
    expect(statusOf(req, account())).toBe('unknown');
    expect(statusOf({ t: 'unlock', id: 'constructor' }, account())).toBe('unknown');
  });

  it('evaluate: manual is met by its progress mark alone, and is never unmet', () => {
    const req = { t: 'manual', text: 'Another player, or Pet rock and Rune thrownaxe, or 85 Agility' };
    // manualMarkId: 'progress:manual:' and the slug of the words.
    const key = 'progress:manual:another-player-or-pet-rock-and-rune-thrownaxe-or-85-agility';

    expect(evaluate(req, account())).toEqual({ status: 'unknown', missing: [req], have: null, xpGap: null });
    expect(statusOf(req, account({}, { unlocks: { [key]: true } }))).toBe('met');
    // Only true answers: anything else stored under the mark is not known, never unmet.
    expect(statusOf(req, account({}, { unlocks: { [key]: false } }))).toBe('unknown');
    // The key of the earlier draft, which nothing ever wrote, and the text alone answer nothing.
    expect(statusOf(req, account({}, { unlocks: { [`manual:${req.text}`]: true } }))).toBe('unknown');
    expect(statusOf(req, account({}, { unlocks: { [req.text]: true } }))).toBe('unknown');
    // Words without a letter or a digit have no mark.
    expect(statusOf({ t: 'manual', text: '…' }, account({}, { unlocks: { 'progress:manual:': true } }))).toBe('unknown');
  });

  it('ca and qp are not known in a context without the catalogue', () => {
    const full = account({
      ca: { tiers: [{ name: 'Elite', completed: 129, total: 129 }] },
      quests: { 'Dragon Slayer II': 'FINISHED' },
    });

    expect(statusOf({ t: 'ca', tier: 'Elite' }, full)).toBe('unknown');
    expect(statusOf({ t: 'qp', points: 32 }, full)).toBe('unknown');
  });

  it('a requirement of a kind it does not know is unknown', () => {
    for (const req of [{ t: 'prayer', level: 70 }, {}, null, undefined, 'skill']) {
      expect(evaluateReq(req, contextOf(account())).status, JSON.stringify(req)).toBe('unknown');
    }
  });

  it('all and any combine by the three-valued rules', () => {
    const skills = skillsAt(70);
    const subject = account({ skills });
    const met = { t: 'skill', skill: 'attack', level: 60 };
    const unmet = { t: 'skill', skill: 'attack', level: 80 };
    const unknown = { t: 'qp', points: 32 };
    const all = (...of) => statusOf({ t: 'all', of }, subject);
    const any = (...of) => statusOf({ t: 'any', of }, subject);

    expect(all(met, met)).toBe('met');
    expect(all(met, unknown)).toBe('unknown');
    expect(all(met, unmet)).toBe('unmet');
    // One part that is not met decides, even next to one that is not known.
    expect(all(unknown, unmet)).toBe('unmet');
    expect(all(unmet, unknown)).toBe('unmet');
    expect(all()).toBe('met');

    expect(any(unmet, met)).toBe('met');
    // One part that is met decides, even next to one that is not known.
    expect(any(unknown, met)).toBe('met');
    expect(any(unmet, unknown)).toBe('unknown');
    expect(any(unknown, unmet)).toBe('unknown');
    expect(any(unmet, unmet)).toBe('unmet');
    // Nothing to choose from cannot be met.
    expect(any()).toBe('unmet');

    expect(statusOf({ t: 'all', of: [met, { t: 'any', of: [unmet, { t: 'all', of: [met, unknown] }] }] }, subject)).toBe('unknown');
    expect(statusOf({ t: 'all' }, subject)).toBe('met');
    expect(statusOf({ t: 'any' }, subject)).toBe('unmet');
  });

  it('missing lists the unmet and unknown leaves in order', () => {
    const subject = account({ skills: skillsAt(70), quests: { 'Dragon Slayer II': 'IN_PROGRESS' } });
    const met = { t: 'skill', skill: 'attack', level: 60 };
    const short = { t: 'skill', skill: 'slayer', level: 85 };
    const quest = { t: 'quest', quest: 'Dragon Slayer II', state: 'completed' };
    const points = { t: 'qp', points: 200 };
    const kills = { t: 'kc', boss: 'vorkath', n: 50 };
    const key = { t: 'item', anyOf: [HAMMER], names: ['Hammer'] };

    const result = evaluate({ t: 'all', of: [met, short, { t: 'any', of: [kills, key] }, quest, points] }, subject);

    expect(result.status).toBe('unmet');
    expect(result.missing).toEqual([short, kills, key, quest, points]);
    // The requirement objects themselves are handed back, not copies.
    expect(result.missing[0]).toBe(short);
    expect(result.have).toBeNull();

    // An alternative that is met leaves nothing of its group in the list.
    const withKills = evaluate({ t: 'all', of: [short, { t: 'any', of: [kills, key] }] }, subject, { kcOf: () => 50 });
    expect(withKills.missing).toEqual([short]);

    expect(evaluate({ t: 'all', of: [met] }, subject)).toEqual({ status: 'met', missing: [], have: null, xpGap: null });
  });

  it('xpGap is the xp to the wanted level when xp is known', () => {
    const xp = xpForLevel(65) + 1234;
    const skills = skillsAt(60, { slayer: { level: 65, xp, rank: null } });
    const req = { t: 'skill', skill: 'slayer', level: 70 };

    expect(evaluate(req, account({ skills }))).toEqual({
      status: 'unmet',
      missing: [req],
      have: 65,
      xpGap: xpForLevel(70) - xp,
    });
    // Met: nothing is needed.
    expect(evaluate({ ...req, level: 65 }, account({ skills })).xpGap).toBeNull();
    // The level is known but the xp is not.
    const noXp = skillsAt(60, { slayer: { level: 65, xp: null, rank: null } });
    expect(evaluate(req, account({ skills: noXp }))).toMatchObject({ status: 'unmet', have: 65, xpGap: null });
  });

  it('xpGap adds up over the parts of all and takes the cheapest part of any', () => {
    const skills = skillsAt(60);
    const subject = account({ skills });
    const slayer = { t: 'skill', skill: 'slayer', level: 70 };
    const agility = { t: 'skill', skill: 'agility', level: 85 };
    const gap = (level) => xpForLevel(level) - xpForLevel(60);

    expect(evaluate({ t: 'all', of: [slayer, agility] }, subject).xpGap).toBe(gap(70) + gap(85));
    expect(evaluate({ t: 'any', of: [agility, slayer] }, subject).xpGap).toBe(gap(70));
    // A part without a skill leaf adds nothing and is no reason to forget the rest.
    expect(evaluate({ t: 'all', of: [slayer, { t: 'qp', points: 5 }] }, subject).xpGap).toBe(gap(70));
    expect(evaluate({ t: 'all', of: [{ t: 'qp', points: 5 }] }, subject).xpGap).toBeNull();
    // A met alternative means no xp is needed at all.
    expect(evaluate({ t: 'any', of: [agility, { t: 'skill', skill: 'slayer', level: 50 }] }, subject).xpGap).toBeNull();
  });

  it('changes neither the requirement nor the account', () => {
    const subject = account({ skills: skillsAt(70), bank: items([HAMMER, 1]) });
    const req = { t: 'all', of: [{ t: 'skill', skill: 'slayer', level: 85 }, { t: 'item', anyOf: [HAMMER], names: ['Hammer'] }] };
    const before = JSON.stringify([subject, req]);

    evaluate(req, subject);

    expect(JSON.stringify([subject, req])).toBe(before);
  });
});

describe('findQuestState', () => {
  const quests = {
    'Desert Treasure II - The Fallen Empire': 'FINISHED',
    'The Ides of Milk': 'IN_PROGRESS',
    'Recipe for Disaster - Another Cook\'s Quest': 'FINISHED',
    'Recipe for Disaster - Freeing the Goblin generals': 'NOT_STARTED',
    'Dragon Slayer I': 'FINISHED',
    'Dragon Slayer II': 'NOT_STARTED',
  };
  const subject = account({ quests });

  it('"Desert Treasure II" matches "Desert Treasure II - The Fallen Empire"', () => {
    expect(findQuestState(subject, 'Desert Treasure II')).toBe('FINISHED');
    expect(findQuestState(subject, 'Desert Treasure II - The Fallen Empire')).toBe('FINISHED');
  });

  it('"Ides of milk" matches "The Ides of Milk"', () => {
    expect(findQuestState(subject, 'Ides of milk')).toBe('IN_PROGRESS');
    expect(findQuestState(subject, '  the  IDES of Milk ')).toBe('IN_PROGRESS');
  });

  it('two candidates with the same prefix give null', () => {
    expect(findQuestState(subject, 'Recipe for Disaster')).toBeNull();
  });

  it('an equal name wins over a longer one that starts with it', () => {
    const both = account({ quests: { 'Desert Treasure II - The Fallen Empire': 'FINISHED', 'Desert Treasure II': 'NOT_STARTED' } });

    expect(findQuestState(both, 'Desert Treasure II')).toBe('NOT_STARTED');
    // Whichever stands first in the record.
    const longFirst = account({ quests: { 'Desert Treasure II': 'IN_PROGRESS', 'Desert Treasure II - The Fallen Empire': 'FINISHED' } });
    expect(findQuestState(longFirst, 'Desert Treasure II')).toBe('IN_PROGRESS');
  });

  it('evaluate: a name keys the same however often it is asked, and the first quest of a name in the record answers', () => {
    // The key of a name is worked out once (the plan 5.12's budget of a progress build): asked again,
    // and for another spelling of the name, the same key.
    for (let i = 0; i < 3; i += 1) expect(questKey('  The  Ides of MILK ')).toBe('ides of milk');
    expect(questKey('the ides of milk')).toBe('ides of milk');
    expect([questKey(null), questKey(42), questKey('')]).toEqual(['', '', '']);
    // Two names of one quest in one record: the first in the record's order; a state that is none of
    // the three is passed over.
    const twice = account({ quests: { 'Ides of milk': 'WHATEVER', 'The Ides of Milk': 'FINISHED', 'ides of milk': 'NOT_STARTED' } });
    expect(findQuestState(twice, 'The Ides of Milk')).toBe('FINISHED');
  });

  it('does not take a quest for another whose name merely starts the same', () => {
    // "Dragon Slayer I" is not "Dragon Slayer II", and neither is written "Dragon Slayer I - …".
    expect(findQuestState(subject, 'Dragon Slayer I')).toBe('FINISHED');
    expect(findQuestState(subject, 'Dragon Slayer')).toBeNull();
    expect(findQuestState(subject, 'Desert Treasure')).toBeNull();
  });

  it('falls back to manual.quests', () => {
    const manual = { quests: { 'Sins of the Father': 'FINISHED', 'Dragon Slayer II': 'FINISHED', 'A Night at the Theatre - Extended': 'IN_PROGRESS' } };

    expect(findQuestState(account({ quests }, manual), 'Sins of the Father')).toBe('FINISHED');
    expect(findQuestState(account({}, manual), 'sins of the father')).toBe('FINISHED');
    expect(findQuestState(account({}, manual), 'A Night at the Theatre')).toBe('IN_PROGRESS');
    // What the game reported comes first.
    expect(findQuestState(account({ quests }, manual), 'Dragon Slayer II')).toBe('NOT_STARTED');
  });

  it('gives null for a quest nobody knows, and for something that is not a name', () => {
    expect(findQuestState(subject, 'Sins of the Father')).toBeNull();
    expect(findQuestState(account(), 'Dragon Slayer II')).toBeNull();
    expect(findQuestState(null, 'Dragon Slayer II')).toBeNull();
    for (const name of ['', '   ', null, undefined, 7]) {
      expect(findQuestState(subject, name), String(name)).toBeNull();
    }
  });

  it('gives null for a state that is none of the three', () => {
    const odd = account({ quests: { 'Dragon Slayer II': 'UNKNOWN' } }, { quests: { 'Sins of the Father': true } });

    expect(findQuestState(odd, 'Dragon Slayer II')).toBeNull();
    expect(findQuestState(odd, 'Sins of the Father')).toBeNull();
  });
});

describe('sameQuest', () => {
  it('compares two names as findQuestState does', () => {
    expect(sameQuest('Dragon Slayer II', ' dragon  slayer ii ')).toBe(true);
    expect(sameQuest('Ides of milk', 'The Ides of Milk')).toBe(true);
    // The short form of a long name, whichever side writes it.
    expect(sameQuest('Desert Treasure II', 'Desert Treasure II - The Fallen Empire')).toBe(true);
    expect(sameQuest('Desert Treasure II - The Fallen Empire', 'Desert Treasure II')).toBe(true);

    expect(sameQuest('Desert Treasure', 'Desert Treasure II')).toBe(false);
    expect(sameQuest('Dragon Slayer I', 'Dragon Slayer II')).toBe(false);
    // Nothing is no quest, and not the same as nothing.
    expect(sameQuest('', '')).toBe(false);
    expect(sameQuest(null, undefined)).toBe(false);
    expect(sameQuest('Regicide', 7)).toBe(false);
  });
});

describe('findDiary', () => {
  const diaries = {
    'Kourend & Kebos': { easy: true, medium: true, hard: false, elite: false },
    'Lumbridge & Draynor': { easy: true, medium: false, hard: false, elite: false },
    'Western Provinces': { easy: false, medium: false, hard: false, elite: false },
  };
  const subject = account({ diaries });

  it('finds an area whatever its case, with "and" for "&" and with or without "Diary"', () => {
    expect(findDiary(subject, 'Kourend & Kebos')).toEqual(diaries['Kourend & Kebos']);
    expect(findDiary(subject, 'Kourend and Kebos')).toEqual(diaries['Kourend & Kebos']);
    expect(findDiary(subject, 'kourend &  kebos diary')).toEqual(diaries['Kourend & Kebos']);
    expect(findDiary(subject, 'Lumbridge and Draynor Diary')).toEqual(diaries['Lumbridge & Draynor']);
    expect(findDiary(subject, 'WESTERN PROVINCES')).toEqual(diaries['Western Provinces']);
  });

  it('gives null for an area the section does not have', () => {
    expect(findDiary(subject, 'Varrock')).toBeNull();
    expect(findDiary(subject, 'Kourend')).toBeNull();
    expect(findDiary(account(), 'Varrock')).toBeNull();
    expect(findDiary(null, 'Varrock')).toBeNull();
    for (const area of ['', null, undefined, 7]) {
      expect(findDiary(subject, area), String(area)).toBeNull();
    }
  });
});

describe('describeReq', () => {
  it.each([
    [{ t: 'skill', skill: 'slayer', level: 85 }, 'Slayer 85'],
    [{ t: 'skill', skill: 'hitpoints', level: 70, boostable: true }, 'Hitpoints 70'],
    [{ t: 'combat', level: 70 }, 'Combat level 70'],
    [{ t: 'skillSum', skills: ['attack', 'strength'], level: 130 }, 'Attack and Strength 130 combined'],
    [{ t: 'skillSum', skills: ['attack', 'strength', 'defence'], level: 200 }, 'Attack, Strength and Defence 200 combined'],
    [{ t: 'qp', points: 32 }, '32 quest points'],
    [{ t: 'qp', points: 1 }, '1 quest point'],
    [{ t: 'quest', quest: 'Dragon Slayer II', state: 'completed' }, 'Dragon Slayer II'],
    [{ t: 'quest', quest: 'Dragon Slayer II' }, 'Dragon Slayer II'],
    [{ t: 'quest', quest: 'Priest in Peril', state: 'started' }, 'Priest in Peril (started)'],
    [{ t: 'quest', quest: 'Fairytale II - Cure a Queen', state: 'partial' }, 'Fairytale II - Cure a Queen (partial completion)'],
    [{ t: 'diary', area: 'Kourend & Kebos', tier: 'elite' }, 'Elite Kourend & Kebos Diary'],
    [{ t: 'diary', area: 'Western Provinces Diary', tier: 'Hard' }, 'Hard Western Provinces Diary'],
    [{ t: 'ca', tier: 'Elite' }, 'Elite Combat Achievements'],
    [{ t: 'kc', boss: 'vorkath', n: 50 }, '50 kills'],
    [{ t: 'kc', boss: 'obor', n: 1 }, '1 kill'],
    [{ t: 'item', anyOf: [HAMMER, DRAGON_WARHAMMER], names: ['Hammer', 'Dragon warhammer'] }, 'Hammer or Dragon warhammer'],
    [{ t: 'item', anyOf: [HAMMER], names: ['Hammer'] }, 'Hammer'],
    [{ t: 'gp', amount: 1250000 }, '1.25M gp'],
    [{ t: 'gp', amount: 500 }, '500 gp'],
    [{ t: 'unlock', id: 'Boss tasks unlocked' }, 'Boss tasks unlocked'],
    // An unlock with text is named by its text.
    [{ t: 'unlock', id: 'travel:ring-of-shadows:stranglewood', text: 'the Stranglewood teleport of the ring of shadows' }, 'the Stranglewood teleport of the ring of shadows'],
    [{ t: 'unlock', id: 'travel:mountain-guide', text: ' ' }, 'travel:mountain-guide'],
    [{ t: 'slayerTask', monsters: ['Cerberus'] }, 'a Slayer task for Cerberus'],
    [{ t: 'slayerTask', monsters: ['Kraken', 'Cave kraken'] }, 'a Slayer task for Kraken or Cave kraken'],
    [{ t: 'manual', text: 'Access to the Kalphite Lair' }, 'Access to the Kalphite Lair'],
    [
      { t: 'all', of: [{ t: 'skill', skill: 'slayer', level: 91 }, { t: 'slayerTask', monsters: ['Cerberus'] }] },
      'Slayer 91 and a Slayer task for Cerberus',
    ],
    [
      { t: 'any', of: [{ t: 'kc', boss: 'obor', n: 1 }, { t: 'item', anyOf: [20754], names: ['Giant key'] }] },
      '1 kill or Giant key',
    ],
  ])('%j reads %s', (req, text) => {
    expect(describeReq(req)).toBe(text);
  });

  // The review of stage 3b part 1, finding 3.
  it('a kill count names its boss where a name is given and the requirement stands outside that boss own row', () => {
    const names = new Map([['kalphite-queen', 'Kalphite Queen'], ['vorkath', 'Vorkath']]);
    const bossName = (key) => names.get(key) ?? null;
    const sentence = (code, params) => reasonSentence(reason(code, params), { now: AT });
    expect(describeReq({ t: 'kc', boss: 'kalphite-queen', n: 1 }, { bossName })).toBe('1 Kalphite Queen kill');
    expect(describeReq({ t: 'kc', boss: 'vorkath', n: 50 }, { bossName })).toBe('50 Vorkath kills');
    expect(sentence('REQ_UNKNOWN', { text: describeReq({ t: 'kc', boss: 'kalphite-queen', n: 1 }, { bossName }) })).toBe('Not known: 1 Kalphite Queen kill.');
    // On the boss's own row, without a name, and for a boss no name is known of: how many alone.
    expect(describeReq({ t: 'kc', boss: 'kalphite-queen', n: 1 }, { bossName, self: 'kalphite-queen' })).toBe('1 kill');
    expect(describeReq({ t: 'kc', boss: 'kalphite-queen', n: 1 })).toBe('1 kill');
    expect(describeReq({ t: 'kc', boss: 'test-boss', n: 2 }, { bossName })).toBe('2 kills');
    // A choice of a kill and an item outside the boss's row names the boss there too.
    expect(describeReq({ t: 'any', of: [{ t: 'kc', boss: 'vorkath', n: 1 }, { t: 'item', anyOf: [1], names: ['Test key'] }] }, { bossName })).toBe('1 Vorkath kill or Test key');
  });

  it('never gives an empty text, which no sentence could take', () => {
    const odd = [
      { t: 'item', anyOf: [HAMMER], names: [] },
      { t: 'item', anyOf: [] },
      { t: 'all', of: [] },
      { t: 'any', of: [] },
      { t: 'slayerTask', monsters: [] },
      { t: 'prayer' },
      {},
      null,
    ];

    for (const req of odd) {
      const text = describeReq(req);

      expect(typeof text, JSON.stringify(req)).toBe('string');
      expect(text.trim(), JSON.stringify(req)).not.toBe('');
      expect(() => reason('REQ_UNKNOWN', { text })).not.toThrow();
    }
    expect(describeReq({ t: 'item', anyOf: [HAMMER], names: [] })).toBe('item 2347');
  });

  it('gives the text the three requirement sentences are filled with', () => {
    const req = { t: 'item', anyOf: [HAMMER, DRAGON_WARHAMMER], names: ['Hammer', 'Dragon warhammer'] };
    const sentence = (code, params) => reasonSentence(reason(code, params), { now: AT });

    expect(sentence('REQ_UNKNOWN', { text: describeReq(req) })).toBe('Not known: Hammer or Dragon warhammer.');
    expect(sentence('REQ_MET', { text: describeReq(req) })).toBe('Met: Hammer or Dragon warhammer.');
    expect(sentence('REQ_MISSING', { text: describeReq({ t: 'skill', skill: 'slayer', level: 85 }), have: 77 })).toBe(
      'Missing: Slayer 85. You have 77.',
    );
  });
});

// The leaves of progress (the stage 3b part 1 plan, D8, D9, D28; 5.6): quest points, Combat
// Achievement tiers, Slayer rewards, the tier marks and a quest's state from its parts.
describe('evaluateReq: progress', () => {
  const names = JSON.parse(readFileSync(new URL('../../../src/shared/data/quest-names.json', import.meta.url), 'utf8'));
  // The points of the fixture quest list (D9: a miniquest 0, Recipe for Disaster by its parts).
  const POINTS = questPointsOf(readQuestList(questListHtml(), { names }), names.rows);
  // The catalogue's questParts: the ten parts of Recipe for Disaster by the game's names.
  const PARTS = { 'recipe for disaster': names.rows.filter((row) => row.parent === 'Recipe for Disaster').map((row) => row.game) };
  const ENUM = questEnum().names;
  const enumName = (wanted) => ENUM.find((name) => sameQuest(name, wanted));
  // An exporter account that names every quest of RuneLite's enum: `states` names some, every
  // other is `others`.
  const exporterQuests = (states, others = 'NOT_STARTED') => Object.fromEntries(ENUM.map((name) => [name, states[name] ?? others]));
  const progress = (extra = {}) => ({ questPoints: POINTS, questParts: PARTS, ...extra });
  // An invented table of points and quests.
  const TABLE = new Map([['test quest one', 3], ['test quest two', 2], ['test quest three', 4]]);
  const qp = (points) => ({ t: 'qp', points });

  it("evaluate: qp met by the finished quests' points; unmet where even the quests of unknown state cannot make it up; not known where a finished quest has no points and the known ones fall short; the section questPoints decides where it is there", () => {
    const ctx = { questPoints: TABLE };
    // One finished (3), one not started (adds nothing), one of unknown state (4): 3 to 7.
    const some = account({ quests: { 'Test Quest One': 'FINISHED', 'Test Quest Two': 'NOT_STARTED' } });
    expect(questPointBounds(some, ctx)).toEqual({ lower: 3, upper: 7 });
    expect(statusOf(qp(3), some, ctx)).toBe('met');
    expect(statusOf(qp(5), some, ctx)).toBe('unknown');
    expect(statusOf(qp(7), some, ctx)).toBe('unknown');
    expect(statusOf(qp(8), some, ctx)).toBe('unmet');
    // A quest in progress adds nothing to either bound.
    const going = account({ quests: { 'Test Quest One': 'FINISHED', 'Test Quest Two': 'IN_PROGRESS', 'Test Quest Three': 'IN_PROGRESS' } });
    expect(questPointBounds(going, ctx)).toEqual({ lower: 3, upper: 3 });
    expect(statusOf(qp(4), going, ctx)).toBe('unmet');

    // A finished quest the table does not hold: the upper bound is open, the lower one stands.
    const unlisted = account({ quests: { 'Test Quest One': 'FINISHED', 'Test Quest Two': 'NOT_STARTED', 'Test Quest Four': 'FINISHED' } });
    expect(questPointBounds(unlisted, ctx)).toEqual({ lower: 3, upper: Infinity });
    expect(statusOf(qp(8), unlisted, ctx)).toBe('unknown');
    expect(statusOf(qp(3), unlisted, ctx)).toBe('met');
    // One the table does not hold and that is known not finished opens nothing.
    const notStarted = account({ quests: { 'Test Quest One': 'FINISHED', 'Test Quest Two': 'NOT_STARTED', 'Test Quest Three': 'NOT_STARTED', 'Test Quest Four': 'NOT_STARTED' } });
    expect(questPointBounds(notStarted, ctx)).toEqual({ lower: 3, upper: 3 });

    // Without a quests section and without a state set by hand nothing bounds it from above.
    expect(questPointBounds(account(), ctx)).toEqual({ lower: 0, upper: Infinity });
    expect(statusOf(qp(8), account(), ctx)).toBe('unknown');
    expect(statusOf(qp(0), account(), ctx)).toBe('met');
    // States set by hand count where the sync names the quest not; the sync's own outrank them.
    const byHand = account({}, { quests: { 'Test Quest Three': 'FINISHED', 'Test Quest One': 'NOT_STARTED', 'Test Quest Two': 'NOT_STARTED' } });
    expect(questPointBounds(byHand, ctx)).toEqual({ lower: 4, upper: 4 });
    const both = account({ quests: { 'Test Quest One': 'NOT_STARTED' } }, { quests: { 'Test Quest One': 'FINISHED' } });
    // 0 finished; Two and Three not known: 0 to 2 + 4 = 6.
    expect(questPointBounds(both, ctx)).toEqual({ lower: 0, upper: 6 });

    // The section questPoints (the exporter's own count) is the account's, whatever the sum says.
    const counted = account({ quests: { 'Test Quest One': 'FINISHED', 'Test Quest Four': 'FINISHED' }, questPoints: { points: 2 } });
    expect(statusOf(qp(2), counted, ctx)).toBe('met');
    expect(statusOf(qp(3), counted, ctx)).toBe('unmet');
    expect(statusOf(qp(3), counted)).toBe('unmet');
    // The count goes with the answer, where the account gives one number.
    expect(evaluateReq(qp(3), { account: counted, ...ctx }).have).toBe(2);
    expect(evaluateReq(qp(1000), { account: some, ...ctx }).have).toBeNull();
    // Without the table, and for a number that is none, not known.
    expect(statusOf(qp(3), some)).toBe('unknown');
    expect(questPointBounds(some, {})).toBeNull();
    expect(statusOf(qp(null), some, ctx)).toBe('unknown');
    expect(describeReq(qp(null))).toBe('quest points');
  });

  // The review of the built work, finding 5: the Quest point cape's "completed all quests".
  it('evaluate: every quest is every point of the table of quest points: met when all are earned, unmet where one is known not finished, not known without the table', () => {
    const ctx = { questPoints: TABLE };
    const req = { t: 'allQuests' };
    // The table holds 3 + 2 + 4 = 9.
    const all = account({ quests: { 'Test Quest One': 'FINISHED', 'Test Quest Two': 'FINISHED', 'Test Quest Three': 'FINISHED' } });
    expect(evaluate(req, all, ctx)).toEqual({ status: 'met', missing: [], have: null, xpGap: null });
    const one = account({ quests: { 'Test Quest One': 'FINISHED', 'Test Quest Two': 'NOT_STARTED' } });
    expect(evaluate(req, one, ctx)).toEqual({ status: 'unmet', missing: [req], have: null, xpGap: null });
    // Test Quest Two and Three of no state: 3 to 9 of 9, not known.
    expect(statusOf(req, account({ quests: { 'Test Quest One': 'FINISHED' } }), ctx)).toBe('unknown');
    expect(statusOf(req, all)).toBe('unknown');
    // The exporter's own count decides where it is there.
    expect(statusOf(req, account({ questPoints: { points: 9 } }), ctx)).toBe('met');
    expect(describeReq(req)).toBe('all quests (excluding miniquests)');
  });

  it('evaluate: qp for an exporter account with miniquests', () => {
    // The fixture enum's names, every state known. Finished: Goblin Diplomacy 5, Romeo & Juliet 5,
    // Merlin's Crystal 6, The Grand Tree 5, Underground Pass 5, Ernest the Chicken 4, Druidic
    // Ritual 4, Witch's House 4, Sheep Herder 4, Watchtower 4 and Legends' Quest 4 (the fixture
    // list's points): 5 + 5 + 6 + 5 + 5 + 4 × 6 = 50. Every miniquest finished, at 0 points.
    const finished = ['Goblin Diplomacy', 'Romeo & Juliet', "Merlin's Crystal", 'The Grand Tree', 'Underground Pass', 'Ernest the Chicken', 'Druidic Ritual', "Witch's House", 'Sheep Herder', 'Watchtower', "Legends' Quest"];
    const minis = [...readQuestList(questListHtml(), { names }).rows.values()].filter((row) => row.mini).map((row) => enumName(row.page));
    expect(minis).toHaveLength(19);
    expect(minis.every((name) => typeof name === 'string')).toBe(true);
    const states = Object.fromEntries([...finished.map(enumName), ...minis].map((name) => [name, 'FINISHED']));
    expect(Object.keys(states)).toHaveLength(30);
    const exporter = account({ quests: exporterQuests(states) });

    expect(questPointBounds(exporter, progress())).toEqual({ lower: 50, upper: 50 });
    expect(statusOf(qp(200), exporter, progress())).toBe('unmet');
    expect(statusOf(qp(40), exporter, progress())).toBe('met');
    // A quest the table has no points for, of a state that is none of the three: 200 is not known.
    const odd = account({ quests: { ...exporterQuests(states), 'Test Quest Unlisted': 'STARTED' } });
    expect(questPointBounds(odd, progress()).upper).toBe(Infinity);
    expect(statusOf(qp(200), odd, progress())).toBe('unknown');
    expect(statusOf(qp(40), odd, progress())).toBe('met');
  });

  it('evaluate: qp counts Recipe for Disaster once', () => {
    // Its ten parts finished (1 point each) and the quest itself, which the exporter names too:
    // 10, never 20, and the quest itself opens no bound.
    const done = Object.fromEntries([...PARTS['recipe for disaster'], 'Recipe for Disaster'].map((name) => [name, 'FINISHED']));
    const exporter = account({ quests: exporterQuests(done) });
    expect(questPointBounds(exporter, progress())).toEqual({ lower: 10, upper: 10 });
    expect(statusOf(qp(10), exporter, progress())).toBe('met');
    expect(statusOf(qp(11), exporter, progress())).toBe('unmet');
  });

  it('evaluate: Recipe for Disaster is FINISHED when its ten parts are, IN_PROGRESS when one is started or some are finished, NOT_STARTED when all are, not known when one has no state', () => {
    const parts = PARTS['recipe for disaster'];
    const all = (state) => Object.fromEntries(parts.map((name) => [name, state]));
    const stateOf = (quests, manual = {}) => findQuestState(account(quests === null ? {} : { quests }, { quests: manual }), 'Recipe for Disaster', PARTS);

    expect(parts).toHaveLength(10);
    expect(parts.every((name) => ENUM.includes(name))).toBe(true);
    expect(stateOf(all('FINISHED'))).toBe('FINISHED');
    expect(stateOf(all('NOT_STARTED'))).toBe('NOT_STARTED');
    expect(stateOf({ ...all('NOT_STARTED'), [parts[3]]: 'IN_PROGRESS' })).toBe('IN_PROGRESS');
    expect(stateOf({ ...all('NOT_STARTED'), [parts[0]]: 'FINISHED', [parts[1]]: 'FINISHED' })).toBe('IN_PROGRESS');
    const nine = Object.fromEntries(parts.slice(0, 9).map((name) => [name, 'FINISHED']));
    expect(stateOf(nine)).toBeNull();
    // Each part synced, else by hand.
    expect(stateOf(nine, { [parts[9]]: 'FINISHED' })).toBe('FINISHED');
    expect(stateOf(null, all('NOT_STARTED'))).toBe('NOT_STARTED');
    // A state the sync gives the quest itself comes first.
    expect(stateOf({ ...nine, 'Recipe for Disaster': 'FINISHED' })).toBe('FINISHED');
    // A single part is no other name of the quest: with its parts, the one part named "Recipe for
    // Disaster - …" does not answer for the whole.
    expect(stateOf({ [parts[9]]: 'FINISHED' })).toBeNull();

    // As a requirement: Barrows gloves need the whole quest.
    const req = { t: 'quest', quest: 'Recipe for Disaster', state: 'completed' };
    expect(statusOf(req, account({ quests: all('FINISHED') }), progress())).toBe('met');
    expect(statusOf(req, account({ quests: { ...all('FINISHED'), [parts[2]]: 'IN_PROGRESS' } }), progress())).toBe('unmet');
    expect(statusOf(req, account({ quests: nine }), progress())).toBe('unknown');
    expect(statusOf({ ...req, state: 'started' }, account({ quests: { ...all('NOT_STARTED'), [parts[0]]: 'FINISHED' } }), progress())).toBe('met');
  });

  it('evaluate: … without questParts findQuestState answers as today', () => {
    const parts = PARTS['recipe for disaster'];
    // Ten names that begin with it: no state, as before D28.
    const subject = account({ quests: Object.fromEntries(parts.map((name) => [name, 'FINISHED'])) });
    expect(findQuestState(subject, 'Recipe for Disaster')).toBeNull();
    expect(findQuestState(subject, 'Recipe for Disaster', null)).toBeNull();
    expect(findQuestState(subject, 'Recipe for Disaster', {})).toBeNull();
    // A single name that begins with it still answers, as the short form of a longer name.
    expect(findQuestState(account({ quests: { [parts[9]]: 'IN_PROGRESS' } }), 'Recipe for Disaster')).toBe('IN_PROGRESS');
    expect(statusOf({ t: 'quest', quest: 'Recipe for Disaster' }, subject)).toBe('unknown');
    // A quest without parts is unchanged by the table.
    const other = account({ quests: { 'Desert Treasure II - The Fallen Empire': 'FINISHED' } });
    expect(findQuestState(other, 'Desert Treasure II', PARTS)).toBe('FINISHED');
  });

  // The tiers of the fixture page as the catalogue reads them: 1 to 6 points a task, the
  // thresholds of the column "Points required for rewards".
  const CA_TABLE = { tiers: [
    { name: 'Easy', points: 1, threshold: 41 }, { name: 'Medium', points: 2, threshold: 169 }, { name: 'Hard', points: 3, threshold: 436 },
    { name: 'Elite', points: 4, threshold: 1100 }, { name: 'Master', points: 5, threshold: 1965 }, { name: 'Grandmaster', points: 6, threshold: 2697 },
  ] };
  const caSection = (counts) => ({ tiers: ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'].map((name, i) => ({ name, completed: counts[i] ?? 0, total: 200 })) });

  it('evaluate: ca met at the threshold, unmet below it, not known without the section, without the tiers or with a threshold of null', () => {
    const hard = { t: 'ca', tier: 'Hard' };
    const ctx = { caTiers: CA_TABLE };
    // 41 × 1 + 64 × 2 + 89 × 3 = 41 + 128 + 267 = 436: the Hard threshold exactly.
    const at = account({ ca: caSection([41, 64, 89]) });
    expect(statusOf(hard, at, ctx)).toBe('met');
    // One Hard task fewer: 433.
    const below = account({ ca: caSection([41, 64, 88]) });
    expect(statusOf(hard, below, ctx)).toBe('unmet');
    expect(statusOf({ t: 'ca', tier: 'medium' }, below, ctx)).toBe('met');
    expect(statusOf(hard, account(), ctx)).toBe('unknown');
    expect(statusOf(hard, at)).toBe('unknown');
    const noThreshold = { tiers: CA_TABLE.tiers.map((tier) => (tier.name === 'Hard' ? { ...tier, threshold: null } : tier)) };
    expect(statusOf(hard, at, { caTiers: noThreshold })).toBe('unknown');
    // A tier of the section without a count: the points are not known.
    expect(statusOf(hard, account({ ca: { tiers: [{ name: 'Easy', completed: 41, total: 41 }] } }), ctx)).toBe('unknown');
    expect(statusOf({ t: 'ca', tier: 'Legendary' }, at, ctx)).toBe('unknown');
  });

  it('evaluate: a diary leaf without the section is met by its mark and not known without; a synced tier outranks the mark', () => {
    const hard = { t: 'diary', area: 'Kourend & Kebos', tier: 'hard' };
    const mark = 'progress:diary:kourend-and-kebos:hard';
    expect(diaryMarkId('Kourend & Kebos', 'hard')).toBe(mark);
    // However the area is written, the mark is the same.
    expect(diaryMarkId('Kourend and Kebos Diary', 'Hard')).toBe(mark);

    expect(statusOf(hard, account())).toBe('unknown');
    expect(statusOf(hard, account({}, { unlocks: { [mark]: true } }))).toBe('met');
    expect(statusOf({ ...hard, area: 'Kourend and Kebos' }, account({}, { unlocks: { [mark]: true } }))).toBe('met');
    // The mark of another tier answers nothing; a mark never answers unmet.
    expect(statusOf({ ...hard, tier: 'elite' }, account({}, { unlocks: { [mark]: true } }))).toBe('unknown');
    // With the section the synced tier answers, mark or not.
    const synced = account({ diaries: { 'Kourend & Kebos': { easy: true, medium: true, hard: false, elite: false } } }, { unlocks: { [mark]: true } });
    expect(statusOf(hard, synced)).toBe('unmet');
    expect(statusOf({ ...hard, area: 'Varrock' }, synced)).toBe('unknown');
  });

  it('evaluate: a ca leaf without the section is met by the mark of its tier or a higher one; a synced section outranks it', () => {
    const elite = { t: 'ca', tier: 'Elite' };
    expect(caMarkId('Elite')).toBe('progress:ca:elite');
    expect(statusOf(elite, account())).toBe('unknown');
    expect(statusOf(elite, account({}, { unlocks: { 'progress:ca:elite': true } }))).toBe('met');
    expect(statusOf(elite, account({}, { unlocks: { 'progress:ca:master': true } }))).toBe('met');
    expect(statusOf(elite, account({}, { unlocks: { 'progress:ca:hard': true } }))).toBe('unknown');
    // With the section its points answer: 41 + 128 = 169 points, short of Elite's 1,100.
    const synced = account({ ca: caSection([41, 64]) }, { unlocks: { 'progress:ca:grandmaster': true } });
    expect(statusOf(elite, synced, { caTiers: CA_TABLE })).toBe('unmet');
  });

  it('evaluate: slayerUnlock true, false and a key the map lacks', () => {
    const helmet = { t: 'slayerUnlock', key: 'slayerHelmet', text: 'Malevolent masquerade' };
    const slayer = (unlocks) => account({ slayer: { task: null, points: 0, unlocks } });
    expect(statusOf(helmet, slayer({ slayerHelmet: true }))).toBe('met');
    expect(statusOf(helmet, slayer({ slayerHelmet: false }))).toBe('unmet');
    expect(statusOf(helmet, slayer({ superiorMonsters: true }))).toBe('unknown');
    expect(statusOf(helmet, account({ slayer: { task: null } }))).toBe('unknown');
    expect(statusOf(helmet, account())).toBe('unknown');
    expect(statusOf({ t: 'slayerUnlock', key: 'constructor' }, slayer({}))).toBe('unknown');
    expect(describeReq(helmet)).toBe('Malevolent masquerade');
    expect(describeReq({ t: 'slayerUnlock', key: 'slayerHelmet' })).toBe('slayerHelmet');
  });

  it('markOf names the mark that answers a leaf where the sync cannot, and none where it does', () => {
    const marks = { 'progress:manual:access-to-the-test-lair': true, 'progress:diary:western-provinces:easy': true, 'progress:ca:hard': true, 'progress:milestone:test-cape': true };
    const subject = account({ quests: { 'Test Quest One': 'IN_PROGRESS', 'Test Quest Two': 'FINISHED' } }, { unlocks: marks });
    const ctx = contextOf(subject);

    expect(markOf({ t: 'manual', text: 'Access to the Test Lair' }, ctx)).toEqual({ id: 'progress:manual:access-to-the-test-lair', have: true });
    expect(markOf({ t: 'manual', text: 'Something else' }, ctx)).toEqual({ id: 'progress:manual:something-else', have: false });
    expect(markOf({ t: 'unlock', id: 'progress:milestone:test-cape' }, ctx)).toEqual({ id: 'progress:milestone:test-cape', have: true });
    // Getting there's marks are its own.
    expect(markOf({ t: 'unlock', id: 'travel:mountain-guide' }, ctx)).toBeNull();
    expect(markOf({ t: 'diary', area: 'Western Provinces', tier: 'easy' }, ctx)).toEqual({ id: 'progress:diary:western-provinces:easy', have: true });
    // The tier of a higher mark is the one named.
    expect(markOf({ t: 'ca', tier: 'Medium' }, ctx)).toEqual({ id: 'progress:ca:hard', have: true });
    expect(markOf({ t: 'ca', tier: 'Elite' }, ctx)).toEqual({ id: 'progress:ca:elite', have: false });
    // A partial quest: Getting there's mark while the quest is in progress or not known.
    expect(markOf({ t: 'quest', quest: 'Test Quest One', state: 'partial' }, ctx)).toEqual({ id: 'travel:partial:test-quest-one', have: false });
    expect(markOf({ t: 'quest', quest: 'Test Quest Two', state: 'partial' }, ctx)).toBeNull();
    expect(markOf({ t: 'quest', quest: 'Test Quest One' }, ctx)).toBeNull();
    // Where the section is there, the sync answers: no mark.
    const synced = contextOf(account({ diaries: {}, ca: caSection([]) }, { unlocks: marks }));
    expect(markOf({ t: 'diary', area: 'Western Provinces', tier: 'easy' }, synced)).toBeNull();
    expect(markOf({ t: 'ca', tier: 'Medium' }, synced)).toBeNull();
    for (const req of [{ t: 'skill', skill: 'attack', level: 50 }, { t: 'qp', points: 3 }, { t: 'item', anyOf: [HAMMER] }, null]) {
      expect(markOf(req, ctx), JSON.stringify(req)).toBeNull();
    }
  });
});
