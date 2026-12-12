// The goals of an account (the stage 3b part 1 plan, D11, D13, D18; 5.6), built from the progress
// fixtures, the shipped milestones and the boss catalogue of the setup fixtures for the synthetic
// banks in the forms of the dry run (goalData.js). Every number pinned here is worked out by hand
// from the fixtures, with the working beside it.
import { describe, expect, it } from 'vitest';
import { formatNumber } from '../../../src/shared/format.js';
import { buildGoals, missingWords } from '../../../src/shared/progress/goals.js';
import { rankGoals } from '../../../src/shared/progress/rank.js';
import { questKey } from '../../../src/shared/requirements/evaluate.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { xpForLevel } from '../../../src/shared/skills.js';
import { accountWith, catalogue as bossCatalogue } from '../setup/data.js';
import { goalAccount, goalsFor, progressCatalogue } from './goalData.js';

const countBy = (goals, key) => goals.reduce((counts, goal) => ({ ...counts, [key(goal)]: (counts[key(goal)] ?? 0) + 1 }), {});
const byId = (goals, id) => {
  const found = goals.find((goal) => goal.id === id);
  if (!found) throw new Error(`no goal ${id}`);
  return found;
};
const listed = (ranked) => Object.values(ranked.groups).flat();

describe('goals', () => {
  it('goals: the mid bank in the form full on the fixtures gives the counts by type worked out by hand', () => {
    const goals = goalsFor(goalAccount('mid', 'full'));

    expect(countBy(goals, (goal) => `${goal.type} ${goal.done}`)).toEqual({
      // 140 quests of the fixtures (catalogue.test.js). The profile's account finishes every name of
      // test/fixtures/setup/quests.json but Desert Treasure II - The Fallen Empire, which it leaves
      // open (false). That file names the ten parts of Recipe for Disaster by their pages
      // ("Recipe for Disaster/Freeing Evil Dave"), which are not the game's names the catalogue
      // writes them by ("Recipe for Disaster - Evil Dave", D28): the ten are not known. 140 − 11 = 129.
      'quest true': 129,
      'quest null': 10,
      'quest false': 1,
      // The four fixture areas: the mid bank has Easy and Medium of Lumbridge & Draynor and of
      // Morytania and Hard of Lumbridge & Draynor done (sections.json), none of Kourend & Kebos or
      // the Western Provinces: 16 − 5 = 11 not done.
      'diary true': 5,
      'diary false': 11,
      // One: the next tier not reached, Hard (below).
      'ca false': 1,
      // The 60 milestones of the catalogue (68 rows, Thralls not validated, 7 left out because the
      // fixture index lacks an item they name). Not had (false), each by its requirement: Rigour
      // (Prayer 74, the bank's Prayer is 70), Augury (Prayer 77), Rada's blessing 4 (Elite Kourend &
      // Kebos), Vengeance and Ice Barrage (Magic 94, it has 80), Morytania legs 3 and the
      // Bonecrusher (Hard Morytania); and, where their `have` is not known, Elite Void (Hard Western
      // Provinces) and the ornate rejuvenation pool (its Construction level), whose lasting requirement
      // is unmet (the review of the built work, finding 10). Not known (null): the 21 whose `have` is
      // an item not found in a pool without inventory and worn items, a Slayer reward the empty
      // unlocks do not name, or a requirement only the user can confirm (below). The other 30 are had,
      // the Warriors' Guild among them by its sum of levels (finding 4: the mid bank's Attack and
      // Strength add up to 130 or more).
      'unlock true': 30,
      'unlock false': 9,
      'unlock null': 21,
      // The 71 bosses of the boss catalogue, each with the Boss page's requirements; no kills are
      // recorded (no hiscores activities, no RuneLite kill counts): every one is to learn.
      'bossLearn false': 71,
      // The levels that are the last thing a goal misses (below); Construction for the pool.
      'skill false': 6,
    });
    expect(goals.filter((goal) => goal.type === 'unlock' && goal.done === false).map((goal) => goal.id)).toEqual([
      'unlock:rigour', 'unlock:augury', 'unlock:elite-void', 'unlock:radas-blessing-4', 'unlock:vengeance', 'unlock:ice-barrage', 'unlock:morytania-legs-3',
      'unlock:bonecrusher', 'unlock:ornate-rejuvenation-pool',
    ]);
    expect(goals.filter((goal) => goal.type === 'unlock' && goal.done === null).map((goal) => goal.id)).toEqual([
      'unlock:chivalry', 'unlock:piety', 'unlock:preserve', 'unlock:infernal-cape', 'unlock:mythical-cape', 'unlock:berserker-ring-i', 'unlock:imbued-heart',
      'unlock:void-knight-equipment', 'unlock:black-mask', 'unlock:magic-secateurs', 'unlock:dramen-staff', 'unlock:malevolent-masquerade',
      'unlock:bigger-and-badder', 'unlock:ring-bling', 'unlock:herb-sack', 'unlock:book-of-the-dead', 'unlock:fairy-rings', 'unlock:ectophial',
      'unlock:drakans-medallion', 'unlock:kharedsts-memoirs', 'unlock:knight-waves-training-ground',
    ]);
    expect(bossCatalogue().bosses.every((entry) => Array.isArray(entry.hard))).toBe(true);
    expect(bossCatalogue().bosses).toHaveLength(71);

    // The Combat Achievement goal: Easy 41 × 1 + Medium 64 × 2 + Hard 30 × 3 = 41 + 128 + 90 = 259
    // points; Hard requires 436 (the page's column, R4's globals): 177 short.
    const ca = goals.filter((goal) => goal.type === 'ca');
    expect(ca.map((goal) => goal.id)).toEqual(['ca:hard']);
    expect(ca[0]).toMatchObject({ title: 'Hard Combat Achievements', requires: { t: 'ca', tier: 'Hard' }, status: 'unmet' });
    expect(ca[0].extra).toEqual([reason('GOAL_CA_POINTS', { points: 259, need: 177, tier: 'Hard' })]);
    expect(ca[0].leaves[0].gap).toBe(177);

    // The skill goals (D13), each the lowest level that is the last thing a goal of done false misses
    // (its other hard leaves met, or only the user can confirm them): Prayer 74 for Rigour (beside
    // its prayer scroll, a mark), whose 74 is below Augury's 77; Magic 94 for Vengeance and Ice
    // Barrage; Firemaking 75 for Desert Treasure II; Agility 71 for Hard Morytania and Farming 74
    // for Hard Kourend & Kebos, each beside a line only the user can confirm; Construction 90 for the
    // ornate rejuvenation pool, not had since the review of the built work (finding 10). The bank's
    // levels: 70 but Magic 80.
    const skills = goals.filter((goal) => goal.type === 'skill');
    expect(skills.map((goal) => [goal.title, goal.basis.completes])).toEqual([
      ['Prayer 74', ['unlock:rigour']],
      ['Magic 94', ['unlock:vengeance', 'unlock:ice-barrage']],
      ['Firemaking 75', ['quest:desert-treasure-ii-the-fallen-empire']],
      ['Agility 71', ['diary:morytania:hard']],
      ['Farming 74', ['diary:kourend-and-kebos:hard']],
      ['Construction 90', ['unlock:ornate-rejuvenation-pool']],
    ]);
    // The xp of every level is the level's own (testAccount): Agility 71 is 76,818 xp from 70.
    expect(byId(goals, 'skill:agility').extra).toEqual([
      reason('GOAL_SKILL', { skill: 'Agility', level: 71, items: ['Hard Morytania Diary'], confirm: ['Completion of the Knight Waves Training Grounds'] }),
      reason('GOAL_XP', { xp: 76818, skill: 'Agility', level: 71 }),
    ]);
  });

  it('goals: no finished quest, done tier or reached Combat Achievement tier is a goal; a quest set finished by hand is none either', () => {
    const goals = goalsFor(goalAccount('mid', 'full'));
    const steps = listed(rankGoals(goals));

    expect(steps.some((goal) => goal.done === true)).toBe(false);
    // A finished quest and a done tier are built (their pages still open), and not listed.
    expect(byId(goals, "quest:cook-s-assistant").done).toBe(true);
    expect(byId(goals, 'diary:lumbridge-and-draynor:hard').done).toBe(true);
    expect(steps.some((goal) => goal.id === "quest:cook-s-assistant" || goal.id === 'diary:lumbridge-and-draynor:hard')).toBe(false);
    // The tiers reached have no goal at all: only the next one.
    expect(goals.filter((goal) => goal.id.startsWith('ca:')).map((goal) => goal.id)).toEqual(['ca:hard']);

    // Set finished by hand where the sync gives no state.
    const byHand = goalAccount('mid', 'manual', { manual: { quests: { "Cook's Assistant": 'FINISHED', 'Dragon Slayer I': 'IN_PROGRESS' } } });
    const handGoals = goalsFor(byHand);
    expect(byId(handGoals, "quest:cook-s-assistant").done).toBe(true);
    expect(byId(handGoals, 'quest:dragon-slayer-i').done).toBe(false);
    const handSteps = listed(rankGoals(handGoals));
    expect(handSteps.some((goal) => goal.id === "quest:cook-s-assistant")).toBe(false);
    expect(handSteps.find((goal) => goal.id === 'quest:dragon-slayer-i').group).not.toBe('unknown');
  });

  it('goals: done is null for a quest without a state, a tier without the section and without its mark, and a milestone whose have is not known; without the ca section there is no Combat Achievement goal', () => {
    const goals = goalsFor(goalAccount('mid', 'noExporter'));

    expect(goals.filter((goal) => goal.type === 'quest').every((goal) => goal.done === null)).toBe(true);
    expect(goals.filter((goal) => goal.type === 'diary').every((goal) => goal.done === null)).toBe(true);
    expect(goals.some((goal) => goal.type === 'ca')).toBe(false);
    // Each says so, and offers what answers it: a quest's state, a tier's mark.
    const cook = byId(goals, "quest:cook-s-assistant");
    expect(cook).toMatchObject({ state: reason('GOAL_STATE_UNKNOWN', { kind: 'quest' }), control: { kind: 'questState', name: "Cook's Assistant" } });
    // A quest with parts takes its state from them, and its parts carry the select (D28).
    expect(byId(goals, 'quest:recipe-for-disaster')).toMatchObject({ done: null, control: null });
    expect(byId(goals, 'quest:recipe-for-disaster-evil-dave').control).toEqual({ kind: 'questState', name: 'Recipe for Disaster - Evil Dave' });
    const easy = byId(goals, 'diary:western-provinces:easy');
    expect(easy).toMatchObject({ state: reason('GOAL_STATE_UNKNOWN', { kind: 'diary' }), control: { kind: 'mark', id: 'progress:diary:western-provinces:easy', have: false } });
    // The Berserker ring (i) is had when the item is found; the bank alone does not hold it, and the
    // inventory and worn items are not known.
    const ring = byId(goals, 'unlock:berserker-ring-i');
    expect(ring).toMatchObject({ done: null, state: reason('GOAL_STATE_UNKNOWN', { kind: 'unlock' }), control: { kind: 'mark', id: 'progress:milestone:berserker-ring-i', have: false } });

    // The form manual: states set by hand and three marks answer them.
    const marked = goalsFor(goalAccount('mid', 'manual', {
      manual: {
        quests: { "Cook's Assistant": 'FINISHED', 'Dragon Slayer I': 'NOT_STARTED' },
        unlocks: { 'progress:diary:western-provinces:easy': true, 'progress:milestone:berserker-ring-i': true, 'progress:manual:reach-30-chompy-or-jubbly-bird-kills': true },
      },
    }));
    expect(byId(marked, "quest:cook-s-assistant").done).toBe(true);
    expect(byId(marked, 'quest:dragon-slayer-i')).toMatchObject({ done: false, state: null, control: null });
    expect(byId(marked, 'diary:western-provinces:easy')).toMatchObject({ done: true, state: null, control: null });
    expect(byId(marked, 'unlock:berserker-ring-i').done).toBe(true);
    // The mark of the chompy line answers that line, "Undo" beside it; Medium's line of 125 kills
    // is another one, not known.
    const chompy = (id) => byId(marked, id).leaves.find((leaf) => leaf.req.t === 'manual' && /chompy/.test(leaf.req.text));
    expect(chompy('diary:western-provinces:easy')).toMatchObject({ status: 'met', reason: reason('REQ_MARKED', { text: 'Reach 30 chompy or jubbly bird kills' }), mark: { id: 'progress:manual:reach-30-chompy-or-jubbly-bird-kills', have: true } });
    expect(chompy('diary:western-provinces:medium')).toMatchObject({ status: 'unknown', mark: { id: 'progress:manual:reach-125-chompy-or-jubbly-bird-kills', have: false } });
    expect(marked.some((goal) => goal.type === 'ca')).toBe(false);
  });

  it('goals: a milestone whose have is not known has its leaf not known, with the mark progress:milestone:<id>', () => {
    // Piety (have null: had once its requirement is met) needs Prayer 70, Defence 70, King's Ransom
    // and the Knight Waves Training Grounds, which only the user can confirm with the mark of that
    // milestone's row. The mid bank in the form full meets the rest.
    const goals = goalsFor(goalAccount('mid', 'full'));
    const piety = byId(goals, 'unlock:piety');
    const waves = piety.leaves.find((leaf) => leaf.req.t === 'unlock');
    expect(piety).toMatchObject({ done: null, status: 'unknown', control: { kind: 'mark', id: 'progress:milestone:piety', have: false } });
    expect(waves).toMatchObject({
      status: 'unknown',
      reason: reason('REQ_UNKNOWN', { text: 'The Knight Waves Training Grounds completed' }),
      mark: { id: 'progress:milestone:knight-waves-training-ground', have: false },
      goal: 'unlock:knight-waves-training-ground',
    });
    expect(piety.line).toEqual(reason('GOAL_UNKNOWN', { items: ['The Knight Waves Training Grounds completed'] }));
    // The Knight Waves goal is a milestone not known in its own right, with its own mark.
    expect(byId(goals, 'unlock:knight-waves-training-ground')).toMatchObject({ done: null, control: { kind: 'mark', id: 'progress:milestone:knight-waves-training-ground', have: false } });

    // Marked, the leaf is met by the mark, with "Undo"; and Piety is had, its requirement met.
    const marked = goalsFor(goalAccount('mid', 'full', { manual: { unlocks: { 'progress:milestone:knight-waves-training-ground': true } } }));
    const markedPiety = byId(marked, 'unlock:piety');
    expect(markedPiety.leaves.find((leaf) => leaf.req.t === 'unlock')).toMatchObject({
      status: 'met', reason: reason('REQ_MARKED', { text: 'The Knight Waves Training Grounds completed' }), mark: { id: 'progress:milestone:knight-waves-training-ground', have: true },
    });
    expect(markedPiety).toMatchObject({ done: true, status: 'met', line: reason('GOAL_MET') });
    // Mythical cape: every requirement met, its item not found where inventory and worn items are not
    // known. Not known, and its line says every requirement is met (D18).
    expect(byId(goals, 'unlock:mythical-cape')).toMatchObject({ done: null, status: 'met', line: reason('GOAL_MET') });
  });

  it("goals: each leaf carries its reason, the wiki's notes and the goal it names", () => {
    const goals = goalsFor(goalAccount('mid', 'full'));
    // Western Provinces Easy: its Ranged 30 and Cooking 30 are above every level its task table
    // names (forQuest), the Ranged one not boostable by the wiki's note.
    const easy = byId(goals, 'diary:western-provinces:easy');
    const level = (skill) => easy.leaves.find((leaf) => leaf.req.t === 'skill' && leaf.req.skill === skill);
    expect(level('ranged').notes).toEqual([reason('DIARY_LEVELS_NOTE'), reason('REQ_BOOSTABLE', { skill: 'Ranged', boostable: false })]);
    expect(level('cooking').notes).toEqual([reason('DIARY_LEVELS_NOTE')]);
    expect(level('mining').notes).toEqual([]);
    expect(easy.leaves.find((leaf) => leaf.req.t === 'quest' && leaf.req.quest === 'Rune Mysteries')).toMatchObject({ status: 'met', goal: 'quest:rune-mysteries' });
    // Dragon Slayer II: the wiki marks its first nine requirements as needed to start it.
    const ds2 = byId(goals, 'quest:dragon-slayer-ii');
    const toStart = progressCatalogue().byKey.get(questKey('Dragon Slayer II')).toStart;
    expect(toStart).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const first = ds2.leaves.find((leaf) => JSON.stringify(leaf.req) === JSON.stringify(ds2.requires.of[0]));
    expect(first.notes).toContainEqual(reason('REQ_TO_START'));
    expect(ds2.leaves.filter((leaf) => leaf.notes.some((note) => note.code === 'REQ_TO_START')).length).toBeGreaterThanOrEqual(9);
    // A quest's length as the wiki gives it.
    expect(ds2.extra).toContainEqual(reason('QUEST_LENGTH', { difficulty: 'Grandmaster', length: 'Very Long' }));
  });

  it('goals: what a goal leads to and its rewards', () => {
    // Big Chompy Bird Hunting and Zogre Flesh Eaters left open: Zogre names it, and so do the
    // Western Provinces Easy and Medium tiers (not done): three steps, in the order of the goals.
    const goals = goalsFor(goalAccount('mid', 'full', { openQuests: ['Big Chompy Bird Hunting', 'Zogre Flesh Eaters'] }));
    const chompy = byId(goals, 'quest:big-chompy-bird-hunting');
    expect(chompy.leads).toEqual(reason('GOAL_LEADS_TO', { n: 3, items: ['Zogre Flesh Eaters', 'Easy Western Provinces Diary', 'Medium Western Provinces Diary'] }));
    expect(chompy.basis).toMatchObject({ direct: ['quest:zogre-flesh-eaters', 'diary:western-provinces:easy', 'diary:western-provinces:medium'], twoSteps: [] });
    // Its ability line is advice, not a requirement: soft, and said with GOAL_SOFT.
    expect(chompy).toMatchObject({ status: 'met', soft: 'unknown' });
    expect(chompy.extra).toContainEqual(reason('GOAL_SOFT', { items: ['The ability to defend against level 64 wolves and level 53 ogres'] }));
    // Its experience by the Optimal quest guide.
    const row = progressCatalogue().guide.find((guide) => guide.kind === 'quest' && guide.name === 'Big Chompy Bird Hunting');
    expect(chompy.rewards.code).toBe('GOAL_REWARDS');
    expect(chompy.rewards.params.items).toEqual(expect.arrayContaining(Object.entries(row.xp).map(([skill, xp]) => `${formatNumber(xp)} ${skill.charAt(0).toUpperCase()}${skill.slice(1)} experience`)));
    // A finished quest leads to nothing: no goal of done false names it.
    expect(byId(goals, 'quest:rune-mysteries').leads).toEqual(reason('GOAL_LEADS_TO', { n: 1, items: ['Easy Western Provinces Diary'] }));
    expect(byId(goals, "quest:cook-s-assistant").leads).toBeNull();
  });

  it('goals: the bosses are to learn without kills and to farm with kills and a rate; a boss with kills and no rate is none', () => {
    // Zulrah has a guide of the wiki's money making guides; Obor has none.
    const goals = goalsFor(goalAccount('mid', 'full', { activities: { Zulrah: 50, Obor: 10 } }));
    const zulrah = byId(goals, 'farm:zulrah');
    expect(zulrah.type).toBe('bossFarm');
    expect(zulrah.extra.map((said) => said.code)).toEqual(['EXPERIENCE', 'GP_GUIDE']);
    expect(zulrah.extra[0]).toEqual(reason('EXPERIENCE', { kc: 50 }));
    expect(goals.some((goal) => goal.id === 'learn:zulrah')).toBe(false);
    expect(goals.some((goal) => goal.id.endsWith(':obor'))).toBe(false);
    // A boss to learn says it has no kills, and the guide's rate where there is one.
    const vorkath = byId(goals, 'learn:vorkath');
    expect(vorkath.extra.map((said) => said.code)).toEqual(['EXPERIENCE_NONE', 'GP_GUIDE']);
    expect(byId(goals, 'learn:tztok-jad').extra).toEqual([reason('EXPERIENCE_NONE')]);
    // The ladder's recommended levels are its soft requirement.
    expect(vorkath.softReq?.t).toBe('all');
  });

  // The review of the built work, finding 3: "1 kill" means nothing outside the boss's own row.
  it('goals: a kill count names its boss outside that boss own row, and says only how many on it', () => {
    const goals = goalsFor(goalAccount('mid', 'full'));
    const kcOf = (goal) => goal.leaves.filter((leaf) => leaf.req.t === 'kc').map((leaf) => leaf.reason);
    // Western Provinces Hard's "Defeat [[Zulrah]]": the boss by its name of the boss catalogue.
    expect(kcOf(byId(goals, 'diary:western-provinces:hard'))).toEqual([reason('REQ_UNKNOWN', { text: '1 Zulrah kill' })]);
    expect(kcOf(byId(goals, 'diary:kourend-and-kebos:elite'))).toEqual([reason('REQ_UNKNOWN', { text: '1 Skotizo kill' })]);
    // The fire cape's kill of TzTok-Jad, a milestone; its line names it by the same words.
    const fire = byId(goals, 'unlock:fire-cape');
    expect(kcOf(fire)).toEqual([reason('REQ_UNKNOWN', { text: '1 TzTok-Jad kill' })]);
    expect(fire.line).toEqual(reason('GOAL_UNKNOWN', { items: ['1 TzTok-Jad kill'] }));
    // Obor's "Giant key (first time only)" on Obor's own row: one kill of it, unnamed.
    expect(kcOf(byId(goals, 'learn:obor'))).toEqual([reason('REQ_UNKNOWN', { text: '1 kill' })]);
  });

  // The review of the built work, finding 2: a choice is one requirement, its alternatives are no
  // steps the goal needs, and its readiness is that of its best alternative.
  it('goals: a choice that is not met is one requirement of the line, its alternatives lead to nothing, and it is as ready as its best alternative', () => {
    // Fairy rings: Fairytale I, Fairytale II started, and a Dramen staff, a Lunar staff or the Elite
    // Lumbridge & Draynor Diary. The early bank with both quests open: the staffs are not known (the
    // bank alone, without inventory and worn items), the diary is not done.
    const goals = goalsFor(goalAccount('early', 'full', { openQuests: ['Fairytale I - Growing Pains', 'Fairytale II - Cure a Queen'] }));
    const rings = byId(goals, 'unlock:fairy-rings');
    const text = 'one of Dramen staff, Lunar staff or Elite Lumbridge & Draynor Diary';
    expect(rings.leaves.map((leaf) => [leaf.status, leaf.reason.params.text, leaf.choice?.key ?? null, leaf.choice?.alt ?? null])).toEqual([
      ['unmet', 'Fairytale I - Growing Pains', null, null],
      ['unmet', 'Fairytale II - Cure a Queen (partial completion)', null, null],
      ['unknown', 'Dramen staff', 'choice:0', 0],
      ['unknown', 'Lunar staff', 'choice:0', 1],
      ['unmet', 'Elite Lumbridge & Draynor Diary', 'choice:0', 2],
    ]);
    expect(rings.leaves[2].choice).toEqual({ key: 'choice:0', alt: 0, status: 'unknown', text, reason: reason('REQ_CHOICE_UNKNOWN') });
    // The diary is no longer named missing: the choice is not known, and the two quests are missing.
    expect(rings.line).toEqual(reason('GOAL_MISSING', { items: ['Fairytale I - Growing Pains', 'Fairytale II - Cure a Queen (partial completion)'] }));
    // The diary tier is not needed for Fairy rings: no edge from an alternative.
    expect(byId(goals, 'diary:lumbridge-and-draynor:elite').basis.direct).not.toContain('unlock:fairy-rings');
    // Readiness: the two quests 0.6 each, the choice its best alternative, a staff not known (0.7),
    // not the product 0.7 × 0.7 × 0.5: 0.6 × 0.6 × 0.7 = 0.252.
    const ranked = listed(rankGoals(goals)).find((goal) => goal.id === 'unlock:fairy-rings');
    expect(ranked.readiness).toBeCloseTo(0.252, 10);
    // With the quests done the choice alone stands, not known, and the line names it as one.
    const done = goalsFor(goalAccount('early', 'full'));
    expect(byId(done, 'unlock:fairy-rings').line).toEqual(reason('GOAL_UNKNOWN', { items: [text] }));
  });

  // The review of the built work, finding 9: a kill count that is not known is no "no kills".
  it('goals: the bonus of the ladder goes to a ready boss known to have no kills, on the tier above the highest the account kills on', () => {
    const entry = (key) => ({ key, name: key, hard: [], soft: [] });
    const row = (key, tier, kc, state = 'ready') => ({ key, name: key, tier, state, experience: { kc, reason: null }, guide: { gpPerHour: 1000000, reason: null } });
    const account = accountWith({});
    const build = (rows) => buildGoals({ account, catalogue: { quests: [], diaries: [], milestones: [] }, rows, entries: rows.map((each) => entry(each.key)), reqCtx: { account } });
    const bonus = (goals) => goals.filter((goal) => goal.basis.lowestReady).map((goal) => goal.id);
    // Easy: one killed (farm), one known unkilled; Medium: one known unkilled, one of a count not known.
    const rows = [row('test-easy-killed', 'Easy', 12), row('test-easy-new', 'Easy', 0), row('test-medium-new', 'Medium', 0), row('test-medium-unknown', 'Medium', null)];
    const goals = build(rows);
    expect(goals.map((goal) => goal.id)).toEqual(['farm:test-easy-killed', 'learn:test-easy-new', 'learn:test-medium-new', 'learn:test-medium-unknown']);
    // Kills on Easy: the bonus goes to Medium, to the boss known unkilled and not to the one not known.
    expect(bonus(goals)).toEqual(['learn:test-medium-new']);
    // Without any kill known the lowest tier with such a boss; a count not known earns nothing.
    expect(bonus(build(rows.slice(1)))).toEqual(['learn:test-easy-new']);
    expect(bonus(build([row('test-easy-unknown', 'Easy', null), row('test-medium-unknown', 'Medium', null)]))).toEqual([]);
    // A boss not ready earns none; the next tier up with a ready one does.
    expect(bonus(build([row('test-easy-killed', 'Easy', 3), row('test-medium-locked', 'Medium', 0, 'locked'), row('test-hard-new', 'Hard', 0)]))).toEqual(['learn:test-hard-new']);
  });

  // The review of the built work, finding 10.
  it('goals: a milestone whose have is not known is not had where what of its requirement holds for good is unmet', () => {
    // Barrows gloves (the gloves found, else not known on a bank-only sync; Recipe for Disaster and
    // 130,000 coins). The early bank (no gloves) in the form without the exporter, the ten parts of
    // Recipe for Disaster set by hand not started: the quest is known not done, so the gloves cannot
    // be had.
    const parts = progressCatalogue().questParts['recipe for disaster'];
    const base = goalAccount('early', 'noExporter');
    const open = { ...base, manual: { ...base.manual, quests: { ...base.manual.quests, ...Object.fromEntries(parts.map((part) => [part, 'NOT_STARTED'])) } } };
    const gloves = byId(goalsFor(open), 'unlock:barrows-gloves');
    expect(gloves.leaves.find((leaf) => leaf.req.t === 'quest').status).toBe('unmet');
    expect(gloves).toMatchObject({ done: false, state: null, control: null });
    expect(listed(rankGoals(goalsFor(open))).find((goal) => goal.id === 'unlock:barrows-gloves').group).not.toBe('unknown');
    // With the parts done the coins are no lasting requirement: had or not known, never not had.
    const finished = { ...base, manual: { ...base.manual, quests: { ...base.manual.quests, ...Object.fromEntries(parts.map((part) => [part, 'FINISHED'])) } } };
    const done = byId(goalsFor(finished), 'unlock:barrows-gloves');
    expect(done.leaves.find((leaf) => leaf.req.t === 'quest').status).toBe('met');
    expect(done.done).not.toBe(false);
    // Without any state of the quest: not known, as before.
    expect(byId(goalsFor(base), 'unlock:barrows-gloves').done).toBeNull();
  });

  it('goals: the Slayer task is a goal of its own while one is on', () => {
    const account = goalAccount('mid', 'full');
    const task = { state: 'task', task: { name: 'Blue Dragons', amount: 87, wikiPage: 'Slayer task/Blue dragons' } };
    const goals = goalsFor(account, { task });
    expect(byId(goals, 'slayer:current')).toMatchObject({
      type: 'slayer', title: 'Blue Dragons', done: false, leaves: [], extra: [reason('GOAL_SLAYER', { name: 'Blue Dragons', amount: 87 })],
    });
    expect(goalsFor(account, { task: { state: 'noTask', task: null } }).some((goal) => goal.type === 'slayer')).toBe(false);
  });
});

