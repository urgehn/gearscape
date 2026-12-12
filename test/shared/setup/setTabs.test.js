// Set tabs (the set alternative plan, D15 to D18, D21 to D23, D27 and its 5.4): which tables of an
// activity are offered with a complete set the table names as a setup of their own, the ids of
// those setups, and where the wiki's own grids switch Void helms. Nothing here depends on damage:
// a tab is offered where the set is complete, named and not already worn by the table's default,
// never because it would be better.
import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { coverageOf } from '../../../src/shared/setup/coverage.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { parseInvCell } from '../../../src/shared/setup/invTemplates.js';
import { riskProfile } from '../../../src/shared/setup/risk.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { TAB_KINDS, offeredTabOf, parseTabId, planGrid, setTabsOf, switchEvidence, switchesPlanOf, tabId } from '../../../src/shared/setup/setTabs.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import {
  accountWith,
  activity,
  activityEnv,
  bank,
  callFor,
  conditionIndex,
  contextFor,
  index,
  syntheticActivity,
  syntheticLoadouts,
  syntheticPage,
  syntheticTables,
  variantNamed,
  wildernessActivity,
} from './data.js';

const TWISTED_BOW = 20997;
const DRAGON_ARROW = 11212;
const ELITE_VOID_TOP = 13072;
const ELITE_VOID_TOP_BROKEN = 20467;
const VOID_RANGER_HELM = 11664;
const AMULET_OF_THE_DAMNED = 12851;
const ATLATL_DART = 28991;
const EARMUFFS = 4166;
const WEBWEAVER_BOW = 27655;
// The crystal of the late bank: the active helm, body and legs, and its Bow of Faerdhinen.
const CRYSTAL_HELM = 23971;
const CRYSTAL_BODY = 23975;
const CRYSTAL_LEGS = 23979;
const BOW_OF_FAERDHINEN = 25865;

const held = (items) => items.map((each) => (typeof each === 'number' ? { id: each, qty: 1 } : each));
const ofBank = (name, more = {}) => accountWith({ bank: bank(name), ...more });
const holding = (items, more = {}) => accountWith({ bank: held(items), ...more });
const without = (name, ids) => bank(name).filter((item) => !ids.includes(item.id));

// The tabs a call offers, as the engines will ask for them: every table summarised, the role book
// of the call, then setTabsOf(). → { tabs, ctx, call, summaries }
function offer(anActivity, account, { task = { onTask: false }, risk = null, mode = 'bank' } = {}) {
  const ctx = contextFor(account);
  const plain = callFor(anActivity, null, task);
  const call = risk === null ? plain : { ...plain, risk: riskProfile(plain, risk) };
  const summaries = summariseVariants(ctx, call);
  return { tabs: setTabsOf(ctx, call, summaries, createRoleBook(ctx, call), { mode }), ctx, call, summaries };
}
const idsOf = (tabs) => tabs.map((tab) => tab.id);
const setTab = (anActivity, label, setId) => tabId({ kind: 'set', setId, baseId: variantNamed(anActivity, label).id });

// Lists in which every Void piece stands in one row beside a piece the late bank also holds, so
// that the default walk ties and leaves Void off (the shape of Vorkath's Ranged table). Seven worn
// slots with a body and legs: a whole setup, not a part of one (isPartialTable()).
const TIED = {
  weapon: ['Twisted bow'],
  head: ['Masori mask (f) / Void ranger helm'],
  body: ['Masori body (f) / Elite void top'],
  legs: ['Masori chaps (f) / Elite void robe'],
  hands: ['Zaryte vambraces / Void knight gloves'],
  cape: ["Ava's assembler"],
  feet: ['Pegasian boots'],
};

