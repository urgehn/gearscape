import { describe, expect, it } from 'vitest';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { describeReq, evaluateReq, findDiary, findQuestState, partialMarkId, sameQuest } from '../../../src/shared/requirements/evaluate.js';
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

  it('manual is unknown until the user ticked it', () => {
    const req = { t: 'manual', text: 'Another player, or Pet rock and Rune thrownaxe, or 85 Agility' };
    const key = `manual:${req.text}`;

    expect(evaluate(req, account())).toEqual({ status: 'unknown', missing: [req], have: null, xpGap: null });
    expect(statusOf(req, account({}, { unlocks: { [key]: true } }))).toBe('met');
    expect(statusOf(req, account({}, { unlocks: { [key]: false } }))).toBe('unmet');
    // The text alone is not the key: an unlock of the same name is something else.
    expect(statusOf(req, account({}, { unlocks: { [req.text]: true } }))).toBe('unknown');
  });

  it('ca and qp are unknown', () => {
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
