// "What do I need" by the type of a goal (the stage 3b part 1 plan, D14; 5.7; amendment 15), built
// from the progress fixtures and the setup fixtures for the synthetic banks (goalData.js). Every
// number pinned here is worked out by hand from the fixtures, with the working beside it.
import { describe, expect, it } from 'vitest';
import { goalPanel, questItemLines } from '../../../src/shared/progress/panels.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { xpForLevel } from '../../../src/shared/skills.js';
import { bank, index } from '../setup/data.js';
import { caRows, progressSections } from './data.js';
import { goalAccount, goalCtx, goalsFor, panelCtx, progressCatalogue, withSections } from './goalData.js';

const byId = (goals, id) => {
  const found = goals.find((goal) => goal.id === id);
  if (!found) throw new Error(`no goal ${id}`);
  return found;
};
const idOf = (name) => {
  const [id] = index().idsOfName(name);
  if (id === undefined) throw new Error(`no item "${name}" in the fixture index`);
  return id;
};
const panelOf = (account, goalId, more = {}) => {
  const ctx = panelCtx(account, more);
  return goalPanel(byId(ctx.goals, goalId), progressCatalogue(), ctx);
};

// The mid bank with a few of the items Dragon Slayer II asks for: none of them is in the bank of
// the fixtures (every line of the quest finds 0 there).
const ADDED = [['Oak plank', 3], ['Swamp paste', 10], ['Hammer', 1], ['Molten glass', 5], ['Morytania legs 2', 1]];
const ds2Account = ({ complete = false } = {}) => {
  const account = goalAccount('mid', 'full');
  return withSections(account, {
    bank: { items: [...bank('mid'), ...ADDED.map(([name, qty]) => ({ id: idOf(name), qty }))] },
    ...(complete ? { inventory: { items: [] }, equipment: { items: [] } } : {}),
  });
};

