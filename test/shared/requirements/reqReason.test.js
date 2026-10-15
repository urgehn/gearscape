// One requirement as its status and its sentence (Getting there, D20): the mapping the boss list
// made in readiness.js (hardOf), moved so that Getting there says a requirement in the same
// words. Accounts are invented, with the fixture banks.
import { describe, expect, it } from 'vitest';
import { buildReadiness } from '../../../src/shared/bosses/readiness.js';
import { reqDetails, reqReason } from '../../../src/shared/requirements/reqReason.js';
import { reqContext } from '../../../src/shared/setup/context.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { xpForLevel } from '../../../src/shared/skills.js';
import { accountWith, bank, contextFor, entry, readinessCall } from '../setup/data.js';

const HAMMER = 2347;
const ROPE = 954;
const WHIP = 4151;

const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: xpForLevel(level), rank: null }]));
const skill = (name, level) => ({ t: 'skill', skill: name, level });
const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const item = (id, name) => ({ t: 'item', anyOf: [id], names: [name] });

// The context the boss list evaluates by, for Vorkath's page and an account.
const ctxOf = (account) => reqContext(contextFor(account), readinessCall(entry('vorkath'), account));
const said = (req, account) => reqReason(req, ctxOf(account));

// Everything is known: skills, quests, a bank of one whip, an empty inventory and nothing worn.
const KNOWN = accountWith({
  skills: levels({ slayer: 50, agility: 50, magic: 90 }),
  quests: { 'Dragon Slayer II': 'FINISHED', 'Fairytale II - Cure a Queen': 'IN_PROGRESS', 'Song of the Elves': 'NOT_STARTED' },
  diaries: { Wilderness: { easy: true, medium: true, hard: false, elite: false } },
  bank: [{ id: WHIP, qty: 1 }],
  inventory: [],
  equipment: [],
});
// The bank alone: what is not found there may be in the inventory the app cannot see.
const BANK_ONLY = accountWith({ skills: levels({ slayer: 50 }), bank: [{ id: WHIP, qty: 1 }] });

