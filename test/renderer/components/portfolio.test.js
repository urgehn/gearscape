// The words and the small parts the portfolio of the Bank view is made of: how a change is written, what is said of the
// use of an item and of the recording, and which gear a filter and an order show.
import { describe, expect, it } from 'vitest';
import { changeLine } from '../../../src/renderer/components/portfolio/change.js';
import { FILTERS, filterCounts, filterLabel, listedGear, noMatchText } from '../../../src/renderer/components/portfolio/list.js';
import { readDay } from '../../../src/renderer/components/portfolio/typedDay.js';
import { problemText, sinceText, shortDay, useLine, useWhy, watchLine } from '../../../src/renderer/components/portfolio/words.js';
import { toString } from '../../../src/renderer/html.js';
import { adviseOn } from '../../../src/shared/portfolio/advice.js';
import { BOOK_ERRORS, emptyBook } from '../../../src/shared/portfolio/book.js';
import { PORTFOLIO_DEFAULTS } from '../../../src/shared/portfolio/settings.js';
import { changeOf } from '../../../src/shared/portfolio/trend.js';
import { bookOf } from '../../shared/portfolio/data.js';
import { HOUR, NOW, bankView, bankViewWithoutPrices, family, slots } from '../views/samples.js';
import { TODAY, ago, gearView, portfolioOf, useOf as usedOn } from '../views/portfolioSamples.js';

const M = 1_000_000;
const plain = (safe) => toString(safe).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

describe('a change', () => {
  it('has an arrow, a sign, the amount and the percentage, and a colour of its own', () => {
    const up = toString(changeLine('Since bought', changeOf(50 * M, 62 * M)));
    expect(plain(changeLine('Since bought', changeOf(50 * M, 62 * M)))).toBe('Since bought +12M +24%');
    expect(up).toContain('gear-change is-up');
    expect(up).toContain('role="img" aria-label="Up"');
    expect(up).toContain('<svg');

    const down = toString(changeLine('30 days', changeOf(2 * M, 1_500_000)));
    expect(plain(changeLine('30 days', changeOf(2 * M, 1_500_000)))).toBe('30 days -500K -25%');
    expect(down).toContain('gear-change is-down');
    expect(down).toContain('role="img" aria-label="Down"');
  });

  it('says "Stable" for one under a percent, with its amount, and "Unknown" for what is not known, never 0', () => {
    const flat = toString(changeLine('30 days', changeOf(10 * M, 10_050_000)));
    expect(flat).toContain('gear-change is-flat');
    expect(flat).toContain('role="img" aria-label="Stable"');
    expect(plain(changeLine('30 days', changeOf(10 * M, 10_050_000)))).toBe('30 days +50K +0.5%');

    const unknown = changeLine('30 days', null);
    expect(plain(unknown)).toBe('30 days Unknown');
    expect(toString(unknown)).toContain('gear-change is-unknown');
    expect(toString(unknown)).not.toContain('<svg');
  });

  it('counts for all copies, with the exact amount under the pointer', () => {
    const line = toString(changeLine('30 days', changeOf(1000, 1250), { times: 2000 }));
    expect(line).toContain('title="500,000 gp"');
    expect(plain(changeLine('30 days', changeOf(1000, 1250), { times: 2000 }))).toBe('30 days +500K +25%');
  });

  it('keeps the largest amounts of the game readable', () => {
    expect(plain(changeLine('Since bought', changeOf(1, 2_147_483_647)))).toBe('Since bought +2.15B >999%');
    expect(plain(changeLine('Since bought', changeOf(2_147_483_647, 1)))).toBe('Since bought -2.15B -100%');
  });
});

describe('days in words', () => {
  it('have the year only where it is not this one', () => {
    expect(shortDay('2026-09-02', TODAY)).toBe('2 Sep');
    expect(shortDay('2025-12-31', TODAY)).toBe('31 Dec 2025');
  });

  it('count from today', () => {
    expect([0, 1, 2, 34].map((n) => sinceText(ago(n), TODAY))).toEqual(['today', 'yesterday', '2 days ago', '34 days ago']);
  });
});

