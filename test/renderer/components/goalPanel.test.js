// "What do I need" of a step's page (the stage 3b part 1 plan, D14; 5.7, 5.10), by the kind of its
// panel, drawn from the GoalDetails of the sample account (test/renderer/views/samples.js), and the
// marks, steps and bosses a page offers.
import { describe, expect, it } from 'vitest';
import { NEED_TITLE, goalPanel, panelBosses, panelGoals, panelMarks, panelSkill } from '../../../src/renderer/components/goalPanel.js';
import { gettingThere } from '../../../src/renderer/components/gettingThere.js';
import { setupPanel } from '../../../src/renderer/components/setupPanel.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { HOSTILE, HOSTILE_ESCAPED, NEXT_GOALS, NOW, count, goalDetail, setupView, slayerSetupViewFor, travelSample } from '../views/samples.js';

const draw = (detail, parts = {}, state = {}, said = []) => toString(goalPanel(detail, parts, { now: NOW, ...state }, said));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const NEED = `<section class="card goal-need"><div class="card-header"><div class="card-title">${NEED_TITLE}</div></div>`;
const sub = (title) => `<div class="goal-sub">${title}</div>`;

describe('goalPanel', () => {
  it('a quest: its requirements with their marks, its items with what was found, its enemies with the way to a boss, its start and its place in the guide', () => {
    const detail = goalDetail(NEXT_GOALS.quest);
    const { panel } = detail;
    const markup = draw(detail);

    expect(markup.startsWith(NEED)).toBe(true);
    expect(NEED_TITLE).toBe('What do I need');
    for (const title of ['Requirements', 'Items needed', 'Enemies to defeat']) expect(markup).toContain(sub(title));
    // Every requirement with its sentence; one needed to start says so.
    for (const leaf of panel.requirements) expect(markup).toContain(sentence(leaf.reason));
    expect(markup).toContain(sentence(reason('REQ_TO_START')));
    // An item in the wiki's words, indented by its place in the list, with what was found of it.
    const runes = panel.items.find((item) => item.text === '8 Death runes');
    expect(markup).toContain(`<div class="goal-item goal-depth-2">${''}`);
    expect(markup).toContain(sentence(reason('QUEST_ITEM_TEXT', { text: runes.text })));
    expect(markup).toContain(`<div class="goal-item-marks"><div class="reason reason-quiet reason-info"><span class="reason-text">${sentence(runes.links[0].reason)}`);
    // An enemy the boss list has is one click from its setup.
    const vardorvis = panel.enemies.find((enemy) => enemy.bossKey === 'vardorvis');
    expect(markup).toContain(`${sentence(vardorvis.reason)}</span><span class="reason-src reason-src-wiki" role="img" aria-label="Wiki" title="Wiki"></span></div><button type="button" class="btn btn-sm" data-action="goal-boss" data-boss="vardorvis">Setup</button>`);
    expect(count(markup, 'data-action="goal-boss"')).toBe(panel.enemies.filter((enemy) => enemy.bossKey !== null).length);
    expect(panelBosses(detail)).toEqual(['vardorvis', 'the-leviathan', 'duke-sucellus', 'the-whisperer']);
    // Its start and its place in the guide, and its length: in full.
    for (const line of [panel.start, panel.guide, panel.length]) expect(markup).toContain(`<span class="reason-text">${sentence(line)}</span><span class="reason-tag">`);
    // What the summary of the page says already is not said again.
    const said = draw(detail, {}, {}, [panel.length]);
    expect(count(said, sentence(panel.length))).toBe(0);
    expect(count(markup, sentence(panel.length))).toBe(1);
  });

  it('a diary tier: its requirements with their notes, the rewards that matter in sight and the rest behind a fold', () => {
    const detail = goalDetail(NEXT_GOALS.diary);
    const { panel } = detail;
    const matter = panel.rewards.filter((entry) => entry.matters !== null);
    const others = panel.rewards.filter((entry) => entry.matters === null);
    expect(matter.length).toBeGreaterThan(0);
    expect(others.length).toBeGreaterThan(0);

    const closed = draw(detail);
    for (const entry of matter) {
      expect(closed).toContain(sentence(entry.reason));
      expect(closed).toContain(sentence(entry.matters));
    }
    expect(closed).toContain(`<button type="button" class="fold-toggle" id="fold-diaryRewards" data-action="fold" data-fold="diaryRewards" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Other rewards (${others.length})</button>`);
    for (const entry of others) expect(closed).not.toContain(sentence(entry.reason));
    const open = draw(detail, {}, { folds: { diaryRewards: true } });
    for (const entry of others) expect(open).toContain(sentence(entry.reason));
    // Each reward at its level of the wiki's list (a bullet that ends in a colon holds those below it
    // since the review of the built work, finding 12).
    for (const entry of panel.rewards) expect(open).toContain('<div class="goal-reward goal-depth-' + entry.depth + '">');
    // The wiki's word on a boost, under its level.
    expect(closed).toContain(sentence(reason('REQ_BOOSTABLE', { skill: 'Construction', boostable: false })));
  });

  it('the Combat Achievement tier: the points held and needed, and the bosses with open tasks of it, each with its setup', () => {
    const detail = goalDetail(NEXT_GOALS.ca);
    const { panel } = detail;
    const markup = draw(detail);

    expect(markup).toContain(sentence(reason('CA_POINTS', { points: panel.points })));
    expect(markup).toContain(sentence(reason('CA_NEXT', { need: panel.need, tier: panel.tier })));
    expect(panel).toMatchObject({ points: 259, need: 177, tier: 'Hard', tasksKnown: true });
    expect(markup).toContain(sub('Bosses with open tasks of this tier'));
    const [first] = panel.bosses;
    expect(markup).toContain(`<div class="goal-boss"><span class="goal-boss-name">${first.name}</span><span class="badge badge-green">Ready</span>`);
    expect(markup).toContain(sentence(reason('CA_GROUP_LEFT', { n: first.open, points: first.points })));
    expect(markup).toContain(`data-action="goal-boss" data-boss="${first.key}">Setup</button>`);
    expect(panelBosses(detail)).toEqual(panel.bosses.filter((boss) => boss.activityId !== null).map((boss) => boss.key));
    // A threshold that is not known is said so, not as a number.
    const unknown = draw({ ...detail, panel: { ...panel, need: null } });
    expect(unknown).toContain(sentence(reason('CA_THRESHOLD_UNKNOWN', { tier: 'Hard' })));
    expect(unknown).not.toContain('more for the Hard tier');
  });

  it('a milestone: whether it is known to be had, its requirements, its bosses and its items with a price where one is known', () => {
    const cape = goalDetail(NEXT_GOALS.unlock);
    const markup = draw(cape);
    expect(cape.goal.done).toBeNull();
    expect(markup).toContain(sentence(reason('GOAL_STATE_UNKNOWN', { kind: 'unlock' })));
    expect(markup).toContain(`${sub('Bosses')}<div class="goal-bosses"><div class="goal-boss"><span class="goal-boss-name">TzKal-Zuk</span><button type="button" class="btn btn-sm" data-action="goal-boss" data-boss="tzkal-zuk">Setup</button></div></div>`);
    expect(panelBosses(cape)).toEqual(['tzkal-zuk']);
    // An item without a price has none shown.
    expect(markup).toContain('<li class="goal-price-item">Infernal cape</li>');

    const mask = draw(goalDetail(NEXT_GOALS.priced));
    expect(mask).toContain('<li class="goal-price-item">Black mask<span class="rec-price">about 855K</span></li>');
    expect(mask).toContain('<li class="goal-price-item">Slayer helmet</li>');
  });

  it('a skill: the steps the level completes, each with its title and what it needs besides the level', () => {
    const detail = goalDetail(NEXT_GOALS.skill);
    const markup = draw(detail);
    const [step] = detail.panel.completes;

    expect(step.id).toBe('diary:morytania:hard');
    expect(markup).toContain(sub('What this level completes'));
    expect(markup).toContain(`<button type="button" class="goal-name" data-action="open-goal" data-goal="${step.id}">${step.title}</button><span class="goal-type">Achievement Diary</span>`);
    expect(panelGoals(detail)).toEqual([step.id]);
    // Its other leaves, the Agility level not among them; the one only the user can confirm, with
    // "I have this".
    const agility = step.leaves.find((leaf) => leaf.req.t === 'skill' && leaf.req.skill === 'agility');
    expect(markup).not.toContain(sentence(agility.reason));
    const confirm = step.leaves.find((leaf) => leaf.mark !== null);
    expect(markup).toContain(`id="goal-step-0-mark-${step.leaves.filter((leaf) => leaf !== agility).indexOf(confirm)}" data-action="progress-mark" data-mark="${confirm.mark.id}"`);
    expect(panelMarks(detail)).toContain(confirm.mark.id);
  });

  it('a skill: the way to its setup, for a skill that is not trained by fighting', () => {
    const detail = goalDetail(NEXT_GOALS.skill);
    expect(panelSkill(detail)).toBe('agility');
    const button = '<button type="button" class="btn btn-sm" data-action="goal-skill" data-skill="agility">Agility setup</button>';
    expect(count(draw(detail), button)).toBe(1);
    expect(draw(detail).indexOf(button)).toBeLessThan(draw(detail).indexOf(sub('What this level completes')));

    // Slayer and the combat skills have their gear in the Slayer and the Bosses view.
    for (const skill of ['slayer', 'attack', 'nothing', undefined]) {
      const fighting = { ...detail, panel: { ...detail.panel, skill } };
      expect(panelSkill(fighting)).toBeNull();
      expect(draw(fighting)).not.toContain('goal-skill');
    }
    expect(panelSkill(goalDetail(NEXT_GOALS.quest))).toBeNull();
    expect(panelSkill(null)).toBeNull();
  });

  it('a boss: the readiness lists of its row, then Getting there and the setup, as the Bosses view draws them; a setup or a way that failed leaves the other', () => {
    const detail = goalDetail(NEXT_GOALS.boss);
    const setup = setupView('bank');
    const travel = travelSample('boss');
    const setupState = { now: NOW, onTask: false, bring: true };
    const travelState = { now: NOW, open: {} };
    const markup = draw(detail, { setup, travel }, { setup: setupState, travel: travelState });

    // The lists of the row that hold something, under the headings of the Bosses view; a list
    // without a sentence has no heading.
    const lists = [['blockers', 'Missing'], ['unknowns', 'Unknown'], ['cautions', 'Watch out'], ['positives', 'In your favour']];
    expect(lists.filter(([field]) => detail.panel.row[field].length > 0).length).toBeGreaterThan(0);
    for (const [field, title] of lists) {
      expect(markup.includes(sub(title)), title).toBe(detail.panel.row[field].length > 0);
      for (const line of detail.panel.row[field]) expect(markup).toContain(sentence(line));
    }
    // Getting there, then the setup: you travel before you fight.
    const way = toString(gettingThere(travel, travelState));
    const card = `<section class="card"><div class="card-header"><div class="card-title">Setup</div></div>${toString(setupPanel(setup, setupState))}</section>`;
    expect(markup).toContain(way);
    expect(markup).toContain(card);
    expect(markup.indexOf(way)).toBeLessThan(markup.indexOf(card));
    expect(panelBosses(detail)).toEqual(['vorkath']);

    // Each part that failed says so, and the other stays.
    const noSetup = draw(detail, { setup: null, setupFailed: true, travel }, { travel: travelState });
    expect(noSetup).toContain('The setup of this step could not be shown because of an error in GearScape.');
    expect(noSetup).toContain(way);
    const noWay = draw(detail, { setup, travelFailed: true }, { setup: setupState });
    expect(noWay).toContain(card);
    expect(noWay).toContain(toString(gettingThere(null, { now: NOW }, { failed: true })));
    // A boss without a gear table says so in the place of the setup, unless the data is still missing.
    const bare = { ...detail, panel: { ...detail.panel, row: { ...detail.panel.row, hasSetup: false } } };
    expect(draw(bare)).toContain('<div class="note-box">The wiki has no gear table for this boss.</div>');
    expect(draw(bare, { missing: ['gear-tables'] })).not.toContain('no gear table');
  });

  it('the Slayer task: the setup the Slayer view shows, without the on-task switch, and its Getting there', () => {
    const detail = goalDetail(NEXT_GOALS.slayer);
    expect(detail.panel).toEqual({ kind: 'slayer', activityId: 'slayer:blue dragons', travelId: 'slayer:blue dragons', monster: null });
    const setup = slayerSetupViewFor('Blue Dragons');
    const travel = travelSample('grouped', { id: 'slayer:blue dragons' });
    const markup = draw(detail, { setup, travel }, { setup: { now: NOW }, travel: { now: NOW, open: {} } });

    expect(markup).toContain(toString(setupPanel({ ...setup, taskSwitch: false }, { now: NOW })));
    expect(markup).toContain(toString(gettingThere(travel, { now: NOW, open: {} })));
    // No card of its own: what it needs is the setup and the way there.
    expect(markup).not.toContain(NEED);
  });

  it('draws nothing for a page without a panel of a known kind, and escapes what comes from the wiki', () => {
    for (const detail of [null, {}, { panel: null }, { panel: { kind: 'other' } }]) expect(draw(detail)).toBe('');
    const detail = goalDetail(NEXT_GOALS.ca);
    const hostile = draw({ ...detail, panel: { ...detail.panel, bosses: [{ key: HOSTILE, name: HOSTILE, state: 'ready', activityId: HOSTILE, open: 1, points: 3 }] } });
    expect(hostile).not.toContain('<img');
    expect(count(hostile, HOSTILE_ESCAPED)).toBe(2);
  });
});
