import { describe, expect, it } from 'vitest';
import { AGGRESSION_TITLE, aggressionBlock } from '../../../src/renderer/components/aggressionBlock.js';
import { setupPanel } from '../../../src/renderer/components/setupPanel.js';
import { toString } from '../../../src/renderer/html.js';
import { HOSTILE, HOSTILE_ESCAPED, NOW, setupViewFor } from '../views/samples.js';

const BRACERS = { slot: 'hands', id: 12490, name: 'Ancient bracers', image: 'Ancient bracers.png' };
const BLESSING = { slot: 'ammo', id: 20235, name: 'Ancient blessing', image: 'Ancient blessing.png' };
const god = (changes) => ({ god: 'Zaros', covered: [], swap: null, use: null, others: [], taken: null, buy: null, ...changes });
const text = (protection, mode = 'bank') => toString(aggressionBlock({ mode, protection })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the section NPC aggression protection', () => {
  it('names the god, what covers it, and what it stands in the place of', () => {
    const said = text([god({ covered: [{ ...BRACERS, owned: true }], swap: { ...BRACERS, instead: 'Barrows gloves', loss: 0.004, defenceLost: 0.03 }, others: ['Ancient coif'] })]);
    expect(said).toContain(AGGRESSION_TITLE);
    expect(said).toContain('Zaros Protected');
    expect(said).toMatch(/Wear .*Ancient bracers hands Instead of Barrows gloves: under 1% less damage\./);
    expect(said).toContain('Also in your bank: Ancient coif');
    expect(said).not.toContain('Not protected');
  });

  it('says that it is no protection from the boss itself', () => {
    expect(text([god({})])).toContain('It does not protect you from the boss itself.');
  });

  it('says where nothing is worn, what is held and not put on, and what to buy at what price', () => {
    const said = text([god({ use: { ...BRACERS, name: 'Ancient stole', slot: 'neck', owned: true, loss: 0.08, defenceLost: 0.2 }, buy: { ...BLESSING, price: 4881, loss: 0, defenceLost: 0 } })]);
    expect(said).toContain('Zaros Not protected');
    expect(said).toMatch(/You have .*Ancient stole neck about 8% less damage, 20% less defence, so it was not put on/);
    expect(said).toMatch(/Buy .*Ancient blessing ammo slot about 4[.,]\S+ gp, no damage lost/);
  });

  it('says that the damage lost is an estimate, wherever it is shown', () => {
    const dear = [god({ covered: [{ ...BRACERS, owned: true }], swap: { ...BRACERS, instead: 'Ferocious gloves', loss: 0.13, defenceLost: 0 } })];
    for (const mode of ['bank', 'recommended']) expect(text(dear, mode)).toContain('How much damage an item costs is an estimate from its bonuses, not a full DPS calculation.');
  });

  it('names a cheaper way beside what was put on, and an item whose slot the other god has', () => {
    const dear = text([god({ covered: [{ ...BRACERS, owned: true }], swap: { ...BRACERS, instead: 'Ferocious gloves', loss: 0.13, defenceLost: 0 }, buy: { ...BLESSING, price: 5590, loss: 0, defenceLost: 0 } })]);
    expect(dear).toMatch(/Instead of Ferocious gloves: about 13% less damage\. .*Or buy .*Ancient blessing/);
    expect(text([god({ god: 'Zamorak', taken: { name: 'Zamorak bracers', by: 'Saradomin bracers' } })])).toContain('Zamorak bracers from your bank would take the slot of Saradomin bracers.');
  });

  it('says of the wiki\'s setup whether its item is held, and calls no god covered by an item that is not', () => {
    const missing = text([god({ covered: [{ ...BRACERS, owned: false }] })], 'recommended');
    expect(missing).toMatch(/Zaros Needs an item .*Wiki setup .*Ancient bracers hands not in your bank/);
    expect(text([god({ covered: [{ ...BRACERS, owned: true }] })], 'recommended')).toMatch(/Zaros Protected .*in your bank/);
    expect(text([god({ covered: [{ ...BRACERS, owned: false }], use: { ...BLESSING, owned: true, loss: 0, defenceLost: 0 } })], 'recommended')).toMatch(/Zaros Swap yours in .*You have .*Ancient blessing ammo slot no damage lost/);
    const unknown = text([god({ covered: [{ ...BRACERS, owned: null }] })], 'recommended');
    expect(unknown).not.toContain('your bank');
  });

  it('draws nothing for a boss without followers of a god, and escapes what it is given', () => {
    for (const result of [null, {}, { protection: [] }]) expect(toString(aggressionBlock(result))).toBe('');
    const markup = toString(aggressionBlock({ mode: 'bank', protection: [god({ god: HOSTILE, others: [HOSTILE], covered: [{ ...BRACERS, name: HOSTILE, owned: true }] })] }));
    expect(markup).not.toContain(HOSTILE);
    expect(markup).toContain(HOSTILE_ESCAPED);
  });

  it('stands on the page of K\'ril Tsutsaroth in both presentations and both modes, and on none of Vorkath', () => {
    for (const details of [true, false]) {
      for (const mode of ['bank', 'recommended']) {
        expect(toString(setupPanel(setupViewFor('kril-tsutsaroth', { mode }), { now: NOW, details })), `${mode} ${details}`).toContain(AGGRESSION_TITLE);
        expect(toString(setupPanel(setupViewFor('vorkath', { mode }), { now: NOW, details }))).not.toContain(AGGRESSION_TITLE);
      }
    }
  });
});
