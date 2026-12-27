// The account menu: the one place where the account the app shows is chosen, which the account
// chip opens and the head of the Account view holds (plan item 10 of the simplification).
import { describe, expect, it, vi } from 'vitest';
import {
  accountMenu,
  choiceOf,
  createRemoval,
  followRuneLite,
  hiddenCount,
  removeAccount,
  removeControlId,
  setDefaultAccount,
  useAccount,
} from '../../../src/renderer/components/accountMenu.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { createStore } from '../../../src/renderer/store.js';
import { HOSTILE, KNOWN_ACCOUNTS, appSettings, fakeContext, syncState } from '../views/samples.js';

const MAIN = '-1234567890123456789';
const IRON = 'rsn:iron tester';
const draw = (data, extra) => toString(accountMenu(data, extra));
const data = (overrides = {}) => ({ settings: appSettings(), sync: syncState({ online: [MAIN], reason: 'exporter' }), accounts: KNOWN_ACCOUNTS(), ...overrides });
// The ways to choose: [what it does, the id it names or null, its words, pressed].
const choices = (markup) =>
  [...markup.matchAll(/<button type="button" class="account-choice" id="account-[\w-]+" data-action="(account-follow|account-use)"(?: data-id="([^"]*)")? aria-pressed="(true|false)"(?: title="[^"]*")?>([^<]*)/g)].map(
    ([, action, id, pressed, words]) => [action, id ?? null, words, pressed === 'true'],
  );