describe('a day that is typed', () => {
  // Today is 12 Oct 2026.
  it.each([
    ['5 Sep 2026', '2026-09-05'], ['5 sep', '2026-09-05'], ['5. September 2026', '2026-09-05'], ['Sep 5, 2026', '2026-09-05'], ['september 5', '2026-09-05'],
    ['5.9.2026', '2026-09-05'], ['05.09.2026', '2026-09-05'], ['2026-09-05', '2026-09-05'], [' 29 Feb 2024 ', '2024-02-29'],
    ['today', TODAY], ['Yesterday', ago(1)],
  ])('"%s" is read as %s', (text, day) => {
    expect(readDay(text, TODAY)).toBe(day);
  });

  it('without a year is the last such day', () => {
    expect(readDay('12 Oct', TODAY)).toBe('2026-10-12');
    expect(readDay('13 Oct', TODAY)).toBe('2025-10-13');
    expect(readDay('31.12.', TODAY)).toBe('2025-12-31');
  });

  it('is not guessed at where it could be two days, and is none where there is no such day', () => {
    for (const text of ['5/9/2026', '5-9-2026', '30 Feb 2026', '5.13.2026', '32 Dec 2025', '5 Smarch', '5', 'Sep', '2026', '5 Sep 26', '', 'last week']) expect(readDay(text, TODAY), text).toBeNull();
  });

  it('is the one the page writes itself', () => {
    for (const n of [0, 1, 40, 300]) expect(readDay(shortDay(ago(n), TODAY), TODAY)).toBe(ago(n));
  });
});

// --- the use of an item ---------------------------------------------------------------------------

const USE = Object.freeze({
  state: 'unknown', lacks: null, first: ago(40), lastWorn: null, lastFight: null, wornDays: 0, fightDays: 0, watchedDays: 41, foughtDays: 41,
  windowWatched: 30, windowFights: 30, thin: false, bankedSince: ago(40), bankReads: 41, watchedSince: ago(40),
});
const about = { today: TODAY, idleDays: 30, locations: ['bank'], wornOn: TODAY };
const textOf = (use, more = {}) => useLine(use === null ? null : { ...USE, ...use }, { ...about, ...more }).text;

