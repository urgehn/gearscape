// The order of the goals (the stage 3b part 1 plan, D12, D15; 5.6), on the goals of the synthetic
// banks over the fixtures (goalData.js) and on models made for the test. Every score pinned here
// is worked out from the constants of 5.6, with the working beside it.
import { describe, expect, it } from 'vitest';
import { checkProgress } from '../../../src/shared/progress/check.js';
import { ALMOST_READINESS, CLOSEST, TOP, TOP_PER_TYPE, TOP_SEATS, closest, rankGoals } from '../../../src/shared/progress/rank.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { goalAccount, goalsFor, progressCatalogue } from './goalData.js';

const listed = (ranked) => Object.values(ranked.groups).flat();
const find = (ranked, id) => {
  const found = listed(ranked).find((goal) => goal.id === id);
  if (!found) throw new Error(`no listed goal ${id}`);
  return found;
};
const groupOf = (ranked, id) => find(ranked, id).group;

// A goal made for the test, as buildGoals() writes one (5.6): only what rankGoals() reads.
function goal(id, type, { done = false, status = 'met', soft = null, caution = false, leaves = [], line = reason('GOAL_MET'), basis = {} } = {}) {
  return {
    id, type, title: id, wikiPage: null, done, status, soft, caution, leaves,
    group: null, why: null, readiness: null, effort: null, score: null,
    state: done === null ? reason('GOAL_STATE_UNKNOWN', { kind: 'quest' }) : null,
    control: null, line, leads: null, rewards: null, extra: [],
    basis: { order: 0, length: null, tasks: null, weight: null, gpPerHour: null, tier: null, lowestReady: false, need: null, xpGap: null, direct: [], twoSteps: [], completes: [], quests: [], ...basis },
  };
}
const unknownManual = { key: 'manual', req: { t: 'manual', text: 'Reach 30 test kills' }, status: 'unknown', soft: false, notes: [], mark: { id: 'progress:manual:reach-30-test-kills', have: false }, gap: null, goal: null };
const caLeaf = (gap) => ({ key: 'ca', req: { t: 'ca', tier: 'Hard' }, status: 'unmet', soft: false, notes: [], mark: null, gap, goal: null });
const dependents = (n) => Array.from({ length: n }, (_, i) => `quest:test-dependent-${i}`);

// Eleven goals of Do now: four short quests named by 3, 2, 1 and no steps (scores (3 + 3) ÷ 1.5 =
// 4, 5 ÷ 1.5 ≈ 3.33, 4 ÷ 1.5 ≈ 2.67, 3 ÷ 1.5 = 2), three bosses to learn on the lowest ladder tier
// with a boss the account is ready for ((3 + 1) ÷ (1 + 1) = 2), a boss to farm with a guide of
// 4,000,000 gp an hour ((1 + 2) ÷ (1 + 0.5) = 2) and three milestones of weight 5 ((2 × 5 ÷ 3) ÷
// (1 + 1) ≈ 1.67). Ties by type (quest, unlock, bossLearn, bossFarm) and then by title.
function nowModel() {
  const quest = (n, leads) => goal(`quest:test-quest-${n}`, 'quest', { basis: { length: 'Short', direct: dependents(leads) } });
  return [
    quest(1, 3), quest(2, 2), quest(3, 1), quest(4, 0),
    ...[1, 2, 3].map((n) => goal(`learn:test-boss-${n}`, 'bossLearn', { basis: { lowestReady: true } })),
    goal('farm:test-farm', 'bossFarm', { basis: { gpPerHour: 4000000 } }),
    ...[1, 2, 3].map((n) => goal(`unlock:test-milestone-${n}`, 'unlock', { basis: { weight: 5 } })),
  ];
}