describe('setTabs', () => {
  const vorkath = () => activity('Vorkath/Strategies');
  const zulrah = () => activity('Zulrah/Strategies');
  const kril = () => activity("K'ril Tsutsaroth/Strategies");

  it('setTabs: Vorkath Ranged with the late bank offers "Ranged · Void Knight" after the tie, and the default still wears Masori', () => {
    const { tabs, ctx, call, summaries } = offer(vorkath(), ofBank('late'));
    const ranged = variantNamed(vorkath(), 'Ranged');

    // Ranged lists Void beside Masori (f) in row 1 of head, body, legs and hands, and the crystal
    // armour in row 3 with the Bow of Faerdhinen in weapon row 3. The late bank holds both sets
    // whole and the bow; the default wears neither (the Void trial ties, and crystal is not worn
    // with the Dragon hunter crossbow of row 1). Melee names Justiciar, which the bank lacks.
    expect(idsOf(tabs)).toEqual([setTab(vorkath(), 'Ranged', 'void'), setTab(vorkath(), 'Ranged', 'crystal')]);
    const plain = selectSlots(ctx, { ...call, variant: ranged }, { explain: false });
    expect(plain.usedSets).toEqual([]);
    expect(plain.slots.body.pick.name).toBe('Masori body (f)');

    const [voidTab] = tabs;
    const base = summaries.find((entry) => entry.id === ranged.id);
    expect(voidTab).toMatchObject({
      id: `set:void@${ranged.id}`,
      kind: 'set',
      baseId: ranged.id,
      setId: 'void',
      page: 'Vorkath/Strategies',
      label: 'Ranged · Void Knight',
      tabLabel: base.tabLabel,
      style: base.style,
      source: 'gearscape',
      special: false,
      partial: false,
      forced: false,
      avoid: false,
      preferred: false,
      isDefault: false,
    });
    expect(voidTab.requires).toEqual(base.requires);
    expect(voidTab.missingRequired).toEqual(base.missingRequired);
    // Its coverage line is the one of its own walk, with Void forced on.
    const walked = selectSlots(ctx, { ...call, variant: ranged }, { explain: false, force: { setId: 'void', pieceFallback: true } });
    const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, walked.slots[slot].pick]));
    expect(voidTab).toMatchObject(coverageOf(picks, Object.keys(ranged.gear.slots), walked.twoHanded));
    expect(voidTab.weapon).toEqual({ name: walked.slots.weapon.pick.name, wikiRow: walked.slots.weapon.pick.wikiRow });
    expect(walked.slots.body.pick.name).toBe('Elite void top');
    // Plain data: it survives JSON, and building it twice gives the same.
    expect(JSON.parse(JSON.stringify(tabs))).toEqual(tabs);
    expect(offer(vorkath(), ofBank('late')).tabs).toEqual(tabs);
  });

  it('setTabs: none for a set with a broken piece, a marked piece, or only the helm of another class', () => {
    // Zulrah's Ranged table names the Elite void top, robe, gloves and the ranger helm (row 5);
    // with the late bank its default wears Masori, and Void and crystal are offered.
    const voidOf = (account) => idsOf(offer(zulrah(), account).tabs).includes(setTab(zulrah(), 'Ranged', 'void'));
    expect(voidOf(ofBank('late'))).toBe(true);
    // The Elite void top is the late bank's only top: broken, the set is not complete.
    expect(voidOf(holding([...without('late', [ELITE_VOID_TOP]), ELITE_VOID_TOP_BROKEN]))).toBe(false);
    // Marked as something the user cannot use.
    expect(voidOf(ofBank('late', { manual: { unusable: [ELITE_VOID_TOP] } }))).toBe(false);
    // Without the ranger helm the bank holds the melee and the mage helm, of other classes.
    expect(voidOf(holding(without('late', [VOID_RANGER_HELM])))).toBe(false);
  });

  it('setTabs: on a table of no one class the Void helm is the one of the weapon in hand', () => {
    // The shape of The Whisperer's table: a staff and a ranged weapon as equals, and the helms of two
    // classes. A bonus counts for the weapon's class alone.
    const TRIDENT = 11905;
    const BLOWPIPE = 12926;
    const [GLOVES, TOP, ROBE, MAGE_HELM, RANGER_HELM] = [8842, ELITE_VOID_TOP, 13073, 11663, VOID_RANGER_HELM];
    const mixed = syntheticActivity({
      ...TIED,
      weapon: ['Trident of the Seas / Toxic blowpipe'],
      head: ['Masori mask (f) / Void ranger helm / Void mage helm'],
    });
    expect(['melee', 'ranged', 'magic']).not.toContain(mixed.variants[0].combatClass);
    const masori = [27235, 27238, 27241];
    const helmWith = (items) => {
      const { tabs, ctx, call } = offer(mixed, holding([GLOVES, TOP, ROBE, 26235, ...masori, ...items]));
      if (tabs.length === 0) return null;
      return selectSlots(ctx, { ...call, variant: mixed.variants[0] }, { explain: false, force: { setId: 'void', pieceFallback: true } }).slots.head.pick.name;
    };
    expect(helmWith([TRIDENT, MAGE_HELM, RANGER_HELM])).toBe('Void mage helm');
    expect(helmWith([BLOWPIPE, MAGE_HELM, RANGER_HELM])).toBe('Void ranger helm');
    // Only the helm of another class: no tab, and the default never wears the set either.
    expect(helmWith([BLOWPIPE, MAGE_HELM])).toBeNull();
    expect(helmWith([TRIDENT, RANGER_HELM])).toBeNull();
    const ctx = contextFor(holding([GLOVES, TOP, ROBE, BLOWPIPE, MAGE_HELM]));
    const walked = selectSlots(ctx, callFor(mixed, mixed.variants[0]), { explain: false });
    expect(walked.usedSets).toEqual([]);
    expect(walked.slots.head.pick).toBeNull();
  });

  it('setTabs: none without a weapon to wear, and one with a bow the bank holds no arrow for', () => {
    const tied = syntheticActivity(TIED);
    const offered = (items) => offer(tied, holding(items)).tabs;
    // Every Void piece, with the Masori set that ties with it, and no weapon.
    const late = without('late', bank('late').filter((item) => index().equipmentFor(item.id)?.slot === 'weapon').map((item) => item.id));
    expect(offered(late)).toEqual([]);
    // The Twisted bow without an arrow: the bow is none of the set's, and the empty slot says so.
    const noArrows = late.filter((item) => !/arrow/i.test(index().nameOf(item.id) ?? ''));
    const tabs = offered([...noArrows, TWISTED_BOW]);
    expect(idsOf(tabs)).toEqual([tabId({ kind: 'set', setId: 'void', baseId: tied.variants[0].id })]);
    expect(tabs[0].weapon.name).toBe('Twisted bow');
  });

  it('setTabs: the tabs of two tables of one name are told apart by their style', () => {
    const twice = syntheticTables([
      { label: 'Best in slot', slots: TIED },
      { label: 'Best in slot', slots: TIED },
    ]);
    const [first, second] = twice.variants;
    const named = { ...twice, variants: [{ ...first, label: 'Best in slot', style: 'Team' }, { ...second, label: 'Best in slot', style: 'Masses' }] };
    expect(offer(named, ofBank('late')).tabs.map((tab) => tab.label)).toEqual(['Best in slot (Team) · Void Knight', 'Best in slot (Masses) · Void Knight']);
  });

  it('setTabs: offeredTabOf finds a tab by its id, and the switches tab on whichever base it stands', () => {
    const tabs = [{ id: 'set:void@P#g1', kind: 'set' }, { id: 'switches:void@P#g0', kind: 'switches' }];
    expect(offeredTabOf(tabs, 'set:void@P#g1')).toBe(tabs[0]);
    expect(offeredTabOf(tabs, 'switches:void@P#g1')).toBe(tabs[1]);
    expect(offeredTabOf(tabs, 'set:void@P#g0')).toBeNull();
    for (const none of ['P#g0', null, 'switches:crystal@P#g0']) expect(offeredTabOf(tabs, none)).toBeNull();
    expect(offeredTabOf([], 'switches:void@P#g0')).toBeNull();
  });

  it('setTabs: none where the table names no robe', () => {
    const late = ofBank('late');
    const tied = syntheticActivity(TIED);
    expect(idsOf(offer(tied, late).tabs)).toEqual([`set:void@${tied.variants[0].id}`]);
    // The same table with Masori's chaps alone in the legs list names no robe.
    const noRobe = syntheticActivity({ ...TIED, legs: ['Masori chaps (f)'] });
    expect(offer(noRobe, late).tabs).toEqual([]);
  });

  it('setTabs: none where the default wears the set', () => {
    // K'ril's Ranged table lists the Bow of Faerdhinen in weapon row 3 and the crystal helm, body
    // and legs in rows 4, 3 and 3. With the late bank the default wears Masori (rows 1 and 2) and
    // the Twisted bow, and the crystal tab is offered.
    expect(idsOf(offer(kril(), ofBank('late')).tabs)).toContain(setTab(kril(), 'Ranged', 'crystal'));
    // With the crystal and the bow alone, the trial worked out by hand: of the ten slots the
    // table lists (Σw = 3 + 1 + 1 + 1 + 1 + 1 + 0.5 + 1 + 0.75 + 0.75 = 11), without the set the
    // bow alone counts, 3 · q(3) = 1.8 (the crystal pieces leave the fill pool); with it the helm
    // q(4) = 0.4 and the body and legs q(3) = 0.6 each come on top: 3.4 / 11 > 1.8 / 11, so the
    // default wears crystal, and no tab is offered.
    const crystal = holding([CRYSTAL_HELM, CRYSTAL_BODY, CRYSTAL_LEGS, BOW_OF_FAERDHINEN]);
    const { tabs, ctx, call } = offer(kril(), crystal);
    expect(selectSlots(ctx, { ...call, variant: variantNamed(kril(), 'Ranged') }, { explain: false }).usedSets).toEqual(['crystal']);
    expect(tabs).toEqual([]);
    // A bonus set worn whole by the default: the Vorkath Ranged of the void bank wears the plain
    // Void it lists in row 2, as the trial raises the coverage.
    const voidBank = offer(vorkath(), ofBank('void'));
    expect(selectSlots(voidBank.ctx, { ...voidBank.call, variant: variantNamed(vorkath(), 'Ranged') }, { explain: false }).usedSets).toEqual(['void']);
    expect(idsOf(voidBank.tabs)).not.toContain(setTab(vorkath(), 'Ranged', 'void'));
  });

  it('setTabs: none with a risk profile, on or off', () => {
    // Callisto's Ranged table names the crystal armour and the Bow of Faerdhinen (row 2 each). With
    // the late bank its default wears them; with a Webweaver bow too (weapon row 1) the default
    // wears the bow and Masori, and without a profile the crystal tab is offered.
    const callisto = wildernessActivity('Callisto/Strategies');
    const late = holding([...bank('late'), WEBWEAVER_BOW]);
    expect(idsOf(offer(callisto, late).tabs)).toEqual([setTab(callisto, 'Ranged', 'crystal')]);
    for (const off of [false, true]) {
      expect(offer(callisto, late, { risk: { wildernessRiskOff: off ? [callisto.id] : [] } }).tabs, String(off)).toEqual([]);
    }
  });

  it('setTabs: none past a slot a row of required items locks', () => {
    // Banshees lock the head slot with a Slayer helmet (i), a Slayer helmet or Earmuffs (row 1 of
    // the required items, strength required): the Void helm cannot be worn there.
    const banshees = buildActivity({
      id: 'slayer:banshees',
      kind: 'slayerTask',
      title: 'Banshees',
      pages: [{ page: syntheticPage(TIED), role: 'taskPage' }],
      monsters: [],
      categories: ['Banshees'],
      slayer: null,
    }, activityEnv());
    const account = holding([...bank('late'), EARMUFFS]);
    expect(offer(banshees, account).tabs).toEqual([]);
    // The same table for a boss, where no row applies.
    expect(offer(syntheticActivity(TIED), account).tabs).toHaveLength(1);
  });

  it('setTabs: none in Recommended or for an unknown bank', () => {
    expect(offer(vorkath(), ofBank('late'), { mode: 'recommended' }).tabs).toEqual([]);
    expect(offer(vorkath(), accountWith({})).tabs).toEqual([]);
    // Without a role book there is nothing to read the default walks through.
    const { ctx, call, summaries } = offer(vorkath(), ofBank('late'));
    expect(setTabsOf(ctx, call, summaries, null)).toEqual([]);
  });

  it('setTabs: crystal needs a listed bow', () => {
    // The crystal and the Twisted bow alone: the bow K'ril's table lists in row 2 is no companion.
    expect(idsOf(offer(kril(), holding([CRYSTAL_HELM, CRYSTAL_BODY, CRYSTAL_LEGS, TWISTED_BOW])).tabs)).not.toContain(setTab(kril(), 'Ranged', 'crystal'));
    // A table whose weapon lists name no companion, with the Bow of Faerdhinen held.
    const noBow = syntheticActivity({ weapon: ['Twisted bow'], head: ['Masori mask (f) / Crystal helm'], body: ['Masori body (f) / Crystal body'], legs: ['Masori chaps (f) / Crystal legs'] });
    expect(offer(noBow, ofBank('late')).tabs).toEqual([]);
  });

  it("setTabs: no Karil's tab at Zulrah without the Amulet of the Damned", () => {
    // Zulrah's Ranged table notes on Karil's crossbow "With Karil's crossbow, full set of Karil's
    // armour, and Amulet of the Damned"; the sets bank holds the four pieces and bolt racks. With arrows
    // for its Twisted bow the default wears that.
    const karil = setTab(zulrah(), 'Ranged', 'karil');
    const armed = [...bank('sets'), { id: DRAGON_ARROW, qty: 500 }];
    expect(idsOf(offer(zulrah(), holding(armed)).tabs)).not.toContain(karil);
    const withAmulet = offer(zulrah(), holding([...armed, AMULET_OF_THE_DAMNED])).tabs;
    expect(idsOf(withAmulet)).toContain(karil);
    expect(withAmulet.find((tab) => tab.id === karil).label).toBe("Ranged · Karil's");
  });

  it('setTabs: no Eclipse Moon tab at CoX Ranged without atlatl darts', () => {
    // CoX's Ranged table lists the Eclipse Moon helm, chestplate and tassets (row 4), the Eclipse
    // atlatl (weapon row 5) and the Atlatl dart (ammunition row 4). The sets bank holds the set and
    // its atlatl, and no dart: the atlatl cannot fire.
    const cox = activity('Chambers of Xeric/Strategies');
    const eclipse = setTab(cox, 'Ranged', 'eclipseMoon');
    expect(idsOf(offer(cox, ofBank('sets')).tabs)).not.toContain(eclipse);
    expect(idsOf(offer(cox, holding([...bank('sets'), { id: DRAGON_ARROW, qty: 500 }, { id: ATLATL_DART, qty: 500 }])).tabs)).toContain(eclipse);
  });

  it("setTabs: no Inquisitor's tab", () => {
    // The void bank holds the Inquisitor's great helm, hauberk, plateskirt and mace, which
    // Slayer task/Trolls lists on its Melee tables; the sets table holds no such set (D12).
    expect(Object.keys(conditionIndex().allSets)).not.toContain('inquisitor');
    const { tabs } = offer(activity('Slayer task/Trolls'), ofBank('void'));
    for (const tab of tabs) expect(tab.setId, tab.id).not.toMatch(/inquisitor/i);
  });

  it('setTabs: a magic table that names Justiciar offers no Justiciar tab', () => {
    // The void bank holds the Justiciar armour and the Inquisitor's pieces ranked above it.
    const lists = (weapon) => ({
      weapon: [weapon],
      head: ["Inquisitor's great helm", 'Justiciar faceguard'],
      body: ["Inquisitor's hauberk", 'Justiciar chestguard'],
      legs: ["Inquisitor's plateskirt", 'Justiciar legguards'],
      cape: ['Fire cape'],
      hands: ['Barrows gloves'],
    });
    const melee = syntheticActivity(lists('Abyssal whip'));
    expect(idsOf(offer(melee, ofBank('void')).tabs)).toEqual([`set:justiciar@${melee.variants[0].id}`]);
    // The same lists with the Trident of the Seas: a magic table, of no style of Justiciar.
    expect(offer(syntheticActivity(lists('Trident of the Seas')), ofBank('void')).tabs).toEqual([]);
  });

  it('setTabs: no crystal tab on task where the default wears the Slayer helmet (i)', () => {
    // On a task Zulrah's Ranged default wears the late bank's Slayer helmet (i) of head row 1.
    const crystal = setTab(zulrah(), 'Ranged', 'crystal');
    const voidTab = setTab(zulrah(), 'Ranged', 'void');
    const off = idsOf(offer(zulrah(), ofBank('late')).tabs);
    expect(off).toEqual(expect.arrayContaining([crystal, voidTab]));
    const on = offer(zulrah(), ofBank('late'), { task: { onTask: true, taskName: 'Synthetic boss' } });
    expect(selectSlots(on.ctx, { ...on.call, variant: variantNamed(zulrah(), 'Ranged') }, { explain: false }).slots.head.pick.name).toBe('Slayer helmet (i)');
    expect(idsOf(on.tabs)).not.toContain(crystal);
    // Void keeps its tab, which says that the helmet is left out (SET_TASK_HELM, buildSetup).
    expect(idsOf(on.tabs)).toContain(voidTab);
  });

  it('setTabs: ids round-trip, and a wiki variant id parses as none', () => {
    expect(TAB_KINDS).toEqual(['set', 'switches']);
    const id = tabId({ kind: 'set', setId: 'void', baseId: 'Vorkath/Strategies#g1' });
    expect(id).toBe('set:void@Vorkath/Strategies#g1');
    expect(parseTabId(id)).toEqual({ kind: 'set', setId: 'void', baseId: 'Vorkath/Strategies#g1' });
    expect(parseTabId(tabId({ kind: 'switches', setId: 'void', baseId: 'Zulrah/Strategies#g0' }))).toEqual({ kind: 'switches', setId: 'void', baseId: 'Zulrah/Strategies#g0' });
    // The first "@" splits: what follows is the base's id, whatever it holds.
    expect(parseTabId('set:crystal@A@B')).toEqual({ kind: 'set', setId: 'crystal', baseId: 'A@B' });
    for (const other of ['Zulrah/Strategies#g0', 'set:void', 'set:@Zulrah', 'set:void@', 'sets:void@A', 'switches:crystal@A', '', null, 7, {}]) {
      expect(parseTabId(other), String(other)).toBeNull();
    }
    expect(() => tabId({ kind: 'example', setId: 'void', baseId: 'A' })).toThrow(TypeError);
    expect(() => tabId({ kind: 'set', setId: '', baseId: 'A' })).toThrow(TypeError);
  });

  it('setTabs: switchEvidence of Zulrah is "Zulrah (hybrid)", worn magic, carried ranged; of Vorkath none', () => {
    const page = zulrah();
    const example = variantNamed(page, 'Void Mage and Ranged');
    const evidence = switchEvidence(page, conditionIndex());
    // The example wears the Void mage helm and carries the Void ranger helm in its grid. No other
    // grid of the page carries a Void helm, and no table of the page has an inventory of its own.
    expect(evidence).toEqual([{
      worn: 'magic',
      carried: ['ranged'],
      grid: example.inventories[0],
      owner: { kind: 'loadout', variantId: example.id, label: example.loadouts[0].label },
    }]);
    // The activity's own object, not a copy.
    expect(evidence[0].grid).toBe(example.inventories[0]);
    expect(evidence[0].grid.label).toBe('Zulrah (hybrid)');
    expect(switchEvidence(vorkath(), conditionIndex())).toEqual([]);

    // A table of class W that names Void for W, whose own grid carries the helm of another class.
    const voidPage = syntheticPage({ weapon: ['Trident of the Seas'], head: ['Void mage helm'], body: ['Elite void top'], legs: ['Elite void robe'], hands: ['Void knight gloves'] });
    const grid = (cells) => ({ label: 'Mage grid', headingPath: [], orient: null, cells, overflow: [], runePouch: null, source: 'Inventory' });
    voidPage.variants[0].inventories = [grid([parseInvCell('Void ranger helm'), parseInvCell('Void melee helm'), ...Array(26).fill(null)])];
    const own = buildActivity({ id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', pages: [{ page: voidPage, role: 'strategy' }], monsters: [], slayer: null }, activityEnv());
    const [table] = own.variants;
    expect(switchEvidence(own, conditionIndex())).toEqual([{
      worn: 'magic',
      carried: ['ranged', 'melee'],
      grid: table.inventories[0],
      owner: { kind: 'table', variantId: table.id, label: table.label },
    }]);
  });
});