// A set of goals made for the test: invented quests of skill levels, on an account with Agility 60
// and Thieving 50 at the xp of those levels.
describe('goals: the line of what is missing', () => {
  it('goals: missingWords says how far the account is, and that an item was not found', () => {
    const unit = (leaf, choice = null) => ({ status: 'unmet', text: leaf.reason.params.text, leaves: [leaf], choice });
    const leafOf = (req, text, more = {}, params = {}) => ({ req, reason: reason('REQ_MISSING', { text, ...params }), gap: null, ...more });
    expect(missingWords(unit(leafOf({ t: 'qp', points: 343 }, '343 quest points', {}, { have: 303 })))).toBe('343 quest points (you have 303)');
    expect(missingWords(unit(leafOf({ t: 'qp', points: 343 }, '343 quest points')))).toBe('343 quest points');
    expect(missingWords(unit(leafOf({ t: 'ca', tier: 'Hard' }, 'Hard Combat Achievements', { gap: 168 })))).toBe('Hard Combat Achievements (168 more points)');
    expect(missingWords(unit(leafOf({ t: 'ca', tier: 'Hard' }, 'Hard Combat Achievements', { gap: 1 })))).toBe('Hard Combat Achievements (1 more point)');
    expect(missingWords(unit(leafOf({ t: 'item', anyOf: [1], names: ['Mimic'] }, 'Mimic')))).toBe('Mimic (item not found)');
    expect(missingWords(unit(leafOf({ t: 'quest', quest: 'Test Quest One' }, 'Test Quest One')))).toBe('Test Quest One');
    // A choice is named by its ways, whatever the account has of them.
    expect(missingWords(unit(leafOf({ t: 'skill', skill: 'agility', level: 65 }, 'Agility 65 or Rope', {}, { have: 60 }), { key: 'choice:0' }))).toBe('Agility 65 or Rope');
  });
});

