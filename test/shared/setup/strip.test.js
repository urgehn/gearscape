// The order of the setups of an activity in the strip (the set alternative plan, 5.4): the groups
// of the setup panel, moved into src/shared so the engines and the panel order setups and set tabs
// with one function, and a tab right after the table it is built on.
import { describe, expect, it } from 'vitest';
import { TAB_KINDS, inMore, stripGroup, stripOrder } from '../../../src/shared/setup/strip.js';

// A summary as summariseVariants() makes it, with what the strip reads.
const summary = (id, overrides = {}) => ({
  id, page: 'Page', kind: 'table', label: id, tabLabel: id, style: null, special: false, partial: false, requires: [],
  coverage: null, filled: null, listed: null, weapon: null, isDefault: false, ...overrides,
});
// A tab as setTabsOf() makes it: the base's special, partial and requires are copied onto it.
const tabOf = (base, setId, overrides = {}) => ({
  ...base, id: `set:${setId}@${base.id}`, kind: 'set', baseId: base.id, setId, label: `${base.label} · ${setId}`, source: 'gearscape', ...overrides,
});
const unmet = [{ text: 'Song of the Elves', status: 'unmet' }];

describe('strip', () => {
  it('strip: without tabs the order is today\'s', () => {
    // The cases of setupPanel.test.js's describe('stripOrder'), which held the order there: plain,
    // special-purpose, a requirement not met, a part of a setup, then the wiki's examples.
    const ordered = stripOrder([
      summary('Tekton', { partial: true }),
      summary('Melee'),
      summary('Example', { kind: 'example' }),
      summary('Olm', { partial: true, special: true }),
      summary('Barrage', { requires: unmet }),
      summary('Speedrun', { special: true }),
      summary('Ranged'),
    ]);

    expect(ordered.map((entry) => entry.id)).toEqual(['Melee', 'Ranged', 'Speedrun', 'Barrage', 'Tekton', 'Olm', 'Example']);
    expect(stripGroup(summary('A'))).toBe(0);
    expect(stripGroup(summary('A', { special: true }))).toBe(1);
    expect(stripGroup(summary('A', { requires: unmet }))).toBe(2);
    expect(stripGroup(summary('A', { partial: true }))).toBe(3);
    expect(stripGroup(summary('A', { kind: 'example' }))).toBe(4);
    // A requirement that is not known moves nothing.
    expect(stripGroup(summary('A', { requires: [{ text: 'Song of the Elves', status: 'unknown' }] }))).toBe(0);
    // In "More setups": the special-purpose tables, the parts of a setup and the examples.
    expect([summary('A'), summary('B', { special: true }), summary('C', { requires: unmet }), summary('D', { partial: true }), summary('E', { kind: 'example' })].map(inMore))
      .toEqual([false, true, false, true, true]);
    for (const given of [null, undefined, 'variants', {}]) expect(stripOrder(given)).toEqual([]);
  });

  it('strip: a tab stands right after its base in every group, and inMore holds for every tab', () => {
    const melee = summary('Melee');
    const ranged = summary('Ranged');
    const speedrun = summary('Speedrun', { special: true });
    const barrage = summary('Barrage', { requires: unmet });
    const example = summary('Example', { kind: 'example' });
    const rangedVoid = tabOf(ranged, 'void');
    const rangedCrystal = tabOf(ranged, 'crystal');
    const speedrunVoid = tabOf(speedrun, 'void');
    const barrageVoid = tabOf(barrage, 'void');
    const switches = { ...tabOf(melee, 'void'), id: 'switches:void@Melee', kind: 'switches' };
    // The tabs come last, as the engines hand them on ([...summaries, ...tabs]), in the order
    // setTabsOf() gives them: the switches tab before the set tabs of its base.
    const given = [speedrun, melee, example, barrage, ranged, switches, rangedVoid, rangedCrystal, speedrunVoid, barrageVoid];
    const ordered = stripOrder(given);

    expect(ordered.map((entry) => entry.id)).toEqual([
      'Melee', 'switches:void@Melee', 'Ranged', 'set:void@Ranged', 'set:crystal@Ranged',
      'Speedrun', 'set:void@Speedrun',
      'Barrage', 'set:void@Barrage',
      'Example',
    ]);
    // A tab has the group of its base, worked out from what it copies, and stands in "More setups".
    expect([rangedVoid, speedrunVoid, barrageVoid].map(stripGroup)).toEqual([0, 1, 2]);
    for (const tab of [switches, rangedVoid, rangedCrystal, speedrunVoid, barrageVoid]) expect(inMore(tab), tab.id).toBe(true);
    // The bases stay where they are: a whole table in the row, a special one in "More setups".
    expect([melee, ranged, speedrun, barrage].map(inMore)).toEqual([false, false, true, false]);
    expect(TAB_KINDS).toEqual(['set', 'switches']);
    // A new list of the same summaries; the list given is as it was.
    expect(ordered[0]).toBe(melee);
    expect(given.map((entry) => entry.id)[0]).toBe('Speedrun');

    // A tab whose base is not among the summaries stands at the end of its base's group.
    const lost = tabOf(summary('Gone'), 'void');
    expect(stripOrder([melee, lost, speedrun]).map((entry) => entry.id)).toEqual(['Melee', 'set:void@Gone', 'Speedrun']);
  });
});