describe('rank: on the fixtures', () => {
  const full = goalsFor(goalAccount('mid', 'full'));
  const ranked = rankGoals(full);

  it('rank: a goal with an unmet or unknown leaf is never in now; a caution boss stands in almost; a quest whose ability line is not known stands in almost', () => {
    expect(ranked.groups.now.length).toBeGreaterThan(0);
    for (const step of ranked.groups.now) {
      expect(step.leaves.every((leaf) => leaf.status === 'met'), step.id).toBe(true);
      expect(step.done, step.id).toBe(false);
    }
    for (const step of listed(ranked).filter((candidate) => candidate.leaves.some((leaf) => !leaf.soft && leaf.status !== 'met'))) {
      expect(step.group, step.id).not.toBe('now');
    }
    // A boss whose row of the boss list is caution, every hard requirement met.
    const cautions = listed(ranked).filter((step) => step.caution && step.status === 'met');
    expect(cautions.length).toBeGreaterThan(0);
    for (const step of cautions) expect(step.group, step.id).toBe('almost');
    // Big Chompy Bird Hunting left open: every requirement met, its line "The ability to defend
    // against level 64 wolves …" advice that is not known.
    const open = rankGoals(goalsFor(goalAccount('mid', 'full', { openQuests: ['Big Chompy Bird Hunting'] })));
    expect(find(open, 'quest:big-chompy-bird-hunting')).toMatchObject({ status: 'met', soft: 'unknown', group: 'almost' });
    expect(checkProgress(ranked)).toEqual([]);
  });

  it('rank: a goal whose done is null stands in unknown, never in now, and is not among the first ten', () => {
    // Cook's Assistant has no requirements: met. Without the exporter its state is not known.
    const noExporter = rankGoals(goalsFor(goalAccount('mid', 'noExporter')));
    const cook = find(noExporter, "quest:cook-s-assistant");
    expect(cook).toMatchObject({ status: 'met', done: null, group: 'unknown', why: null, state: reason('GOAL_STATE_UNKNOWN', { kind: 'quest' }) });
    expect(noExporter.top).not.toContain(cook.id);
    expect(noExporter.groups.unknown.every((step) => step.done === null)).toBe(true);
    expect(listed(noExporter).filter((step) => step.done === null).every((step) => step.group === 'unknown')).toBe(true);
    // Piety: Prayer 70, Defence 70 and King's Ransom met for the mid bank in the form full, the
    // Knight Waves Training Grounds only the user can confirm; Mythical cape: every requirement met,
    // its item not found where the inventory is not known.
    for (const id of ['unlock:piety', 'unlock:mythical-cape']) {
      expect(groupOf(ranked, id), id).toBe('unknown');
      expect(ranked.top, id).not.toContain(id);
    }
    expect(find(ranked, 'unlock:mythical-cape').status).toBe('met');
    // The group unknown is ordered by score too.
    const scores = ranked.groups.unknown.map((step) => step.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(checkProgress(noExporter)).toEqual([]);
  });

  it('rank: a met short quest three steps need outranks a boss to farm', () => {
    // Big Chompy Bird Hunting and Zogre Flesh Eaters left open, and Priest in Peril; kills of four
    // bosses with a guide rate.
    const account = goalAccount('mid', 'full', {
      openQuests: ['Big Chompy Bird Hunting', 'Zogre Flesh Eaters', 'Priest in Peril'],
      activities: { Zulrah: 50, Vorkath: 20, 'Duke Sucellus': 5, 'Barrows Chests': 30 },
    });
    const open = rankGoals(goalsFor(account));
    const farms = listed(open).filter((step) => step.type === 'bossFarm');
    expect(farms.map((step) => step.id).sort()).toEqual(['farm:barrows-chests', 'farm:duke-sucellus', 'farm:vorkath', 'farm:zulrah']);

    // Big Chompy Bird Hunting, Short and met, is needed by Zogre Flesh Eaters and the Western
    // Provinces Easy and Medium tiers, none of which a goal of done false needs in turn:
    // (3 + 3) × 1 ÷ (1 + 0.5) = 4.
    const chompy = find(open, 'quest:big-chompy-bird-hunting');
    expect(chompy.basis.direct).toHaveLength(3);
    expect(chompy.basis.twoSteps).toEqual([]);
    expect(chompy.score).toBeCloseTo(4, 10);
    // The farms: Vorkath (1 + 2) ÷ 1.5 = 2 at 4.18M gp an hour; Zulrah, which the Western Provinces
    // Hard and Elite tiers need ("Defeat Zulrah"), (1 + 2 + 3,230,916 ÷ 2,000,000) ÷ 1.5 ≈ 3.08;
    // Barrows (1 + 697,455 ÷ 2,000,000) ÷ 1.5 ≈ 0.90; Duke Sucellus, behind Desert Treasure II, less.
    expect(find(open, 'farm:vorkath').score).toBeCloseTo(2, 10);
    // Zulrah's tiers lead on to Elite Void, not had where Hard Western Provinces is not done (finding
    // 10): half a step more.
    expect(find(open, 'farm:zulrah').score).toBeCloseTo((1 + 2 + 0.5 + 3230916.1630281 / 2000000) / 1.5, 10);
    for (const farm of farms) expect(chompy.score, farm.id).toBeGreaterThan(farm.score);
    // Priest in Peril, Short and met, which seven bosses to learn need (Araxxor, the Barrows, …):
    // (3 + 6, the most the steps add) ÷ 1.5 = 6, and it stands in Do now before every farm there.
    const pip = find(open, 'quest:priest-in-peril');
    expect(pip).toMatchObject({ group: 'now', status: 'met' });
    expect(pip.basis.direct.length).toBeGreaterThanOrEqual(6);
    expect(pip.score).toBeCloseTo(6, 10);
    const now = open.groups.now.map((step) => step.id);
    for (const farm of farms.filter((step) => step.group === 'now')) expect(now.indexOf(pip.id), farm.id).toBeLessThan(now.indexOf(farm.id));
    expect(checkProgress(open, { account, caTiers: progressCatalogue().caTiers })).toEqual([]);
  });

  it('rank: the first ten seat a diary tier where it stands in now or almost, and the Combat Achievement goal wherever it stands', () => {
    // The mid bank in the form full: the Kourend & Kebos Easy and Medium tiers stand in Do now and
    // reach the ten by score. The Combat Achievement goal: 259 points, Hard at 436 and Medium at 169,
    // so the tier spans 436 − 169 = 267 points and the account is 177 short (the review of the built
    // work, finding 8): 1 − 177 ÷ 267 ≈ 0.337, below 0.6, so Longer term; its seat takes it from
    // there into the first ten.
    const diaries = ranked.top.filter((id) => id.startsWith('diary:'));
    expect(diaries.length).toBeGreaterThan(0);
    const ca = find(ranked, 'ca:hard');
    expect(ca.group).toBe('later');
    expect(ca.readiness).toBeCloseTo(1 - 177 / 267, 10);
    expect(ca.leaves[0]).toMatchObject({ gap: 177, span: 267 });
    expect(ranked.top).toContain('ca:hard');
    expect(ca.why).toEqual(reason('GOAL_WHY', { form: 'seat', seat: 'ca' }));
  });

  it('rank: Western Provinces Easy with every known leaf met and its chompy line not known stands in almost, readiness 0.9', () => {
    // Its levels (Mining 15, Ranged 30, Cooking 30, Fletching 20, Hunter 9), combat 40 and quests
    // (Big Chompy Bird Hunting, Rune Mysteries) are met by the mid bank; the chompy line is not
    // known: 0.9. 11 tasks: effort 1.1. 5 × 0.9 ÷ (1 + 1.1) ≈ 2.14.
    const easy = find(ranked, 'diary:western-provinces:easy');
    expect(easy).toMatchObject({ group: 'almost', status: 'unknown', done: false });
    expect(easy.readiness).toBeCloseTo(0.9, 10);
    expect(easy.effort).toBeCloseTo(1.1, 10);
    expect(easy.score).toBeCloseTo((5 * 0.9) / 2.1, 10);
    expect(easy.why).toEqual(reason('GOAL_WHY', { form: 'terms', terms: ['close'] }));
  });

  it('rank: GOAL_WHY names the largest terms of the score', () => {
    const account = goalAccount('mid', 'full', { openQuests: ['Priest in Peril'], activities: { Vorkath: 20 } });
    const open = rankGoals(goalsFor(account));
    // A met short quest: met, the steps that need it, quick.
    const pip = find(open, 'quest:priest-in-peril');
    expect(pip.why).toEqual(reason('GOAL_WHY', { form: 'terms', terms: ['met', 'leads', 'quick'], n: pip.basis.direct.length, length: 'short' }));
    // A boss to farm: met, the guide's rate; its effort 0.5 is quick.
    expect(find(open, 'farm:vorkath').why).toEqual(reason('GOAL_WHY', { form: 'terms', terms: ['met', 'rate', 'quick'], gp: 4184510.7242117 }));
    // The Combat Achievement goal holds its seat of the first ten (finding 8).
    expect(find(open, 'ca:hard').why).toEqual(reason('GOAL_WHY', { form: 'seat', seat: 'ca' }));
    // Every listed row has one, but the group unknown.
    for (const step of listed(open)) expect(step.why === null, step.id).toBe(step.group === 'unknown');
  });

  // The review of the built work, finding 6: what keeps a met step out of Do now.
  it('rank: a step every requirement of which is met says what holds it in Almost there, and its row carries the mark of the advice', () => {
    // Big Chompy Bird Hunting left open: met, its ability line not known; the row's mark is that line's.
    const open = rankGoals(goalsFor(goalAccount('mid', 'full', { openQuests: ['Big Chompy Bird Hunting'] })));
    const chompy = find(open, 'quest:big-chompy-bird-hunting');
    expect(chompy.group).toBe('almost');
    expect(chompy.why.params.terms[0]).toBe('advice');
    const line = chompy.leaves.find((leaf) => leaf.soft);
    expect(chompy.advice).toEqual({ id: line.mark.id, have: false });
    // A boss in caution with its hard requirement and its advice met: caution.
    const cautions = listed(ranked).filter((step) => step.caution && step.status === 'met' && step.soft === 'met');
    for (const step of cautions) expect(step.why.params.terms[0], step.id).toBe('caution');
    // A boss whose recommended levels are short: advice, and no mark (no line only the user answers).
    const short = listed(ranked).find((step) => step.type === 'bossLearn' && step.status === 'met' && step.soft === 'unmet');
    expect(short.why.params.terms[0]).toBe('advice');
    expect(short.advice).toBeNull();
    // A step in Do now says met as before (where its why is of terms: a capped one says it is capped),
    // and carries no mark.
    for (const step of open.groups.now) {
      expect(step.advice, step.id).toBeNull();
      if (step.why.params.form === 'terms') expect(step.why.params.terms[0], step.id).toBe('met');
    }
    expect(checkProgress(open)).toEqual([]);
  });

  it('rank: closest gives the diary goals of done false by group, readiness and effort, at most five', () => {
    // Done false: Kourend & Kebos all four, Lumbridge & Draynor Elite, Morytania Hard and Elite,
    // Western Provinces all four. Easy and Medium of Kourend & Kebos are met (now, effort 1.2 and
    // 1.3); Western Provinces Easy and Medium have one chompy line not known (almost, 0.9, effort
    // 1.1 and 1.3); Morytania Hard misses Agility 71 (76,818 xp: 1 − 76,818 ÷ 500,000 ≈ 0.846) and
    // one line only the user can confirm (× 0.9 ≈ 0.76, almost). The rest stand in Longer term.
    const picked = closest(ranked, 'diary');
    expect(picked.map((step) => [step.id, step.group])).toEqual([
      ['diary:kourend-and-kebos:easy', 'now'],
      ['diary:kourend-and-kebos:medium', 'now'],
      ['diary:western-provinces:easy', 'almost'],
      ['diary:western-provinces:medium', 'almost'],
      ['diary:morytania:hard', 'almost'],
    ]);
    expect(picked[4].readiness).toBeCloseTo((1 - 76818 / 500000) * 0.9, 10);
    expect(CLOSEST).toBe(5);
    expect(closest(ranked, 'diary', 2).map((step) => step.id)).toEqual(['diary:kourend-and-kebos:easy', 'diary:kourend-and-kebos:medium']);
    // Without diaries no tier's done state is false: none is closest.
    expect(closest(rankGoals(goalsFor(goalAccount('mid', 'noExporter'))), 'diary')).toEqual([]);
  });
});

describe('rank: on models made for the test', () => {
  it('rank: the first ten hold at most three of one type, the fourth stands eleventh with GOAL_WHY capped', () => {
    const ranked = rankGoals(nowModel());
    expect(ranked.top).toEqual([
      'quest:test-quest-1', 'quest:test-quest-2', 'quest:test-quest-3',
      'learn:test-boss-1', 'learn:test-boss-2', 'learn:test-boss-3', 'farm:test-farm',
      'unlock:test-milestone-1', 'unlock:test-milestone-2', 'unlock:test-milestone-3',
    ]);
    expect(TOP).toBe(10);
    expect(TOP_PER_TYPE).toBe(3);
    // Every goal stands in Do now; the ten first, then the fourth quest (score 2), eleventh.
    const now = ranked.groups.now.map((step) => step.id);
    expect(now).toHaveLength(11);
    expect(now.slice(0, 10)).toEqual(ranked.top);
    expect(now[10]).toBe('quest:test-quest-4');
    expect(find(ranked, 'quest:test-quest-4').why).toEqual(reason('GOAL_WHY', { form: 'capped' }));
    // Without the cap it would stand fourth: (3 + 0) ÷ 1.5 = 2, as high as a boss.
    expect(find(ranked, 'quest:test-quest-4').score).toBeCloseTo(2, 10);
    expect(find(ranked, 'quest:test-quest-1').score).toBeCloseTo(4, 10);
    expect(find(ranked, 'learn:test-boss-1').score).toBeCloseTo(2, 10);
    expect(find(ranked, 'farm:test-farm').score).toBeCloseTo(2, 10);
    expect(find(ranked, 'unlock:test-milestone-1').score).toBeCloseTo(10 / 3 / 2, 10);
    expect(find(ranked, 'quest:test-quest-1').why).toEqual(reason('GOAL_WHY', { form: 'terms', terms: ['met', 'leads', 'quick'], n: 3, length: 'short' }));
    expect(find(ranked, 'learn:test-boss-1').why).toEqual(reason('GOAL_WHY', { form: 'terms', terms: ['met', 'learn'] }));
    expect(find(ranked, 'unlock:test-milestone-1').why).toEqual(reason('GOAL_WHY', { form: 'terms', terms: ['met', 'weight'] }));
    expect(checkProgress(ranked)).toEqual([]);
  });

  it('rank: the first ten seat a diary tier and the Combat Achievement goal, the seated goals with GOAL_WHY seat and the goals they put out with capped', () => {
    // The eleven of Do now fill the ten by score. Almost there: a diary tier of 11 tasks with one
    // line only the user can confirm (5 × 0.9 ÷ 2.1 ≈ 2.14) and the Combat Achievement goal 30
    // points short (readiness 1 − 30 ÷ 300 = 0.9, effort 30 ÷ 40 = 0.75: 4 × 0.9 ÷ 1.75 ≈ 2.06).
    const diary = goal('diary:test-area:easy', 'diary', { status: 'unknown', leaves: [unknownManual], line: reason('GOAL_UNKNOWN', { items: ['Reach 30 test kills'] }), basis: { tasks: 11 } });
    const ca = goal('ca:hard', 'ca', { status: 'unmet', leaves: [caLeaf(30)], line: reason('GOAL_MISSING', { items: ['Hard Combat Achievements (30 more points)'] }), basis: { need: 30 } });
    const ranked = rankGoals([...nowModel(), diary, ca]);

    expect(TOP_SEATS).toEqual(['diary', 'ca']);
    expect(groupOf(ranked, diary.id)).toBe('almost');
    expect(groupOf(ranked, ca.id)).toBe('almost');
    expect(find(ranked, ca.id).readiness).toBeCloseTo(0.9, 10);
    expect(ALMOST_READINESS).toBe(0.6);
    // The diary tier takes the place of the lowest goal of the ten whose type stands there twice or
    // more (the third milestone), the Combat Achievement goal that of the next one (the second).
    expect(ranked.top).toEqual([
      'quest:test-quest-1', 'quest:test-quest-2', 'quest:test-quest-3',
      'learn:test-boss-1', 'learn:test-boss-2', 'learn:test-boss-3', 'farm:test-farm',
      'unlock:test-milestone-1', diary.id, ca.id,
    ]);
    expect(find(ranked, diary.id).why).toEqual(reason('GOAL_WHY', { form: 'seat', seat: 'diary' }));
    expect(find(ranked, ca.id).why).toEqual(reason('GOAL_WHY', { form: 'seat', seat: 'ca' }));
    for (const id of ['unlock:test-milestone-2', 'unlock:test-milestone-3', 'quest:test-quest-4']) {
      expect(find(ranked, id).why, id).toEqual(reason('GOAL_WHY', { form: 'capped' }));
    }
    // In Do now the goals of the ten first, then the others by score.
    expect(ranked.groups.now.map((step) => step.id).slice(-3)).toEqual(['quest:test-quest-4', 'unlock:test-milestone-2', 'unlock:test-milestone-3']);
    expect(ranked.groups.almost.map((step) => step.id)).toEqual([diary.id, ca.id]);
    expect(checkProgress(ranked)).toEqual([]);
  });

  it('rank: the Slayer task is pinned and unscored', () => {
    const task = goal('slayer:current', 'slayer', { basis: {} });
    const ranked = rankGoals([...nowModel(), task]);
    expect(ranked.pinned).toMatchObject({ id: 'slayer:current', group: null, why: null, readiness: null, effort: null, score: null });
    expect(listed(ranked).some((step) => step.type === 'slayer')).toBe(false);
    expect(ranked.top).not.toContain('slayer:current');
    expect(rankGoals(nowModel()).pinned).toBeNull();
    expect(checkProgress(ranked)).toEqual([]);
  });

  it('rank: equal input gives equal order', () => {
    const goals = goalsFor(goalAccount('mid', 'full'));
    expect(rankGoals(goals)).toEqual(rankGoals(goals));
    // The order of the input does not matter.
    const reversed = rankGoals([...goals].reverse());
    const forward = rankGoals(goals);
    expect(reversed.top).toEqual(forward.top);
    for (const group of Object.keys(forward.groups)) expect(reversed.groups[group].map((step) => step.id), group).toEqual(forward.groups[group].map((step) => step.id));
    expect(rankGoals(nowModel())).toEqual(rankGoals(nowModel()));
  });
});