describe('goals: skill goals', () => {
  const skill = (name, level) => ({ t: 'skill', skill: name, level });
  const all = (...of) => ({ t: 'all', of });
  const entry = (name, requires, soft = null) => ({
    key: questKey(name), page: name, name, parent: null, members: true, qp: 1, difficulty: 'Novice', length: 'Short',
    requires, soft, toStart: [], items: [], enemies: [], start: null, ironman: null,
  });
  const quests = [
    entry('Test Quest One', all(skill('agility', 65))),
    // A higher level of the same skill: not the lowest, so no goal of its own.
    entry('Test Quest Two', all(skill('agility', 70))),
    // Two skills missing: no level alone completes it.
    entry('Test Quest Three', all(skill('agility', 65), skill('thieving', 60))),
    // Two levels of one skill: the higher is the one that completes it.
    entry('Test Quest Four', all(skill('agility', 63), skill('agility', 65))),
    // A quest the catalogue does not know, of no state: not known, and not one only the user answers.
    entry('Test Quest Five', all(skill('agility', 65), { t: 'quest', quest: 'Test Quest Unlisted' })),
    entry('Test Quest Six', all(skill('thieving', 55))),
    // A line only the user can confirm does not keep the level from completing it.
    entry('Test Quest Seven', all(skill('agility', 65), { t: 'manual', text: 'Reach 30 test kills' })),
    // Not known to be done: it counts for no skill goal, though 64 would be lower.
    entry('Test Quest Eight', all(skill('agility', 64))),
    // Advice does not count: its soft level is no last missing leaf.
    entry('Test Quest Nine', all(skill('agility', 50)), all(skill('agility', 62))),
  ];
  const catalogue = {
    quests, byKey: new Map(quests.map((quest) => [quest.key, quest])), questPoints: null, questParts: {}, guide: null, unlocks: null, diaries: [], caTiers: null, caTasks: null, milestones: [],
  };
  const states = Object.fromEntries(quests.filter((quest) => quest.name !== 'Test Quest Eight').map((quest) => [quest.name, 'NOT_STARTED']));
  const account = accountWith({
    skills: { agility: { level: 60, xp: xpForLevel(60), rank: null }, thieving: { level: 50, xp: xpForLevel(50), rank: null } },
    quests: states,
  });
  const reqCtx = { account, counts: new Map(), complete: false, kcOf: () => null, onTaskFor: () => 'unknown' };
  const goals = buildGoals({ account, catalogue, rows: [], entries: [], task: null, reqCtx });

  it('goals: a skill goal is the last missing leaf of every goal it names, at the lowest such level', () => {
    const skills = goals.filter((goal) => goal.type === 'skill');
    expect(skills.map((goal) => [goal.id, goal.title, goal.basis.completes])).toEqual([
      ['skill:agility', 'Agility 65', ['quest:test-quest-one', 'quest:test-quest-four', 'quest:test-quest-seven']],
      ['skill:thieving', 'Thieving 55', ['quest:test-quest-six']],
    ]);
    const agility = byId(goals, 'skill:agility');
    // 449,428 xp at 65 − 273,742 at 60 = 175,686 to go.
    expect(agility.extra[1]).toEqual(reason('GOAL_XP', { xp: 175686, skill: 'Agility', level: 65 }));
    expect(agility).toMatchObject({ requires: skill('agility', 65), status: 'unmet', done: false, line: reason('GOAL_MISSING', { items: ['Agility 65 (you have 60)'] }) });
    expect(agility.leaves[0].gap).toBe(175686);
    expect(agility.leads).toEqual(reason('GOAL_LEADS_TO', { n: 3, items: ['Test Quest One', 'Test Quest Four', 'Test Quest Seven'] }));
    // Thieving 55: 65,303 xp from 50.
    expect(byId(goals, 'skill:thieving').extra).toEqual([
      reason('GOAL_SKILL', { skill: 'Thieving', level: 55, items: ['Test Quest Six'] }),
      reason('GOAL_XP', { xp: 65303, skill: 'Thieving', level: 55 }),
    ]);
    // Without the experience the level stands, and no GOAL_XP.
    const noXp = accountWith({ skills: { agility: { level: 60, xp: null, rank: null }, thieving: { level: 50, xp: null, rank: null } }, quests: states });
    const bare = buildGoals({ account: noXp, catalogue, reqCtx: { ...reqCtx, account: noXp } });
    expect(byId(bare, 'skill:agility').extra.map((said) => said.code)).toEqual(['GOAL_SKILL']);
  });

  it('goals: an unknown manual leaf does not block a skill goal, and GOAL_SKILL names it in confirm', () => {
    expect(byId(goals, 'skill:agility').extra[0]).toEqual(reason('GOAL_SKILL', {
      skill: 'Agility', level: 65, items: ['Test Quest One', 'Test Quest Four', 'Test Quest Seven'], confirm: ['Reach 30 test kills'],
    }));
  });

  it('goals: no skill goal comes from a goal whose done is null', () => {
    expect(byId(goals, 'quest:test-quest-eight').done).toBeNull();
    expect(goals.filter((goal) => goal.type === 'skill').flatMap((goal) => goal.basis.completes)).not.toContain('quest:test-quest-eight');
    // Nor from one that is done.
    const done = accountWith({ skills: account.sections.skills.value, quests: { ...states, 'Test Quest Six': 'FINISHED' } });
    expect(buildGoals({ account: done, catalogue, reqCtx: { ...reqCtx, account: done } }).some((goal) => goal.id === 'skill:thieving')).toBe(false);
  });

  it('goals: building twice from the same input gives equal goals', () => {
    expect(goalsFor(goalAccount('mid', 'full'))).toEqual(goalsFor(goalAccount('mid', 'full')));
    expect(buildGoals({ account, catalogue, reqCtx })).toEqual(goals);
  });
});
