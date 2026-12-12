// The rules of a skilling setup (place.js) and what its inventory does with the tools (cells.js), each
// condition on its own. What a setup makes of them is in test/shared/setup/skillingSetup.test.js.
import { describe, expect, it } from 'vitest';
import { annotateInventory } from '../../../src/shared/setup/inventory.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { TOOL_GRID, toolCellsOf } from '../../../src/shared/skilling/cells.js';
import { skillNotes } from '../../../src/shared/skilling/notes.js';
import { skillRulesOf } from '../../../src/shared/skilling/place.js';
import { withSwaps } from '../../../src/shared/skilling/swaps.js';
import { accountWith, callFor, contextFor, generalActivity, index } from '../setup/data.js';

const idOf = (name) => index().equipmentIdsOfName(name)[0] ?? index().idsOfName(name)[0];
const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: 0, rank: null }]));
const HIGH = { attack: 99, mining: 99, woodcutting: 99, fishing: 99, farming: 99, smithing: 99 };
const any = () => null;
// The rules of the general setup of a skill for a bank.
function rulesOf(skill, names, { skills = HIGH, unusable = [] } = {}) {
  const ctx = contextFor(accountWith({
    bank: names.map((name) => ({ id: typeof name === 'number' ? name : idOf(name), qty: 1 })), skills: levels(skills), manual: { unusable: unusable.map((name) => (typeof name === 'number' ? name : idOf(name))) },
  }));
  const call = callFor(generalActivity(skill), null);
  return { ctx, call, rules: skillRulesOf(ctx, call) };
}
const named = ({ hits }) => hits.map(({ found }) => index().nameOf(found.ownedId));

describe('skillRulesOf', () => {
  it('a tool says only what is not known of the account', () => {
    const { rules, ctx } = rulesOf('mining', ['Rune pickaxe', 'Crystal pickaxe']);
    const { toolOf } = ctx.skilling.tools;

    expect(rules.whyTool(toolOf('Rune pickaxe'))).toEqual(reason('SKILL_TOOL', { kind: 'pickaxe', skill: 'Mining', level: 41 }));
    // The level is known and the quest is not.
    expect(rules.whyTool(toolOf('Crystal pickaxe')).params.unknown).toBe('Song of the Elves');
  });

  it('a copy the walk refuses is passed over for the next version of the item, with its reason', () => {
    const { rules, ctx } = rulesOf('mining', []);
    const versions = ctx.skilling.ladder(rules.where, 'head').find((rung) => rung.kind === 'weight').itemIds['Graceful hood'].slice(0, 2);
    const held = rulesOf('mining', versions).rules;
    const first = held.hits('head', any).hits[0].found.ownedId;
    const second = versions.find((id) => id !== first);
    const because = reason('NOT_FOUND', { item: 'Graceful hood' });

    const refused = held.hits('head', (id) => (id === first ? { reason: because } : null));
    expect(refused.hits.map(({ found }) => found.ownedId)).toEqual([second]);
    expect([refused.skips, refused.vetoed]).toEqual([[{ ownedId: first, reason: because }], false]);
    // One refused for what it costs to lose is said so; without words nothing is said.
    expect(held.hits('head', () => ({ reason: null, veto: true }))).toEqual({ hits: [], skips: [], vetoed: true });
  });

  it('asks of each piece what it asks for itself', () => {
    const spirit = 'Spirit angler headband';
    const at = (fishing, unusable = []) => rulesOf('fishing', [spirit], { skills: { ...HIGH, fishing }, unusable }).rules;

    expect(named(at(35).hits('head', any))).toEqual([spirit]);
    expect(at(34).hits('head', any)).toMatchObject({ hits: [], skips: [{ ownedId: idOf(spirit), reason: { code: 'SKIP_CANT_WEAR' } }] });
    expect(named(rulesOf('fishing', ['Angler hat'], { skills: { ...HIGH, fishing: 34 } }).rules.hits('head', any))).toEqual(['Angler hat']);
    // A mark on what the account cannot wear costs it nothing.
    expect([at(35, [spirit]).marked('head'), at(34, [spirit]).marked('head')]).toEqual([[idOf(spirit)], []]);
  });

  it('an item of the name that is no gear of the slot is none', () => {
    // 20586 is the Amulet of glory of a minigame, which no equipment row describes.
    expect(index().nameOf(20586)).toBe('Amulet of glory');
    expect(rulesOf('mining', [20586]).rules.hits('neck', any).hits).toEqual([]);
    expect(rulesOf('mining', [20586], { unusable: [20586] }).rules.marked('neck')).toEqual([]);
  });
});

