// The Achievement Diaries tab's view model (the stage 3b part 1 plan, D15; 5.7) over the four
// fixture diary pages for the synthetic banks in the forms of the dry run (goalData.js). Every
// number pinned here is worked out by hand from the fixtures, with the working beside it.
import { describe, expect, it } from 'vitest';
import { diariesView, diaryGap } from '../../../src/shared/progress/diariesView.js';
import { closest, rankGoals } from '../../../src/shared/progress/rank.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { xpForLevel } from '../../../src/shared/skills.js';
import { goalAccount, goalCtx, goalsFor, progressCatalogue, transports, withSections } from './goalData.js';

const viewOf = (account, goals = goalsFor(account)) => diariesView({ account, catalogue: progressCatalogue(), goals, reqCtx: goalCtx(account), transports: transports() });
const tierOf = (view, area, tier) => view.areas.find((row) => row.area === area).tiers.find((row) => row.tier === tier);
const gapOf = (params) => ({ quests: 0, levels: 0, skills: 0, other: 0, xp: null, unknown: 0, ...params });
const gapLine = ({ xp, ...params }) => reason('DIARY_GAP', { ...params, ...(xp === null ? {} : { xp }) });
const withLine = (params) => ({ ...gapOf(params), line: gapLine(gapOf(params)) });

