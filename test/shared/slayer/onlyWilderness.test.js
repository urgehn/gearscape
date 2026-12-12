// Which Slayer activities are fought in the Wilderness alone (src/shared/slayer/onlyWilderness.js), and what
// the app then does of itself: the zone, the general Wilderness table, the risk limit and the warning, on a
// task of Krystilia's or not. The monsters, the tables and the items are those of the slices.
import { describe, expect, it } from 'vitest';
import { buildSetup, checkSetup, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { callZone } from '../../../src/shared/setup/context.js';
import { orderVariants } from '../../../src/shared/setup/coverage.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { riskProfile } from '../../../src/shared/setup/risk.js';
import { createSlayerCatalogue } from '../../../src/shared/slayer/catalogue.js';
import { onlyInWilderness } from '../../../src/shared/slayer/onlyWilderness.js';
import { accountWith, bank, callFor, contextFor, gearTitles, slayerCatalogueInput, slayerEntry, slayerPages, slayerParsedPage, taskCall } from '../setup/data.js';

const ofCategory = (category) => slayerEntry(category).activity;
const ONLY = ['Lava Dragons', 'Revenants'];

describe('onlyWilderness: the Slayer activities whose monsters are fought in the Wilderness alone', () => {
  it('onlyWilderness: the monsters no master but Krystilia assigns, and those the wiki finds there alone', () => {
    const by = (...assignedBy) => ({ assignedBy });
    expect(onlyInWilderness([by('krystilia'), by('krystilia')], ['Ents'])).toBe('master');
    expect(onlyInWilderness([by('krystilia'), by('krystilia', 'vannaka')], ['Ice Giants'])).toBeNull();
    expect(onlyInWilderness([by('turael', 'krystilia')], ['Ghosts', 'Revenants'])).toBe('place');
    // Monsters nobody assigns, and none at all, say nothing.
    for (const rows of [[by()], [], [{}], null]) expect(onlyInWilderness(rows, [])).toBeNull();
    expect(onlyInWilderness([by()], null)).toBeNull();
  });

  it('onlyWilderness: the activity says so, and every other one says nothing', () => {
    expect(ofCategory('Lava Dragons').wilderness).toEqual({ zone: 'task', only: 'master' });
    expect(ofCategory('Revenants').wilderness).toEqual({ zone: 'task', only: 'place' });
    for (const category of ['Blue Dragons', 'Black Dragons', 'Greater Demons', 'Bears']) expect(ofCategory(category).wilderness, category).toBeNull();
    // The page of a monster as its category. The slices hold neither page: the Basilisk Knight's answers for both.
    const own = ['Lava dragon/Strategies', 'Revenants/Strategies'];
    const catalogue = createSlayerCatalogue({
      ...slayerCatalogueInput(),
      gearTitles: [...gearTitles(), ...own],
      pages: (title) => (own.includes(title) ? { ...slayerParsedPage('Basilisk Knight/Strategies'), title } : slayerPages(title)),
    });
    expect(catalogue.activity('monster:lava-dragon').activity.wilderness).toEqual({ zone: 'task', only: 'master' });
    expect(catalogue.activity('monster:revenants').activity.wilderness).toEqual({ zone: 'task', only: 'place' });
    expect(catalogue.activity('monster:basilisk-knight').activity.wilderness).toBeNull();
    // On no task, and on the task of any master, it is in the Wilderness.
    for (const category of ONLY) for (const onTask of [false, true]) expect(callZone(ofCategory(category), onTask), category).toEqual({ zone: 'task', wilderness: true });
  });

  it('onlyWilderness: such an activity opens on the general Wilderness table, off task and on it', () => {
    const ctx = contextFor(accountWith({ bank: bank('mid') }));
    const first = (call) => orderVariants(summariseVariants(ctx, call))[0];
    for (const category of ONLY) {
      for (const call of [callFor(ofCategory(category), null), taskCall(ofCategory(category), null), taskCall(ofCategory(category), null, { master: 'Krystilia' })]) {
        expect(first(call), category).toMatchObject({ label: 'Ranged (Wilderness Slayer)', forced: true, avoid: false, preferred: true });
      }
    }
    expect(first(callFor(ofCategory('Blue Dragons'), null)).label).not.toBe('Ranged (Wilderness Slayer)');
  });

  it('onlyWilderness: it has the risk profile of the Wilderness, and the setup says why', () => {
    for (const [category, why] of [['Lava Dragons', 'master'], ['Revenants', 'place']]) {
      const activity = ofCategory(category);
      const call = callFor(activity, activity.variants.find((variant) => variant.label === 'Melee'));
      const profile = riskProfile(call, { wildernessKept: 3, wildernessLimit: 25000 });
      expect(profile).toEqual({ zone: 'task', kept: 3, limit: 25000, on: true });
      for (const mode of ['bank', 'recommended']) {
        const ctx = contextFor(accountWith({ bank: bank('late') }));
        const result = buildSetup(ctx, call, mode);
        expect(checkSetup(result, ctx, call), mode).toEqual([]);
        expect(result.notes, mode).toContainEqual(reason('WILDERNESS_ONLY', { why }));
        expect(checkSetup({ ...result, notes: result.notes.filter((entry) => entry.code !== 'WILDERNESS_ONLY') }, ctx, call)).toContain('risk zone: the monsters are fought in the Wilderness alone, and no note says so');
      }
      // Krystilia's own task says it in her name, and not twice.
      const hers = taskCall(activity, call.variant, { master: 'Krystilia' });
      const codes = buildSetup(contextFor(accountWith({ bank: bank('late') })), hers, 'bank').notes.map((entry) => entry.code);
      expect(codes).toContain('WILDERNESS_TASK');
      expect(codes).not.toContain('WILDERNESS_ONLY');
    }
    expect(reasonSentence(reason('WILDERNESS_ONLY', { why: 'master' }))).toBe('No Slayer master but Krystilia assigns these monsters, and her tasks must be done in the Wilderness.');
    expect(reasonSentence(reason('WILDERNESS_ONLY', { why: 'place' }))).toBe('These monsters are found only in the Wilderness.');
  });
});