describe('withSwaps', () => {
  it('a mark on one form of a tool holds for the other, whichever the bank holds', () => {
    const [main, off] = ['Imcando hammer', 'Imcando hammer (off-hand)'].map(idOf);
    for (const [held, marks] of [[off, [main]], [main, [off]], [off, [off]]]) {
      const ctx = contextFor(accountWith({ bank: [{ id: held, qty: 1 }], manual: { unusable: marks } }));
      const { ownership } = withSwaps(ctx, generalActivity('smithing'));
      expect([main, off].map((id) => [ownership.marked(id), ownership.find({ itemIds: [id] }).marked]), `${held} ${marks}`).toEqual([[true, true], [true, true]]);
    }
  });
});

describe('toolCellsOf', () => {
  const refOf = (name) => ({ wikiName: name, displayId: idOf(name), itemIds: [idOf(name)], exactIds: [idOf(name)] });

  it('a hand tool that is worn does the job of every cell of its kind', () => {
    const { rules, ctx, call } = rulesOf('smithing', ['Imcando hammer']);
    const worn = [idOf('Imcando hammer')];

    expect(toolCellsOf(rules, ctx, call, { worn })(refOf('Hammer'))).toEqual({ covered: worn[0], by: 'worn' });
    expect(toolCellsOf(rules, ctx, call)(refOf('Hammer'))).toEqual({ stand: worn[0], reason: null });
  });

  it('one tool of a kind is packed, whatever a second cell names', () => {
    const { rules, ctx, call } = rulesOf('woodcutting', ['Rune axe']);
    const answer = toolCellsOf(rules, ctx, call);

    expect(answer(refOf('Dragon axe'))).toEqual({ stand: idOf('Rune axe'), reason: null });
    expect(answer(refOf('Adamant axe'))).toEqual({ covered: idOf('Rune axe'), by: 'grid' });
    expect(answer(refOf('Rune axe'))).toEqual({ own: true, reason: null });
  });

  it('a tool the wiki packs more of than are held is partly held', () => {
    const { ctx, call, rules } = rulesOf('woodcutting', ['Rune axe']);
    const packed = (qty) => {
      const grid = { ...TOOL_GRID, cells: [{ raw: 'Rune axe', kind: 'item', ref: refOf('Rune axe'), qty, noted: false }, ...Array(27).fill(null)] };
      return annotateInventory(grid, ctx, call, { mode: 'bank', roles: { worn: [], carried: [], roleOf: () => null, skill: rules } }).cells[0];
    };

    expect(packed(1)).toMatchObject({ status: 'owned', held: 1 });
    expect(packed(2)).toMatchObject({ status: 'partial', held: 1, reason: { code: 'INV_PARTIAL', params: { have: 1, need: 2 } } });
  });
});

describe('skillNotes', () => {
  const codes = (cells, pick = null) => {
    const { ctx, call } = rulesOf('mining', []);
    const composed = { ...call, variant: { ...call.variant, ...generalActivity('mining').variants[0] } };
    return skillNotes(ctx, composed, [{ cells }], { slots: { weapon: { pick } } }).map(({ code }) => code);
  };
  const full = Array(28).fill({ raw: 'Coal bag' });

  it('speaks of "these items" where one is worn or packed, and of free slots where there are any', () => {
    expect(codes([full[0], ...Array(27).fill(null)])).toEqual(['SKILL_TABLE', 'INV_FREE']);
    expect(codes(Array(28).fill(null), { ownedId: 1 })).toEqual(['SKILL_TABLE', 'INV_FREE']);
    expect(codes(Array(28).fill(null))).toEqual(['SKILL_NOT_FOUND', 'INV_FREE']);
    expect(codes(full)).toEqual(['SKILL_TABLE']);
  });
});