describe('accountMenu', () => {
  it('offers to follow RuneLite or to always use one of the known accounts, the one in effect pressed', () => {
    const following = draw(data());

    expect(following).toMatch(/^<div class="account-menu" role="group" aria-label="Account shown"><div class="account-menu-title">Account shown<\/div>/);
    expect(following).toContain('<div class="account-menu-status">Following RuneLite: <strong>Test Main</strong> <span class="text-muted">(logged in to RuneLite)</span></div>');
    expect(choices(following)).toEqual([
      ['account-follow', null, 'Follow RuneLite', true],
      ['account-use', MAIN, 'Test Main', false],
      ['account-use', IRON, 'Iron Tester', false],
    ]);
    // An account that is logged in to RuneLite right now says so.
    expect(following).toContain('title="Always use Test Main">Test Main<span class="account-online">online</span></button>');

    const pinned = draw(data({ settings: appSettings({ selectedAccountId: IRON }), sync: syncState({ activeId: IRON, reason: 'manual' }) }));
    expect(pinned).toContain('<div class="account-menu-status">Always using: <strong>Iron Tester</strong> <span class="text-muted">(chosen by hand)</span></div>');
    expect(choices(pinned).filter(([, , , pressed]) => pressed)).toEqual([['account-use', IRON, 'Iron Tester', true]]);
    expect(choiceOf(data({ settings: appSettings({ selectedAccountId: IRON }) }))).toEqual({ follow: false, pinned: IRON });
  });

  it('offers every known account, and none, as the one to show while nobody is logged in', () => {
    const markup = draw(data({ settings: appSettings({ defaultAccountId: IRON }) }));
    const options = [...markup.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map(([, value, selected, words]) => [value, words, selected !== undefined]);

    expect(markup).toContain('<label class="account-default">When nobody is logged in<select class="input-full input-inline" data-input="default-account">');
    expect(options).toEqual([['', 'None', false], [MAIN, 'Test Main', false], [IRON, 'Iron Tester', true]]);
  });

  it('says in one line that no account is known yet, with what it is handed, and offers nothing to choose', () => {
    // A first start: a pressed "Follow RuneLite" and an empty select said nothing.
    const markup = draw(data({ accounts: [] }), 'the way to add one');
    expect(markup).toBe(
      '<div class="account-menu" role="group" aria-label="Account shown"><div class="account-menu-title">Account shown</div>' +
        '<div class="account-menu-status">No account is known yet. GearScape shows the account logged in to RuneLite, or one you add by name.</div>the way to add one</div>',
    );
    expect(choices(markup)).toEqual([]);
    expect(markup).not.toContain('data-input');
    expect(draw({ settings: null, sync: null, accounts: null })).toContain('No account is known yet.');
  });

  it('gives each way to choose an id of its own, by the prefix it is handed, so the focus stays on it', () => {
    const markup = toString(accountMenu(data(), '', 'menu'));
    const ids = [...markup.matchAll(/ id="([^"]*)"/g)].map((match) => match[1]);

    expect(ids).toEqual([
      'menu-follow',
      'menu-use-_2d1234567890123456789',
      'menu-remove-_2d1234567890123456789',
      'menu-use-rsn_3airon_20tester',
      'menu-remove-rsn_3airon_20tester',
      'menu-manage',
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[\w-]+$/);
    // The Account view's menu starts its ids otherwise.
    expect(draw(data())).toContain('id="account-follow"');
  });

  it('puts what it is handed at its foot, and escapes the names of the accounts', () => {
    expect(draw(data(), '<em>x</em>')).toContain('&lt;em&gt;x&lt;/em&gt;<button type="button" class="link account-menu-manage"');
    const markup = draw(data({ accounts: [{ id: HOSTILE, rsn: HOSTILE }], sync: syncState({ activeId: HOSTILE }) }));
    expect(markup).not.toContain('<img');
    expect(markup).toContain(escapeHtml(HOSTILE));
  });

  it('copes with what is not there yet', () => {
    expect(choices(draw({ accounts: KNOWN_ACCOUNTS() }))).toEqual([
      ['account-follow', null, 'Follow RuneLite', true],
      ['account-use', MAIN, 'Test Main', false],
      ['account-use', IRON, 'Iron Tester', false],
    ]);
    expect(draw({ settings: null, sync: null, accounts: KNOWN_ACCOUNTS() })).toContain('<div class="account-menu-status">Following RuneLite</div>');
  });
});

describe('the controls of the menu', () => {
  const api = () => ({ accounts: { select: vi.fn(async () => null) }, settings: { set: vi.fn(async () => null) } });

  it('follow RuneLite, always use an account, and set the one for while nobody is logged in', async () => {
    const ctx = fakeContext(vi, { api: api() });

    await followRuneLite(ctx);
    await useAccount(ctx, { id: IRON });
    await useAccount(ctx, { id: '' });
    await useAccount(ctx, {});
    expect(ctx.api.accounts.select.mock.calls).toEqual([[null], [IRON]]);

    await setDefaultAccount(ctx, IRON);
    await setDefaultAccount(ctx, '');
    expect(ctx.api.settings.set.mock.calls).toEqual([[{ defaultAccountId: IRON }], [{ defaultAccountId: null }]]);
  });
});

// "Remove from GearScape" (sync/index.js): a control on each account's row, which asks first, in
// the menu itself, and the way to the accounts that were removed.
describe('removing an account', () => {
  const REMOVE = /<button type="button" class="account-remove" id="account-remove-([\w-]+)" data-action="account-remove-ask" data-id="([^"]*)" aria-label="([^"]*)" title="([^"]*)"><svg [^>]*aria-hidden="true"[^>]*>.*?<\/svg><\/button>/g;
  const QUESTION = 'It stays hidden until you show it again in Settings. What you entered in Bank and My Trades, the days you used your gear and the Grand Exchange offers GearScape saw stay on this computer and come back with it. Everything else you entered for it, such as owned items and setup choices, is deleted.';

  it('gives each account a control that removes it, named for a screen reader, beside its way to choose it', () => {
    const markup = draw(data());
    const controls = [...markup.matchAll(REMOVE)].map(([, part, id, label, title]) => [part, id, label, title]);

    expect(controls).toEqual([
      ['_2d1234567890123456789', MAIN, 'Remove Test Main from GearScape', 'Remove Test Main from GearScape'],
      ['rsn_3airon_20tester', IRON, 'Remove Iron Tester from GearScape', 'Remove Iron Tester from GearScape'],
    ]);
    // Each in the row of its account, after the way to choose it. Following RuneLite has none.
    expect(markup).toMatch(/<div class="account-row"><button type="button" class="account-choice" id="account-use-rsn_3airon_20tester"[^>]*>Iron Tester<\/button><button type="button" class="account-remove" id="account-remove-rsn_3airon_20tester"/);
    expect(markup).toMatch(/<div class="account-choices"><button type="button" class="account-choice" id="account-follow"/);
    expect(removeControlId('menu', IRON)).toBe('menu-remove-rsn_3airon_20tester');
  });

  it('asks in the place of the row whether to remove the account, with Remove and Cancel', () => {
    const markup = draw({ ...data(), removing: IRON });

    expect(markup).toContain(
      '<div class="account-confirm" role="group" aria-labelledby="account-confirm-text">' +
        `<div class="account-confirm-text" id="account-confirm-text">Remove <strong>Iron Tester</strong>? ${QUESTION}</div>` +
        '<div class="account-confirm-actions">' +
        `<button type="button" class="btn btn-sm btn-danger account-confirm-remove" id="account-confirm-remove" data-action="account-remove" data-id="${IRON}">Remove</button>` +
        `<button type="button" class="btn btn-sm" id="account-confirm-cancel" data-action="account-remove-cancel" data-id="${IRON}">Cancel</button>` +
        '</div></div>',
    );
    // The row it asks about is not there meanwhile; the other is as it was.
    expect(markup).not.toContain('id="account-use-rsn_3airon_20tester"');
    expect(markup).not.toContain('id="account-remove-rsn_3airon_20tester"');
    expect(choices(markup)).toEqual([
      ['account-follow', null, 'Follow RuneLite', true],
      ['account-use', MAIN, 'Test Main', false],
    ]);
    expect(markup.match(/class="account-confirm"/g)).toHaveLength(1);
    // Its ids start with the prefix of the menu, as every other id of it does.
    expect(toString(accountMenu({ ...data(), removing: IRON }, '', 'menu'))).toContain('id="menu-confirm-cancel"');
    // A question about an account the menu does not list is not asked.
    expect(draw({ ...data(), removing: 'rsn:somebody else' })).not.toContain('account-confirm');
  });

  it('escapes the name in the question and in the name of the control', () => {
    const accounts = [{ id: HOSTILE, rsn: HOSTILE }];
    const markup = draw({ accounts, sync: syncState({ activeId: HOSTILE }), removing: HOSTILE }) + draw({ accounts, sync: syncState() });

    expect(markup).not.toContain('<img');
    expect(markup).toContain(`Remove <strong>${escapeHtml(HOSTILE)}</strong>?`);
    expect(markup).toContain(`aria-label="Remove ${escapeHtml(HOSTILE)} from GearScape"`);
  });

  it('leads to the accounts in Settings at its foot, and says how many are hidden', () => {
    expect(draw(data(), 'the way to add one')).toMatch(/the way to add one<button type="button" class="link account-menu-manage" id="account-manage" data-action="account-manage">Manage accounts<\/button><\/div>$/);

    const hidden = draw(data({ settings: appSettings({ hiddenAccountIds: ['1', '2', '3'] }) }));
    expect(hidden).toContain('data-action="account-manage">Manage accounts (3 hidden)</button>');
    expect(draw(data({ settings: appSettings({ hiddenAccountIds: ['1'] }) }))).toContain('>Manage accounts (1 hidden)</button>');
  });

  it('says so when every account it knows is hidden, and offers the way to show them again', () => {
    const markup = draw(data({ accounts: [], settings: appSettings({ hiddenAccountIds: ['1', '2'] }) }), 'the way to add one');

    expect(markup).toBe(
      '<div class="account-menu" role="group" aria-label="Account shown"><div class="account-menu-title">Account shown</div>' +
        '<div class="account-menu-status">Every account GearScape knows is hidden. Show one again under Manage accounts, or add one by name.</div>' +
        'the way to add one<button type="button" class="link account-menu-manage" id="account-manage" data-action="account-manage">Manage accounts (2 hidden)</button></div>',
    );
    expect(choices(markup)).toEqual([]);
  });

  it('removes an account through the main process, by the id of its control', async () => {
    const ctx = fakeContext(vi, { api: { accounts: { remove: vi.fn(async () => null) } } });

    await removeAccount(ctx, { id: IRON });
    await removeAccount(ctx, { id: '' });
    await removeAccount(ctx, {});

    expect(ctx.api.accounts.remove.mock.calls).toEqual([[IRON]]);
  });

  it('counts the hidden accounts by the settings, and none where they are not there', () => {
    expect(hiddenCount(appSettings({ hiddenAccountIds: ['1', '2'] }))).toBe(2);
    for (const settings of [appSettings(), null, undefined, [], { hiddenAccountIds: 'x' }]) expect(hiddenCount(settings)).toBe(0);
  });
});

