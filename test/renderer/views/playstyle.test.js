// The Personal Playstyle Advisor view: its lanes and cards, the three register colours, the four
// card actions kept apart, the returnable snoozed list, the already-doing list, and the stated
// preferences. The handlers act only on a boss on screen and for the active account.
import { describe, expect, it, vi } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import { openBossPatch } from '../../../src/renderer/views/bosses.js';
import view, { keysOnScreen } from '../../../src/renderer/views/playstyle.js';
import { NOW, fakeContext } from './samples.js';

const ACC = 'acc-1';

const rec = (key, over = {}) => ({
  key,
  name: over.name ?? key,
  image: null,
  tier: 't1',
  state: 'ready',
  wilderness: false,
  onTask: false,
  favourite: false,
  score: 100,
  decision: null,
  why: [{ register: 'fact', text: 'Your gear and stats cover the usual setup.' }],
  ...over,
});

const psView = (over = {}) => ({
  accountId: ACC,
  preferences: {},
  favourites: [],
  cold: false,
  lanes: { ready: [], almost: [], discovery: [], snoozed: [] },
  doing: [],
  counts: { ready: 0, almost: 0, discovery: 0, snoozed: 0, doing: 0, suppressed: 0 },
  ...over,
});

const fakeApi = () => ({
  playstyle: {
    get: vi.fn(async () => psView()),
    setPreferences: vi.fn(async () => ({})),
    decide: vi.fn(async () => []),
    undecide: vi.fn(async () => []),
    setDoing: vi.fn(async () => []),
    setFavourites: vi.fn(async () => []),
    clear: vi.fn(async () => ({})),
  },
  account: {
    get: vi.fn(async () => ({ account: { manual: { focus: { target: null } } } })),
    setFocus: vi.fn(async () => ({})),
  },
});

const render = (data, state = {}) => toString(view.render(data, { now: NOW, ...state }));
const ctxWith = (viewData, state = {}) => fakeContext(vi, { api: fakeApi(), state, data: { view: viewData } });

