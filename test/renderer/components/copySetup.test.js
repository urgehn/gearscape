// "Copy to RuneLite" (src/renderer/components/copySetup.js): which inventory is copied, what the line
// beside the buttons says, and that the setup panel draws the control.
import { describe, expect, it, vi } from 'vitest';
import { copySetup, textOfSetup } from '../../../src/renderer/components/copySetup.js';
import { toString } from '../../../src/renderer/html.js';
import { setupPanel } from '../../../src/renderer/components/setupPanel.js';

const [WHIP, SHARK, MONKFISH] = [4151, 385, 7946];
const ref = (id) => ({ wikiName: `Item ${id}`, kind: 'item', id, image: null });
const owned = (id) => ({ ref: ref(id), status: 'owned', need: 1, have: 1, held: 1, qty: null, chosen: null });
const missing = (id) => ({ ...owned(id), status: 'missing', have: 0, held: 0 });
const grid = (...cells) => ({ label: 'A', annotated: true, cells, overflow: [], lines: [], runePouch: null, notFound: [] });
const view = (more = {}, result = {}) => ({
  accountId: '1',
  mode: 'bank',
  activity: { id: 'boss:vorkath', title: 'Vorkath', pages: [] },
  variants: [{ id: 'V#g0', label: 'Melee' }],
  extras: [],
  result: { mode: 'bank', variantId: 'V#g0', context: { bankKnown: true }, slots: { weapon: { pick: { ownedId: WHIP, name: 'Abyssal whip' } } }, special: [], inventories: [], loadouts: [], ...result },
  ...more,
});
const inventory = (text) => JSON.parse(text).setup.inv;

describe('copySetup', () => {
  it('copySetup: copies the setup by its boss and its name, with the items found', () => {
    const text = textOfSetup(view({}, { inventories: [grid(owned(SHARK), missing(MONKFISH))] }), 'setups');
    expect(JSON.parse(text).setup.name).toBe('Vorkath - Melee');
    expect(inventory(text).slice(0, 2)).toEqual([{ id: SHARK, f: true }, null]);
  });

  it('copySetup: the inventory chosen, or the first of the page that draws anything', () => {
    const two = view({}, { inventories: [grid(owned(SHARK)), grid(owned(MONKFISH))] });
    expect(inventory(textOfSetup(two, 'setups', 1))[0].id).toBe(MONKFISH);
    expect(inventory(textOfSetup(two, 'setups', 9))[0].id).toBe(SHARK);
    expect(inventory(textOfSetup(view({ extras: [grid(missing(SHARK)), grid(owned(MONKFISH))] }), 'setups'))[0].id).toBe(MONKFISH);
  });

  it('copySetup: says what was copied and what to do, and that it failed or had nothing', async () => {
    const run = async (shown, copy, format = 'tags') => {
      const ctx = { state: {}, patch: vi.fn(), api: { setup: { copy: vi.fn(copy) } } };
      await copySetup(ctx, shown, format);
      return { copy: ctx.api.setup.copy, said: ctx.patch.mock.calls.map(([where, text]) => [where, toString(text)]) };
    };
    const good = await run(view(), async () => true);
    expect(good.copy.mock.calls[0][0]).toMatch(/^banktags,1,Vorkath - Melee,4151,/);
    expect(good.said).toEqual([['#setup-copy-said', 'Copied for Bank Tags. In RuneLite, open the bank, right-click the + of the tag tabs and choose Import tag tab.']]);
    for (const refuses of [async () => false, async () => Promise.reject(new Error('no'))]) expect((await run(view(), refuses)).said[0][1]).toBe('The setup could not be copied.');
    const none = await run(view({}, { slots: {} }), async () => true);
    expect(none.copy).not.toHaveBeenCalled();
    expect(none.said[0][1]).toMatch(/^There is nothing to copy/);
    // No setup on screen, and a format that is none.
    expect((await run(null, async () => true)).said).toEqual([]);
    expect((await run(view(), async () => true, 'other')).said).toEqual([]);
  });

  it('copySetup: the panel has the control, and the buttons while it is open', () => {
    const drawn = (folds) => toString(setupPanel(view(), { now: 0, folds }));
    expect(drawn({})).toContain('id="fold-copy"');
    expect(drawn({})).not.toContain('data-action="setup-copy"');
    expect(drawn({ copy: true }).match(/data-action="setup-copy"/g)).toHaveLength(2);
  });
});