// The question before an account is removed, as renderer/index.js wires it to the page: the store
// of the frame, which holds the panel the chip opens, and the context of the view on screen.
describe('the question before an account is removed', () => {
  const PANEL_CLOSED = null;
  const panelOpen = (removing) => ({ data: null, failed: false, ...(removing === undefined ? {} : { removing }) });

  // `missing`: selectors of controls that are not on the page. `steps` records, in order, the
  // reloads, the refreshes of the panel and the chip, and every focus: [where, selector].
  function setup({ menu = PANEL_CLOSED, state = {}, missing = [], remove = async () => null } = {}) {
    const steps = [];
    const store = createStore({ menu });
    const inside = { id: 'a control of the panel' };
    const ctx = fakeContext(vi, { api: { accounts: { remove: vi.fn(remove) } }, state });
    ctx.reload.mockImplementation(async () => {
      steps.push('reload');
    });
    ctx.focus.mockImplementation((selector) => {
      steps.push(['view', selector]);
      return !missing.includes(selector);
    });
    const refresh = vi.fn(async () => {
      steps.push('refresh');
    });
    const focusInPanel = vi.fn((selector) => {
      steps.push(['panel', selector]);
      return !missing.includes(selector);
    });
    const removal = createRemoval({ store, inPanel: (target) => target === inside, focusInPanel, refresh });
    return { store, ctx, removal, steps, refresh, inside };
  }

  it('tells the panel from the Account view by where the control that was used stands', () => {
    const { removal, inside } = setup();

    expect(removal.menuOf({ target: inside })).toBe('menu');
    expect(removal.menuOf({ target: { id: 'a control of the view' } })).toBe('account');
    expect(removal.menuOf(undefined)).toBe('account');
  });

  it('asks in the panel with the focus on Cancel, and takes the question back with the focus on the control of the account', async () => {
    const { store, ctx, removal, steps } = setup({ menu: panelOpen() });

    await removal.ask(ctx, 'menu', IRON);
    expect(store.get().menu).toEqual(panelOpen(IRON));
    await removal.ask(ctx, 'menu', null, IRON);
    expect(store.get().menu).toEqual(panelOpen(null));

    // The panel is written by its store; the view on screen is not shown anew.
    expect(steps).toEqual([
      ['panel', '[id="menu-confirm-cancel"]'],
      ['panel', `[id="${removeControlId('menu', IRON)}"]`],
    ]);
    expect(ctx.reload).not.toHaveBeenCalled();
    expect(ctx.state.removing).toBeUndefined();
  });

  it('asks nothing in a panel that is closed', async () => {
    const { store, ctx, removal, steps } = setup();

    await removal.ask(ctx, 'menu', IRON);

    expect(store.get().menu).toBeNull();
    expect(steps).toEqual([]);
  });

  it('asks in the Account view once it is shown anew, with the focus on Cancel, and takes the question back the same way', async () => {
    const { store, ctx, removal, steps } = setup({ menu: panelOpen() });

    await removal.ask(ctx, 'account', IRON);
    expect(ctx.state.removing).toBe(IRON);
    await removal.ask(ctx, 'account', null, IRON);
    expect(ctx.state.removing).toBeNull();

    expect(steps).toEqual(['reload', ['view', '[id="account-confirm-cancel"]'], 'reload', ['view', '[id="account-remove-rsn_3airon_20tester"]']]);
    // The question of the view is not the panel's.
    expect(store.get().menu).toEqual(panelOpen());
  });

  it('removes the account, takes the question away, and once all is shown again puts the focus on the first way to choose', async () => {
    const panel = setup({ menu: panelOpen(IRON) });
    await panel.removal.confirm(panel.ctx, 'menu', { id: IRON });

    expect(panel.ctx.api.accounts.remove.mock.calls).toEqual([[IRON]]);
    expect(panel.store.get().menu).toEqual(panelOpen(null));
    expect(panel.steps).toEqual(['refresh', 'reload', ['panel', '[id="menu-follow"]']]);

    const view = setup({ state: { removing: IRON } });
    await view.removal.confirm(view.ctx, 'account', { id: IRON });

    expect(view.ctx.state.removing).toBeNull();
    expect(view.steps).toEqual(['refresh', 'reload', ['view', '[id="account-follow"]']]);
  });

  it('puts the focus on the way to manage the accounts once every one is hidden', async () => {
    const panel = setup({ menu: panelOpen(IRON), missing: ['[id="menu-follow"]'] });
    await panel.removal.confirm(panel.ctx, 'menu', { id: IRON });
    expect(panel.steps.slice(-2)).toEqual([
      ['panel', '[id="menu-follow"]'],
      ['panel', '[id="menu-manage"]'],
    ]);

    const view = setup({ state: { removing: IRON }, missing: ['[id="account-follow"]'] });
    await view.removal.confirm(view.ctx, 'account', { id: IRON });
    expect(view.steps.slice(-2)).toEqual([
      ['view', '[id="account-follow"]'],
      ['view', '[id="account-manage"]'],
    ]);
  });

  it('takes the question away and shows all again when the main process could not remove the account, and passes the error on', async () => {
    const failure = new Error('untrusted sender');
    const { store, ctx, removal, refresh } = setup({
      menu: panelOpen(IRON),
      remove: async () => {
        throw failure;
      },
    });

    await expect(removal.confirm(ctx, 'menu', { id: IRON })).rejects.toBe(failure);

    expect(store.get().menu).toEqual(panelOpen(null));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('on Escape takes back the question of the panel first, leaves the panel to be closed next, then takes back that of the view', async () => {
    const { store, ctx, removal, steps } = setup({ menu: panelOpen(IRON), state: { removing: MAIN } });

    await removal.takeBack(ctx);
    expect(store.get().menu).toEqual(panelOpen(null));
    expect(ctx.state.removing).toBe(MAIN);
    expect(steps).toEqual([['panel', '[id="menu-remove-rsn_3airon_20tester"]']]);

    // No question of the panel: Escape closes the panel, which the question of the view stands behind.
    expect(removal.takeBack(ctx)).toBeNull();
    expect(ctx.state.removing).toBe(MAIN);

    store.set({ menu: PANEL_CLOSED });
    await removal.takeBack(ctx);
    expect(ctx.state.removing).toBeNull();
    expect(steps.slice(1)).toEqual(['reload', ['view', '[id="account-remove-_2d1234567890123456789"]']]);

    // Nothing is left to take back.
    expect(removal.takeBack(ctx)).toBeNull();
    const none = setup({ menu: panelOpen() });
    expect(none.removal.takeBack(none.ctx)).toBeNull();
    expect(none.steps).toEqual([]);
  });
});