describe('reqReason', () => {
  it('gives what hardOf gave', () => {
    const cases = [
      // A level: met, short with the level the account has, and not known.
      [skill('magic', 90), KNOWN, 'met', reason('REQ_MET', { text: 'Magic 90' })],
      [skill('slayer', 99), KNOWN, 'unmet', reason('REQ_MISSING', { text: 'Slayer 99', have: 50 })],
      [skill('slayer', 99), accountWith({ bank: bank('mid') }), 'unknown', reason('REQ_UNKNOWN', { text: 'Slayer 99' })],
      // A quest and a diary: "Missing" without a level.
      [quest('Dragon Slayer II'), KNOWN, 'met', reason('REQ_MET', { text: 'Dragon Slayer II' })],
      [quest('Song of the Elves'), KNOWN, 'unmet', reason('REQ_MISSING', { text: 'Song of the Elves' })],
      [quest('Sins of the Father'), KNOWN, 'unknown', reason('REQ_UNKNOWN', { text: 'Sins of the Father' })],
      [{ t: 'diary', area: 'Wilderness', tier: 'hard' }, KNOWN, 'unmet', reason('REQ_MISSING', { text: 'Hard Wilderness Diary' })],
      // An item, coins, and items only: not found, and only when everything is known.
      [item(WHIP, 'Abyssal whip'), BANK_ONLY, 'met', reason('REQ_MET', { text: 'Abyssal whip' })],
      [item(HAMMER, 'Hammer'), KNOWN, 'unmet', reason('REQ_NOT_FOUND', { text: 'Hammer' })],
      [item(HAMMER, 'Hammer'), BANK_ONLY, 'unknown', reason('REQ_UNKNOWN', { text: 'Hammer' })],
      [{ t: 'gp', amount: 100000000 }, KNOWN, 'unmet', reason('REQ_NOT_FOUND', { text: '100M gp' })],
      [{ t: 'all', of: [item(HAMMER, 'Hammer'), item(ROPE, 'Rope')] }, KNOWN, 'unmet', reason('REQ_NOT_FOUND', { text: 'Hammer and Rope' })],
      // A choice of an item and something else is "Missing": a level is no item.
      [{ t: 'any', of: [item(HAMMER, 'Hammer'), skill('agility', 99)] }, KNOWN, 'unmet', reason('REQ_MISSING', { text: 'Hammer or Agility 99' })],
      // The forms of Getting there are said by the same mapping.
      [quest('Fairytale II - Cure a Queen', 'partial'), KNOWN, 'unknown', reason('REQ_UNKNOWN', { text: 'Fairytale II - Cure a Queen (partial completion)' })],
      [{ t: 'unlock', id: 'travel:mountain-guide', text: 'the Mountain Guide' }, KNOWN, 'unknown', reason('REQ_UNKNOWN', { text: 'the Mountain Guide' })],
    ];

    for (const [req, account, status, expected] of cases) {
      const answer = said(req, account);
      expect(answer.status, JSON.stringify(req)).toBe(status);
      expect(answer.reason, JSON.stringify(req)).toEqual(expected);
    }

    // The boss list says each of them in the same words: its rows are made with reqReason.
    const boss = entry('vorkath');
    for (const account of [KNOWN, BANK_ONLY]) {
      const hard = cases.filter(([, of]) => of === account).map(([req]) => req);
      const row = buildReadiness({ ...boss, hard }, contextFor(account), readinessCall(boss, account), null);
      expect(row.hard).toEqual(hard.map((req) => {
        const { status, reason: sentence } = said(req, account);
        return { req, status, reason: sentence };
      }));
    }
  });

  it('gives the level the account has and what is missing, as the evaluator does', () => {
    expect(said(skill('slayer', 99), KNOWN)).toEqual({
      status: 'unmet',
      have: 50,
      missing: [skill('slayer', 99)],
      reason: reason('REQ_MISSING', { text: 'Slayer 99', have: 50 }),
    });
    expect(said(skill('magic', 90), KNOWN)).toEqual({ status: 'met', have: 90, missing: [], reason: reason('REQ_MET', { text: 'Magic 90' }) });
    const both = { t: 'all', of: [quest('Song of the Elves'), item(HAMMER, 'Hammer')] };
    expect(said(both, BANK_ONLY)).toMatchObject({ status: 'unknown', have: null, missing: both.of });
    expect(reasonSentence(said(item(HAMMER, 'Hammer'), KNOWN).reason)).toBe('Hammer: not found in your synced bank.');
  });

  it('reqReason: a marked leaf says REQ_MARKED', () => {
    // The marks of progress (the stage 3b part 1 plan, D8): a manual line, a milestone, a diary tier
    // and a Combat Achievement tier, the last two where the sync has no such section.
    const unlocks = {
      'progress:manual:reach-30-chompy-or-jubbly-bird-kills': true,
      'progress:milestone:test-training-grounds': true,
      'progress:diary:kourend-and-kebos:easy': true,
      'progress:ca:hard': true,
      'travel:mountain-guide': true,
      'travel:partial:fairytale-ii-cure-a-queen': true,
    };
    const marked = accountWith({ skills: levels({ slayer: 50 }), manual: { unlocks } });
    const cases = [
      [{ t: 'manual', text: 'Reach 30 chompy or jubbly bird kills' }, 'Reach 30 chompy or jubbly bird kills'],
      [{ t: 'unlock', id: 'progress:milestone:test-training-grounds', text: 'The Test Training Grounds completed' }, 'The Test Training Grounds completed'],
      [{ t: 'diary', area: 'Kourend & Kebos', tier: 'easy' }, 'Easy Kourend & Kebos Diary'],
      // A higher tier's mark answers a lower one.
      [{ t: 'ca', tier: 'Medium' }, 'Medium Combat Achievements'],
    ];
    for (const [req, text] of cases) {
      expect(said(req, marked), JSON.stringify(req)).toMatchObject({ status: 'met', reason: reason('REQ_MARKED', { text }) });
    }
    expect(reasonSentence(said(cases[0][0], marked).reason)).toBe('Reach 30 chompy or jubbly bird kills: you marked this as done.');
    // The marks of Getting there keep their lines: REQ_MET, as before.
    expect(said({ t: 'unlock', id: 'travel:mountain-guide', text: 'the Mountain Guide' }, marked).reason).toEqual(reason('REQ_MET', { text: 'the Mountain Guide' }));
    expect(said(quest('Fairytale II - Cure a Queen', 'partial'), marked).reason).toEqual(reason('REQ_MET', { text: 'Fairytale II - Cure a Queen (partial completion)' }));
    // A tier the sync answers is said as the sync says it, a mark or not.
    const synced = accountWith({ diaries: { 'Kourend & Kebos': { easy: true, medium: false, hard: false, elite: false } }, manual: { unlocks } });
    expect(said({ t: 'diary', area: 'Kourend & Kebos', tier: 'easy' }, synced).reason).toEqual(reason('REQ_MET', { text: 'Easy Kourend & Kebos Diary' }));
    // Without the mark: not known, never missing.
    expect(said({ t: 'manual', text: 'Something only the user knows' }, marked).reason).toEqual(reason('REQ_UNKNOWN', { text: 'Something only the user knows' }));
  });

  it('reqDetails: the wiki says a level may or may not be boosted, and that a leaf is needed to start the quest', () => {
    expect(reqDetails({ t: 'skill', skill: 'ranged', level: 30, boostable: false })).toEqual([reason('REQ_BOOSTABLE', { skill: 'Ranged', boostable: false })]);
    expect(reqDetails({ t: 'skill', skill: 'crafting', level: 55, boostable: true }, { toStart: true })).toEqual([
      reason('REQ_BOOSTABLE', { skill: 'Crafting', boostable: true }), reason('REQ_TO_START'),
    ]);
    // A level without the wiki's mark says nothing of boosts.
    expect(reqDetails(skill('slayer', 50))).toEqual([]);
    expect(reqDetails(quest('Dragon Slayer II'), { toStart: true })).toEqual([reason('REQ_TO_START')]);
    expect(reasonSentence(reqDetails({ t: 'skill', skill: 'ranged', level: 30, boostable: false })[0])).toBe('The wiki says Ranged cannot be boosted for this.');
  });
});