describe('playstyle render', () => {
  it('invites connecting an account when there is none', () => {
    const markup = render({ view: null });
    expect(markup).toContain('once an account is connected');
  });

  it('shows a ready card with its name, badge, three-register why lines and the four actions', () => {
    const data = { view: psView({ lanes: { ready: [rec('zulrah', { name: 'Zulrah', why: [
      { register: 'fact', text: 'Your gear and stats cover the usual setup.' },
      { register: 'you', text: 'You told me you prefer magic.' },
      { register: 'guess', text: 'Usually fought with magic.' },
    ] })], almost: [], discovery: [], snoozed: [] }, counts: { ready: 1, almost: 0, discovery: 0 } }) };
    const markup = render(data);
    expect(markup).toContain('id="ps-card-zulrah"');
    expect(markup).toContain('Zulrah');
    expect(markup).toContain('data-register="fact"');
    expect(markup).toContain('data-register="you"');
    expect(markup).toContain('data-register="guess"');
    expect(markup).toContain('ps-why-fact');
    expect(markup).toContain('ps-why-you');
    expect(markup).toContain('ps-why-guess');
    // the four actions, kept apart
    expect(markup).toContain('data-action="ps-decide" data-decision="accept" data-key="zulrah"');
    expect(markup).toContain('data-action="ps-decide" data-decision="postpone" data-key="zulrah"');
    expect(markup).toContain('data-action="ps-doing" data-key="zulrah"');
    expect(markup).toContain('data-action="ps-reject" data-key="zulrah"');
    // reasons are hidden until "Not for me" is opened
    expect(markup).not.toContain('data-action="ps-reject-reason"');
  });

  it('opens the reject reasons for the card named by state.rejecting', () => {
    const data = { view: psView({ lanes: { ready: [rec('zulrah')], almost: [], discovery: [], snoozed: [] } }) };
    const markup = render(data, { rejecting: 'zulrah' });
    for (const reason of ['taste', 'too_hard', 'grind', 'have_drops']) {
      expect(markup).toContain(`data-action="ps-reject-reason" data-key="zulrah" data-reason="${reason}"`);
    }
  });

  it('shows the cold-start welcome only when cold', () => {
    expect(render({ view: psView({ cold: true }) })).toContain('ps-welcome');
    expect(render({ view: psView({ cold: false }) })).not.toContain('ps-welcome');
  });

  it('marks a Wilderness boss and an on-task boss with badges', () => {
    const data = { view: psView({ lanes: { ready: [rec('callisto', { wilderness: true, onTask: true })], almost: [], discovery: [], snoozed: [] } }) };
    const markup = render(data);
    expect(markup).toContain('Wilderness');
    expect(markup).toContain('On task');
  });

  it('keeps a snoozed boss visible with a way back that is a plain un-snooze, not an accept', () => {
    const data = { view: psView({ lanes: { ready: [], almost: [], discovery: [], snoozed: [rec('tob', { name: 'Theatre of Blood', decision: { action: 'postpone' } })] } }) };
    const markup = render(data);
    expect(markup).toContain('ps-card-snoozed');
    expect(markup).toContain('Set aside');
    expect(markup).toContain('data-action="ps-bringback" data-key="tob"'); // Bring back = un-snooze
    expect(markup).not.toContain('data-decision="accept" data-key="tob"'); // never recorded as an accept
  });

  it('marks an accepted card Planned, with the accept button turned into its undo, Planned kept apart from Doing', () => {
    const data = { view: psView({ lanes: { ready: [rec('zulrah', { decision: { action: 'accept' } })], almost: [], discovery: [], snoozed: [] } }) };
    const markup = render(data);
    expect(markup).toContain('>Planned</span>'); // the Planned badge
    expect(markup).toContain('data-action="ps-unplan" data-key="zulrah"'); // undo the accept
    expect(markup).not.toContain('data-action="ps-decide" data-decision="accept" data-key="zulrah"'); // no re-accept button
    // Planned is not Doing: the card stays in its lane and still offers the separate "I'm on this" opt-in.
    expect(markup).toContain('data-action="ps-doing" data-key="zulrah"');
    expect(markup).not.toContain('id="ps-lane-doing"');
  });

  it('shows the plain accept button on a card that is not planned', () => {
    const data = { view: psView({ lanes: { ready: [rec('zulrah')], almost: [], discovery: [], snoozed: [] } }) };
    const markup = render(data);
    expect(markup).toContain('data-action="ps-decide" data-decision="accept" data-key="zulrah"');
    expect(markup).not.toContain('data-action="ps-unplan"');
    expect(markup).not.toContain('>Planned</span>');
  });

  it('renders only the GP rewards control, never uniques, pet or progression', () => {
    const markup = render({ view: psView({ preferences: { rewards: ['pet', 'uniques', 'progression'] } }) });
    expect(markup).not.toContain('Rewards you want');
    expect(markup).toContain('data-reward="gp"');
    expect(markup).toContain('GP rewards');
    expect(markup).toContain('data-axis="reward"');
    for (const hidden of ['uniques', 'pet', 'progression']) expect(markup).not.toContain(`data-reward="${hidden}"`);
    expect(markup).not.toMatch(/data-reward="gp"\s+checked/);
  });

  it('shows the GP rewards checkbox checked only when gp is stored', () => {
    const on = render({ view: psView({ preferences: { rewards: ['pet', 'gp'] } }) });
    expect(on).toMatch(/data-reward="gp"\s+checked/);
    const off = render({ view: psView({ preferences: { rewards: ['pet'] } }) });
    expect(off).not.toMatch(/data-reward="gp"\s+checked/);
  });

  it('lists already-doing bosses with a way to un-mark them', () => {
    const data = { view: psView({ doing: [{ key: 'vorkath', name: 'Vorkath', image: null }], counts: { doing: 1 } }) };
    const markup = render(data);
    expect(markup).toContain('id="ps-lane-doing"');
    expect(markup).toContain('data-action="ps-undoing" data-key="vorkath"');
  });

  it('reflects the stored preferences in the panel', () => {
    const markup = render({ view: psView({ preferences: { style: 'magic', avoidWilderness: true, rewards: ['pet'] } }) });
    expect(markup).toContain('<option value="magic" selected>');
    expect(markup).toMatch(/data-axis="avoidWilderness"[^>]*checked/);
  });

  it('words the length control as encounter length, never trips', () => {
    const markup = render({ view: psView({ preferences: { length: 'long' } }) });
    expect(markup).toContain('Encounter length');
    expect(markup).toContain('<option value="long" selected>Long</option>');
    expect(/trip/i.test(markup)).toBe(false);
  });
});

