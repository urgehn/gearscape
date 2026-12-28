// The Skilling view: the grid of the skills, one skill with the setups it offers, and the setup
// GearScape shows for the one picked (stage 3b part 2 plan, 5.2 to 5.4, task 4).
import { describe, expect, it, vi } from 'vitest';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { setupPanel } from '../../../src/renderer/components/setupPanel.js';
import { focusSelector } from '../../../src/renderer/frame.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import skilling, { SMOKE_SKILLING_SIGHT, openSkillPatch } from '../../../src/renderer/views/skilling.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { SKILLING_SKILLS, skillIconUrl } from '../../../src/shared/skills.js';
import {
  HOSTILE, HOSTILE_ESCAPED, NOW, SKILLING_KINDS, count, fakeContext, seenIn, skillViewFor, skillingSample, skillingSetupViewFor, skillingState, skillsViewFor,
} from './samples.js';

// The id of the sample account, which every sample is built for.
const ACCOUNT = '-1234567890123456789';
// The doll adds a class to the panel; in the full list it has none.
const PANEL = '<div class="setup-panel';
const OPEN = { shared: { folds: { skillPlaces: true } } };

const render = (data, state = {}) => toString(skilling.render(data, { now: NOW, ...state }));
// A sample on the state it is shown with.
const shown = (kind, state = {}) => render(skillingSample(kind), { ...skillingState(kind), ...state });
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const words = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
// The tiles of the grid: the attributes of the button and what it holds.
const tiles = (markup) => [...markup.matchAll(/<button type="button" class="skill-tile"([^>]*)>([\s\S]*?)<\/button>/g)].map(([, tag, body]) => ({ tag, body }));
const tileOf = (markup, key) => tiles(markup).find(({ tag }) => tag.includes(`data-skill="${key}"`));
// The positions that pick a setup: [id, activity, pressed, its words].
const choices = (markup) => [...markup.matchAll(/<button type="button" class="setup-seg setup-pick" id="(skilling-choice-\d+)" data-action="skilling-choose" data-choice="([^"]*)" aria-pressed="(true|false)"[^>]*>([\s\S]*?)<\/button>/g)]
  .map(([, id, choice, pressed, body]) => [id, choice, pressed, words(body)]);
// Those of the row, and those behind "More places".
const inRow = (markup) => choices(markup.match(/<div class="slayer-choices"[\s\S]*?<\/div>/)?.[0] ?? '');
const inMore = (markup) => choices(markup.match(/<div class="setup-more-list" role="group" aria-label="More places">[\s\S]*?<\/div>/)?.[0] ?? '');

// window.gearscape as far as the view uses it. skilling.list answers with `list`, skilling.get with
// `skill` and setup.get with `setup`, or throws the one that is an Error; a function is asked with the
// arguments of the call.
function fakeApi({ list = null, skill = null, setup = null } = {}) {
  const settings = { setupMode: 'bank' };
  const answer = (value) => vi.fn(async (...args) => {
    const given = typeof value === 'function' ? value(...args) : value;
    if (given instanceof Error) throw given;
    return given;
  });
  return {
    skilling: { list: answer(list), get: answer(skill) },
    setup: { get: answer(setup), choose: vi.fn(async () => true) },
    settings: { get: vi.fn(async () => structuredClone(settings)), set: vi.fn(async (patch) => Object.assign(settings, patch)) },
    account: { setManual: vi.fn(async () => null) },
  };
}

async function quietly(run) {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const value = await run();
    return { value, lines: logged.mock.calls.map((call) => call.map(String).join(' ')) };
  } finally {
    logged.mockRestore();
  }
}