describe('the line on the use of an item', () => {
  it('tells what it was seen doing', () => {
    expect(textOf({ state: 'worn', lastWorn: TODAY })).toBe('Worn now');
    expect(textOf({ state: 'often', lastFight: ago(1) })).toBe('You often bring it to a fight');
    expect(textOf({ state: 'recent', lastWorn: ago(3) })).toBe('Worn 3 days ago');
    expect(textOf({ state: 'recent', lastWorn: ago(9), lastFight: ago(1) })).toBe('With you in a fight yesterday');
    expect(textOf({ state: 'recent', lastWorn: ago(1), lastFight: ago(1) })).toBe('Worn yesterday');
  });

  it('calls worn now only what was worn lately: an old reading says when', () => {
    expect(textOf({ state: 'worn', lastWorn: ago(3) }, { wornOn: ago(3) })).toBe('Worn now');
    expect(textOf({ state: 'worn', lastWorn: ago(9) }, { wornOn: ago(9) })).toBe('Worn at the last sync, 9 days ago');
  });

  it('counts the days it was not seen, from the last use or from the first day it was there and GearScape watched', () => {
    expect(textOf({ state: 'idle', lastFight: ago(34) })).toBe('Not seen in use for 34 days');
    expect(textOf({ state: 'idle' })).toBe('Not seen in use for 40 days');
    expect(textOf({ state: 'idle', first: ago(36) })).toBe('Not seen in use for 36 days');
    expect(textOf({ state: 'idle', first: ago(90) })).toBe('Not seen in use for 40 days');
  });

  it('says why it is not known, for every reason there is', () => {
    const reasons = {
      off: 'Usage unknown, noting is off',
      stopped: 'Usage unknown, nothing seen lately',
      fights: 'Usage unknown, too few fights seen',
      spread: 'Usage unknown, fights too close together',
      spent: 'Usage unknown, it gets used up',
      wilderness: 'Usage unknown, a Wilderness item',
      skilling: 'Usage unknown, a skilling tool',
      collectible: "Usage unknown, a collector's item",
      plain: 'Usage unknown, no combat stats',
    };
    for (const [lacks, text] of Object.entries(reasons)) expect(textOf({ lacks }), lacks).toBe(text);
    expect(textOf({ lacks: 'new', first: ago(12) })).toBe('Usage unknown until 30 Oct');
    expect(textOf({ lacks: 'new', first: ago(90), watchedSince: ago(12) })).toBe('Usage unknown until 30 Oct');
    expect(textOf({ lacks: 'new', first: null })).toBe('Usage unknown, nothing noted yet');
    expect(textOf(null)).toBe('Usage unknown, it could not be read');
  });

  it('never says that gear is not used', () => {
    const lacks = [null, 'off', 'new', 'stopped', 'fights', 'spread', 'spent', 'wilderness', 'skilling', 'collectible', 'plain'];
    for (const state of ['worn', 'often', 'recent', 'idle', 'unknown']) {
      for (const lack of lacks) {
        const use = { ...USE, state, lacks: lack, lastWorn: ago(3) };
        expect(`${useLine(use, about).text} ${useWhy(use, about)}`.toLowerCase()).not.toMatch(/not used|unused|don't use it|never use/);
      }
    }
  });

  it('tells by its picture what is worn, was in a fight or lies in the bank, and says it to a screen reader', () => {
    const said = (use, more) => useLine({ ...USE, ...use }, { ...about, ...more }).said;
    expect(said({ state: 'worn', lastWorn: TODAY })).toBe('Worn');
    expect(said({ state: 'recent', lastWorn: ago(3) })).toBe('Worn');
    expect(said({ state: 'often', lastFight: ago(1) })).toBe('Seen in a fight');
    expect(said({ state: 'recent', lastFight: ago(1) })).toBe('Seen in a fight');
    expect(said({ state: 'idle' })).toBe('In your bank');
    expect(said({ lacks: 'off' }, { locations: ['inventory'] })).toBe('In your inventory');
    expect(said({ lacks: 'off' }, { locations: ['storage'] })).toBe('In storage');
    expect(said({ lacks: 'off' }, { locations: ['equipment', 'bank'] })).toBe('Worn');
    const icons = [{ state: 'worn', lastWorn: TODAY }, { state: 'often', lastFight: ago(1) }, { state: 'idle' }].map((use) => toString(useLine({ ...USE, ...use }, about).icon));
    expect(new Set(icons).size).toBe(3);
  });
});

describe('why the use of an item is not known', () => {
  // The assessment says the same thing in its own words: the two must not drift apart.
  const facts = {
    price: 5 * M, qty: 1, spent: false, blind: null, mark: null, boughtDaysAgo: null, inTrade: false, isRecorded: true, needs: [], isRenewing: false,
    unchecked: [], saved: [], sale: null, bankAgeMs: HOUR, bought: null, month: null, today: TODAY,
  };
  const early = ['off', 'new', 'stopped', 'fights', 'spread'];

  it.each(early)('is told in the words of the assessment for %s', (lacks) => {
    const use = { ...USE, lacks, first: ago(12), windowFights: 7 };
    expect(useWhy(use, about)).toBe(adviseOn({ ...facts, use }, PORTFOLIO_DEFAULTS).missing[0]);
  });

  it.each(['wilderness', 'skilling', 'collectible', 'plain'])('and for gear GearScape cannot judge, %s', (blind) => {
    const use = { ...USE, lacks: blind };
    expect(useWhy(use, about)).toBe(adviseOn({ ...facts, use, blind }, PORTFOLIO_DEFAULTS).line);
  });

  it('and for what gets used up, for what was never noted and for a file that cannot be read', () => {
    const spent = { ...USE, lacks: 'spent' };
    expect(useWhy(spent, about)).toBe(adviseOn({ ...facts, use: spent, spent: true }, PORTFOLIO_DEFAULTS).line);
    const late = { ...USE, lacks: 'new', first: ago(90), watchedSince: ago(12) };
    expect(useWhy(late, about)).toBe(adviseOn({ ...facts, use: late }, PORTFOLIO_DEFAULTS).missing[0]);
    const never = { ...USE, lacks: 'new', first: null };
    expect(useWhy(never, about)).toBe(adviseOn({ ...facts, use: never }, PORTFOLIO_DEFAULTS).missing[0]);
    expect(useWhy(null, about)).toBe('GearScape could not read the days you used your gear.');
    expect(useWhy({ ...USE, state: 'idle' }, about)).toBeNull();
  });
});

// The page is tried on two kinds of answers: those put together by the app's own modules, and a plain one made by hand.
describe('the answer made by hand', () => {
  it('has the fields of one the main process gives', () => {
    const [real, made] = [gearView({ access: 'free' }), portfolioOf(bankView())];
    const [realItem, madeItem] = [real, made].map(({ items }) => Object.values(items)[0]);
    const fields = (value) => Object.keys(value).sort();
    for (const [mine, its] of [[made, real], [made.watch, real.watch], [made.totals, real.totals], [madeItem, realItem], [madeItem.use, realItem.use], [madeItem.cost, realItem.cost]]) {
      expect(fields(mine)).toEqual(fields(its));
    }
  });
});

// --- the recording --------------------------------------------------------------------------------

const off = { ...PORTFOLIO_DEFAULTS, watch: false };

describe('the line on the recording', () => {
  const line = (use, over = {}) => watchLine(gearView({ ...(use === undefined ? {} : { use }), ...over }))?.text ?? null;

  it('is left out when all is well', () => {
    expect(watchLine(gearView())).toBeNull();
  });

  it('tells on the first day when it can say more, and that it stays here', () => {
    const today = usedOn({}, { days: [TODAY], fights: [], bankDays: [TODAY] });
    expect(line(today)).toBe("GearScape started noting which days you use your gear today. From 11 Nov it can say what you don't seem to use. It stays on this computer.");
  });

  it('tells later on since when', () => {
    const days = [ago(3), ago(1)];
    expect(line(usedOn({}, { days, fights: [], bankDays: days }))).toBe("GearScape has noted which days you use your gear since 9 Oct. From 8 Nov it can say what you don't seem to use. It stays on this computer.");
  });

  it('names a block that is switched off in the plugin, whatever else is the matter', () => {
    expect(line(undefined, { leftOut: ['inventory'] })).toBe("Turn on Inventory in Account Data Exporter, in RuneLite. Without it GearScape can't note which gear you use.");
    expect(line(usedOn({}, { days: [], fights: [] }), { leftOut: ['equipment', 'combat'] })).toBe("Turn on Worn equipment and Combat in Account Data Exporter, in RuneLite. Without them GearScape can't note which gear you use.");
  });

  it('says what it takes where nothing was ever noted', () => {
    const never = usedOn({}, { days: [], fights: [], bankDays: [] });
    expect(line(never, { leftOut: null, held: { bank: [[4151]] } })).toBe('To see which gear you use, install Account Data Exporter in RuneLite.');
    expect(line(never)).toBe('GearScape notes which days you use your gear while RuneLite and GearScape are both open. Nothing is noted yet.');
  });

  it('says that nothing was seen since a day, and that it is turned off, with the way to turn it on', () => {
    const stopped = usedOn({}, { days: [ago(40), ago(12)], fights: [ago(12)] });
    expect(line(stopped)).toBe('GearScape has seen nothing of your gear since 30 Sep. Play with RuneLite and GearScape both open.');
    expect(watchLine(gearView({ settings: off }))).toMatchObject({ text: 'Noting which gear you use is turned off.', canTurnOn: true });
    // What is turned off is not missed: no word on the plugin.
    expect(line(undefined, { settings: off, leftOut: ['inventory'] })).toBe('Noting which gear you use is turned off.');
  });

  it('says in place of all else that RuneLite shows another save of this name', () => {
    const OTHER = 'What RuneLite shows now looks like another save of this name, such as a League. Nothing you buy or use there is noted, and the bank shown here may be from it.';
    const elsewhere = (over, otherSave = 'told') => {
      const view = gearView(over);
      return watchLine({ ...view, watch: { ...view.watch, otherSave } });
    };
    expect(elsewhere()).toMatchObject({ text: OTHER, isQuiet: false, canTurnOn: false, needsPlugin: false });
    // Where the hiscores said so there is nothing to put right. Where GearScape only takes it to be another one the player knows better.
    expect(elsewhere().canClaim).toBe(false);
    expect(elsewhere({}, 'guessed')).toMatchObject({ text: OTHER, canClaim: true });
    // Purchases are noted there no more than use is, so it stands where the noting of use is off, or has stopped.
    expect(elsewhere({ settings: off }).text).toBe(OTHER);
    expect(elsewhere({ use: usedOn({}, { days: [ago(40), ago(12)], fights: [ago(12)] }) }).text).toBe(OTHER);
    const view = gearView();
    expect(watchLine({ ...view, watch: { ...view.watch, otherSave: false } })).toBeNull();
  });

  it('says to an ironman nothing of buying there', () => {
    const view = gearView();
    for (const otherSave of ['told', 'guessed']) {
      expect(watchLine({ ...view, ironman: true, watch: { ...view.watch, otherSave } }).text)
        .toBe('What RuneLite shows now looks like another save of this name, such as a League. Nothing you use there is noted, and the bank shown here may be from it.');
    }
  });

  it('is silent where the file cannot be read: a notice says that', () => {
    expect(watchLine(gearView({ use: null, unread: ['use'] }))).toBeNull();
  });
});

// --- which gear is shown --------------------------------------------------------------------------

const keysOf = (view, state) => listedGear(view, state).items.map(({ key }) => key);

describe('the filters', () => {
  it('are named by what they go by: 30 days with premium, the price paid without', () => {
    expect(FILTERS).toEqual(['all', 'look', 'high', 'idle', 'down', 'up', 'missing']);
    expect(FILTERS.map((filter) => filterLabel(filter, gearView()))).toEqual(['All', 'Worth a look', 'High value', 'Not seen in use', 'Price down, 30 days', 'Price up, 30 days', 'No purchase price']);
    expect(FILTERS.map((filter) => filterLabel(filter, gearView({ access: 'free' })))).toEqual(['All', 'Worth a look', 'High value', 'Not seen in use', 'Price down since bought', 'Price up since bought', 'No purchase price']);
  });

  it('an ironman has those that speak of value and use alone', () => {
    expect(Object.keys(filterCounts(gearView({ access: 'ironman' })))).toEqual(['all', 'high', 'idle']);
  });

  it('show the gear they name, and their counts are the figures above', () => {
    const view = gearView();
    expect(keysOf(view, { gearFilter: 'look' })).toEqual(['dragon claws', 'berserker ring']);
    expect(keysOf(view, { gearFilter: 'high' })).toEqual(['scythe of vitur', 'ghrazi rapier', 'dragon claws', 'webweaver bow', 'dragon arrow', 'dragon pickaxe', 'berserker ring', 'abyssal whip']);
    expect(keysOf(view, { gearFilter: 'idle' })).toEqual(['dragon claws', 'berserker ring']);
    expect(keysOf(view, { gearFilter: 'down' })).toEqual(['abyssal whip']);
    expect(keysOf(view, { gearFilter: 'up' })).toEqual(['scythe of vitur']);
    expect(keysOf(view, { gearFilter: 'missing' })).toEqual(['webweaver bow', 'dragon pickaxe']);
    expect(filterCounts(view)).toEqual({ all: 10, look: 2, high: 8, idle: 2, down: 1, up: 1, missing: 2 });
    expect(view.totals).toMatchObject({ high: 8, idle: 2, missing: 2 });
  });

  it('go by the price paid without premium', () => {
    const view = gearView({ access: 'free' });
    expect(keysOf(view, { gearFilter: 'down' })).toEqual(['dragon claws']);
    expect(keysOf(view, { gearFilter: 'up' })).toEqual(['dragon arrow', 'berserker ring', 'abyssal whip']);
  });

  it('count nothing that is not known', () => {
    const none = usedOn({}, { days: [TODAY], fights: [] });
    expect(filterCounts(gearView({ use: none }))).toMatchObject({ idle: null });
    expect(filterCounts(gearView({ book: null, unread: ['book'] }))).toMatchObject({ look: null, missing: null });
    expect(filterCounts(gearView({ needs: null, states: { month: 'waiting', needs: 'waiting' }, past: null }))).toMatchObject({ look: null, down: null, up: null });
    // Without a price nothing can be judged, whoever asks.
    for (const access of ['premium', 'free']) expect(filterCounts(gearView({ access, latest: null, past: null })), access).toMatchObject({ look: null, high: null, down: null, up: null });
  });

  it('have no number for a price that moved while no change is known of any item', () => {
    const none = { book: emptyBook(), trades: [] };
    expect(filterCounts(gearView({ access: 'free', ...none }))).toMatchObject({ down: null, up: null, high: 8 });
    // One purchase at the price of today: it is known now, and nothing fell.
    const one = { book: bookOf(['buy', 13652, 1, 40 * M, ago(9)]), trades: [] };
    expect(filterCounts(gearView({ access: 'free', ...one }))).toMatchObject({ down: 0, up: 0 });
    // Over 30 days it takes no purchase, but a price of 30 days ago.
    expect(filterCounts(gearView(none))).toMatchObject({ down: 1, up: 1 });
    expect(filterCounts(gearView({ past: new Map() }))).toMatchObject({ down: null, up: null });
  });

  // What nobody can say yet of the use of the gear, and why.
  const UNSEEN = [
    ['turned off', { settings: off }, "GearScape can't tell: noting is turned off."],
    ['on its first day', { use: usedOn({}, { days: [TODAY], fights: [], bankDays: [TODAY] }) }, "GearScape can't tell yet: from 11 Nov."],
    ['stopped for over a week', { use: usedOn({}, { days: [ago(40), ago(12)], fights: [ago(12)] }) }, "GearScape can't tell: nothing seen since 30 Sep."],
  ];

  it.each(UNSEEN)('have no number for what is worth a look while nothing is found and the noting is %s', (_, over, why) => {
    const one = { held: { bank: [[13652]], inventory: [], equipment: [] }, ...over };
    for (const view of [gearView({ access: 'free', ...over }), gearView({ access: 'free', ...one }), gearView(one)]) {
      expect(filterCounts(view)).toMatchObject({ look: null, idle: null });
      expect(noMatchText(view, { gearFilter: 'look' })).toBe(why);
    }
    // With premium a spare copy is found whether or not the use is known.
    expect(filterCounts(gearView(over))).toMatchObject({ look: 1, idle: null });
    expect(keysOf(gearView(over), { gearFilter: 'look' })).toEqual(['dragon claws']);
  });

  it('never call it nothing to look at while that is not known', () => {
    const look = (over) => noMatchText(gearView(over), { gearFilter: 'look' });
    const needs = (state, map = null) => ({ needs: map, states: { month: 'ready', needs: state } });
    const plainAccount = { held: { bank: [[13652]], inventory: [], equipment: [] }, needs: new Map([['dragon claws', [{ activityId: 'vorkath', name: 'Vorkath', slayer: false, how: 'worn', wanted: 'focus' }]]]) };
    expect(look(plainAccount)).toBe('Nothing stands out right now.');
    expect(look(needs('waiting'))).toBe('GearScape is still working out which bosses need your gear.');
    expect(look(needs('renewing', new Map()))).toBe('GearScape is still working out which bosses need your gear.');
    expect(look(needs('failed'))).toBe("GearScape can't tell: which bosses need your gear could not be worked out.");
    expect(look({ book: null, unread: ['book'] })).toBe("GearScape can't tell: what you marked could not be read.");
    for (const access of ['premium', 'free']) expect(look({ access, latest: null, past: null }), access).toBe("GearScape can't tell: there are no prices yet.");
  });

  it('of what is worth a look leaves out without premium what the player keeps', () => {
    const kept = { ...emptyBook(), marks: { 6737: { keep: true, cost: null } } };
    expect(keysOf(gearView({ access: 'free' }), { gearFilter: 'look' })).toEqual(['dragon claws', 'berserker ring']);
    expect(keysOf(gearView({ access: 'free', book: kept }), { gearFilter: 'look' })).toEqual(['dragon claws']);
    expect(keysOf(gearView({ access: 'free', book: kept }), { gearFilter: 'idle' })).toEqual(['dragon claws', 'berserker ring']);
  });

  it('say for how many items the figure is known where they leave nothing', () => {
    // Claws alone, whose price is what it was.
    const claws = { held: { bank: [[13652]], inventory: [], equipment: [] }, book: emptyBook(), trades: [] };
    expect(noMatchText(gearView(claws), { gearFilter: 'down' })).toBe('The change over 30 days is known for 1 of 1 item. None of them fell by 1% or more.');
    expect(noMatchText(gearView({ ...claws, access: 'free' }), { gearFilter: 'up' })).toBe("The change since bought isn't known for any of your gear.");
    // Bought for 40M, which they are still worth.
    expect(noMatchText(gearView({ ...claws, book: bookOf(['buy', 13652, 1, 40 * M, ago(9)]), access: 'free' }), { gearFilter: 'up' })).toBe('The change since bought is known for 1 of 1 item. None of them rose by 1% or more.');
    // What was paid is known then all the same, so it is the price that is missing.
    for (const access of ['premium', 'free']) {
      for (const gearFilter of ['up', 'down']) expect(noMatchText(gearView({ access, latest: null, past: null }), { gearFilter }), access).toBe("GearScape can't tell: there are no prices yet.");
    }
    expect(noMatchText(gearView({ ...claws, past: null, states: { month: 'waiting', needs: 'ready' } }), { gearFilter: 'up' })).toBe('The prices of 30 days ago are still loading.');
    const none = usedOn({}, { days: [TODAY], fights: [] });
    expect(noMatchText(gearView({ ...claws, use: none }), { gearFilter: 'idle' })).toBe("GearScape can't tell yet: from 11 Nov.");
    expect(noMatchText(gearView({ ...claws, latest: null }), { gearFilter: 'high' })).toBe("GearScape can't tell: there are no prices yet.");
    const pickaxe = { ...claws, held: { bank: [[11920]], inventory: [], equipment: [] } };
    expect(noMatchText(gearView(pickaxe), { gearFilter: 'idle' })).toBe('You have 1 item worth 1M or more. GearScape knows of none of them whether you use it.');
    const worn = { ...claws, held: { bank: [[11920]], inventory: [], equipment: [[4151]] } };
    expect(noMatchText(gearView(worn), { gearFilter: 'idle' })).toBe('You have 2 items worth 1M or more. GearScape saw 1 of them in use, and does not know of the rest.');
  });
});

describe('the order', () => {
  const view = gearView();

  it('is by value in the sections of the slots, and any other one flat list', () => {
    expect(listedGear(view, {}).slots.map(({ slot }) => slot)).toEqual(['weapon', 'ammo', 'hands', 'ring']);
    expect(listedGear(view, { sort: 'name' }).slots).toBeNull();
    expect(listedGear(view, { gearFilter: 'high' }).slots).toBeNull();
    // What the state of another view means by these names is neither an order nor a filter.
    expect(listedGear(view, { sort: 'tier', gearFilter: 'locked' }).slots).toHaveLength(4);
  });

  it('by value is by that of all copies, as the card shows it', () => {
    const arrows = family({ key: 'arrows', name: 'Arrows', price: 2000, qty: 2000 });
    const whip = family({ key: 'whip', name: 'Whip', price: 3 * M });
    expect(keysOf(portfolioOf(bankView({ slots: slots({ weapon: [whip, arrows] }) })), {})).toEqual(['arrows', 'whip']);
  });

  it('is by the name, the largest change since bought, and the largest fall or rise of the price', () => {
    expect(keysOf(view, { sort: 'name' }).slice(0, 3)).toEqual(['abyssal whip', 'barrows gloves', 'berserker ring']);
    expect(keysOf(view, { sort: 'change' }).slice(0, 4)).toEqual(['scythe of vitur', 'dragon claws', 'ghrazi rapier', 'dragon arrow']);
    expect(keysOf(view, { sort: 'fall' })[0]).toBe('abyssal whip');
    expect(keysOf(view, { sort: 'rise' })[0]).toBe('scythe of vitur');
  });

  it('puts what is not known last, in every order but the one by name', () => {
    for (const sort of ['change', 'fall', 'rise']) expect(keysOf(view, { sort }).at(-1), sort).toBe('barrows gloves');
  });

  it('holds with a search, which keeps the sections', () => {
    expect(listedGear(view, { filter: 'DRAGON' }).slots.map(({ slot, items }) => [slot, items.length])).toEqual([['weapon', 3], ['ammo', 1]]);
    expect(keysOf(view, { filter: 'dragon', sort: 'name' })).toEqual(['dragon arrow', 'dragon claws', 'dragon pickaxe', 'dragon scimitar']);
  });

  it('takes 800 items', () => {
    const many = Array.from({ length: 800 }, (_, i) => family({ key: `item ${i}`, name: `Item ${i}`, price: 1000 + i }));
    const large = portfolioOf(bankView({ slots: slots({ weapon: many }) }));
    expect(keysOf(large, { sort: 'change' })).toHaveLength(800);
    expect(keysOf(portfolioOf(bankViewWithoutPrices()), { sort: 'fall' })).toHaveLength(4);
  });
});

describe('a refused change', () => {
  it('has a sentence of its own for every code', () => {
    const codes = [...BOOK_ERRORS, 'no-data', 'newer-file', 'not-saved', 'not-now', 'ironman', 'other-account', 'no-day'];
    const texts = codes.map(problemText);
    expect(new Set(texts).size).toBe(codes.length);
    for (const text of texts) expect(text).toMatch(/^[A-Z].*\.$/);
    expect(problemText('something else')).toBe('That did not work, and nothing was changed. Try again.');
    expect(texts).not.toContain(problemText('something else'));
  });
});

it('the samples are of the day the other samples are of', () => {
  expect(gearView().bank.sources.find(({ section }) => section === 'bank').at).toBe(NOW - 3 * HOUR);
});