describe('playstyle card tier chip', () => {
  const cardOf = (tier) => render({ view: psView({ lanes: { ready: [rec('zulrah', { tier })], almost: [], discovery: [], snoozed: [] }, counts: { ready: 1, almost: 0, discovery: 0 } }) });

  it('shows the difficulty tier on a card', () => {
    expect(cardOf('Elite')).toContain('<span class="badge badge-blue">Elite</span>');
  });

  it('shows no chip for a boss without a tier', () => {
    expect(cardOf(null)).not.toContain('badge-blue');
  });
});

describe('playstyle lane cap (show more / show fewer)', () => {
  const many = (n, prefix) => Array.from({ length: n }, (_, i) => rec(`${prefix}-${i}`));
  const bigView = (over = {}) => psView({
    lanes: { ready: many(20, 'r'), almost: many(20, 'a'), discovery: many(20, 'd'), snoozed: many(20, 's') },
    counts: { ready: 20, almost: 20, discovery: 20, snoozed: 20, doing: 0, suppressed: 0 },
    ...over,
  });
  const cardsIn = (html, id) => {
    const start = html.indexOf(`id="ps-lane-${id}"`);
    const rest = html.slice(start + 1);
    const next = rest.search(/<section class="ps-lane"/);
    const section = next === -1 ? rest : rest.slice(0, next);
    return { section, cards: (section.match(/class="card ps-card/g) ?? []).length };
  };

  it('starts collapsed: home() has no lane expanded', () => {
    expect(view.home().expanded).toEqual({});
  });

  it('caps ready and almost at 12 cards with a "Show all 20" control', () => {
    const html = render({ view: bigView() }, view.home());
    for (const id of ['ready', 'almost']) {
      const { section, cards } = cardsIn(html, id);
      expect(cards).toBe(12);
      expect(section).toContain('data-action="ps-show-more"');
      expect(section).toContain(`data-lane="${id}"`);
      expect(section).toContain('Show all 20');
    }
  });

  it('shows no control when a lane fits under the cap', () => {
    const html = render({ view: psView({ lanes: { ready: many(12, 'r'), almost: [], discovery: [], snoozed: [] }, counts: { ready: 12, almost: 0, discovery: 0, snoozed: 0 } }) }, view.home());
    expect(html).not.toContain('ps-show-more');
  });

  it('renders every card and "Show fewer" once the lane is expanded', () => {
    const html = render({ view: bigView() }, { expanded: { ready: true } });
    const ready = cardsIn(html, 'ready');
    expect(ready.cards).toBe(20);
    expect(ready.section).toContain('Show fewer');
    expect(ready.section).not.toContain('Show all');
    expect(cardsIn(html, 'almost').cards).toBe(12); // expansion is per lane
  });

  it('never gives Discovery or Snoozed the control, however large', () => {
    const html = render({ view: bigView() }, view.home());
    expect(cardsIn(html, 'discovery').section).not.toContain('ps-show-more');
    expect(cardsIn(html, 'discovery').cards).toBe(20);
    expect(cardsIn(html, 'snoozed').section).not.toContain('ps-show-more');
    expect(cardsIn(html, 'snoozed').cards).toBe(20);
  });

  it('ps-show-more toggles the lane open and closed, and reloads', async () => {
    const ctx = ctxWith(bigView(), view.home());
    await view.actions['ps-show-more'](ctx, { lane: 'almost' });
    expect(ctx.state.expanded.almost).toBe(true);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    await view.actions['ps-show-more'](ctx, { lane: 'almost' });
    expect(ctx.state.expanded.almost).toBeFalsy();
  });

  it('ps-show-more refuses a lane that is not paginated', async () => {
    const ctx = ctxWith(bigView(), view.home());
    for (const lane of ['discovery', 'snoozed', 'bogus', undefined]) await view.actions['ps-show-more'](ctx, { lane });
    expect(ctx.state.expanded).toEqual({});
  });

  it('load() resets expansion when the account changes, but keeps it for the same account', async () => {
    const api = { playstyle: { get: vi.fn(async () => psView({ accountId: 'acc-1' })) }, account: { get: vi.fn(async () => null) } };
    const state = { ...view.home(), accountId: 'acc-1', expanded: { ready: true } };
    await view.load(api, state);
    expect(state.expanded).toEqual({ ready: true });
    api.playstyle.get = vi.fn(async () => psView({ accountId: 'acc-2' }));
    await view.load(api, state);
    expect(state.expanded).toEqual({});
  });
});

describe('keysOnScreen', () => {
  it('collects every lane, snoozed and doing key', () => {
    const v = psView({ lanes: { ready: [rec('a')], almost: [rec('b')], discovery: [rec('c')], snoozed: [rec('d')] }, doing: [{ key: 'e', name: 'e' }] });
    expect(keysOnScreen(v)).toEqual(new Set(['a', 'b', 'c', 'd', 'e']));
  });
});

describe('playstyle actions', () => {
  const onScreen = () => psView({ lanes: { ready: [rec('zulrah')], almost: [], discovery: [], snoozed: [] } });

  it('ps-decide records an accept for the boss and reloads', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-decide'](ctx, { key: 'zulrah', decision: 'accept' });
    expect(ctx.api.playstyle.decide).toHaveBeenCalledWith('zulrah', 'accept', undefined, ACC);
    expect(ctx.reload).toHaveBeenCalled();
  });

  it('ps-decide ignores a boss not on screen', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-decide'](ctx, { key: 'not-shown', decision: 'accept' });
    expect(ctx.api.playstyle.decide).not.toHaveBeenCalled();
  });

  it('ps-reject toggles the reason picker without recording anything', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-reject'](ctx, { key: 'zulrah' });
    expect(ctx.state.rejecting).toBe('zulrah');
    expect(ctx.api.playstyle.decide).not.toHaveBeenCalled();
    await view.actions['ps-reject'](ctx, { key: 'zulrah' }); // toggles closed
    expect(ctx.state.rejecting).toBeUndefined();
  });

  it('ps-reject-reason records the reject with the chosen reason', async () => {
    const ctx = ctxWith(onScreen(), { rejecting: 'zulrah' });
    await view.actions['ps-reject-reason'](ctx, { key: 'zulrah', reason: 'taste' });
    expect(ctx.api.playstyle.decide).toHaveBeenCalledWith('zulrah', 'reject', 'taste', ACC);
    expect(ctx.state.rejecting).toBeUndefined();
  });

  it('ps-reject-reason refuses an unknown reason', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-reject-reason'](ctx, { key: 'zulrah', reason: 'bogus' });
    expect(ctx.api.playstyle.decide).not.toHaveBeenCalled();
  });

  it('ps-doing and ps-undoing toggle the doing state', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-doing'](ctx, { key: 'zulrah' });
    expect(ctx.api.playstyle.setDoing).toHaveBeenCalledWith('zulrah', true, ACC);
    const ctx2 = ctxWith(psView({ doing: [{ key: 'vorkath', name: 'Vorkath' }] }));
    await view.actions['ps-undoing'](ctx2, { key: 'vorkath' });
    expect(ctx2.api.playstyle.setDoing).toHaveBeenCalledWith('vorkath', false, ACC);
  });

  it('ps-bringback un-snoozes by removing the postpone and any earlier accept, never recording one', async () => {
    const ctx = ctxWith(psView({ lanes: { ready: [], almost: [], discovery: [], snoozed: [rec('tob')] } }));
    await view.actions['ps-bringback'](ctx, { key: 'tob' });
    expect(ctx.api.playstyle.undecide).toHaveBeenCalledWith('tob', ['accept', 'postpone'], ACC);
    expect(ctx.api.playstyle.decide).not.toHaveBeenCalled();
    expect(ctx.reload).toHaveBeenCalled();
  });

  it('ps-bringback ignores a boss not on screen', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-bringback'](ctx, { key: 'not-shown' });
    expect(ctx.api.playstyle.undecide).not.toHaveBeenCalled();
  });

  it('ps-unplan undoes the accept by removing it, never recording anything', async () => {
    const ctx = ctxWith(psView({ lanes: { ready: [rec('zulrah', { decision: { action: 'accept' } })], almost: [], discovery: [], snoozed: [] } }));
    await view.actions['ps-unplan'](ctx, { key: 'zulrah' });
    expect(ctx.api.playstyle.undecide).toHaveBeenCalledWith('zulrah', ['accept'], ACC);
    expect(ctx.api.playstyle.decide).not.toHaveBeenCalled();
    expect(ctx.reload).toHaveBeenCalled();
  });

  it('ps-unplan ignores a boss not on screen', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-unplan'](ctx, { key: 'not-shown' });
    expect(ctx.api.playstyle.undecide).not.toHaveBeenCalled();
  });

  it('ps-fav writes the whole toggled list, importing the legacy favourites', async () => {
    // ps-fav re-reads the effective favourites fresh, then toggles; a first star must keep the legacy ones.
    const ctx = ctxWith(psView({ favourites: ['vorkath'], lanes: { ready: [rec('zulrah')], almost: [], discovery: [], snoozed: [] } }));
    ctx.api.playstyle.get.mockResolvedValue(psView({ favourites: ['vorkath'] }));
    await view.actions['ps-fav'](ctx, { key: 'zulrah' });
    expect(ctx.api.playstyle.setFavourites).toHaveBeenCalledWith(['vorkath', 'zulrah'], ACC);
  });

  it('ps-fav unstars by removing the key from the list', async () => {
    const ctx = ctxWith(psView({ favourites: ['vorkath', 'zulrah'], lanes: { ready: [rec('zulrah')], almost: [], discovery: [], snoozed: [] } }));
    ctx.api.playstyle.get.mockResolvedValue(psView({ favourites: ['vorkath', 'zulrah'] }));
    await view.actions['ps-fav'](ctx, { key: 'zulrah' });
    expect(ctx.api.playstyle.setFavourites).toHaveBeenCalledWith(['vorkath'], ACC);
  });

  it('ps-fav toggles from the freshly read favourites, not the stale view copy', async () => {
    // The view rendered with no favourites, but one was starred since; ps-fav must act on the fresh
    // list (what the previous write saved), the way the Bosses view re-reads before toggling.
    const ctx = ctxWith(psView({ favourites: [], lanes: { ready: [rec('zulrah')], almost: [], discovery: [], snoozed: [] } }));
    ctx.api.playstyle.get.mockResolvedValue(psView({ favourites: ['vorkath'] }));
    await view.actions['ps-fav'](ctx, { key: 'zulrah' });
    expect(ctx.api.playstyle.setFavourites).toHaveBeenCalledWith(['vorkath', 'zulrah'], ACC);
  });

  it('ps-clear resets the preferences', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-clear'](ctx, { scope: 'preferences' });
    expect(ctx.api.playstyle.clear).toHaveBeenCalledWith('preferences', ACC);
  });
});