describe('skilling view', () => {
  it('is the view the contract describes', () => {
    expect(skilling.id).toBe('skilling');
    expect(skilling.title).toBe('Skilling');
    expect(skilling.reloadOn).toEqual(['data-status']);
    // The actions of the setup have the names they have in the other views that draw one.
    expect(Object.keys(skilling.actions)).toEqual([
      'open-skill', 'close-skill', 'skilling-choose',
      'setup-mode', 'setup-variant', 'setup-details', 'setup-toggle', 'setup-unusable', 'setup-inventory', 'setup-risk',
      'market-answer', 'market-open',
    ]);
    expect(skilling.inputs).toEqual({});
    expect(skilling.smoke).toBeTypeOf('function');
  });

  describe('the grid', () => {
    it('skilling view: no account', () => {
      const markup = shown('noAccount');

      expect(markup).toContain('<div class="note-box connect-pointer">The skills of an account and what to wear for each are shown here once an account is connected.');
      expect(markup).toContain('data-action="nav" data-view="dashboard"');
      expect(markup).not.toMatch(/skill-tile|setup-panel/);
    });

    it('skilling view: seventeen skills, each one button with its icon, level, tool and places', () => {
      const markup = shown('grid');

      expect(tiles(markup)).toHaveLength(17);
      expect(tiles(markup).map(({ tag }) => tag.match(/ data-skill="([^"]*)"/)[1]).sort()).toEqual([...SKILLING_SKILLS].sort());
      const mining = tileOf(markup, 'mining');
      expect(mining.tag).toBe(' id="skill-mining" data-action="open-skill" data-skill="mining" aria-label="Mining, level 65, 5 places, Rune pickaxe"');
      expect(mining.body).toContain(`<img class="skill-tile-icon" src="${skillIconUrl('Mining')}" alt=""`);
      expect(mining.body).toContain('<span class="skill-tile-tool" title="Rune pickaxe"><img class="item-icon" src="https://oldschool.runescape.wiki/images/Rune_pickaxe.png"');
      expect(words(mining.body)).toBe('Mining 5 places RP 65');
      // A skill with one place, and one without a place or a tool.
      expect(words(tileOf(markup, 'cooking').body)).toContain('1 place ');
      expect(words(tileOf(markup, 'construction').body)).toMatch(/^Construction \d+$/);
      // The gear of the other seven is one line with two ways, and nothing is open.
      expect(markup).toContain('Attack, Strength, Defence, Hitpoints, Ranged, Magic and Slayer are trained by fighting.');
      expect([...markup.matchAll(/data-action="nav" data-view="([^"]*)"/g)].map((match) => match[1])).toEqual(['slayer', 'bosses']);
      expect(markup).not.toMatch(/setup-panel|skilling-choose|note-box|chip-row/);
    });

    it('skilling view: a level that is not known is a question mark, and a bank that is not known has no tool', () => {
      const list = skillsViewFor({ bank: null });
      expect(list.bank.known).toBe(false);
      expect(shown('gridUnknown')).not.toContain('skill-tile-tool');
      expect(shown('gridUnknown')).not.toContain('chip-row');

      list.skills.find((row) => row.key === 'mining').level = null;
      const markup = render({ ...skillingSample('grid'), list });
      expect(tileOf(markup, 'mining').tag).toContain('aria-label="Mining, level not known, 5 places"');
      expect(tileOf(markup, 'mining').body).toContain('<span class="skill-tile-level level-unknown">?</span>');
      list.skills.find((row) => row.key === 'mining').level = 99;
      expect(tileOf(render({ ...skillingSample('grid'), list }), 'mining').body).toContain('<span class="skill-tile-level level-max">99</span>');
    });

    it('skilling view: says what is not downloaded yet and how old an old bank is', () => {
      const markup = shown('gridOld');

      expect(markup).toContain('<div class="note-box">Some wiki data is not downloaded yet: Item names, Wiki gear tables.');
      expect(markup).toContain('<span class="chip-age">2 d ago</span>');
      expect(words(shown('gridEmpty'))).toContain('No skills The list of skills is empty.');
    });
  });

  describe('a skill', () => {
    it('skilling view: opens on its general setup, with its places to pick from', () => {
      const data = skillingSample('mining');
      const markup = shown('mining');

      expect(markup).toContain('<h2 class="boss-title">Mining</h2><span class="skill-head-level">Level 65</span>');
      const [, url] = markup.match(/data-url="([^"]*)" title="Pay-to-play Mining training on the wiki">Wiki guide<\/button>/);
      expect(url).toBe('https://oldschool.runescape.wiki/w/Pay-to-play_Mining_training');
      expect(isAllowedExternal(url)).toBe(true);
      expect(inRow(markup)).toEqual([
        ['skilling-choice-0', 'skilling:mining', 'true', 'General'],
        ['skilling-choice-1', 'skilling:volcanic-mine', 'false', 'Volcanic Mine'],
        ['skilling-choice-2', 'skilling:shooting-stars', 'false', 'Shooting Stars'],
        ['skilling-choice-3', 'skilling:blast-mine', 'false', 'Blast mine'],
        ['skilling-choice-4', 'skilling:sandstone-rocks', 'false', 'Sandstone rocks'],
      ]);
      // The panel is the one every view draws, without the switch of a Slayer task.
      expect(markup).toContain(toString(setupPanel({ ...data.setup, taskSwitch: false }, { now: NOW })));
      expect(count(markup, PANEL)).toBe(1);
      expect(markup).not.toContain('skill-tile"');
    });

    it('skilling view: a place and a boss have the way to their own page of the wiki', () => {
      const ways = (markup) => [...markup.matchAll(/data-url="([^"]*)" title="[^"]* on the wiki">([^<]*)<\/button>/g)].map(([, url, label]) => [label, url.replace('https://oldschool.runescape.wiki/w/', '')]);
      const guide = ['Wiki guide', 'Pay-to-play_Mining_training'];
      expect(ways(shown('mining'))).toEqual([guide]);
      expect(ways(shown('stars'))).toEqual([['Wiki', 'Shooting_Stars'], guide]);
      // The altar is a part of the guide of Prayer.
      expect(ways(shown('altar'))).toEqual([['Wiki guide', 'Pay-to-play_Prayer_training']]);
    });

    it('skilling view: the gear tables of a place are a second choice only where there are several', () => {
      // The row of the skill has named the place; its one table is nothing to pick from.
      expect(shown('stars')).not.toContain('setup-picker');
      expect([...shown('volcanic').matchAll(/data-action="setup-variant"/g)]).toHaveLength(2);
    });

    it('skilling view: the lines about the skill are there only when they are true', () => {
      const data = skillingSample('mining');
      const markup = shown('mining');
      for (const line of [data.skill.goal, ...data.skill.next, data.skill.house]) expect(markup).toContain(sentence(line));
      expect(markup.indexOf(sentence(data.skill.goal))).toBeLessThan(markup.indexOf(sentence(data.skill.next[0])));

      // "Recommended (wiki)" shows no bank, so nothing is said of what it does not see.
      const wiki = shown('miningWiki');
      expect(wiki).toContain(sentence(data.skill.next[0]));
      expect(wiki).not.toContain(sentence(data.skill.house));
      // At a place the tool and the outfit are those of the skill, and the goal is the skill's.
      const stars = render({ ...skillingSample('stars'), skill: data.skill }, skillingState('stars'));
      expect([data.skill.goal, ...data.skill.next, data.skill.house].map((line) => stars.includes(sentence(line)))).toEqual([false, true, true]);
      // One that is fought for uses neither.
      const fought = { ...data.skill, choices: data.skill.choices.map((each) => ({ ...each, tool: false, outfit: false })) };
      expect(render({ ...skillingSample('stars'), skill: fought }, skillingState('stars'))).not.toContain('skill-lines');

      data.skill = { ...data.skill, goal: null, next: [], house: null };
      expect(render(data, skillingState('mining'))).not.toContain('skill-lines');
      // A skill with one setup and nothing said of it has no card between its head and the setup.
      data.skill.choices = data.skill.choices.slice(0, 1);
      const bare = render(data, skillingState('mining'));
      expect(bare).not.toContain('skill-card');
      expect(bare).toContain(PANEL);
    });

    it('skilling view: places the account cannot go to yet wait behind "More places", each with what it needs', () => {
      const closed = shown('miningLow');
      expect(inRow(closed).map(([, choice]) => choice)).toEqual(['skilling:mining', 'skilling:shooting-stars', 'skilling:blast-mine', 'skilling:sandstone-rocks']);
      expect(words(closed)).toContain('More places (2)');
      expect(inMore(closed)).toEqual([]);

      const open = shown('miningLow', OPEN);
      expect(inMore(open)).toEqual([
        ['skilling-choice-1', 'skilling:volcanic-mine', 'false', 'Volcanic Mine needs Mining 50 Bone Voyage: not known'],
        ['skilling-choice-5', 'boss:zalcano', 'false', 'Zalcano needs Mining 70 Song of the Elves: not known'],
      ]);
    });

    it('skilling view: while the wiki data is on its way every setup keeps its place, and the general one is no place', () => {
      const data = skillingSample('mining');
      data.skill.choices.forEach((choice) => { choice.state = 'noTable'; });
      data.skill.missing = ['gear-tables'];
      const waiting = render(data, skillingState('mining'));
      expect(inRow(waiting)).toHaveLength(data.skill.choices.length);
      expect(waiting).not.toContain('More places');
      data.skill.missing = [];
      const none = render(data, skillingState('stars'));
      expect(inRow(none).map(([, choice]) => choice)).toEqual(['skilling:mining', 'skilling:shooting-stars']);
      expect(words(none)).toContain(`More places (${data.skill.choices.length - 1})`);
    });

    it('skilling view: a locked place that is on screen stands in the row, and once in the open list', () => {
      const closed = shown('volcanicLocked');
      expect(inRow(closed)).toContainEqual(['skilling-choice-1', 'skilling:volcanic-mine', 'true', 'Volcanic Mine needs Mining 50 Bone Voyage: not known']);
      expect(closed).toContain(PANEL);

      const open = shown('volcanicLocked', OPEN);
      expect(inRow(open).map(([id]) => id)).not.toContain('skilling-choice-1');
      expect(inMore(open)).toContainEqual(['skilling-choice-1', 'skilling:volcanic-mine', 'true', 'Volcanic Mine needs Mining 50 Bone Voyage: not known']);
    });

    it('skilling view: what is not known of a place stands under the pointer until the place is picked', () => {
      const data = skillingSample('mining');
      const stars = data.skill.choices.find((choice) => choice.activityId === 'skilling:shooting-stars');
      Object.assign(stars, { state: 'unknown', requires: [{ text: 'Mining 10', status: 'unknown' }] });
      const tag = (markup) => markup.match(/<button [^>]*data-choice="skilling:shooting-stars"[^>]*>/)[0];

      const markup = render(data, skillingState('mining'));
      expect(tag(markup)).toContain(' title="Mining 10: not known"');
      expect(inRow(markup)).toContainEqual(['skilling-choice-2', 'skilling:shooting-stars', 'false', 'Shooting Stars']);
      const picked = render(data, skillingState('stars'));
      expect(tag(picked)).not.toContain('title=');
      expect(inRow(picked)).toContainEqual(['skilling-choice-2', 'skilling:shooting-stars', 'true', 'Shooting Stars Mining 10: not known']);
    });

    it('skilling view: a place in the Wilderness says so, with the switch of its risk', () => {
      const markup = shown('altar');

      expect(inRow(markup)).toContainEqual(['skilling-choice-1', 'skilling:chaos-temple', 'true', 'Chaos Temple altar Wilderness']);
      expect(markup).toContain('id="setup-risk-switch"');
      expect(shown('stars')).not.toContain('Wilderness');
    });

    it('skilling view: an unknown bank says how to make it known, and the wiki setup is one click away', () => {
      const markup = shown('miningUnknown');

      expect(markup).toContain(sentence(reason('BANK_UNKNOWN')));
      expect(markup).toContain('data-action="setup-mode" data-mode="recommended">Show the wiki&#39;s recommendation</button>');
      expect(markup).not.toContain('skill-lines');
    });

    it('skilling view: a place without a gear table says so and offers the general setup', () => {
      const markup = shown('noTable');

      expect(markup).toContain(sentence(reason('SKILL_NO_TABLE', { place: 'Blast mine', skill: 'Mining' })));
      expect(markup).toContain('data-action="skilling-choose" data-choice="skilling:mining">Show the general setup</button>');
      expect(markup).not.toContain(PANEL);
      // A boss without one has no reason of its own; while the wiki's pages are not here nothing is claimed.
      const data = skillingSample('noTable');
      const choice = data.skill.choices.find((each) => each.activityId === 'skilling:blast-mine');
      Object.assign(choice, { note: null });
      expect(render(data, skillingState('noTable'))).toContain('<div class="note-box">The wiki has no gear table for this boss.</div>');
      expect(render({ ...data, skill: { ...data.skill, missing: ['gear-tables'] } }, skillingState('noTable'))).not.toContain('no gear table');
    });

    it('skilling view: a skill or a setup that could not be built is a notice, and the rest stays', () => {
      const skill = shown('skillFailed');
      expect(skill).toContain('This skill could not be shown because of an error in GearScape. The other skills are not affected.');
      expect(skill).toContain('<h2 class="boss-title">Mining</h2>');
      const setup = shown('setupFailed');
      expect(setup).toContain('The setup of this skill could not be shown because of an error in GearScape. The rest of the page is not affected.');
      expect(inRow(setup)).toHaveLength(5);
      expect(setup).not.toContain(PANEL);
    });

    it('skilling view: an answer for another skill, setup or account is not drawn', () => {
      const data = skillingSample('mining');
      // The state moved on while the answer was on its way.
      const late = render(data, { skill: 'fishing' });
      expect(late).toContain('<h2 class="boss-title">Fishing</h2>');
      expect(late).not.toMatch(/skilling-choose|setup-panel/);
      expect(render(data, skillingState('stars'))).not.toContain(PANEL);
      expect(render({ ...data, setup: { ...data.setup, accountId: '42' } }, skillingState('mining'))).not.toContain(PANEL);
      expect(render({ ...data, skill: { ...data.skill, accountId: '42' } }, skillingState('mining'))).not.toMatch(/skilling-choose|setup-panel/);
      // A skill the grid does not have leaves the grid on screen; a place the skill does not have its general setup.
      expect(tiles(render(data, { skill: 'attack' }))).toHaveLength(17);
      expect(render(data, { skill: 'mining', place: 'skilling:nowhere' })).toContain(PANEL);
    });

    it('skilling view: the crumb names the skill with the way back', () => {
      const data = skillingSample('mining');
      expect(skilling.crumb(data, { skill: 'mining' })).toEqual({ label: 'Mining', back: 'close-skill' });
      for (const state of [{}, { skill: 'attack' }]) expect(skilling.crumb(data, state)).toBeNull();
      expect(skilling.crumb(skillingSample('noAccount'), { skill: 'mining' })).toBeNull();
      expect(skilling.home()).toEqual({ skill: undefined, place: undefined, expanded: undefined, inventoryTab: undefined });
    });

    it('skilling view: hostile names are escaped', () => {
      for (const state of [{}, skillingState('hostile'), { ...skillingState('hostile'), ...OPEN }]) {
        const markup = render(skillingSample('hostile'), state);
        expect(markup).not.toContain(HOSTILE);
        expect(markup).toContain(HOSTILE_ESCAPED);
      }
    });
  });

  describe('loading', () => {
    it('skilling view: asks for the grid alone until a skill is open', async () => {
      const list = skillsViewFor();
      const api = fakeApi({ list });
      const state = {};

      expect(await skilling.load(api, state)).toEqual({ list, skill: null, skillFailed: false, setup: null, setupFailed: false });
      expect(state).toEqual({ accountId: ACCOUNT });
      expect(api.skilling.get).not.toHaveBeenCalled();
      expect(api.setup.get).not.toHaveBeenCalled();
      expect(await skilling.load(fakeApi(), state)).toMatchObject({ list: null });
      expect(state).toEqual({ accountId: null });
    });

    it('skilling view: asks for the open skill and the setup that is picked', async () => {
      const skill = skillViewFor('mining');
      const api = fakeApi({ list: skillsViewFor(), skill, setup: (id) => ({ activity: { id } }) });

      expect(await skilling.load(api, { accountId: ACCOUNT, skill: 'mining' })).toMatchObject({ skill, setup: { activity: { id: 'skilling:mining' } } });
      expect(await skilling.load(api, { accountId: ACCOUNT, skill: 'mining', place: 'skilling:volcanic-mine' })).toMatchObject({ setup: { activity: { id: 'skilling:volcanic-mine' } } });
      // The stored choice of the account selects the variant: none is sent.
      expect(api.setup.get.mock.calls).toEqual([['skilling:mining', null], ['skilling:volcanic-mine', null]]);
      expect(api.skilling.get.mock.calls).toEqual([['mining'], ['mining']]);
    });

    it('skilling view: another account opens on the grid', async () => {
      const api = fakeApi({ list: skillsViewFor({}, { accountId: '42' }) });
      const state = { accountId: ACCOUNT, skill: 'mining', place: 'skilling:volcanic-mine', expanded: { weapon: true }, inventoryTab: 1, shared: { folds: {} } };

      expect(await skilling.load(api, state)).toMatchObject({ skill: null });
      expect(state).toEqual({ accountId: '42', shared: { folds: {} } });
      expect(api.skilling.get).not.toHaveBeenCalled();
    });

    it('skilling view: a call that throws costs its part of the page alone', async () => {
      const list = skillsViewFor();
      const skill = skillViewFor('mining');
      const state = { accountId: ACCOUNT, skill: 'mining' };
      const first = await quietly(() => skilling.load(fakeApi({ list, skill: new Error('no skill') }), { ...state }));
      expect(first.value).toEqual({ list, skill: null, skillFailed: true, setup: null, setupFailed: false });
      expect(first.lines).toEqual([expect.stringContaining('The skill "mining" could not be loaded')]);
      const second = await quietly(() => skilling.load(fakeApi({ list, skill, setup: new Error('no setup') }), { ...state }));
      expect(second.value).toEqual({ list, skill, skillFailed: false, setup: null, setupFailed: true });
      expect(second.lines).toEqual([expect.stringContaining('The setup "skilling:mining" of a skill could not be loaded')]);
    });

    it('skilling view: asks for no setup of a place without a gear table', async () => {
      const { list, skill } = skillingSample('noTable');
      const api = fakeApi({ list, skill });
      await skilling.load(api, { accountId: ACCOUNT, ...skillingState('noTable') });
      expect(api.setup.get).not.toHaveBeenCalled();
      // Without the wiki's pages every place is without one, and the main process says what is missing.
      const without = fakeApi({ list, skill: { ...skill, missing: ['gear-tables'] } });
      await skilling.load(without, { accountId: ACCOUNT, ...skillingState('noTable') });
      expect(without.setup.get).toHaveBeenCalledWith('skilling:blast-mine', null);
    });
  });

  describe('the actions', () => {
    const contextOf = (kind, state = {}) => {
      const data = skillingSample(kind);
      return fakeContext(vi, { api: fakeApi(data), data, state: { accountId: ACCOUNT, ...skillingState(kind), ...state } });
    };

    it('skilling view: open-skill opens the page at its top with the focus on its head, close-skill goes back to the tile', async () => {
      const ctx = contextOf('grid', { place: 'skilling:abyss', expanded: { weapon: true }, inventoryTab: 1 });
      await skilling.actions['open-skill'](ctx, { skill: 'mining' });
      expect(ctx.state).toEqual({ now: NOW, accountId: ACCOUNT, skill: 'mining' });
      expect(ctx.navigate.mock.calls).toEqual([['skilling']]);
      expect(ctx.focus.mock.calls).toEqual([['[id="skill-page"]']]);
      expect(shown('mining')).toContain('id="skill-page" tabindex="-1"');

      await skilling.actions['close-skill'](ctx);
      expect(ctx.state).toEqual({ now: NOW, accountId: ACCOUNT });
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      expect(ctx.focus).toHaveBeenLastCalledWith('[id="skill-mining"]');
      expect(shown('grid')).toContain('id="skill-mining"');
      for (const skill of ['attack', '', undefined]) await skilling.actions['open-skill'](ctx, { skill });
      expect(ctx.navigate).toHaveBeenCalledTimes(1);
    });

    it('skilling view: skilling-choose shows another setup, closes the list it was picked from and keeps the focus on it', async () => {
      const ctx = contextOf('miningLow', { expanded: { weapon: true }, inventoryTab: 1, ...structuredClone(OPEN) });
      await skilling.actions['skilling-choose'](ctx, { choice: 'skilling:volcanic-mine' });
      expect(ctx.state).toEqual({ now: NOW, accountId: ACCOUNT, skill: 'mining', place: 'skilling:volcanic-mine', shared: { folds: { skillPlaces: false } } });
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      expect(ctx.focus.mock.calls).toEqual([['[id="skilling-choice-1"]']]);
      expect(focusSelector({ id: 'skilling-choice-1', dataset: {} })).toBe('[id="skilling-choice-1"]');
      for (const choice of ['skilling:abyss', undefined]) await skilling.actions['skilling-choose'](ctx, { choice });
      expect(ctx.reload).toHaveBeenCalledTimes(1);
    });

    it('skilling view: the controls of the setup work on the setup on screen', async () => {
      const ctx = contextOf('volcanic');
      await skilling.actions['setup-mode'](ctx, { mode: 'recommended' });
      expect(ctx.api.settings.set.mock.calls).toEqual([[{ setupMode: 'recommended' }]]);
      await skilling.actions['setup-mode'](ctx, { mode: 'other' });
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      skilling.actions['setup-toggle'](ctx, { slot: 'weapon' });
      expect(ctx.state.expanded).toEqual({ weapon: true });
      skilling.actions['setup-inventory'](ctx, { index: '1' });
      expect(ctx.state.inventoryTab).toBe(1);
      await skilling.actions['setup-variant'](ctx, { variant: 'Volcanic Mine#g0' });
      expect(ctx.api.setup.choose.mock.calls).toEqual([['skilling:volcanic-mine', 'Volcanic Mine#g0', ACCOUNT]]);
      expect(ctx.state).not.toHaveProperty('expanded');
      expect(ctx.state).not.toHaveProperty('inventoryTab');

      await skilling.actions['setup-unusable'](ctx, { item: '1275' });
      expect(ctx.api.account.setManual.mock.calls).toEqual([[{ unusable: [1275] }, ACCOUNT]]);
      skilling.actions['setup-details'](ctx, { show: 'list' });
      expect(render(ctx.data, ctx.state)).toContain('id="setup-show-list" data-action="setup-details" data-show="list" aria-pressed="true"');
    });

    it('skilling view: the switch of the risk is kept for the place on screen', async () => {
      const ctx = contextOf('altar');
      await skilling.actions['setup-risk'](ctx, {});
      expect(ctx.api.settings.set.mock.calls).toEqual([[{ wildernessRiskOff: ['skilling:chaos-temple'] }]]);
    });

    it('skilling view: nothing is stored while no setup is on screen', async () => {
      const ctx = contextOf('setupFailed');
      await skilling.actions['setup-variant'](ctx, { variant: 'Mining#g0' });
      await skilling.actions['setup-unusable'](ctx, { item: '1275' });
      expect(ctx.api.setup.choose).not.toHaveBeenCalled();
      expect(ctx.api.account.setManual).not.toHaveBeenCalled();
    });

    it('skilling view: a step of another view opens a skill on its general setup', async () => {
      const state = { accountId: '42', skill: 'fishing', place: 'boss:tempoross', expanded: { weapon: true }, inventoryTab: 1, ...openSkillPatch(ACCOUNT, 'mining') };
      const { list, skill, setup } = skillingSample('mining');
      const api = fakeApi({ list, skill, setup });
      await skilling.load(api, state);
      expect(api.skilling.get.mock.calls).toEqual([['mining']]);
      expect(api.setup.get.mock.calls).toEqual([['skilling:mining', null]]);
    });
  });

  describe('the smoke steps', () => {
    // The app as far as the steps need it: each reload loads and draws the view anew.
    function stage({ levels = {}, blank = [] } = {}) {
      const api = fakeApi({
        list: skillsViewFor({ levels }),
        skill: (key) => skillViewFor(key, { levels }),
        setup: (id) => {
          if (blank.includes(id)) return null;
          const page = { 'skilling:shooting-stars': 'Shooting Stars', 'skilling:forestry': 'Forestry/Strategies' }[id];
          return skillingSetupViewFor(page ?? id.slice('skilling:'.length), { levels });
        },
      });
      const ctx = fakeContext(vi, { api });
      let markup = '';
      const show = async () => {
        ctx.data = await skilling.load(api, ctx.state);
        markup = toString(skilling.render(ctx.data, ctx.state));
      };
      ctx.navigate.mockImplementation(show);
      ctx.reload.mockImplementation(show);
      ctx.seen.mockImplementation((selector) => seenIn(markup, selector));
      return { api, ctx, show, markup: () => markup };
    }

    it('skilling view: the smoke steps open three skills and two places, and end on the grid', async () => {
      const { api, ctx, show, markup } = stage();
      await show();
      const { lines } = await quietly(() => skilling.smoke(() => ctx));

      expect(lines).toEqual([]);
      const opened = api.setup.get.mock.calls.map(([id]) => id).filter((id, i, all) => id !== all[i - 1]);
      expect(opened).toEqual(['skilling:mining', 'skilling:shooting-stars', 'skilling:woodcutting', 'skilling:forestry', 'skilling:cooking']);
      expect(api.settings.set.mock.calls.map(([patch]) => patch.setupMode)).toEqual(['recommended', 'bank', 'recommended', 'bank', 'recommended', 'bank']);
      expect(SMOKE_SKILLING_SIGHT).toBe('.setup-panel');
      expect(tiles(markup())).toHaveLength(17);
    });

    it('skilling view: the smoke steps say which page shows no setup and that no place was open, and do nothing without an account', async () => {
      const blank = stage({ blank: ['skilling:cooking', 'skilling:shooting-stars'] });
      await blank.show();
      expect((await quietly(() => skilling.smoke(() => blank.ctx))).lines).toEqual([
        'The smoke steps of Skilling failed: the place "Shooting Stars" shows no setup',
        'The smoke steps of Skilling failed: the page of the skill "cooking" shows no setup',
      ]);
      const low = stage({ levels: { mining: 1 } });
      await low.show();
      expect((await quietly(() => skilling.smoke(() => low.ctx))).lines).toEqual(['The smoke steps of Skilling failed: 1 of 2 places are open to the account']);

      const none = fakeContext(vi, { api: fakeApi(), data: skillingSample('noAccount') });
      await skilling.smoke(() => none);
      expect(none.navigate).not.toHaveBeenCalled();
      expect(none.reload).not.toHaveBeenCalled();
    });
  });

  it('skilling view: every sample is drawn as HTML with each id once', () => {
    for (const kind of SKILLING_KINDS) {
      for (const state of [{}, OPEN]) {
        const ids = [...shown(kind, state).matchAll(/\sid="([^"]*)"/g)].map((match) => match[1]);
        expect(ids.filter((id, i) => ids.indexOf(id) !== i), kind).toEqual([]);
      }
    }
  });
});

describe('the Skilling section header', () => {
  it('opens the grid with a section header', () => {
    expect(render(skillingSample('grid'))).toContain('<div class="section-header"><div class="section-title">Skilling</div><div class="section-desc">');
  });
});
