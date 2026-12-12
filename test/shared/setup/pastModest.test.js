// A bank past a table for modest gear (src/shared/setup/pastModest.js, ruling G of the second round of the
// bank's best): where the bank's best replaced several picks of a "Low level" table, the strongest whole
// table of its style that is no such table opens first, when the bank holds a weapon of its list. The
// summaries and the pages are written by hand; the banks are invented.
import { describe, expect, it } from 'vitest';
import { buildGearOrder } from '../../../src/shared/setup/better.js';
import { buildSetup, checkSetup, defaultVariantId, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { orderVariants } from '../../../src/shared/setup/coverage.js';
import { passedModest } from '../../../src/shared/setup/pastModest.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { accountWith, callFor, contextFor, index, syntheticTables } from './data.js';

const summary = (id, fields = {}) => ({
  id,
  label: id,
  kind: 'table',
  special: false,
  partial: false,
  requires: [],
  combatClass: 'melee',
  modest: false,
  coverage: 0.5,
  filled: 5,
  higher: 0,
  listed: 11,
  weapon: { name: 'Abyssal whip', wikiRow: 1 },
  ...fields,
});
const ids = (summaries) => summaries.map((entry) => entry.id);

describe('pastModest: the order of the tables', () => {
  const low = (fields = {}) => summary('low', { modest: true, coverage: 0.82, higher: 3, ...fields });
  const high = (fields = {}) => summary('high', { coverage: 0.76, weapon: { name: 'Abyssal tentacle', wikiRow: 1 }, ...fields });

  it('pastModest: a modest table whose picks the bank replaced three times gives the first place to the strongest table of its style', () => {
    expect(ids(orderVariants([low(), high()]))).toEqual(['high', 'low']);
    expect(passedModest(orderVariants([low(), high()], { past: false }))).toMatchObject({ past: { id: 'low' }, opens: { id: 'high' } });
    // Of several, the one the order puts first among them.
    const max = summary('max', { coverage: 0.7 });
    expect(ids(orderVariants([low(), max, high()]))).toEqual(['high', 'low', 'max']);
    // A third of the slots is enough where the table lists few.
    expect(ids(orderVariants([low({ higher: 2, listed: 6 }), high()]))).toEqual(['high', 'low']);
    // A weapon the bank holds above the one the table lists is a listed weapon of the bank as well.
    expect(ids(orderVariants([low(), high({ weapon: { name: 'Ghrazi rapier', wikiRow: null, above: 'Abyssal tentacle' } })]))).toEqual(['high', 'low']);
  });

  it('pastModest: fewer replaced picks, a table that is not modest, or no fitting table leaves the order', () => {
    const kept = [
      [low({ higher: 2 }), high()],
      [low({ modest: false }), high()],
      [low(), high({ combatClass: 'ranged' })],
      [low(), high({ weapon: { name: 'Dragon scimitar', wikiRow: null } })],
      [low(), high({ partial: true })],
      [low(), high({ special: true })],
      [low(), high({ requires: [{ text: 'Song of the Elves', status: 'unmet' }] })],
      [low(), high({ modest: true })],
      // A table the task asks for stays first.
      [low({ forced: true }), high()],
      [low({ preferred: true }), high()],
    ];
    for (const pair of kept) expect(ids(orderVariants(pair)), JSON.stringify(pair.map(({ id, ...rest }) => rest))).toEqual(['low', 'high']);
  });

  it('pastModest: a stored choice is never overridden', () => {
    const activity = { id: 'boss:x', variants: [{ id: 'low' }, { id: 'high' }] };
    const summaries = [low(), high()];
    expect(defaultVariantId(activity, summaries, accountWith({}))).toEqual({ variantId: 'high', by: 'default' });
    const chose = { manual: { variantChoice: { 'boss:x': 'low' } } };
    expect(defaultVariantId(activity, summaries, chose)).toEqual({ variantId: 'low', by: 'user' });
  });
});

const ABYSSAL_WHIP = 4151;
const AMULET_OF_FURY = 6585;
const AMULET_OF_TORTURE = 19553;
const DRAGON_BOOTS = 11840;
const BANDOS_CHESTPLATE = 11832;
const BANDOS_TASSETS = 11834;
const BARROWS_GLOVES = 7462;
const DRAGON_DEFENDER = 12954;
const FEROCIOUS_GLOVES = 22981;
const FIRE_CAPE = 6570;
const HELM_OF_NEITIZNOT = 10828;
const PRIMORDIAL_BOOTS = 13239;

const cell = (name) => `[[File:${name}.png|link=${name}]] [[${name}]]`;
const lists = (n, slot, ...names) => Array.from({ length: n }, () => ({ slots: { [slot]: names.map(cell) } }));
const ORDER = buildGearOrder([
  ...lists(40, 'neck', 'Amulet of torture', 'Amulet of fury'),
  ...lists(20, 'hands', 'Ferocious gloves', 'Barrows gloves'),
  ...lists(30, 'feet', 'Primordial boots', 'Dragon boots'),
], (name) => index().equipmentIdsOfName(name));

describe('pastModest: the setup shown first, and why', () => {
  // The armour both tables list.
  const BOTH = { head: ['Helm of Neitiznot'], body: ['Bandos chestplate'], legs: ['Bandos tassets'], cape: ['Fire cape'] };
  const TABLES = [
    { label: 'Melee (Low level)', slots: { ...BOTH, weapon: ['Abyssal whip'], neck: ['Amulet of fury'], hands: ['Barrows gloves'], feet: ['Dragon boots'], shield: ['Dragon defender'] } },
    { label: 'Melee (High level)', slots: { ...BOTH, weapon: ['Abyssal tentacle', 'Abyssal whip'], neck: ['Amulet of torture'], hands: ['Ferocious gloves'], feet: ['Primordial boots'], shield: ['Avernic defender', 'Dragon defender'] } },
  ];
  // What the low table lists, and better of three slots.
  const bank = [ABYSSAL_WHIP, AMULET_OF_FURY, AMULET_OF_TORTURE, BARROWS_GLOVES, FEROCIOUS_GLOVES, DRAGON_BOOTS, PRIMORDIAL_BOOTS, DRAGON_DEFENDER,
    HELM_OF_NEITIZNOT, BANDOS_CHESTPLATE, BANDOS_TASSETS, FIRE_CAPE];

  it('pastModest: the bank past "Melee (Low level)" is shown "Melee (High level)" first, with the reason, and the check agrees', () => {
    const activity = syntheticTables(TABLES);
    const ctx = contextFor(accountWith({ bank: bank.map((id) => ({ id, qty: 1 })) }), { gearOrder: ORDER });
    const summaries = summariseVariants(ctx, callFor(activity, activity.variants[0]));
    const [lowSummary, highSummary] = summaries;
    expect(lowSummary).toMatchObject({ modest: true, combatClass: 'melee', partial: false, higher: 3, listed: 9 });
    expect(highSummary).toMatchObject({ modest: false, combatClass: 'melee', partial: false, isDefault: true, weapon: { name: 'Abyssal whip', wikiRow: 2 } });
    expect(lowSummary.coverage).toBeGreaterThan(highSummary.coverage);

    const call = { ...callFor(activity, activity.variants[1]), summaries };
    const result = buildSetup(ctx, call, 'bank');
    expect(result.variantReason).toEqual(reason('VARIANT_PAST', { past: 'Melee (Low level)', above: 3, of: 9, filled: 9, listed: 9 }));
    expect(reasonSentence(result.variantReason)).toBe(
      "Shown first because your synced bank is past the Melee (Low level) setup: the wiki's lists place what it holds above 3 of its 9 picks. 9 of 9 slots are filled from the wiki's list here.",
    );
    expect(checkSetup(result, ctx, call)).toEqual([]);
    // The low table says nothing of why it is not first.
    const low = buildSetup(ctx, { ...callFor(activity, activity.variants[0]), summaries }, 'bank');
    expect(low.variantReason).toBeNull();
  });

  it('pastModest: the check finds a table said to be past another that is not', () => {
    const activity = syntheticTables(TABLES);
    const ctx = contextFor(accountWith({ bank: bank.map((id) => ({ id, qty: 1 })) }), { gearOrder: ORDER });
    const call = callFor(activity, activity.variants[1]);
    const result = buildSetup(ctx, call, 'bank');
    const said = { ...result, variantReason: reason('VARIANT_PAST', { ...result.variantReason.params, above: 4 }) };
    expect(checkSetup(said, ctx, call).join('\n')).toMatch(/variant reason: says .*above 4 of its 9 picks/);
  });
});