describe('playstyle preference inputs', () => {
  const el = (dataset) => ({ dataset });

  it('sets a select axis, and clears it with an empty value', async () => {
    const ctx = ctxWith(psView());
    await view.inputs['ps-pref'](ctx, 'magic', el({ axis: 'style' }));
    expect(ctx.api.playstyle.setPreferences).toHaveBeenCalledWith({ style: 'magic' }, ACC);
    await view.inputs['ps-pref'](ctx, '', el({ axis: 'style' }));
    expect(ctx.api.playstyle.setPreferences).toHaveBeenLastCalledWith({ style: null }, ACC);
  });

  it('sets the avoid-wilderness checkbox', async () => {
    const ctx = ctxWith(psView());
    await view.inputs['ps-pref'](ctx, true, el({ axis: 'avoidWilderness' }));
    expect(ctx.api.playstyle.setPreferences).toHaveBeenCalledWith({ avoidWilderness: true }, ACC);
  });

  it('adds and removes a reward from the set', async () => {
    const add = ctxWith(psView({ preferences: { rewards: [] } }));
    await view.inputs['ps-pref'](add, true, el({ axis: 'reward', reward: 'pet' }));
    expect(add.api.playstyle.setPreferences).toHaveBeenCalledWith({ rewards: ['pet'] }, ACC);
    const remove = ctxWith(psView({ preferences: { rewards: ['pet', 'gp'] } }));
    await view.inputs['ps-pref'](remove, false, el({ axis: 'reward', reward: 'pet' }));
    expect(remove.api.playstyle.setPreferences).toHaveBeenCalledWith({ rewards: ['gp'] }, ACC);
  });

  it('refuses an unknown axis and an unknown reward', async () => {
    const ctx = ctxWith(psView());
    await view.inputs['ps-pref'](ctx, 'x', el({ axis: 'bogus' }));
    await view.inputs['ps-pref'](ctx, true, el({ axis: 'reward', reward: 'bogus' }));
    expect(ctx.api.playstyle.setPreferences).not.toHaveBeenCalled();
  });
});