// "Void with switches" (the set alternative plan, D23 and D24, task 8): offered only where a grid of
// the wiki's own wears a Void helm of one class and carries the helm of another.
describe('setTabs: Void with switches', () => {
  const VOID_MAGE_HELM = 11663;
  const VOID_MELEE_HELM = 11665;
  const zulrah = () => activity('Zulrah/Strategies');
  const vorkathPage = () => activity('Vorkath/Strategies');
  const switchesOf = (tabs) => tabs.filter((tab) => tab.kind === 'switches');
  // The plan of a call, as the engines will ask for it.
  const planOf = (anActivity, account) => {
    const { ctx, call, summaries } = offer(anActivity, account);
    return switchesPlanOf(ctx, call, summaries, createRoleBook(ctx, call));
  };
  // The Void lists of a table of one class: every piece beside the best piece of the class.
  const VOID_OF = {
    melee: { weapon: ['Abyssal whip'], head: ['Torva full helm / Void melee helm'], body: ['Torva platebody / Elite void top'], legs: ['Torva platelegs / Elite void robe'], hands: ['Ferocious gloves / Void knight gloves'], cape: ['Infernal cape'], feet: ['Primordial boots'] },
    ranged: { weapon: ['Toxic blowpipe'], head: ['Masori mask (f) / Void ranger helm'], body: ['Masori body (f) / Elite void top'], legs: ['Masori chaps (f) / Elite void robe'], hands: ['Zaryte vambraces / Void knight gloves'], cape: ["Ava's assembler"], feet: ['Pegasian boots'] },
  };

  it('setTabs: switches only where an evidence grid exists', () => {
    // Chambers of Xeric: no table names Void, and no grid carries a Void helm.
    expect(switchesOf(offer(activity('Chambers of Xeric/Strategies'), ofBank('sets')).tabs)).toEqual([]);
    expect(planOf(activity('Chambers of Xeric/Strategies'), ofBank('sets'))).toBeNull();
    // Vorkath: its Ranged table names Void, and none of its grids carries a Void helm.
    expect(switchesOf(offer(vorkathPage(), ofBank('late')).tabs)).toEqual([]);
    expect(planOf(vorkathPage(), ofBank('late'))).toBeNull();
    // Modelled on Giant Mole: two Void tables of two classes, melee or ranged, and an example whose
    // grid carries no helm. Each table keeps its Void tab; there is no switches tab.
    const mole = syntheticLoadouts([{ label: 'Melee', slots: VOID_OF.melee }, { label: 'Ranged', slots: VOID_OF.ranged }], [{
      label: 'Example',
      worn: { head: 'Void melee helm', body: 'Elite void top', legs: 'Elite void robe', hands: 'Void knight gloves', weapon: 'Abyssal whip' },
      grid: { label: 'Example', cells: ['Toxic blowpipe', 'Shark', 'Shark'] },
    }]);
    expect(switchEvidence(mole, conditionIndex())).toEqual([]);
    const { tabs } = offer(mole, ofBank('late'));
    expect(switchesOf(tabs)).toEqual([]);
    expect(planOf(mole, ofBank('late'))).toBeNull();
    expect(idsOf(tabs)).toEqual(['set:void@Synthetic#g0', 'set:void@Synthetic#g1']);
  });

  it('setTabs: Zulrah with the late bank offers Void with switches, base Magic, carrying ranged only', () => {
    const page = zulrah();
    const magic = variantNamed(page, 'Magic');
    const example = variantNamed(page, 'Void Mage and Ranged');
    const { tabs, summaries } = offer(page, ofBank('late'));
    // The evidence is the grid "Zulrah (hybrid)" of the example "Void Mage and Ranged": worn magic,
    // carried ranged (setTabs: switchEvidence of Zulrah). Magic is the first table of orderVariants()
    // and names Void for magic (head row 1 "Void mage helm" … the late bank holds the Elite top and
    // robe, the gloves and all three helms).
    const plan = planOf(page, ofBank('late'));
    expect(plan).toEqual({
      baseId: magic.id,
      worn: 'magic',
      carried: ['ranged'],
      grid: { variantId: example.id, label: 'Zulrah (hybrid)', owner: { kind: 'loadout', variantId: example.id, label: 'Zulrah (hybrid)' }, at: 0 },
    });
    // The activity's own object of that grid: not "Zulrah (max hybrid)", the grid of the first example.
    expect(planGrid(page, plan)).toBe(example.inventories[0]);
    const [tab] = switchesOf(tabs);
    const base = summaries.find((entry) => entry.id === magic.id);
    expect(tab).toMatchObject({
      id: `switches:void@${magic.id}`,
      kind: 'switches',
      baseId: magic.id,
      setId: 'void',
      page: 'Zulrah/Strategies',
      label: 'Void with switches',
      tabLabel: base.tabLabel,
      style: base.style,
      source: 'gearscape',
      special: false,
      partial: false,
      forced: false,
      preferred: false,
      isDefault: false,
      styles: ['magic', 'ranged'],
      grid: 'Zulrah (hybrid)',
    });
    // Its coverage is the forced Void walk of Magic, as a set tab's is.
    const walked = selectSlots(offer(page, ofBank('late')).ctx, { ...callFor(page, null, { onTask: false }), variant: magic }, { explain: false, force: { setId: 'void', pieceFallback: true } });
    const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, walked.slots[slot].pick]));
    expect(tab).toMatchObject(coverageOf(picks, Object.keys(magic.gear.slots), walked.twoHanded));
    expect(walked.slots.head.pick.name).toBe('Void mage helm');
    expect(JSON.parse(JSON.stringify(tabs))).toEqual(tabs);
  });

  it('setTabs: the base follows orderVariants, not the stored choice', () => {
    const page = zulrah();
    const ranged = variantNamed(page, 'Ranged');
    const stored = ofBank('late', { manual: { variantChoice: { [page.id]: ranged.id } } });
    expect(planOf(page, stored).baseId).toBe(variantNamed(page, 'Magic').id);
  });

  it('setTabs: none without the helm of the worn class', () => {
    // The void bank holds the plain top and robe, the gloves and the melee and ranger helms: no
    // mage helm for the class the grid "Zulrah (hybrid)" wears.
    expect(bank('void').some((item) => item.id === VOID_MAGE_HELM)).toBe(false);
    expect(switchesOf(offer(zulrah(), ofBank('void')).tabs)).toEqual([]);
    expect(planOf(zulrah(), ofBank('void'))).toBeNull();
  });

  it('setTabs: none where no carried helm is found', () => {
    // The late bank with the mage helm alone of the three: the ranger helm the grid carries is gone.
    const mageOnly = holding(without('late', [VOID_RANGER_HELM, VOID_MELEE_HELM]));
    expect(switchesOf(offer(zulrah(), mageOnly).tabs)).toEqual([]);
    expect(planOf(zulrah(), mageOnly)).toBeNull();
    // Magic then keeps its Void tab.
    expect(idsOf(offer(zulrah(), mageOnly).tabs)).toContain(setTab(zulrah(), 'Magic', 'void'));
  });

  it("setTabs: the per-style Void tabs of Zulrah's Ranged and Melee stay beside the switches tab, and Magic has none", () => {
    const page = zulrah();
    // The switches tab stands first, before the set tabs of its base (of which Magic has none: its
    // Void tab would be the switches tab without its switches, D15 (h)).
    expect(idsOf(offer(page, ofBank('late')).tabs)).toEqual([
      `switches:void@${variantNamed(page, 'Magic').id}`,
      setTab(page, 'Ranged', 'void'),
      setTab(page, 'Ranged', 'crystal'),
      setTab(page, 'Melee', 'void'),
    ]);
    // Without the switches tab, as with the mage helm alone, Magic has its Void tab.
    expect(idsOf(offer(page, holding(without('late', [VOID_RANGER_HELM, VOID_MELEE_HELM]))).tabs)).toContain(setTab(page, 'Magic', 'void'));
  });

  it('setTabs: no switches tab with a risk profile, in Recommended or for an unknown bank', () => {
    const page = zulrah();
    expect(switchesOf(offer(page, ofBank('late'), { mode: 'recommended' }).tabs)).toEqual([]);
    expect(switchesOf(offer(page, accountWith({})).tabs)).toEqual([]);
    const { ctx, call, summaries } = offer(page, ofBank('late'));
    // Zulrah is no Wilderness boss, so its call has no profile of its own: one is handed in, on or off.
    for (const on of [true, false]) {
      const risky = { ...call, risk: { zone: 'in', kept: 3, limit: 100000, on } };
      expect(switchesOf(setTabsOf(ctx, risky, summaries, createRoleBook(ctx, risky))), String(on)).toEqual([]);
      expect(switchesPlanOf(ctx, risky, summaries, createRoleBook(ctx, risky)), String(on)).toBeNull();
    }
    expect(switchesPlanOf(ctx, call, summaries, null)).toBeNull();
    expect(switchesPlanOf(ctx, call, summaries, createRoleBook(ctx, call), { mode: 'recommended' })).toBeNull();
  });
});
