// The Slayer view: the account's current task, what can be chosen for it, its monsters and the
// setup GearScape shows for it (amendment 11.3, 11.7, 11.8; plan task 13).
import { describe, expect, it, vi } from 'vitest';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { SMOKE_WAY_SELECTOR } from '../../../src/renderer/components/gettingThere.js';
import { setupPanel, wikiPageUrl } from '../../../src/renderer/components/setupPanel.js';
import { taskCard } from '../../../src/renderer/components/taskCard.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import bosses, { panelState as bossesPanelState } from '../../../src/renderer/views/bosses.js';
import slayer from '../../../src/renderer/views/slayer.js';
import { formatNumber } from '../../../src/shared/format.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { HOSTILE, HOSTILE_ESCAPED, NOW, bossList, count, fakeContext, seenIn, setupView, setupViewFor, slayerSample, slayerSetupViewFor, slayerViewFor } from './samples.js';

// The id of the sample account, which every sample is built for.
const ACCOUNT = '-1234567890123456789';
const DASH = formatNumber(null);
const SETUP_FAILED = 'The setup of this task could not be shown because of an error in GearScape. The rest of the page is not affected.';
// The doll adds a class to the panel; in the full list it has none.
const PANEL = '<div class="setup-panel';

const render = (data, state = {}) => toString(slayer.render(data, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const attributes = (markup, name) => [...markup.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);
// The buttons of the row of choices: [choice, pressed, label].
const choices = (markup) => [...markup.matchAll(
  /<button type="button" class="setup-seg" id="slayer-choice-\d+" data-action="slayer-choose" data-choice="([^"]*)" aria-pressed="(true|false)">([^<]*)<\/button>/g,
)].map(([, choice, pressed, label]) => [choice, pressed, label]);
// The monsters of the row "Killing": [page, its levels under the pointer, its attributes or null,
// whether it is pressed, or null for the one monster of a task, which cannot be picked].
const monsterRows = (markup) => [...markup.matchAll(
  /<(?:button type="button" class="setup-seg" id="slayer-monster-\d+" data-action="slayer-monster" data-monster="[^"]+" aria-pressed="(true|false)"|span class="slayer-monster") title="([^"]*)">([^<]*)(?:<span class="slayer-level">[^<]*<\/span>)?(?:<span class="slayer-attr">([^<]*)<\/span>)?<\/(?:button|span)>/g,
)].map(([, pressed, levels, page, attrs]) => [page, levels, attrs ?? null, pressed ?? null]);
// The combat level each monster of the row "Killing" shows in sight: [page, "lvl 111"].
const combatLevels = (markup) => [...markup.matchAll(/title="Combat [^"]*">([^<]*)<span class="slayer-level">([^<]*)<\/span>/g)].map(([, page, level]) => [page, level]);
// The way to the wiki: [what its title names, the address]. It is the Wiki button at the head of the task card.
const wikiButtons = (markup) => [...markup.matchAll(/<button type="button" class="btn btn-sm" data-action="open-external" data-url="([^"]*)" title="([^"]*) on the wiki">Wiki<\/button>/g)]
  .map(([, url, page]) => [page, url]);
// The state of a view with "Why this setup" open, as the state every view shares holds it.
const WHY = { shared: { folds: { why: true } } };

// window.gearscape as far as the view uses it. slayer.get answers with `view`; setup.get with
// `setup`, or throws it when it is an Error; travel.get (Getting there) the same with `travel`.
// `stored`: settings the app holds besides the mode.
function fakeApi(view, setup = null, travel = null, stored = {}) {
  const settings = { setupMode: 'bank', ...stored };
  const answer = (value) => vi.fn(async () => {
    if (value instanceof Error) throw value;
    return value;
  });
  return {
    slayer: { get: vi.fn(async () => view), choose: vi.fn(async () => true) },
    setup: { get: answer(setup), choose: vi.fn(async () => true) },
    travel: { get: answer(travel) },
    settings: { get: vi.fn(async () => structuredClone(settings)), set: vi.fn(async (patch) => Object.assign(settings, patch)) },
    account: { setManual: vi.fn(async () => null), setUnlock: vi.fn(async () => ({})) },
  };
}

describe('slayer view', () => {
  it('is the view the contract describes', () => {
    expect(slayer.id).toBe('slayer');
    expect(slayer.title).toBe('Slayer');
    expect(slayer.reloadOn).toEqual(['data-status']);
    expect(Object.keys(slayer.actions)).toEqual([
      'setup-mode', 'setup-variant', 'setup-details', 'setup-toggle', 'setup-unusable', 'setup-inventory', 'setup-risk', 'setup-copy', 'slayer-choose', 'slayer-monster',
      'travel-place', 'travel-have', 'market-answer', 'market-open',
    ]);
    expect(slayer.inputs).toEqual({});
    expect(slayer.smoke).toBeTypeOf('function');
  });

  describe('the states of the task', () => {
    it('slayer view: no account', () => {
      const markup = render(slayerSample('noAccount'));

      expect(markup).toContain('<div class="note-box connect-pointer">The Slayer task of an account is shown here once an account is connected.');
      expect(markup).toContain('data-action="nav" data-view="dashboard"');
      expect(markup).not.toContain('task-card');
    });

    it('slayer view: not synced', () => {
      const data = slayerSample('notSynced');
      const markup = render(data);

      expect(markup).toContain(toString(taskCard(data.slayer, NOW)));
      expect(markup).toContain('Slayer data not synced');
      expect(markup).not.toMatch(/slayer-choose|slayer-monster|open-external|setup-panel/);
    });

    it('slayer view: no task', () => {
      const data = slayerSample('noTask');
      const markup = render(data);

      expect(markup).toContain(toString(taskCard(data.slayer, NOW)));
      expect(markup).toContain('<div class="task-name">No current task</div>');
      expect(markup).not.toMatch(/slayer-choose|slayer-monster|open-external|setup-panel/);
    });

    it('slayer view: the facts of the task stand in the stat grid, and the actions stay', () => {
      const markup = render(slayerSample('banshees'));

      expect(markup).toContain('<div class="task-facts task-stat-grid">');
      expect(markup).toContain('<span class="task-fact"><span class="task-fact-label">Points</span>');
      expect(markup).toContain('data-action="open-external"');
      expect(markup).toContain('data-action="setup-mode"');
    });

    it('slayer view: a boss task without its boss shows no setup', () => {
      const markup = render(slayerSample('bossUnnamed'));

      expect(markup).toContain('<div class="task-name">Boss task; the boss is not known yet</div>');
      expect(markup).toContain('<div class="task-left">25 of 25 left</div>');
      expect(markup).not.toMatch(/slayer-choose|slayer-monster|open-external|setup-panel|note-box/);
    });

    it('slayer view: a T3 task shows the note that the wiki has no gear table, and a wiki link', () => {
      const data = slayerSample('banshees');
      const markup = render(data, WHY);

      expect(data.slayer.task.tier).toBe('T3');
      expect(markup).toContain('<div class="task-tier">General setup</div>');
      // The note is the panel's, from the catalogue, under "Why this setup": the gear comes first.
      expect(markup).toContain('The wiki has no gear table for Banshees. This is the wiki&#39;s general Slayer setup.');
      expect(count(markup, 'The wiki has no gear table')).toBe(1);
      expect(markup.indexOf('The wiki has no gear table')).toBeGreaterThan(markup.indexOf('<div class="fold setup-why">'));
      expect(render(data)).not.toContain('The wiki has no gear table');
      // The title names the task's page by its name; "Slayer task/" is how the wiki files it.
      expect(wikiButtons(markup)).toEqual([['Banshees', wikiPageUrl('Slayer task/Banshees')]]);
      // A small button at the head of the task card, above the setup, as on the page of a boss.
      const card = markup.slice(markup.indexOf('task-card'), markup.indexOf('</section>', markup.indexOf('task-card')));
      expect(card).toContain('<div class="task-card-end"><button type="button" class="btn btn-sm" data-action="open-external"');
      expect(markup.indexOf('title="Banshees on the wiki"')).toBeLessThan(markup.indexOf(PANEL));
      expect(markup).not.toContain('slayer-wiki');
      // Nothing to choose.
      expect(choices(markup)).toEqual([]);
      expect(markup).not.toContain('Setup for this task');
    });

    it('slayer view: a T2 task offers the general setup and each boss, and marks the one shown', () => {
      const general = render(slayerSample('blueDragons'));
      expect(choices(general)).toEqual([
        ['generic', 'true', 'Wiki&#39;s general Slayer setup'],
        ['boss:vorkath', 'false', 'Vorkath (boss): wiki setup'],
      ]);
      // They are a row of the task card under the monsters, labelled as that row is: like the
      // monster, they decide what the setup is about. The row of the setup card then picks among
      // the tables of the one chosen, and holds no choice of the task.
      const card = general.slice(general.indexOf('<section class="card task-card">'), general.indexOf(PANEL));
      expect(card).toContain('<div class="slayer-killing slayer-setups"><span class="task-fact-label">Setup</span><div class="slayer-choices" role="group" aria-label="Setup for this task">');
      expect(card.indexOf('slayer-setups')).toBeGreaterThan(card.indexOf('<span class="task-fact-label">Killing</span>'));
      expect(general.slice(general.indexOf(PANEL))).not.toContain('slayer-choose');
      expect(general).not.toContain('<div class="card-title">Setup for this task</div>');
      expect(general).toContain('<div class="task-tier">General setup; boss or monster setups can be chosen</div>');
      // The general setup is on screen, with its quiet words.
      expect(general).toContain('wiki general');

      // Vorkath chosen: his own setup, his button pressed.
      const chosen = render(slayerSample('blueDragonsVorkath'), WHY);
      expect(choices(chosen)).toEqual([
        ['generic', 'false', 'Wiki&#39;s general Slayer setup'],
        ['boss:vorkath', 'true', 'Vorkath (boss): wiki setup'],
      ]);
      expect(chosen).toContain('From the wiki page Vorkath/Strategies');
      expect(chosen).not.toContain('wiki general');
      // The choices stand in the task card, above the setup and its tables.
      expect(chosen.indexOf('data-action="slayer-choose"')).toBeLessThan(chosen.indexOf(PANEL));
      expect(chosen.indexOf('data-action="slayer-choose"')).toBeGreaterThan(chosen.indexOf('task-card'));
    });

    it('slayer view: a T4 task shows the raw name and the general setup', () => {
      const data = slayerSample('unknown');
      const markup = render(data);

      expect(markup).toContain('<div class="task-name">Moon gnomes</div>');
      expect(markup).toContain('<div class="task-tier">No data for this task</div>');
      expect(markup).toContain(sentence(data.setup.result.notes.find((note) => note.code === 'SLAYER_UNKNOWN_TASK')));
      expect(markup).toContain('GearScape has no data for the task “Moon gnomes”.');
      expect(markup).toContain(PANEL);
      expect(markup).toContain('wiki general');
      // No monsters and no page are known for it.
      expect(monsterRows(markup)).toEqual([]);
      expect(wikiButtons(markup)).toEqual([]);
    });

    it("slayer view: a task read without monster data shows the card and the notice for the missing data, asks for no setup and says nothing about the task's name", async () => {
      const data = slayerSample('noTier');
      const markup = render(data);

      expect(markup).toContain('<div class="task-name">Blue dragons</div>');
      expect(markup).toContain('<div class="note-box">Some wiki data is not downloaded yet: Monsters.');
      // The notice says why there is no setup, and nothing blames the name.
      expect(markup).toContain('no setup is shown');
      expect(markup.toLowerCase()).not.toContain('no data for the task');
      expect(markup.toLowerCase()).not.toContain('no data for this task');
      expect(markup).not.toContain('task-tier');
      expect(markup).not.toMatch(/setup-panel|slayer-choose|slayer-monster|open-external/);
      // The notice stands above the card.
      expect(markup.indexOf('note-box')).toBeLessThan(markup.indexOf('task-card'));

      const api = fakeApi(data.slayer);
      expect(await slayer.load(api, {})).toEqual({ slayer: data.slayer, setup: null, setupFailed: false });
      expect(api.setup.get).not.toHaveBeenCalled();
    });

    it('slayer view: missing wiki data is named above a task that still has its setup', () => {
      const data = slayerSample('blueDragons');
      data.slayer.missing = ['slayer-tasks', 'money-making'];
      const markup = render(data);

      expect(markup).toContain('<div class="note-box">Some wiki data is not downloaded yet: Slayer task pages, Money making guides.');
      expect(markup).not.toContain('no setup is shown');
      expect(markup).toContain(PANEL);
      expect(render(slayerSample('blueDragons'))).not.toContain('not downloaded yet');
    });

    it('slayer view: a boss task opens the boss', () => {
      const markup = render(slayerSample('bossTask'), WHY);

      expect(markup).toContain('<div class="task-name">Zulrah</div>');
      expect(markup).toContain('<div class="task-tier">Boss task</div>');
      expect(markup).toContain('From the wiki page Zulrah/Strategies');
      expect(wikiButtons(markup)).toEqual([['Zulrah', wikiPageUrl('Zulrah')]]);
      expect(monsterRows(markup)).toEqual([]);
    });
  });

  describe('the monsters', () => {
    it('slayer view: says which monster is being killed in one row of the task card, its levels under the pointer and its attributes where it has any', () => {
      expect(monsterRows(render(slayerSample('blueDragons')))).toEqual([
        ['Blue dragon', `Combat 111 · Slayer ${DASH}`, 'dragon, fiery', 'false'],
        ['Baby blue dragon', `Combat 48 · Slayer ${DASH}`, 'dragon', 'false'],
        ['Brutal blue dragon', `Combat 271 · Slayer ${DASH}`, 'dragon, fiery', 'false'],
        // A span of levels.
        ['Vorkath', `Combat 392–732 · Slayer ${DASH}`, 'dragon, undead, fiery', 'false'],
      ]);
      // Attributes that are not known, and a monster known to have none, say nothing.
      const gargoyles = monsterRows(render(slayerSample('gargoyles')));
      expect(gargoyles.find(([page]) => page === 'Bloodthirsty gargoyle')).toEqual(['Bloodthirsty gargoyle', 'Combat 349 · Slayer 75', null, 'false']);
      expect(monsterRows(render(slayerSample('lizards')))[0]).toEqual(['Desert Lizard', 'Combat 24 · Slayer 22', null, 'false']);
      expect(render(slayerSample('lizards'))).not.toContain('>none<');
      // A combat level that is not known is a dash.
      const data = slayerSample('lizards');
      data.slayer.task.monsters[0].combatLevels = null;
      expect(monsterRows(render(data))[0][1]).toBe(`Combat ${DASH} · Slayer 22`);
      // and no level in sight: a dash says nothing there.
      expect(combatLevels(render(data)).map(([page]) => page)).not.toContain('Desert Lizard');

      // The combat level stands in sight behind the name, so the monsters are told apart without
      // the pointer: a span of levels as such.
      expect(combatLevels(render(slayerSample('blueDragons')))).toEqual([
        ['Blue dragon', 'lvl 111'],
        ['Baby blue dragon', 'lvl 48'],
        ['Brutal blue dragon', 'lvl 271'],
        ['Vorkath', 'lvl 392–732'],
      ]);
      // "Any" undoes a pick, and is pressed while none is picked. The row stands in the task card.
      const markup = render(slayerSample('blueDragons'));
      expect(markup).toContain('<div class="slayer-killing"><span class="task-fact-label">Killing</span><div class="slayer-monsters" role="group" aria-label="Monster being killed"><button type="button" class="setup-seg" id="slayer-monster-any" data-action="slayer-monster" data-monster="" aria-pressed="true">Any</button>');
      expect(markup).not.toContain('Monsters of this task');
      expect(markup).not.toContain('>Pick</button>');
      expect(markup.indexOf('slayer-killing')).toBeGreaterThan(markup.indexOf('task-card'));
      expect(markup.indexOf('slayer-killing')).toBeLessThan(markup.indexOf(PANEL));

      // One page: nothing to pick, the monster is named.
      const one = slayerSample('blueDragons');
      one.slayer.task.monsters = one.slayer.task.monsters.slice(0, 1);
      const single = render(one);
      expect(monsterRows(single)).toEqual([['Blue dragon', `Combat 111 · Slayer ${DASH}`, 'dragon, fiery', null]]);
      expect(single).not.toContain('data-action="slayer-monster"');
    });

    it('slayer view: a picked monster is pressed, and one that is no monster of the task is none', () => {
      const markup = render(slayerSample('lizardsPicked'), { monster: 'Desert Lizard' });

      expect(monsterRows(markup).map(([page, , , pressed]) => [page, pressed])).toEqual([
        ['Desert Lizard', 'true'], ['Small Lizard', 'false'], ['Lizard', 'false'], ['Sulphur Lizard', 'false'], ['Grimy Lizard', 'false'],
      ]);
      expect(markup).toContain('data-monster="" aria-pressed="false">Any</button>');

      const stray = render(slayerSample('lizards'), { monster: 'Blue dragon' });
      expect(monsterRows(stray).every(([, , , pressed]) => pressed === 'false')).toBe(true);
      expect(stray).toContain('data-monster="" aria-pressed="true">Any</button>');
    });

    it('slayer view: the wiki link follows the picked monster', () => {
      expect(wikiButtons(render(slayerSample('lizards')))).toEqual([['Lizards', wikiPageUrl('Slayer task/Lizards')]]);
      expect(wikiButtons(render(slayerSample('lizardsPicked'), { monster: 'Desert Lizard' }))).toEqual([['Desert Lizard', wikiPageUrl('Desert Lizard')]]);
      // A page that is no monster of the task does not lead anywhere.
      expect(wikiButtons(render(slayerSample('lizards'), { monster: 'Vorkath' }))).toEqual([['Lizards', wikiPageUrl('Slayer task/Lizards')]]);
      // A strategy page is named as the wiki's strategies of its subject.
      const strategies = slayerSample('lizards');
      strategies.slayer.task.wikiPage = 'Revenants/Strategies';
      expect(wikiButtons(render(strategies))).toEqual([['Revenants strategies', wikiPageUrl('Revenants/Strategies')]]);
      // A task without a page of its own has no link until a monster is picked.
      const data = slayerSample('lizards');
      data.slayer.task.wikiPage = null;
      expect(wikiButtons(render(data))).toEqual([]);
      expect(wikiButtons(render(data, { monster: 'Grimy Lizard' }))).toEqual([['Grimy Lizard', wikiPageUrl('Grimy Lizard')]]);
      for (const url of attributes(render(data, { monster: 'Grimy Lizard' }), 'data-url')) expect(isAllowedExternal(url.replaceAll('&amp;', '&'))).toBe(true);
    });

    it('slayer-monster sets or clears the picked monster and loads the view again', () => {
      const data = slayerSample('lizards');
      const ctx = fakeContext(vi, { data, state: { monster: 'Grimy Lizard', expanded: { head: true } } });

      slayer.actions['slayer-monster'](ctx, { monster: 'Desert Lizard' });
      expect(ctx.state.monster).toBe('Desert Lizard');
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      slayer.actions['slayer-monster'](ctx, { monster: '' });
      expect(ctx.state).not.toHaveProperty('monster');
      expect(ctx.reload).toHaveBeenCalledTimes(2);

      // A page that is no monster of the task, and a call without a task, change nothing.
      slayer.actions['slayer-monster'](ctx, { monster: 'Vorkath' });
      slayer.actions['slayer-monster'](ctx, {});
      expect(ctx.state).not.toHaveProperty('monster');
      expect(ctx.reload).toHaveBeenCalledTimes(2);
      const early = fakeContext(vi, { data: null });
      slayer.actions['slayer-monster'](early, { monster: 'Desert Lizard' });
      expect(early.state).not.toHaveProperty('monster');
      expect(early.reload).not.toHaveBeenCalled();
    });
  });

  describe('the setup', () => {
    it('slayer view: the panel of a boss chosen for the task has no on-task switch', () => {
      const data = slayerSample('bossTask');
      // The Bosses view would draw it for this setup.
      expect(data.setup.taskSwitch).toBe(true);
      expect(toString(setupPanel(data.setup, { now: NOW }))).toContain('setup-on-task');

      expect(render(data)).not.toContain('setup-on-task');
      expect(render(data, { onTask: true })).not.toContain('setup-on-task');
      // Nor does the view change what it was given.
      expect(data.setup.taskSwitch).toBe(true);
    });

    it('slayer view: a boss chosen for the task draws its set tabs as the Bosses view does, with a warning of the tab above the panel', () => {
      // The set alternative plan, 5.6: the Slayer view draws the one setup panel. With the void bank on
      // the Blue dragons task, Vorkath's Melee table is offered "Melee · Justiciar" (engines.test.js):
      // on the task its default wears the Slayer helmet (i). The tab wears the Salve amulet(ei), so it
      // leaves out no bonus of the helmet; the warning of a tab that does is put in here.
      const data = slayerSample('blueDragonsVorkathTab');
      expect(data.setup.result.notes.some((note) => note.code === 'SET_TASK_HELM')).toBe(false);
      data.setup.result.notes.push(reason('SET_TASK_HELM', { set: 'Justiciar armour', helmet: 'Slayer helmet (i)', task: 'Blue Dragons' }));
      const state = { shared: { folds: { setups: true } } };
      const markup = render(data, state);
      const picker = markup.slice(markup.indexOf('<div class="setup-picker">'), markup.indexOf('<div class="setup-notes">', markup.indexOf('<div class="setup-picker">')));
      const panel = toString(setupPanel({ ...data.setup, taskSwitch: false }, { now: NOW, expanded: undefined, inventoryTab: undefined, details: false, folds: { setups: true } }));
      expect(markup).toContain(panel);
      expect(picker).toMatch(/data-variant="set:justiciar@Vorkath\/Strategies#g1" aria-pressed="true"><span class="setup-pick-label">Melee · Justiciar<\/span>/);
      expect(picker).toContain('<span class="setup-pick-word">full set · made by GearScape</span>');
      const helm = data.setup.result.notes.find((note) => note.code === 'SET_TASK_HELM');
      expect(helm.params).toMatchObject({ helmet: 'Slayer helmet (i)' });
      const said = markup.indexOf(escapeHtml(reasonSentence(helm, { now: NOW })));
      expect(said).toBeGreaterThan(markup.indexOf('<div class="setup-picker">'));
      expect(said).toBeLessThan(markup.indexOf('<div class="fold setup-why">'));
    });

    it('slayer view: the setup is the one of the task shown, for the account shown', () => {
      // A setup of another activity, or of another account, is not drawn.
      const other = slayerSample('blueDragons');
      other.setup = setupViewFor('vorkath');
      expect(render(other)).not.toContain(PANEL);
      const elsewhere = slayerSample('blueDragons');
      elsewhere.setup.accountId = 'rsn:iron tester';
      expect(render(elsewhere)).not.toContain(PANEL);
      expect(render(slayerSample('blueDragons'))).toContain(PANEL);
    });

    it('slayer view: a setup that cannot be loaded leaves the task card on screen', async () => {
      const data = slayerSample('setupFailed');
      const markup = render(data);

      expect(markup).toContain('task-card');
      expect(markup).toContain(`<div class="note-box">${SETUP_FAILED}</div>`);
      expect(markup).not.toContain(PANEL);
      // The choices and the monsters stay, in the task card, above the line.
      expect(choices(markup)).toHaveLength(2);
      expect(markup.indexOf('data-action="slayer-choose"')).toBeLessThan(markup.indexOf(SETUP_FAILED));
      expect(monsterRows(markup)).toHaveLength(4);

      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const api = fakeApi(data.slayer, new Error('the panel could not be built'));
        expect(await slayer.load(api, {})).toEqual({ slayer: data.slayer, setup: null, setupFailed: true, travel: null, travelFailed: false });
        expect(error).toHaveBeenCalledTimes(1);
      } finally {
        error.mockRestore();
      }
    });

    it('slayer view: load asks for the setup of task.shown with the picked monster', async () => {
      const view = slayerViewFor('Lizards');
      const setup = slayerSetupViewFor('Lizards', { monster: 'Desert Lizard' });
      const api = fakeApi(view, setup);
      const state = { accountId: ACCOUNT, taskName: 'Lizards', monster: 'Desert Lizard' };

      expect(await slayer.load(api, state)).toEqual({ slayer: view, setup, setupFailed: false, travel: null, travelFailed: false });
      expect(api.setup.get).toHaveBeenCalledWith('slayer:lizards', null, { monster: 'Desert Lizard' });

      // Without a pick, and with a pick that is no monster of the task, none is sent.
      await slayer.load(api, { accountId: ACCOUNT, taskName: 'Lizards' });
      expect(api.setup.get).toHaveBeenLastCalledWith('slayer:lizards', null, { monster: null });
      await slayer.load(api, { accountId: ACCOUNT, taskName: 'Lizards', monster: 'Vorkath' });
      expect(api.setup.get).toHaveBeenLastCalledWith('slayer:lizards', null, { monster: null });

      // A chosen boss is asked for by its id.
      const chosen = slayerSample('blueDragonsVorkath');
      const boss = fakeApi(chosen.slayer, chosen.setup);
      await slayer.load(boss, {});
      expect(boss.setup.get).toHaveBeenCalledWith('boss:vorkath', null, { monster: null });

      // No task, no setup.
      for (const kind of ['notSynced', 'noTask', 'bossUnnamed', 'noTier']) {
        const none = fakeApi(slayerSample(kind).slayer);
        expect((await slayer.load(none, {})).setup, kind).toBeNull();
        expect(none.setup.get, kind).not.toHaveBeenCalled();
      }
      const nobody = fakeApi(null);
      expect(await slayer.load(nobody, {})).toEqual({ slayer: null, setup: null, setupFailed: false });
    });

    it('slayer view: a new task or another account drops the picked monster and what was expanded', async () => {
      const view = slayerViewFor('Lizards');
      const kept = () => ({ accountId: ACCOUNT, taskName: 'Lizards', monster: 'Desert Lizard', expanded: { weapon: true }, inventoryTab: 1 });

      // The same task of the same account keeps all three.
      const same = kept();
      await slayer.load(fakeApi(view), same);
      expect(same).toEqual(kept());

      // Another task: dropped before the setup is asked for.
      const api = fakeApi(slayerViewFor('Gargoyles'));
      const other = kept();
      await slayer.load(api, other);
      expect(other).toEqual({ accountId: ACCOUNT, taskName: 'Gargoyles' });
      expect(api.setup.get).toHaveBeenCalledWith('slayer:gargoyles', null, { monster: null });

      // Another account.
      const elsewhere = kept();
      await slayer.load(fakeApi({ ...view, accountId: 'rsn:iron tester' }), elsewhere);
      expect(elsewhere).toEqual({ accountId: 'rsn:iron tester', taskName: 'Lizards' });

      // No task, and no account.
      const done = kept();
      await slayer.load(fakeApi(slayerSample('noTask').slayer), done);
      expect(done).toEqual({ accountId: ACCOUNT, taskName: null });
      const gone = kept();
      await slayer.load(fakeApi(null), gone);
      expect(gone).toEqual({ accountId: null, taskName: null });
    });

    it('slayer view: slayer-choose and a stored variant name the account', async () => {
      const data = slayerSample('blueDragons');
      const api = fakeApi(data.slayer, data.setup);
      const ctx = fakeContext(vi, { api, data, state: { expanded: { weapon: true }, inventoryTab: 1, monster: 'Blue dragon' } });

      await slayer.actions['slayer-choose'](ctx, { choice: 'boss:vorkath' });
      expect(api.slayer.choose).toHaveBeenCalledWith('boss:vorkath', ACCOUNT);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      // What was expanded belonged to the setup that was on screen; the monster to the task.
      expect(ctx.state).toEqual({ now: NOW, monster: 'Blue dragon' });

      const variant = data.setup.variants[2].id;
      await slayer.actions['setup-variant'](ctx, { variant });
      expect(api.setup.choose).toHaveBeenCalledWith('slayer:blue dragons', variant, ACCOUNT);
      expect(ctx.reload).toHaveBeenCalledTimes(2);

      // "I can't use this" marks the item for the account the setup was built for.
      const pick = data.setup.result.slots.weapon.pick.ownedId;
      await slayer.actions['setup-unusable'](ctx, { item: String(pick) });
      expect(api.account.setManual).toHaveBeenCalledWith({ unusable: [pick] }, ACCOUNT);

      // A choice the task does not offer, a variant without a setup on screen: nothing is stored.
      await slayer.actions['slayer-choose'](ctx, { choice: 'boss:zulrah' });
      await slayer.actions['slayer-choose'](ctx, {});
      expect(api.slayer.choose).toHaveBeenCalledTimes(1);
      const failed = fakeContext(vi, { api, data: slayerSample('setupFailed') });
      await slayer.actions['setup-variant'](failed, { variant });
      await slayer.actions['setup-unusable'](failed, { item: '4151' });
      expect(api.setup.choose).toHaveBeenCalledTimes(1);
      expect(api.account.setManual).toHaveBeenCalledTimes(1);
      // A setup of another account than the task's stores nothing either.
      const mixed = slayerSample('blueDragons');
      mixed.setup.accountId = 'rsn:iron tester';
      await slayer.actions['setup-variant'](fakeContext(vi, { api, data: mixed }), { variant });
      expect(api.setup.choose).toHaveBeenCalledTimes(1);
    });

    it('setup-mode, setup-toggle and setup-inventory work as in the Bosses view', async () => {
      const data = slayerSample('blueDragons');
      const api = fakeApi(data.slayer, data.setup);
      const ctx = fakeContext(vi, { api, data });

      await slayer.actions['setup-mode'](ctx, { mode: 'recommended' });
      expect(api.settings.set).toHaveBeenCalledWith({ setupMode: 'recommended' });
      await slayer.actions['setup-mode'](ctx, { mode: 'mine' });
      expect(api.settings.set).toHaveBeenCalledTimes(1);

      slayer.actions['setup-toggle'](ctx, { slot: 'weapon' });
      expect(ctx.state.expanded).toEqual({ weapon: true });
      slayer.actions['setup-toggle'](ctx, { slot: 'weapon' });
      expect(ctx.state.expanded).toEqual({ weapon: false });
      slayer.actions['setup-toggle'](ctx, { slot: 'pocket' });
      expect(ctx.state.expanded).toEqual({ weapon: false });

      slayer.actions['setup-inventory'](ctx, { index: '1' });
      expect(ctx.state.inventoryTab).toBe(1);
      slayer.actions['setup-inventory'](ctx, { index: 'x' });
      expect(ctx.state.inventoryTab).toBe(1);
    });

    it("slayer view: setup-risk saves the list with the task's activity id and reloads", async () => {
      const data = slayerSample('krystilia');
      // A task from Krystilia is done in the Wilderness: its setup has the switch.
      expect(render(data)).toContain('<button type="button" class="setup-seg" id="setup-risk-switch" data-action="setup-risk" aria-pressed="true">');
      const api = fakeApi(data.slayer, data.setup, null, { wildernessRiskOff: ['boss:vetion'] });
      const ctx = fakeContext(vi, { api, data });

      await slayer.actions['setup-risk'](ctx, {});
      expect(api.settings.set.mock.calls).toEqual([[{ wildernessRiskOff: ['boss:vetion', 'slayer:dust devils'] }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      // The same task from another master is no Wilderness task: no switch, and nothing to save.
      const konar = slayerSample('blueDragons');
      expect(render(konar)).not.toContain('setup-risk-switch');
      const other = fakeContext(vi, { api: fakeApi(konar.slayer, konar.setup), data: konar });
      await slayer.actions['setup-risk'](other, {});
      expect(other.api.settings.set).not.toHaveBeenCalled();
      expect(other.reload).not.toHaveBeenCalled();
      // A setup that came late for another activity is not the one on screen.
      const late = fakeContext(vi, { api: fakeApi(data.slayer, data.setup), data: { ...data, setup: { ...data.setup, activity: { ...data.setup.activity, id: 'slayer:abyssal demons' } } } });
      await slayer.actions['setup-risk'](late, {});
      expect(late.api.settings.set).not.toHaveBeenCalled();
    });

    it('setup-toggle opens the two-handed and the special-attack lists, which the doll shows as slots of their own', () => {
      const data = slayerSample('blueDragons');
      const ctx = fakeContext(vi, { api: fakeApi(data.slayer, data.setup), data });

      for (const slot of ['twoHanded', 'special']) {
        slayer.actions['setup-toggle'](ctx, { slot });
        expect(ctx.state.expanded[slot], slot).toBe(true);
      }
      expect(ctx.reload).toHaveBeenCalledTimes(2);

      // The wiki's list of special-attack weapons of a general table, opened below the doll.
      const recommended = { ...data, setup: slayerSetupViewFor('Blue Dragons', { mode: 'recommended' }) };
      const markup = render(recommended, { expanded: { special: true } });
      expect(markup).toMatch(/<button type="button" class="doll-btn" id="doll-special" data-action="setup-toggle" data-slot="special" [^>]*aria-expanded="true"/);
      expect(markup).toContain('<h4 class="setup-sub">Special attack</h4>');
    });

    it('setup-details switches between the doll and the full list, for every task', async () => {
      const data = slayerSample('blueDragons');
      const ctx = fakeContext(vi, { api: fakeApi(data.slayer, data.setup), data, state: { expanded: { weapon: true } } });

      // As the wiki draws a setup by default, with a card for each item.
      const doll = render(data);
      expect(doll).toContain('<div class="setup-panel setup-panel-doll">');
      expect(doll).toContain('data-action="setup-details" data-show="list" aria-pressed="false"');
      expect(doll).toMatch(/<div class="doll-slot[^"]*" data-tip="tip-doll-weapon"/);
      expect(doll).toContain('id="tip-doll-weapon"');

      await slayer.actions['setup-details'](ctx);
      expect(ctx.state.shared).toEqual({ setupDetails: true });
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      const list = render(data, ctx.state);
      expect(list).toContain('<div class="setup-panel">');
      expect(list).toContain('data-action="setup-details" data-show="list" aria-pressed="true"');
      expect(list).toContain('<div class="setup-slot gear-slot" id="setup-slot-weapon">');
      expect(list).toContain('data-action="setup-toggle" data-slot="weapon" aria-expanded="true"');

      // The switch is a way of reading, not part of a task: another task keeps it.
      await slayer.load(fakeApi(slayerViewFor('Gargoyles')), ctx.state);
      expect(ctx.state.shared).toEqual({ setupDetails: true });
      expect(ctx.state.expanded).toBeUndefined();

      await slayer.actions['setup-details'](ctx);
      expect(ctx.state.shared).toEqual({ setupDetails: false });
      // A position of the switch sets what it names: the one in effect changes nothing.
      await slayer.actions['setup-details'](ctx, { show: 'panel' });
      expect(ctx.state.shared).toEqual({ setupDetails: false });
      await slayer.actions['setup-details'](ctx, { show: 'list' });
      await slayer.actions['setup-details'](ctx, { show: 'list' });
      expect(ctx.state.shared).toEqual({ setupDetails: true });
    });

    it('setup-details is one choice with the Bosses view: the object both view states share', async () => {
      // As renderer/index.js gives every view state the same object `shared`.
      const shared = {};
      const data = slayerSample('blueDragons');
      const ctx = fakeContext(vi, { api: fakeApi(data.slayer, data.setup), data, state: { shared } });
      const bossesState = { now: NOW, open: 'vorkath', shared };

      await slayer.actions['setup-details'](ctx);
      expect(ctx.state.shared).toBe(shared);
      expect(bossesPanelState(bossesState).details).toBe(true);
      expect(toString(bosses.render({ list: bossList(), setup: setupView('bank') }, bossesState))).toContain('data-action="setup-details" data-show="list" aria-pressed="true"');
      // Switched back in the Bosses view, the Slayer view shows the doll again.
      await bosses.actions['setup-details'](fakeContext(vi, { data: { list: bossList(), setup: setupView('bank') }, state: bossesState }), {});
      expect(render(data, ctx.state)).toContain('data-action="setup-details" data-show="list" aria-pressed="false"');
      expect(render(data, ctx.state)).toContain('<div class="setup-panel setup-panel-doll">');
    });

    it('the panel gets the expanded rows and the inventory tab of the view state', () => {
      const data = slayerSample('blueDragonsVorkath');
      for (const setupDetails of [false, true]) {
        const markup = render(data, { expanded: { weapon: true }, inventoryTab: 1, shared: { setupDetails } });

        expect(markup).toMatch(/data-action="setup-toggle" data-slot="weapon" [^>]*aria-expanded="true"/);
        expect(markup).toContain('data-action="setup-inventory" data-index="1" aria-pressed="true"');
      }
    });
  });

  it('slayer view: the smoke steps choose the second choice and return to the first', async () => {
    const data = slayerSample('blueDragons');
    const api = fakeApi(data.slayer, data.setup);
    const ctx = fakeContext(vi, { api, data });
    const calls = [];
    api.settings.set.mockImplementation(async (patch) => calls.push(['mode', patch.setupMode]));
    api.slayer.choose.mockImplementation(async (choice, accountId) => calls.push(['choose', choice, accountId]));
    ctx.reload.mockImplementation(async () => calls.push(['reload', ctx.state.expanded?.weapon === true]));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    let lines;
    try {
      await slayer.smoke(() => ctx);
      lines = [...logged.mock.calls];
    } finally {
      logged.mockRestore();
    }

    // The sample has no Getting there: the steps say so in one line, and go on.
    expect(lines).toEqual([[`The smoke steps of Getting there failed: the Slayer view with "${data.slayer.task.monsters[0].page}" picked shows no way`]]);
    expect(calls).toEqual([
      // The first monster of the row "Killing" picked, and the pick taken back (Getting there).
      ['reload', false], ['reload', false],
      ['mode', 'bank'], ['reload', false],
      ['reload', true],
      ['mode', 'recommended'], ['reload', true],
      ['mode', 'bank'], ['reload', true],
      // The full list, and the doll again.
      ['reload', true], ['reload', true],
      ['choose', 'boss:vorkath', ACCOUNT], ['reload', false],
      ['choose', 'generic', ACCOUNT], ['reload', false],
    ]);

    // A task without choices takes the steps of the setup alone; one without a setup none of them.
    const banshees = slayerSample('banshees');
    const lone = fakeContext(vi, { api: fakeApi(banshees.slayer, banshees.setup), data: banshees });
    await slayer.smoke(() => lone);
    expect(lone.api.settings.set).toHaveBeenCalledTimes(3);
    expect(lone.api.slayer.choose).not.toHaveBeenCalled();
    for (const kind of ['noAccount', 'noTask', 'noTier']) {
      const empty = fakeContext(vi, { api: fakeApi(null), data: slayerSample(kind) });
      await slayer.smoke(() => empty);
      expect(empty.reload, kind).not.toHaveBeenCalled();
    }
  });

  it('slayer view: hostile names are escaped', () => {
    const markup = render(slayerSample('hostile'), { monster: HOSTILE });

    expect(markup).toContain(`<div class="task-name">${HOSTILE_ESCAPED}</div>`);
    expect(markup).toContain(`data-monster="${HOSTILE_ESCAPED}"`);
    expect(markup).toContain(`aria-pressed="false">${HOSTILE_ESCAPED}</button>`);
    // The picked page is the hostile one, so the link leads to it, encoded and on the wiki.
    expect(wikiButtons(markup)).toEqual([[HOSTILE_ESCAPED, `https://oldschool.runescape.wiki/w/%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E`]]);
    expect(markup).not.toContain(HOSTILE);
    expect(markup.replace(/"[^"]*"/g, '""')).not.toMatch(/<[a-z][^>]*\son[a-z]+\s*=/i);
  });
});

// Getting there in the Slayer view (plan task 7, D19, D23, D26): one card below the task card and
// above the setup, about the task's monsters and the monster picked in the row "Killing".
describe('slayer view: Getting there', () => {
  const TASK = 'slayer:blue dragons';

  it('slayer view: the card follows the picked monster', async () => {
    const data = slayerSample('travel');
    const markup = render(data);
    const task = markup.indexOf('<section class="card task-card">');
    const card = markup.indexOf('<section class="card travel-card">');
    const setup = markup.indexOf(PANEL);
    expect(task).toBeGreaterThanOrEqual(0);
    expect(card).toBeGreaterThan(task);
    expect(setup).toBeGreaterThan(card);
    expect(markup).toContain('<div class="slot-title travel-group-title">The whole task</div>');

    // load asks for the task's own activity, with the monster picked, beside the setup.
    const view = data.slayer;
    const picked = { ...data.travel, subject: { ...data.travel.subject, monster: 'Baby blue dragon' } };
    const api = fakeApi(view, data.setup, picked);
    const state = { accountId: ACCOUNT, taskName: view.task.name, monster: 'Baby blue dragon' };
    const loaded = await slayer.load(api, state);
    expect(api.travel.get.mock.calls).toEqual([[TASK, { monster: 'Baby blue dragon' }]]);
    expect(loaded).toEqual({ slayer: view, setup: data.setup, setupFailed: false, travel: picked, travelFailed: false });
    // Without a pick none is sent; a pick that is no monster of the task is none.
    await slayer.load(api, { accountId: ACCOUNT, taskName: view.task.name });
    await slayer.load(api, { accountId: ACCOUNT, taskName: view.task.name, monster: 'Zulrah' });
    expect(api.travel.get.mock.calls.slice(1)).toEqual([[TASK, { monster: null }], [TASK, { monster: null }]]);

    // Picking a monster loads the view again, and the card that comes back is drawn: the whole
    // part below the task card fades in under the acted mark of the row (motion.css).
    const ctx = fakeContext(vi, { api, data });
    slayer.actions['slayer-monster'](ctx, { monster: 'Baby blue dragon' });
    expect(ctx.state.monster).toBe('Baby blue dragon');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(render({ ...data, travel: picked }, { monster: 'Baby blue dragon' })).toContain('travel-card');

    // A boss task asks for its boss (D23); the choice of a boss's setup changes nothing in the card.
    const boss = slayerSample('bossTask');
    const bossApi = fakeApi(boss.slayer, boss.setup, null);
    await slayer.load(bossApi, {});
    expect(bossApi.travel.get.mock.calls).toEqual([['boss:zulrah', { monster: null }]]);
    const chosen = slayerSample('blueDragonsVorkath');
    const chosenApi = fakeApi(chosen.slayer, chosen.setup, null);
    await slayer.load(chosenApi, {});
    expect(chosenApi.travel.get.mock.calls).toEqual([[TASK, { monster: null }]]);
    expect(render({ ...chosen, travel: data.travel, travelFailed: false })).toContain('travel-card');
    // A task GearScape has no data for, and no task at all, ask nothing.
    for (const kind of ['unknown', 'notSynced', 'noTask', 'bossUnnamed', 'noTier']) {
      const none = fakeApi(slayerSample(kind).slayer);
      const result = await slayer.load(none, {});
      expect(none.travel.get, kind).not.toHaveBeenCalled();
      expect(Object.hasOwn(result, 'travel'), kind).toBe(false);
    }

    // The view of another task, or of another account, is not shown: an answer that came late.
    expect(render({ ...data, travel: { ...data.travel, subject: { ...data.travel.subject, id: 'slayer:gargoyles' } } })).not.toContain('travel-card');
    expect(render({ ...data, travel: { ...data.travel, accountId: 'rsn:iron tester' } })).not.toContain('travel-card');
  });

  it('slayer view: a travel call that throws leaves the setup and shows the notice', async () => {
    const data = slayerSample('travelFailed');
    const markup = render(data);
    expect(markup).toContain('<div class="note-box">Getting there could not be shown because of an error in GearScape. The rest of the page is not affected.</div>');
    expect(markup).toContain(PANEL);
    expect(markup.indexOf('travel-card')).toBeLessThan(markup.indexOf(PANEL));

    const failure = new Error('the way could not be worked out');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const api = fakeApi(data.slayer, data.setup, failure);
      expect(await slayer.load(api, {})).toEqual({ slayer: data.slayer, setup: data.setup, setupFailed: false, travel: null, travelFailed: true });
      expect(logged.mock.calls).toEqual([[`Getting there for the Slayer task "${TASK}" could not be loaded:`, failure]]);
    } finally {
      logged.mockRestore();
    }
  });

  it('slayer view: a new task or another account drops travelOpen', async () => {
    const view = slayerViewFor('Lizards');
    const kept = () => ({ accountId: ACCOUNT, taskName: 'Lizards', travelOpen: { 'test-cave': true } });

    const same = kept();
    await slayer.load(fakeApi(view), same);
    expect(same).toEqual(kept());

    const other = kept();
    await slayer.load(fakeApi(slayerViewFor('Gargoyles')), other);
    expect(other).toEqual({ accountId: ACCOUNT, taskName: 'Gargoyles' });

    const elsewhere = kept();
    await slayer.load(fakeApi({ ...view, accountId: 'rsn:iron tester' }), elsewhere);
    expect(elsewhere).toEqual({ accountId: 'rsn:iron tester', taskName: 'Lizards' });
  });

  it('slayer view: the places open, the folds and I have this work on the view on screen', async () => {
    const data = slayerSample('travelKonar');
    const api = fakeApi(data.slayer, data.setup, data.travel);
    const ctx = fakeContext(vi, { api, data, state: { accountId: ACCOUNT } });

    // The place Konar assigned, then the task's other places behind their fold.
    expect(render(data)).toContain('<div class="fold travel-elsewhere"><button type="button" class="fold-toggle" id="fold-placesElsewhere"');
    slayer.actions['travel-place'](ctx, { place: '2' });
    expect(ctx.state.travelOpen).toEqual({ 'test-dungeon': true });
    expect(render(data, { ...ctx.state, shared: { folds: { placesElsewhere: true } } })).toContain('id="travel-place-2" data-action="travel-place" data-place="2" aria-expanded="true"');

    await slayer.actions['travel-have'](ctx, { unlock: 'travel:poh:portal@taverley-dungeon', have: 'yes' });
    expect(api.account.setUnlock.mock.calls).toEqual([['travel:poh:portal@taverley-dungeon', true, ACCOUNT]]);
    // An id of no view on screen sends nothing.
    await slayer.actions['travel-have'](ctx, { unlock: 'travel:poh:portal@test-tower', have: 'yes' });
    expect(api.account.setUnlock).toHaveBeenCalledTimes(1);
  });

  it('slayer view: the smoke steps pick the first monster, open the first place, and take the pick back', async () => {
    const data = slayerSample('travel');
    const api = fakeApi(data.slayer, data.setup, data.travel);
    const on = { state: { now: NOW }, data: null };
    const steps = [];
    const markups = [];
    const reload = vi.fn(async () => {
      on.data = await slayer.load(api, on.state);
      markups.push(render(on.data, on.state));
      steps.push([on.state.monster ?? null, on.state.travelOpen ?? null]);
    });
    const seen = vi.fn((selector) => seenIn(markups.at(-1), selector));
    const getContext = () => ({ api, state: on.state, data: on.data, navigate: () => reload(), reload, patch: () => true, focus: () => true, seen });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await reload();
    let lines;
    try {
      await slayer.smoke(getContext);
      lines = [...logged.mock.calls];
    } finally {
      logged.mockRestore();
    }

    const first = data.slayer.task.monsters[0].page;
    expect(steps.slice(1, 5)).toEqual([[first, null], [first, { 'taverley-dungeon': true }], [first, {}], [null, {}]]);
    expect(api.travel.get.mock.calls.slice(1, 5).map(([, options]) => options.monster)).toEqual([first, first, first, null]);
    expect(Object.hasOwn(on.state, 'monster')).toBe(false);
    // The page was looked at once, with the monster picked and the first place open, and showed a way.
    expect(seen.mock.calls).toEqual([[SMOKE_WAY_SELECTOR]]);
    expect(seen.mock.results[0].value).toBe(true);
    expect(lines).toEqual([]);
  });

  it('slayer view: the smoke steps say in one line that the view with the monster picked shows no way, and go on', async () => {
    const data = slayerSample('travel');
    const line = [`The smoke steps of Getting there failed: the Slayer view with "${data.slayer.task.monsters[0].page}" picked shows no way`];
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // The card draws no place: one line, and nothing to open.
      const none = fakeContext(vi, { api: fakeApi(data.slayer, data.setup, null), data: { ...data, travel: null } });
      await slayer.smoke(() => none);
      expect(logged.mock.calls).toEqual([line]);
      expect(none.seen).not.toHaveBeenCalled();
      // The steps of the setup and of the choices still ran.
      expect(none.api.settings.set).toHaveBeenCalledTimes(3);

      // The first place opened, and the page shows no way: one line.
      logged.mockClear();
      const unseen = fakeContext(vi, { api: fakeApi(data.slayer, data.setup, data.travel), data });
      unseen.seen.mockReturnValue(false);
      await slayer.smoke(() => unseen);
      expect(logged.mock.calls).toEqual([line]);
      expect(unseen.seen.mock.calls).toEqual([[SMOKE_WAY_SELECTOR]]);
    } finally {
      logged.mockRestore();
    }
  });

  describe('gating a paid boss task', () => {
    const paidTask = () => {
      const { slayer: view } = slayerSample('bossTask');
      Object.assign(view.task, { name: 'Vorkath', activityId: 'boss:vorkath', opens: 'boss:vorkath', shown: 'boss:vorkath' });
      return view;
    };

    it('load notes locked when the engine answers { locked: true }, and stays non-throwing', async () => {
      const view = paidTask();
      const api = fakeApi(view, { locked: true }, { locked: true });
      expect(await slayer.load(api, {})).toEqual({ slayer: view, setup: null, setupFailed: false, travel: null, travelFailed: false, locked: true });
    });

    it('renders the nudge in place of the setup and the route, and keeps the task tracking free', () => {
      const view = paidTask();
      const markup = render({ slayer: view, setup: null, setupFailed: false, travel: null, travelFailed: false, locked: true });
      expect(markup).toContain('Unlock The boss helper');
      expect(markup).not.toContain('travel-card');
      expect(markup).not.toContain('<div class="card-title">Setup</div>');
      expect(markup).toContain('<div class="task-name">Vorkath</div>');
      expect(markup).toContain('30 of 30 left');
    });

    it('renders the full setup for a taste boss task and a non-boss task, and when unlocked', () => {
      for (const kind of ['bossTask', 'blueDragons']) {
        const markup = render(slayerSample(kind));
        expect(markup).not.toContain('Unlock The boss helper');
        expect(markup).toContain('<div class="card-title">Setup</div>');
      }
      const unlocked = slayerSample('bossTask');
      expect(render(unlocked)).not.toContain('Unlock The boss helper');
    });
  });
});