describe('playstyle go actions (open setup, set focus)', () => {
  const onScreen = (extra = {}) => psView({ lanes: { ready: [rec('zulrah')], almost: [], discovery: [], snoozed: [] }, ...extra });

  it('renders a go row apart from the four decision buttons', () => {
    const markup = render({ view: onScreen({ focusKey: null }) });
    expect(markup).toContain('data-action="ps-open-setup" data-key="zulrah"');
    expect(markup).toContain('data-action="ps-set-focus" data-key="zulrah"');
    expect(markup).toContain('class="ps-go"');
    const actions = markup.slice(markup.indexOf('class="ps-actions"'), markup.indexOf('class="ps-go"'));
    expect(actions).not.toContain('ps-set-focus');
    expect(actions).not.toContain('ps-open-setup');
  });

  it('renders a disabled "Your focus" with no setter for the focused boss', () => {
    const markup = render({ view: onScreen({ focusKey: 'zulrah' }) });
    expect(markup).toContain('Your focus');
    expect(markup).not.toContain('data-action="ps-set-focus"');
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Your focus<\/button>/);
  });

  it('ps-open-setup navigates to the boss in Bosses', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-open-setup'](ctx, { key: 'zulrah' });
    expect(ctx.navigate).toHaveBeenCalledWith('bosses', openBossPatch(ACC, 'zulrah'));
  });

  it('ps-set-focus sets a boss focus for the account, then reloads', async () => {
    const ctx = ctxWith(onScreen({ focusKey: null }));
    await view.actions['ps-set-focus'](ctx, { key: 'zulrah' });
    expect(ctx.api.account.setFocus).toHaveBeenCalledWith({ kind: 'boss', key: 'zulrah' }, ACC);
    expect(ctx.reload).toHaveBeenCalled();
  });

  it('a null setFocus result does not throw and still reloads', async () => {
    const ctx = ctxWith(onScreen());
    ctx.api.account.setFocus.mockResolvedValue(null);
    await expect(view.actions['ps-set-focus'](ctx, { key: 'zulrah' })).resolves.not.toThrow();
    expect(ctx.reload).toHaveBeenCalled();
  });

  it('ps-set-focus on the already-focused boss fires no setter', async () => {
    const ctx = ctxWith(onScreen({ focusKey: 'zulrah' }));
    await view.actions['ps-set-focus'](ctx, { key: 'zulrah' });
    expect(ctx.api.account.setFocus).not.toHaveBeenCalled();
  });

  it('both actions ignore a key not on screen', async () => {
    const ctx = ctxWith(onScreen());
    await view.actions['ps-open-setup'](ctx, { key: 'nope' });
    await view.actions['ps-set-focus'](ctx, { key: 'nope' });
    expect(ctx.navigate).not.toHaveBeenCalled();
    expect(ctx.api.account.setFocus).not.toHaveBeenCalled();
  });

  it('load() attaches the boss focus key, or null for other/no focus', async () => {
    const api = fakeApi();
    api.account.get.mockResolvedValue({ account: { manual: { focus: { target: { kind: 'boss', key: 'zulrah' } } } } });
    expect((await view.load(api, view.home())).view.focusKey).toBe('zulrah');
    api.account.get.mockResolvedValue({ account: { manual: { focus: { target: { kind: 'quest', key: 'x' } } } } });
    expect((await view.load(api, view.home())).view.focusKey).toBeNull();
    api.account.get.mockResolvedValue(null);
    expect((await view.load(api, view.home())).view.focusKey).toBeNull();
  });

  it('load() keeps the no-account pointer when there is no view', async () => {
    const api = fakeApi();
    api.playstyle.get.mockResolvedValue(null);
    expect((await view.load(api, view.home())).view).toBeNull();
  });
});