describe('panels', () => {
  it('panels: Dragon Slayer II for the mid bank: each item line with its status, have and need as worked out by hand from the slices', () => {
    const panel = panelOf(ds2Account(), 'quest:dragon-slayer-ii');

    expect(panel.kind).toBe('quest');
    // The twenty bullets of the quest's items_required, each [status, have, need]. The bank holds
    // what ADDED adds and nothing else of these; the inventory and worn items are not known, so
    // what is not found is not known. "A pickaxe", "An axe", "nails" and the runes for the spells
    // link no item page (Pickaxe, Axe and Nail are pages of many items, Fire Wave a spell).
    expect(panel.items.map((line) => [line.text, line.status, line.have, line.need])).toEqual([
      ['A pickaxe', 'text', null, null],
      ['An axe', 'text', null, null],
      // 3 found of the 8 the bullet's leading number asks for.
      ['8 oak planks', 'partial', 3, 8],
      ['10 swamp paste', 'found', 10, 10],
      ['At least 12 nails of any kind (Note: Bringing more is recommended; nails may bend!)', 'text', null, null],
      ['A hammer', 'found', 1, 1],
      ['A machete', 'unknown', null, 1],
      ['A saw', 'unknown', null, 1],
      ['Catspeak amulet', 'unknown', null, 1],
      // Marked by the item it names; the Morytania legs 2 it allows carry a mark of their own.
      ['Ghostspeak amulet (Morytania Legs 2+ work)', 'unknown', null, 1],
      ['Goutweed', 'unknown', null, 1],
      ['Cut dragonstone', 'unknown', null, 1],
      // 5 found, 2 needed.
      ['2 molten glass', 'found', 5, 2],
      ['Glassblowing pipe', 'unknown', null, 1],
      ['Spade', 'unknown', null, 1],
      ['Astral rune', 'unknown', null, 1],
      ['Seal of Passage (or elite Fremennik Diary completion)', 'unknown', null, 1],
      ['Tinderbox', 'unknown', null, 1],
      ['Pestle and mortar', 'unknown', null, 1],
      ['Runes for 3 Fire Wave spells or 3 Fire Surge spells', 'text', null, null],
    ]);
    const line = (text) => panel.items.find((item) => item.text === text);
    expect(line('8 oak planks').reason).toEqual(reason('QUEST_ITEM', { text: 'Oak plank', status: 'partial', have: 3, need: 8 }));
    expect(line('10 swamp paste').reason).toEqual(reason('QUEST_ITEM', { text: 'Swamp paste', status: 'found', have: 10 }));
    expect(line('A machete').reason).toEqual(reason('QUEST_ITEM', { text: 'Machete', status: 'unknown' }));
    expect(line('Ghostspeak amulet (Morytania Legs 2+ work)').links.map((link) => [link.name, link.status, link.have])).toEqual([
      ['Ghostspeak amulet', 'unknown', null],
      ['Morytania Legs 2', 'found', 1],
    ]);
  });

  it('panels: an item line is not known while the inventory is not known, and not found once everything is', () => {
    // The mid bank of the profile has a bank and neither inventory nor worn items.
    const partial = panelOf(ds2Account(), 'quest:dragon-slayer-ii').items.find((line) => line.text === 'A machete');
    expect(partial).toMatchObject({ status: 'unknown', have: null });
    expect(goalCtx(ds2Account()).complete).toBe(false);

    // With an empty inventory and nothing worn every place is known: not found, 0 found.
    const whole = panelOf(ds2Account({ complete: true }), 'quest:dragon-slayer-ii').items;
    expect(whole.find((line) => line.text === 'A machete')).toMatchObject({ status: 'notFound', have: 0, need: 1 });
    expect(whole.find((line) => line.text === 'A machete').reason).toEqual(reason('QUEST_ITEM', { text: 'Machete', status: 'notFound' }));
    // What was found stays found.
    expect(whole.find((line) => line.text === 'A hammer')).toMatchObject({ status: 'found', have: 1 });
  });

  it('panels: a link to a page that is no item is text', () => {
    const items = panelOf(ds2Account(), 'quest:dragon-slayer-ii').items;
    const pickaxe = items.find((line) => line.text === 'A pickaxe');
    expect(pickaxe).toEqual({ text: 'A pickaxe', depth: 1, status: 'text', have: null, need: null, reason: reason('QUEST_ITEM_TEXT', { text: 'A pickaxe' }), links: [] });
    // A diary named in a line is no item: only the Seal of Passage is marked.
    expect(items.find((line) => line.text.startsWith('Seal of Passage')).links.map((link) => link.name)).toEqual(['Seal of Passage']);
    // Without an index nothing is an item.
    expect(questItemLines([{ text: '8 oak planks', links: [{ title: 'Oak plank', need: 8 }], depth: 1 }], {})[0].status).toBe('text');
  });

  it('panels: an enemy that is a boss of the catalogue carries its key', () => {
    const panel = panelOf(ds2Account(), 'quest:dragon-slayer-ii');
    // Fifteen enemies; Vorkath is a boss of the boss list, the dragons, Spawn, Robert the Strong
    // and Galvek are not.
    expect(panel.enemies).toHaveLength(15);
    expect(panel.enemies[0]).toEqual({ reason: reason('QUEST_ENEMY', { text: 'Vorkath (level 392)' }), bossKey: 'vorkath' });
    expect(panel.enemies.slice(1).every((enemy) => enemy.bossKey === null)).toBe(true);

    // The quest's start, place in the guide, length and rewards.
    expect(panel.start).toEqual(reason('QUEST_START', { text: "Talk to Alec Kincade outside the Myths' Guild" }));
    // Row 228 of the 238 rows of the fixture guide.
    expect(panel.guide).toEqual(reason('QUEST_GUIDE', { at: 228, total: 238 }));
    expect(panel.length).toEqual(reason('QUEST_LENGTH', { difficulty: 'Grandmaster', length: 'Very Long' }));
    expect(panel.rewards).toEqual([byId(goalsFor(ds2Account()), 'quest:dragon-slayer-ii').rewards]);
    expect(panel.ironman).toBeNull();
    expect(panel.wikiPage).toBe('Dragon Slayer II');
    // The leaves the wiki marks as needed to start the quest.
    expect(panel.toStart.length).toBeGreaterThan(0);
    expect(panel.toStart.every((key) => panel.requirements.find((leaf) => leaf.key === key).notes.some((note) => note.code === 'REQ_TO_START'))).toBe(true);
  });

  it('panels: the guide says where a quest is not listed, never for a quest with parts; the ironman notes for the ironman modes', () => {
    const account = goalAccount('mid', 'full');
    // Barbarian Training, a miniquest, is no row of the fixture guide; Recipe for Disaster stands
    // there by its ten parts.
    expect(panelOf(account, 'quest:barbarian-training').guide).toEqual(reason('QUEST_NOT_IN_GUIDE'));
    expect(panelOf(account, 'quest:recipe-for-disaster').guide).toBeNull();
    expect(panelOf(account, 'quest:recipe-for-disaster-evil-dave').guide).toEqual(reason('QUEST_GUIDE', { at: 120, total: 238 }));

    const iron = { ...account, mode: 'ironman' };
    const doric = panelOf(iron, "quest:doric-s-quest");
    expect(doric.ironman.code).toBe('QUEST_IRONMAN');
    expect(doric.ironman.params.text).toMatch(/^A method of obtaining iron ore/);
    expect(panelOf(account, "quest:doric-s-quest").ironman).toBeNull();
  });

  it('panels: a diary tier lists DIARY_PREVIOUS where an earlier tier is not done, and DIARY_LEVELS_NOTE beside a forQuest level', () => {
    const account = goalAccount('mid', 'full');
    // The mid bank has done no tier of the Western Provinces (sections.json).
    const hard = panelOf(account, 'diary:western-provinces:hard');
    expect(hard).toMatchObject({ kind: 'diary', area: 'Western Provinces', tier: 'hard', wikiPage: 'Western Provinces Diary' });
    expect(hard.previous).toEqual(reason('DIARY_PREVIOUS', { tiers: ['Easy', 'Medium'] }));
    // Easy and Medium of Morytania are done: Hard has no earlier tier left.
    expect(panelOf(account, 'diary:morytania:hard').previous).toBeNull();
    expect(panelOf(account, 'diary:western-provinces:easy').previous).toBeNull();
    // Without diaries no earlier tier is known not to be done.
    expect(panelOf(goalAccount('mid', 'noExporter'), 'diary:western-provinces:hard').previous).toBeNull();

    // The levels of the tier's skill table that no task of it names (the reader's forQuest:
    // Agility, Smithing, Herblore, Cooking, Crafting, Magic and Fletching) carry the note; the others do not.
    const forQuest = progressCatalogue().diaries.find((area) => area.area === 'Western Provinces').tiers.hard.forQuest;
    expect(forQuest).toEqual(['agility', 'smithing', 'herblore', 'cooking', 'crafting', 'magic', 'fletching']);
    const noted = hard.requirements.filter((leaf) => leaf.notes.some((note) => note.code === 'DIARY_LEVELS_NOTE')).map((leaf) => leaf.req.skill);
    expect(noted).toEqual(forQuest);

    // Rewards: every bullet, those that matter first. Western banner 3 is no milestone and no way to
    // travel; the Western Provinces Hard rewards name the Teleport crystal, an item method of
    // transports.json.
    expect(hard.rewards[0].matters).toEqual(reason('DIARY_REWARD_TRAVEL', { item: 'Teleport crystal' }));
    expect(hard.rewards.filter((reward) => reward.matters !== null)).toHaveLength(1);
    // Ten bullets, the banner's two below it in its own (the review of the built work, finding 12).
    expect(hard.rewards).toHaveLength(8);
  });

  it('panels: the Combat Achievement panel lists the bosses with open tasks of its tier, with their states', () => {
    const account = goalAccount('mid', 'full');
    const panel = panelOf(account, 'ca:hard');
    // 259 points, 177 short of Hard (goals.test.js).
    expect(panel).toMatchObject({ kind: 'ca', tier: 'Hard', points: 259, need: 177, tasksKnown: true, notes: [] });

    // Worked out by itself: the Hard tasks of the bucket not among the 30 the mid bank has done,
    // by the group of each in the catalogue. 89 − 30 = 59 open, 3 points each.
    const done = new Set(progressSections('mid').caDone.Hard);
    const open = caRows().filter((row) => row.tier === 'Hard' && !done.has(row.id)).map((row) => row.id);
    expect(open).toHaveLength(59);
    const byGroup = new Map();
    for (const [key, tasks] of progressCatalogue().caByGroup) {
      const n = tasks.filter((task) => open.includes(task.id)).length;
      if (n > 0) byGroup.set(key.startsWith('monster:') ? null : key, (byGroup.get(key) ?? 0) + n);
    }
    expect(panel.bosses.reduce((sum, boss) => sum + boss.open, 0)).toBe(59);
    for (const boss of panel.bosses.filter((candidate) => candidate.key !== null)) {
      expect(boss.open, boss.key).toBe(byGroup.get(boss.key));
      expect(boss.points, boss.key).toBe(boss.open * 3);
    }
    // Ready bosses first, then those of caution, then the rest; each with its row's state.
    const rows = panelCtx(account).rows;
    for (const boss of panel.bosses.filter((candidate) => candidate.key !== null && rows.some((row) => row.key === candidate.key))) {
      const row = rows.find((candidate) => candidate.key === boss.key);
      expect(boss, boss.key).toMatchObject({ state: row.state, activityId: row.activityId });
    }
    const places = panel.bosses.map((boss) => (boss.state === 'ready' ? 0 : boss.state === 'caution' ? 1 : 2));
    expect([...places].sort((a, b) => a - b)).toEqual(places);
    expect(panel.bosses[0]).toEqual({ key: 'amoxliatl', name: 'Amoxliatl', state: 'ready', activityId: 'boss:amoxliatl', open: 5, points: 15 });

    // Without the task list: every boss with tasks of the tier, nothing open known.
    const tiersOnly = panelOf(goalAccount('mid', 'tiersOnly'), 'ca:hard');
    expect(tiersOnly).toMatchObject({ tasksKnown: false, notes: [reason('CA_TASKS_OFF')] });
    expect(tiersOnly.bosses.every((boss) => boss.open === null && boss.points === null)).toBe(true);
    expect(tiersOnly.bosses.length).toBeGreaterThan(panel.bosses.length);
  });

  it('panels: a milestone whose have is not known says GOAL_STATE_UNKNOWN of the kind unlock; one had says how', () => {
    const account = goalAccount('mid', 'full');
    // Piety: its requirements met, its prayer not known to be unlocked (goals.test.js).
    const piety = panelOf(account, 'unlock:piety');
    expect(piety).toMatchObject({ kind: 'unlock', have: reason('GOAL_STATE_UNKNOWN', { kind: 'unlock' }), wikiPage: 'Piety' });
    // The Fire cape is found in the mid bank; the kill of TzTok-Jad it needs is a boss of the list.
    const fire = panelOf(account, 'unlock:fire-cape');
    expect(fire.have).toEqual(reason('MILESTONE_HAVE', { how: 'found' }));
    expect(fire.bosses).toEqual([{ key: 'tztok-jad', name: 'TzTok-Jad', activityId: 'boss:tztok-jad' }]);
    // Protect from Melee has no item of its own: had once Prayer 43 is met.
    expect(panelOf(account, 'unlock:protect-from-melee').have).toEqual(reason('MILESTONE_HAVE', { how: 'quest' }));
    // Not had (Rigour: Prayer 74, the bank has 70): its line says what is missing, nothing here.
    expect(panelOf(account, 'unlock:rigour').have).toBeNull();
    // Marked by hand.
    const marked = goalAccount('mid', 'full', { manual: { unlocks: { 'progress:milestone:piety': true } } });
    expect(panelOf(marked, 'unlock:piety').have).toEqual(reason('MILESTONE_HAVE', { how: 'marked' }));
    // An item of the tree with its price: the Dragon scimitar's of the fixture prices, a midpoint.
    const scimitar = panelOf(account, 'unlock:dragon-scimitar');
    expect(scimitar.items).toEqual([{ name: 'Dragon scimitar', price: 60387.5 }]);
    expect(panelOf(account, 'unlock:barrows-gloves').items).toEqual([{ name: 'Barrows gloves', price: null }]);
  });

  it("panels: a boss goal's panel carries its row and activity id; the Slayer goal's the task's shown activity; a skill goal the goals it completes", () => {
    const account = goalAccount('mid', 'full');
    const ctx = panelCtx(account);
    const learn = ctx.goals.find((goal) => goal.type === 'bossLearn');
    const key = learn.id.slice('learn:'.length);
    const panel = goalPanel(learn, progressCatalogue(), ctx);
    expect(panel).toEqual({ kind: 'bossLearn', row: ctx.rows.find((row) => row.key === key), activityId: `boss:${key}` });

    // A SlayerView of the test: the task shows the activity of the choice stored for it, and
    // Getting there is the task's own, as the Slayer view asks it (travelId).
    const task = { state: 'task', task: { name: 'Test Wyrms', amount: 5, activityId: 'slayer:Test Wyrms', shown: 'monster:test-wyrm' } };
    const slayerCtx = panelCtx(account, { goals: goalsFor(account, { task }), task });
    expect(goalPanel(byId(slayerCtx.goals, 'slayer:current'), progressCatalogue(), slayerCtx)).toEqual({ kind: 'slayer', activityId: 'monster:test-wyrm', travelId: 'slayer:Test Wyrms', monster: null });
    // A task without an activity (a boss task whose boss is not named yet) has neither.
    const unnamed = { state: 'bossUnnamed', task: { name: 'Boss', amount: 5, activityId: null } };
    const unnamedCtx = panelCtx(account, { goals: goalsFor(account, { task: unnamed }), task: unnamed });
    expect(goalPanel(byId(unnamedCtx.goals, 'slayer:current'), progressCatalogue(), unnamedCtx)).toEqual({ kind: 'slayer', activityId: null, travelId: null, monster: null });

    // Agility 71 completes Hard Morytania; the bank has Agility 70 at its level's own xp.
    const skill = goalPanel(byId(ctx.goals, 'skill:agility'), progressCatalogue(), ctx);
    expect(skill).toMatchObject({ kind: 'skill', skill: 'agility', level: 71, have: 70, xpGap: xpForLevel(71) - xpForLevel(70) });
    expect(skill.xpGap).toBe(76818);
    expect(skill.completes.map((goal) => goal.id)).toEqual(['diary:morytania:hard']);
  });

  it('panels: a goal of no known type has no panel', () => {
    expect(goalPanel({ type: 'other', id: 'other:x' }, progressCatalogue(), {})).toBeNull();
    expect(goalPanel(null, progressCatalogue(), {})).toBeNull();
  });
});