describe('diariesView', () => {
  it('diariesView: without diaries and without marks no tier is done and none is closest; a marked tier is done, doneFrom mark', () => {
    const view = viewOf(goalAccount('mid', 'noExporter'));
    // The four fixture areas, in the exporter's order of regions, four tiers each.
    expect(view.areas.map((area) => area.area)).toEqual(['Kourend & Kebos', 'Lumbridge & Draynor', 'Morytania', 'Western Provinces']);
    const tiers = view.areas.flatMap((area) => area.tiers);
    expect(tiers).toHaveLength(16);
    expect(tiers.every((tier) => tier.done === null && tier.doneFrom === null && tier.mark?.have === false)).toBe(true);
    expect(tierOf(view, 'Kourend & Kebos', 'hard').mark).toEqual({ id: 'progress:diary:kourend-and-kebos:hard', have: false });
    expect(view.closest).toEqual([]);
    expect(view.source).toBeNull();
    expect(view.notes).toEqual([reason('DIARY_UNKNOWN'), reason('DIARY_TIERS_ONLY')]);

    // A tier marked by hand is done, by the mark; the others stay not known, and none is closest.
    const marked = viewOf(goalAccount('mid', 'manual', { manual: { unlocks: { 'progress:diary:western-provinces:easy': true } } }));
    expect(tierOf(marked, 'Western Provinces', 'easy')).toMatchObject({ done: true, doneFrom: 'mark', mark: { id: 'progress:diary:western-provinces:easy', have: true }, gap: null });
    expect(tierOf(marked, 'Western Provinces', 'medium')).toMatchObject({ done: null, doneFrom: null });
    expect(marked.closest).toEqual([]);

    // With the section the sync answers, and no mark is offered.
    const full = viewOf(goalAccount('mid', 'full'));
    expect(full.areas.flatMap((area) => area.tiers).every((tier) => tier.mark === null && tier.doneFrom === 'sync')).toBe(true);
    expect(tierOf(full, 'Morytania', 'medium')).toMatchObject({ done: true, gap: null });
    expect(full.source).toEqual({ source: 'exporter', at: goalAccount('mid', 'full').sections.diaries.at });
  });

  it("diariesView: with the mid bank's diaries the closest tiers and their gaps as worked out by hand", () => {
    const view = viewOf(goalAccount('mid', 'full'));
    // The mid bank (sections.json) has not done Kourend & Kebos, the Western Provinces, Hard and
    // Elite of Morytania and Elite of Lumbridge & Draynor: 11 tiers. Its levels are 70 but Magic 80,
    // each at its level's own experience; its quests are those of the fixtures, all finished but
    // Desert Treasure II, the parts of Recipe for Disaster not known by the game's names.
    // - Easy and Medium Kourend & Kebos: every requirement met, Do now; 12 and 13 tasks (effort
    //   1.2 and 1.3).
    // - Easy and Medium Western Provinces: every requirement met but the chompy line only the user
    //   can confirm, readiness 0.9, Almost there; 11 and 13 tasks.
    // - Hard Morytania: Agility 71 against 70 (1 − 76,818 ÷ 500,000 = 0.846) and the Knight Waves
    //   Training Grounds only the user can confirm (× 0.9): 0.762, Almost there.
    // The other six have a level short of more than one and Hard Kourend & Kebos Farming 74 (0.48
    // × 0.9): Longer term.
    expect(view.closest.map((row) => [row.area, row.tier])).toEqual([
      ['Kourend & Kebos', 'easy'],
      ['Kourend & Kebos', 'medium'],
      ['Western Provinces', 'easy'],
      ['Western Provinces', 'medium'],
      ['Morytania', 'hard'],
    ]);
    expect(view.closest.map((row) => row.gap)).toEqual([
      withLine({}),
      withLine({}),
      withLine({ unknown: 1 }),
      withLine({ unknown: 1 }),
      // xpForLevel(71) − xpForLevel(70) = 814,445 − 737,627 = 76,818 (goals.test.js).
      withLine({ levels: 1, skills: 1, xp: 76818, unknown: 1 }),
    ]);
    expect(view.closest[4].gap.line).toEqual(reason('DIARY_GAP', { quests: 0, levels: 1, skills: 1, other: 0, unknown: 1, xp: 76818 }));
    expect(view.closest[0].goalId).toBe('diary:kourend-and-kebos:easy');
    expect(view.notes).toEqual([reason('DIARY_TIERS_ONLY'), reason('DIARY_CLOSEST')]);
  });

  it('diariesView: Western Provinces Easy for the mid bank is among the closest, its manual line in gap.unknown and shown as not known with its mark', () => {
    const view = viewOf(goalAccount('mid', 'full'));
    const easy = view.closest.find((row) => row.area === 'Western Provinces' && row.tier === 'easy');
    expect(easy.gap).toMatchObject({ quests: 0, levels: 0, other: 0, unknown: 1 });
    expect(easy.gap.line).toEqual(reason('DIARY_GAP', { quests: 0, levels: 0, skills: 0, other: 0, unknown: 1 }));

    // Its other leaves are met by the mid bank: Mining 15, Ranged 30, Cooking 30, Fletching 20 and
    // Hunter 9 below its 70s, combat level 40 below the bank's, and Big Chompy Bird Hunting and the
    // tier's other quests finished. The chompy line is the one leaf not known, with its mark.
    const tier = tierOf(view, 'Western Provinces', 'easy');
    const open = tier.requirements.filter((leaf) => leaf.status !== 'met');
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({
      req: { t: 'manual', text: 'Reach 30 chompy or jubbly bird kills' },
      status: 'unknown',
      reason: reason('REQ_UNKNOWN', { text: 'Reach 30 chompy or jubbly bird kills' }),
      mark: { id: 'progress:manual:reach-30-chompy-or-jubbly-bird-kills', have: false },
    });
    expect(tier.requirements.filter((leaf) => leaf.status === 'met').map((leaf) => leaf.req.t)).toContain('combat');
  });

  it('diariesView: closest equals closest() of rank.js over the same goals', () => {
    for (const form of ['full', 'tiersOnly', 'noExporter']) {
      for (const bank of ['early', 'mid', 'late']) {
        const account = goalAccount(bank, form);
        const goals = goalsFor(account);
        const ranked = rankGoals(goals);
        const view = diariesView({ account, catalogue: progressCatalogue(), goals, ranked, reqCtx: goalCtx(account), transports: transports() });
        expect(view.closest.map((row) => row.goalId), `${bank} ${form}`).toEqual(closest(ranked, 'diary').map((goal) => goal.id));
        // The same without the order given: it is worked out the same way.
        expect(viewOf(account, goals).closest, `${bank} ${form}`).toEqual(view.closest);
      }
    }
  });

  it('diariesView: DIARY_GAP sums the levels short and counts the skills', () => {
    // Western Provinces Hard asks Agility 56 and Thieving 75 (and the mid bank's 70 meets its other
    // levels). With Agility 51 and Thieving 72: 5 + 3 = 8 levels in 2 skills.
    const mid = goalAccount('mid', 'full');
    const skills = structuredClone(mid.sections.skills.value);
    skills.agility = { level: 51, xp: xpForLevel(51), rank: null };
    skills.thieving = { level: 72, xp: xpForLevel(72), rank: null };
    const account = withSections(mid, { skills });
    const tier = tierOf(viewOf(account), 'Western Provinces', 'hard');
    // The experience: (184,040 − 111,945) + (1,210,421 − 899,257) = 72,095 + 311,164 = 383,259.
    expect(xpForLevel(56) - xpForLevel(51) + xpForLevel(75) - xpForLevel(72)).toBe(383259);
    // Not known: the Awowogei part of Recipe for Disaster (the exporter of the fixtures names the
    // parts by their pages), a kill of Zulrah (no kill counts) and the chompy line.
    expect(tier.gap).toMatchObject({ quests: 0, levels: 8, skills: 2, other: 0, xp: 383259, unknown: 3 });
    expect(tier.gap.line).toEqual(reason('DIARY_GAP', { quests: 0, levels: 8, skills: 2, other: 0, unknown: 3, xp: 383259 }));

    // A skill whose experience is not known leaves the experience out; a combat level short is
    // "other", a quest not done a quest.
    const leaves = [
      { soft: false, status: 'unmet', req: { t: 'skill', skill: 'agility', level: 56 } },
      { soft: false, status: 'unmet', req: { t: 'quest', quest: 'Test Quest', state: 'completed' } },
      { soft: false, status: 'unmet', req: { t: 'combat', level: 100 } },
      { soft: true, status: 'unknown', req: { t: 'manual', text: 'Ability to defeat the Test Wyrm' } },
    ];
    const noXp = withSections(mid, { skills: { ...skills, agility: { level: 51, xp: null, rank: null } } });
    expect(diaryGap(leaves, goalCtx(noXp))).toEqual(withLine({ quests: 1, levels: 5, skills: 1, other: 1 }));
  });

  it('diariesView: DIARY_TIERS_ONLY stands', () => {
    for (const form of ['full', 'tiersOnly', 'noExporter', 'manual']) {
      expect(viewOf(goalAccount('mid', form)).notes, form).toContainEqual(reason('DIARY_TIERS_ONLY'));
    }
  });

  it('diariesView: a reward matters by a validated milestone or a transport method, and by nothing else', () => {
    const view = viewOf(goalAccount('mid', 'full'));
    // Of the 95 rewards of the four fixture pages (134 bullets, a bullet that ends in a colon with
    // those below it one reward since the review of the built work, finding 12), those that name a
    // milestone of the shipped table whose own requirement needs the tier (not as an alternative), or
    // an item method of transports.json, read off the pages by hand.
    const rewards = view.areas.flatMap((area) => area.tiers.flatMap((tier) => tier.rewards));
    expect(rewards).toHaveLength(95);
    const matters = view.areas.flatMap((area) => area.tiers.flatMap((tier) => tier.rewards
      .filter((reward) => reward.matters !== null)
      .map((reward) => [`${area.area} ${tier.tier}`, reward.reason.params.text, reward.matters.code, reward.matters.params.milestone ?? reward.matters.params.item])));
    expect(matters).toEqual([
      // Xeric's talisman is an item method; the reward is about getting one.
      ['Kourend & Kebos easy', "Doubled chance at receiving a Xeric's talisman from lizardmen, lizardman brutes, and lizardman shamans (1/125, up from 1/250)", 'DIARY_REWARD_TRAVEL', "Xeric's talisman"],
      // Rada's blessing 1 and 2 are no method (the table's are "Rada's blessing", 3 and 4); the
      // blessing 4 is a milestone that requires Elite Kourend & Kebos.
      ['Kourend & Kebos hard', expect.stringMatching(/^Rada's blessing 3: Unlimited teleports to the Kourend Woodland; /), 'DIARY_REWARD_TRAVEL', "Rada's blessing 3"],
      ['Kourend & Kebos elite', expect.stringMatching(/^Rada's blessing 4: Unlimited teleports to the top of Mount Karuulm; /), 'DIARY_REWARD_MILESTONE', "Rada's blessing 4"],
      // The Explorer's ring 1 is no method; 2 is a milestone of Medium Lumbridge & Draynor; 3 and
      // 4 are links of the ring's method.
      ['Lumbridge & Draynor medium', "Explorer's ring 2: Can restore 50% of run energy three times a day; Three daily teleports to the cabbage patch of South Falador Farm", 'DIARY_REWARD_MILESTONE', "Explorer's ring 2"],
      ['Lumbridge & Draynor hard', "Explorer's ring 3: Can restore 50% of run energy four times a day; Unlimited teleports to the cabbage patch of South Falador Farm", 'DIARY_REWARD_TRAVEL', "Explorer's ring 3"],
      ['Lumbridge & Draynor elite', expect.stringMatching(/^Explorer's ring 4: Can restore full run energy three times a day; /), 'DIARY_REWARD_TRAVEL', "Explorer's ring 4"],
      // The milestone Fairy rings needs a staff or Elite Lumbridge & Draynor: the tier is an
      // alternative there, and its reward unlocks nothing (finding 12).
      // Morytania legs 3 and the Bonecrusher require Hard Morytania; the bullet below the
      // Bonecrusher links it too.
      ['Morytania hard', expect.stringMatching(/^Morytania legs 3: Unlimited teleports to Burgh de Rott; /), 'DIARY_REWARD_MILESTONE', 'Morytania legs 3'],
      ['Morytania hard', 'Bonecrusher, claimable from a ghost disciple while wearing a ghostspeak amulet or Morytania legs 3+', 'DIARY_REWARD_MILESTONE', 'Bonecrusher'],
      ['Morytania hard', 'This item is charged with a small amount of ecto-tokens', 'DIARY_REWARD_MILESTONE', 'Bonecrusher'],
      ['Morytania elite', expect.stringMatching(/^Morytania legs 4: Prevents ghasts /), 'DIARY_REWARD_TRAVEL', 'Morytania legs 4'],
      ['Western Provinces hard', 'Teleport crystals will now hold up to 5 charges, up from 3', 'DIARY_REWARD_TRAVEL', 'Teleport crystal'],
    ]);
    // Not by a milestone a reward only names: the Elite Bonecrusher bullet improves what Hard
    // gave, and Hard Kourend & Kebos lets a Slayer helmet stand in for a helm.
    const said = (text) => rewards.find((reward) => reward.reason.params.text.startsWith(text));
    expect(said('Bones buried via the Bonecrusher').matters).toBeNull();
    expect(said('Any slayer helmet can be used').matters).toBeNull();
    // Those that matter stand first in their tier.
    for (const tier of view.areas.flatMap((area) => area.tiers)) {
      const flags = tier.rewards.map((reward) => reward.matters !== null);
      expect(flags, tier.goalId).toEqual([...flags].sort((a, b) => Number(b) - Number(a)));
    }
    // The goal of a tier names the same rewards (GOAL_REWARDS).
    const goal = goalsFor(goalAccount('mid', 'full')).find((candidate) => candidate.id === 'diary:lumbridge-and-draynor:hard');
    // A reward of many lines by its head (the review of the built work, finding 12).
    expect(goal.rewards).toEqual(reason('GOAL_REWARDS', { items: ["Explorer's ring 3"] }));
  });
});