describe('playstyle long-term goals lane', () => {
  const many = (n, prefix) => Array.from({ length: n }, (_, i) => rec(`${prefix}-${i}`));
  const lanes = (over) => ({ ready: [], almost: [], longTerm: [], discovery: [], snoozed: [], ...over });
  it('renders a distinct Long-term goals lane between almost and Goals to work toward', () => {
    const html = render({ view: psView({ lanes: lanes({ almost: [rec('a')], longTerm: [rec('gm')], discovery: [rec('d')] }) }) });
    expect(html).toContain('id="ps-lane-longTerm"');
    expect(html).toContain('Long-term goals');
    expect(html).toContain('Goals to work toward');
    expect(html.indexOf('ps-lane-almost')).toBeLessThan(html.indexOf('ps-lane-longTerm'));
    expect(html.indexOf('ps-lane-longTerm')).toBeLessThan(html.indexOf('ps-lane-discovery'));
  });
  it('omits the lane when empty and caps it at 12', () => {
    expect(render({ view: psView({ lanes: lanes({ ready: [rec('z')] }) }) })).not.toContain('ps-lane-longTerm');
    const html = render({ view: psView({ lanes: lanes({ longTerm: many(20, 'g') }), counts: { longTerm: 20 } }) }, view.home());
    const start = html.indexOf('id="ps-lane-longTerm"');
    const section = html.slice(start);
    expect((section.match(/class="card ps-card/g) ?? []).length).toBe(12);
    expect(section).toContain('Show all 20');
  });
  it('does not show the no-suggestions note when only the long-term lane has cards', () => {
    const html = render({ view: psView({ lanes: lanes({ longTerm: [rec('gm')] }), counts: { ready: 0, almost: 0, longTerm: 1, discovery: 0 } }) });
    expect(html).toContain('id="ps-lane-longTerm"');
    expect(html).not.toContain('No boss suggestions yet');
  });
  it('shows the no-suggestions note when every count is zero', () => {
    const html = render({ view: psView({ lanes: lanes(), counts: { ready: 0, almost: 0, longTerm: 0, discovery: 0 } }) });
    expect(html).toContain('No boss suggestions yet');
  });
  it('labels a caution card "Caution" in the long-term lane, keeping the orange chip', () => {
    const html = render({ view: psView({ lanes: lanes({ longTerm: [rec('gm', { state: 'caution' })] }) }) });
    expect(html).toContain('<span class="badge badge-orange">Caution</span>');
    expect(html).not.toContain('Almost');
  });
  it('still labels a caution card "Almost" in the almost lane', () => {
    const html = render({ view: psView({ lanes: lanes({ almost: [rec('a', { state: 'caution' })] }) }) });
    expect(html).toContain('<span class="badge badge-orange">Almost</span>');
    expect(html).not.toContain('>Caution<');
  });
  it('keysOnScreen includes long-term cards', () => {
    expect(keysOnScreen(psView({ lanes: lanes({ longTerm: [rec('gm')] }) })).has('gm')).toBe(true);
  });
});

describe('playstyle personalised discovery evidence', () => {
  const lanes = (over) => ({ ready: [], almost: [], longTerm: [], discovery: [], snoozed: [], ...over });
  const evidence = (over = {}) => ({
    anchorKey: 'zulrah', anchorName: 'Zulrah', kcTier: 'substantial', familiarity: 0.7, comparisonDepth: 'deep',
    corroboration: 2, catalogueConfidence: 'estimated', matched: ['prayerSwitching', 'gearSwitching', 'difficulty'], ...over,
  });
  const block = (markup) => markup.slice(markup.indexOf('ps-discovery'), markup.indexOf('ps-actions', markup.indexOf('ps-discovery')));

  it('renders the evidence block with an account mark and an estimate mark', () => {
    const markup = render({ view: psView({ lanes: lanes({ discovery: [rec('vorkath', { discovery: evidence() })] }) }) });
    const b = block(markup);
    expect(markup).toContain('class="ps-discovery"');
    expect(b).toContain('Zulrah');
    expect(b).toContain('reason-src-account');
    expect(b).toContain('reason-src-estimate');
    expect(b).toContain('aria-label="Your account"');
    expect(b).toContain('aria-label="Estimate"');
    expect(b).not.toContain('undefined');
    expect(b).toContain('plenty of experience');
    expect(b).toContain('prayer switching, gear switching and a similar overall difficulty');
  });
  it('uses no taste wording', () => {
    for (const kcTier of ['minimal', 'modest', 'substantial', 'extensive']) {
      const markup = render({ view: psView({ lanes: lanes({ discovery: [rec('vorkath', { discovery: evidence({ kcTier }) })] }) }) });
      expect(block(markup)).not.toMatch(/like|enjoy|love|suits you|might suit|favourite/i);
    }
  });
  it('renders no block without a discovery object', () => {
    const markup = render({ view: psView({ lanes: lanes({ discovery: [rec('vorkath')] }) }) });
    expect(markup).not.toContain('ps-discovery');
  });
  it('never shows the block on a snoozed card', () => {
    const markup = render({ view: psView({ lanes: lanes({ snoozed: [rec('tob', { discovery: evidence() })] }) }) });
    expect(markup).not.toContain('ps-discovery');
  });
  it('shows the provenance legend once, above the cards, when the lane has evidence', () => {
    const markup = render({ view: psView({ lanes: lanes({ discovery: [rec('vorkath', { discovery: evidence() })] }) }) });
    expect(markup.split('class="ps-legend"').length - 1).toBe(1);
    const legend = markup.slice(markup.indexOf('ps-legend'), markup.indexOf('ps-cards'));
    expect(legend).toContain('reason-src-account');
    expect(legend).toContain('reason-src-estimate');
    expect(legend).toContain('Your account');
    expect(legend).toContain('Estimate');
    // Honest about the estimate, no taste wording.
    expect(legend).toContain('not a confirmed fact');
    expect(legend).not.toMatch(/like|enjoy|love|suits you|favourite/i);
    // The legend comes before the first card.
    expect(markup.indexOf('ps-legend')).toBeLessThan(markup.indexOf('ps-card'));
  });
  it('shows no legend on a cold start (no card carries evidence)', () => {
    const markup = render({ view: psView({ lanes: lanes({ discovery: [rec('vorkath'), rec('tob')] }) }) });
    expect(markup).not.toContain('ps-legend');
  });
  it('keeps every discovery card and adds no show-more control', () => {
    const many = Array.from({ length: 20 }, (_, i) => rec(`d${i}`, { discovery: evidence() }));
    const markup = render({ view: psView({ lanes: lanes({ discovery: many }), counts: { ready: 0, almost: 0, longTerm: 0, discovery: 20 } }) });
    expect(markup).not.toContain('ps-show-more');
    expect(markup.split('class="ps-discovery"').length - 1).toBe(20);
  });
  it('escapes the anchor name', () => {
    const markup = render({ view: psView({ lanes: lanes({ discovery: [rec('vorkath', { discovery: evidence({ anchorName: '<img src=x>' }) })] }) }) });
    expect(markup).not.toContain('<img src=x>');
    expect(markup).toContain('&lt;img src=x&gt;');
  });
  it('omits the mechanics line when nothing matched, and hedges only on estimates', () => {
    const markup = render({ view: psView({ lanes: lanes({ discovery: [rec('vorkath', { discovery: evidence({ matched: [], catalogueConfidence: 'derived' }) })] }) }) });
    expect(block(markup)).not.toContain('It shares');
    expect(block(markup)).not.toContain('estimate of each boss');
  });
});
