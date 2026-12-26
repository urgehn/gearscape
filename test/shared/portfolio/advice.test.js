import { describe, expect, it } from 'vitest';
import { adviseOn } from '../../../src/shared/portfolio/advice.js';
import { addDays } from '../../../src/shared/portfolio/days.js';
import { changeOf } from '../../../src/shared/portfolio/trend.js';
import { emptyUse, observe, useOf } from '../../../src/shared/portfolio/use.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = '2026-12-26';
const SETTINGS = { minValue: 1_000_000, idleDays: 30 };
const SCOPE = 'Only bosses and Slayer are looked at, not the Wilderness, skilling, clues or quests.';
const NOT_READ = "Your RuneLite setups weren't read.";
const NO_SETUP = 'GearScape knows of no RuneLite setup with it.';

// What useOf() answers. Without more: there since October, watched on 48 days since, seen in use on none.
const use = (state, over) => ({
  state, lacks: state === 'unknown' ? 'stopped' : null, first: '2026-10-01', lastWorn: null, lastFight: null, wornDays: 0, fightDays: 0,
  watchedDays: 48, foughtDays: 31, windowWatched: 20, windowFights: 12, thin: false, seenBefore: false, bankReads: 40, ...over,
});
const SALE = { sell: 10_000_000, tax: 200_000, net: 9_800_000, buyBack: 10_200_000, loss: 0.04, ageMs: DAY_MS / 24 };
const need = (name, over) => ({ name, how: 'worn', wanted: null, ...over });

// Gear that was not seen in use, with everything known and nothing that speaks for it.
const idle = (over) => ({
  price: 10_000_000, qty: 1, spent: false, blind: null, mark: null, use: use('idle'), boughtDaysAgo: null,
  inTrade: false, isRecorded: true, needs: [], isRenewing: false, unchecked: [], saved: [], sale: SALE, bankAgeMs: DAY_MS, bought: null, month: null, today: TODAY, ...over,
});
const advise = (over, settings) => adviseOn(idle(over), { ...SETTINGS, ...settings });
const texts = ({ reasons }) => reasons.map(({ text }) => text);

describe('what is judged at all', () => {
  it('nothing without a price', () => {
    expect(advise({ price: null })).toBeNull();
  });

  it('nothing under the value the player set, all copies together', () => {
    expect(advise({ price: 999_999 })).toBeNull();
    expect(advise({ price: 1_000_000 })).not.toBeNull();
    expect(advise({ price: 400_000, qty: 2 })).toBeNull();
    expect(advise({ price: 500_000, qty: 2 })).toMatchObject({ state: 'review', about: 1 });
  });

  it('nothing that is no longer there, whatever the limit', () => {
    expect(advise({ qty: 0 }, { minValue: 0 })).toBeNull();
  });
});

describe('the assessment, by the first rule that fits', () => {
  it('leaves to My Trades what an open trade holds, whatever else is known', () => {
    expect(advise({ inTrade: true, mark: { keep: true, cost: null }, qty: 3 })).toMatchObject({
      state: 'trade', about: 3, line: 'You have an open trade with it, and My Trades follows that.',
    });
  });

  it('keeps what the player marked, spare copies and all', () => {
    expect(advise({ mark: { keep: true, cost: null }, qty: 3 })).toMatchObject({ state: 'keep', about: 3, line: 'You marked it "Keep this".' });
    expect(advise({ mark: { keep: false, cost: 'drop' } }).state).toBe('sell');
  });

  it('asks about the copies that cannot be worn, and speaks of those alone', () => {
    expect(advise({ price: 22_500_000, qty: 2, use: use('worn') })).toMatchObject({
      state: 'review', about: 1, line: 'You can wear one. The other is worth 22.5M.',
    });
    expect(advise({ price: 1_000_000, qty: 4, use: use('often') })).toMatchObject({
      state: 'review', about: 3, line: 'You can wear one. The other 3 are worth 3M.',
    });
  });

  it('asks about them whatever they are worth by themselves, once all together reach the limit', () => {
    expect(advise({ price: 1_000_000, qty: 2 })).toMatchObject({ state: 'review', about: 1, line: 'You can wear one. The other is worth 1M.' });
    expect(advise({ price: 990_000, qty: 2 })).toMatchObject({ state: 'review', about: 1, line: 'You can wear one. The other is worth 990K.' });
    expect(advise({ price: 500_000, qty: 2, use: use('worn') })).toMatchObject({ state: 'review', about: 1, line: 'You can wear one. The other is worth 500K.' });
  });

  it('does not ask about ammunition, which is used by the hundred', () => {
    expect(advise({ price: 3000, qty: 1000, spent: true, use: use('worn') }).state).toBe('keep');
    expect(advise({ price: 3000, qty: 1000, spent: true })).toMatchObject({ state: 'unknown', about: 1000 });
  });

  it('keeps gear that is in use', () => {
    expect(advise({ use: use('worn', { lastWorn: '2026-12-26', wornDays: 12 }) })).toMatchObject({ state: 'keep', line: 'You had it on when GearScape last looked.' });
    expect(advise({ use: use('often', { lastFight: '2026-12-20', fightDays: 9 }) })).toMatchObject({ state: 'keep', line: 'You often bring it to a fight.' });
    expect(advise({ use: use('recent', { lastWorn: '2026-12-12', wornDays: 1 }) })).toMatchObject({ state: 'keep', line: 'You wore it within the last 30 days.' });
  });

  it('says within how many days it was worn, as the player set them', () => {
    expect(advise({ use: use('recent', { lastWorn: '2026-09-28', wornDays: 1 }) }, { idleDays: 90 }).line).toBe('You wore it within the last 90 days.');
  });

  it('does not call it used where it was only brought along', () => {
    const line = (over) => advise({ use: use('recent', over) }).line;
    expect(line({ lastFight: '2026-12-12', fightDays: 1 })).toBe('You had it with you in a fight within the last 30 days.');
    expect(line({ lastWorn: '2026-12-02', lastFight: '2026-12-12', wornDays: 1, fightDays: 1 })).toBe('You had it with you in a fight within the last 30 days.');
    // Worn on the day of its last fight, or later.
    expect(line({ lastWorn: '2026-12-12', lastFight: '2026-12-12', wornDays: 1, fightDays: 1 })).toBe('You wore it within the last 30 days.');
    expect(line({ lastWorn: '2026-12-13', lastFight: '2026-12-12', wornDays: 1, fightDays: 1 })).toBe('You wore it within the last 30 days.');
  });

  it('keeps gear bought within 14 days', () => {
    expect([0, 1, 14].map((boughtDaysAgo) => advise({ boughtDaysAgo }).state)).toEqual(['keep', 'keep', 'keep']);
    expect(advise({ boughtDaysAgo: 3 }).line).toBe('You only just bought it.');
    expect(advise({ boughtDaysAgo: 15 }).state).toBe('sell');
  });

  // Gear that has just come is too new to be called idle.
  it('keeps new gear too, whose use nobody can know yet', () => {
    const fresh = use('unknown', { lacks: 'new', first: '2026-12-25', watchedDays: 2 });
    expect(advise({ use: fresh, boughtDaysAgo: 1 })).toMatchObject({ state: 'keep', line: 'You only just bought it.' });
    expect(advise({ use: fresh, needs: [need('Zulrah', { wanted: 'focus' })] })).toMatchObject({ state: 'keep', line: "You'd wear it for Zulrah, your focus." });
    expect(advise({ use: fresh, needs: ['Vorkath', 'Zulrah', 'Slayer'].map((name) => need(name)) })).toMatchObject({ state: 'keep', line: "You'd use it at 3 places." });
  });

  it.each([
    ['focus', 'worn', "You'd wear it for Zulrah, your focus."],
    ['doing', 'brought', "You'd bring it for Zulrah, which you're doing."],
    ['planned', 'worn', "You'd wear it for Zulrah, which you plan to do."],
    ['favourite', 'brought', "You'd bring it for Zulrah, one of your favourites."],
  ])('keeps what a boss of the player needs: %s, %s', (wanted, how, line) => {
    expect(advise({ needs: [need('Vorkath'), need('Zulrah', { wanted, how })] })).toMatchObject({ state: 'keep', line });
  });

  it('names the focus before any other boss of the player', () => {
    const needs = [need('Vorkath', { wanted: 'favourite' }), need('Zulrah', { wanted: 'focus' })];
    expect(advise({ needs }).line).toBe("You'd wear it for Zulrah, your focus.");
  });

  it('keeps what is needed at three places or more', () => {
    expect(advise({ needs: ['Vorkath', 'Zulrah', 'Slayer'].map((name) => need(name)) })).toMatchObject({ state: 'keep', line: "You'd use it at 3 places." });
    expect(advise({ needs: ['Vorkath', 'Zulrah'].map((name) => need(name)) }).state).toBe('review');
    // Those where it is brought count like those where it is worn.
    expect(advise({ needs: ['Vorkath', 'Zulrah', 'Slayer'].map((name) => need(name, { how: 'brought' })) }).state).toBe('keep');
  });

  it('says it is too early while use is unknown', () => {
    expect(advise({ use: use('unknown') })).toMatchObject({ state: 'unknown', about: 1, line: 'Too early to say.' });
  });

  it.each([
    ['the recording is off', { lacks: 'off' }, 'Noting which gear you use is turned off.'],
    ['nothing was noted of it', { lacks: 'new', first: null }, "GearScape hasn't noted anything about its use yet. That starts when you play with RuneLite and GearScape open."],
    ['it is new', { lacks: 'new', first: '2026-12-20' }, "GearScape has seen it since 20 Dec. It can't say more before 19 Jan 2027."],
    ['the watching began after it was first seen', { lacks: 'new', first: '2026-10-01', watchedSince: '2026-12-20' }, "GearScape has seen it since 1 Oct. It can't say more before 19 Jan 2027."],
    ['the watching stopped', { lacks: 'stopped' }, "GearScape hasn't had a full look at what you wear and carry for over a week."],
    ['there were few fights', { lacks: 'fights', windowFights: 2 }, 'You were seen fighting on 2 of the last 30 days. It takes at least 5.'],
    ['there was no fight', { lacks: 'fights', windowFights: 0 }, 'You were seen fighting on none of the last 30 days. It takes at least 5.'],
    ['the fights lie close together', { lacks: 'spread', windowFights: 5 }, 'You were seen fighting on 5 of the last 30 days, but all close together. It takes at least 15 days between the first and the last.'],
  ])('says what is missing where %s', (_label, over, said) => {
    expect(advise({ use: use('unknown', over) }).missing).toEqual([said, NO_SETUP, SCOPE]);
  });

  it('is not moved by a place or a saved setup while use is unknown', () => {
    expect(advise({ use: use('unknown'), needs: [need('Vorkath')], saved: ['Vorkath'] }).state).toBe('unknown');
  });

  it.each([
    [{ spent: true }, "It gets used up, and GearScape can't see what's loaded in a quiver or a blowpipe."],
    [{ blind: 'wilderness' }, "It's made for the Wilderness, and GearScape doesn't look there."],
    [{ blind: 'skilling' }, "It's a skilling tool, and GearScape can't tell when you use one of those."],
    [{ blind: 'collectible' }, "It's a collector's item, so not wearing it says little."],
    [{ blind: 'plain' }, "It has no combat stats, so GearScape can't tell what you keep it for."],
  ])('does not judge what is used where it does not look: %j', (over, line) => {
    expect(advise(over)).toMatchObject({ state: 'unknown', about: 1, line });
    expect(advise({ ...over, needs: [need('Vorkath')] }).state).toBe('unknown');
    // More days of play would not help, so it does not ask for them.
    const early = advise({ ...over, use: use('unknown', { first: '2026-12-20' }) });
    expect(early).toMatchObject({ state: 'unknown', line });
    expect(early.missing).toEqual([NO_SETUP, SCOPE]);
  });

  it('holds nothing against gear it cannot judge', () => {
    for (const over of [{ spent: true }, { blind: 'wilderness' }]) {
      const { reasons } = advise(over);
      expect(reasons.map(({ good }) => good)).toEqual([null, null, null]);
      expect(reasons[0].text).toBe('Not seen in use on any of the 48 days GearScape watched since 1 Oct.');
    }
  });

  it('counts the days from when GearScape watched, where the gear was there before', () => {
    const watched = use('idle', { first: '2026-10-01', watchedSince: '2026-11-08' });
    expect(advise({ use: watched }).reasons[0].text).toBe('Not seen in use on any of the 48 days GearScape watched since 8 Nov.');
  });

  it('still keeps such gear once it was seen in use', () => {
    expect(advise({ blind: 'skilling', use: use('recent', { lastWorn: '2026-12-20', wornDays: 2 }) }).state).toBe('keep');
  });

  it('asks about idle gear that a place or a saved setup has', () => {
    expect(advise({ needs: [need('Vorkath')] })).toMatchObject({ state: 'review', line: "Not seen in use lately, but you'd wear it for Vorkath." });
    expect(advise({ needs: [need('Vorkath'), need('Slayer', { how: 'brought' })] }).line).toBe("Not seen in use lately, but you'd use it for Vorkath and Slayer.");
    expect(advise({ saved: ['Cox'] })).toMatchObject({ state: 'review', line: 'Not seen in use lately, but it\'s in your RuneLite setup "Cox".' });
    expect(advise({ saved: ['Cox', 'Tob'] }).line).toBe('Not seen in use lately, but it\'s in your RuneLite setups "Cox" and "Tob".');
  });

  it('asks about idle gear that was in a fight within 90 days', () => {
    const fought = (lastFight) => advise({ use: use('idle', { lastFight, fightDays: 3, seenBefore: true }) });
    expect(fought('2026-09-27')).toMatchObject({ state: 'review', line: 'Not seen in use lately, but you had it in a fight on 27 Sep.' }); // 90 days
    expect(fought('2026-09-26').state).toBe('sell');
    // Worn is not fought with.
    expect(advise({ use: use('idle', { lastWorn: '2026-11-01', wornDays: 1, seenBefore: true }) }).state).toBe('sell');
  });

  it.each([
    ['few days were watched', { use: use('idle', { thin: true, windowWatched: 9 }) }, 'GearScape watched only 9 of the last 30 days'],
    ['the needs are unknown', { needs: null }, "which bosses need it isn't known yet"],
    ['the needs are those of a bank that changed', { isRenewing: true }, 'which bosses need it is being checked again'],
    ['the records of the player were not read', { isRecorded: false }, 'your purchases and marks could not be read'],
    ['a boss the player wants was not checked', { unchecked: ['Zulrah', 'Vorkath'] }, 'Zulrah and Vorkath could not be checked'],
    ['My Trades was not read', { inTrade: null }, 'My Trades could not be read'],
    ['the last sale is old', { sale: { ...SALE, ageMs: 7 * DAY_MS + 1 } }, 'the last one sold 7 days ago'],
    ['it is unknown what a sale brings', { sale: null }, "what a sale brings isn't known"],
    ['it is unknown what buying back costs', { sale: { ...SALE, buyBack: null, loss: null } }, "what buying it back costs isn't known"],
    ['it is unknown when the last one sold', { sale: { ...SALE, ageMs: null } }, "when the last one sold isn't known"],
    ['the bank was read long ago', { bankAgeMs: 9 * DAY_MS }, 'your bank was last read 9 days ago'],
    ['it is unknown when the bank was read', { bankAgeMs: null }, "when your bank was read isn't known"],
  ])('asks rather than advises where %s', (_label, over, but) => {
    const advice = advise(over);
    expect(advice).toMatchObject({ state: 'review', about: 1, line: `Not seen in use lately, but ${but}.` });
    expect(advice.missing).toContain(`${but[0].toUpperCase()}${but.slice(1)}.`);
  });

  it('asks where changing your mind would cost more than a tenth', () => {
    expect(advise({ sale: { ...SALE, loss: 0.123 } })).toMatchObject({ state: 'review', line: 'Not seen in use lately, but selling it and buying it back would cost you 12.3%.' });
    expect(advise({ sale: { ...SALE, loss: 0.1 } }).state).toBe('sell');
  });

  it('stands by a sale of seven days ago and a bank read seven days ago', () => {
    expect(advise({ sale: { ...SALE, ageMs: 7 * DAY_MS }, bankAgeMs: 7 * DAY_MS }).state).toBe('sell');
  });

  it('comes to "sell" only for idle gear with nothing that speaks for it and nothing in doubt', () => {
    expect(advise()).toEqual({
      state: 'sell',
      about: 1,
      line: "Not seen in use lately, and GearScape wouldn't pick it for any boss it checked.",
      reasons: [
        { good: false, text: 'Not seen in use on any of the 48 days GearScape watched since 1 Oct.' },
        { good: false, text: "From your bank, GearScape wouldn't pick it for any boss it checked, or for Slayer." },
        { good: null, text: 'Sold now, one brings about 9.8M after tax. Buying it back costs about 10.2M.' },
      ],
      missing: [NO_SETUP, SCOPE],
    });
  });
});

describe('the reasons', () => {
  it('count the days of the item itself', () => {
    expect(texts(advise({ use: use('often', { lastFight: '2026-12-20', fightDays: 9, wornDays: 14 }) }))[0]).toBe('Seen in a fight on 9 days since 1 Oct.');
    expect(texts(advise({ use: use('worn', { lastWorn: '2026-12-26', wornDays: 1 }) }))[0]).toBe('Seen worn on 1 day since 1 Oct.');
    expect(texts(advise({ use: use('recent', { lastWorn: '2026-12-12', wornDays: 2 }) }))[0]).toBe('Last seen worn on 12 Dec.');
    expect(advise({ use: use('worn', { first: null }) }).reasons[0]).toEqual({ good: true, text: 'Worn at the last sync.' });
  });

  it('tell worn from brought along', () => {
    expect(texts(advise({ use: use('recent', { lastWorn: '2026-12-02', lastFight: '2026-12-12', wornDays: 1, fightDays: 1 }) }))[0]).toBe('Last seen with you in a fight on 12 Dec.');
  });

  it('count no day before it came back: then the last one is said', () => {
    // Brought to 6 fights until 20 Dec, sold, and there again since the 24th.
    const back = use('often', { first: '2026-12-24', lastWorn: '2026-12-10', lastFight: '2026-12-20', seenBefore: true });
    expect(advise({ use: back }).reasons[0]).toEqual({ good: true, text: 'Last seen with you in a fight on 20 Dec.' });
  });

  it('say when idle gear was last seen in use', () => {
    const seen = use('idle', { lastWorn: '2025-11-20', lastFight: '2025-08-01', wornDays: 6, fightDays: 2, seenBefore: true });
    expect(advise({ use: seen }).reasons[0]).toEqual({ good: false, text: 'Last seen worn on 20 Nov 2025. GearScape watched 20 of the last 30 days.' });
  });

  it('say so too while it is too early to judge', () => {
    const early = use('unknown', { lacks: 'fights', windowFights: 1, lastWorn: '2026-11-01', wornDays: 3, seenBefore: true });
    expect(advise({ use: early }).reasons[0]).toEqual({ good: null, text: 'Last seen worn on 1 Nov.' });
  });

  it('name where it would be worn and brought, the bosses of the player first and three at most', () => {
    const needs = [need('Vorkath'), need('Cerberus'), need('Hydra'), need('Zulrah', { wanted: 'focus' }), need('Slayer'), need('Graardor', { how: 'brought' })];
    expect(advise({ needs }).reasons).toEqual(expect.arrayContaining([
      { good: true, text: 'From your bank, GearScape would wear it for Zulrah, Vorkath, Cerberus and 2 more.' },
      { good: true, text: 'From your bank, GearScape would bring it for Graardor.' },
    ]));
  });

  it('say when it was bought, while that is why it is kept', () => {
    expect([0, 1, 3].map((boughtDaysAgo) => texts(advise({ boughtDaysAgo }))[1])).toEqual(['Bought today.', 'Bought yesterday.', 'Bought 3 days ago.']);
    expect(texts(advise({ boughtDaysAgo: 40 })).join()).not.toMatch(/Bought/);
  });

  it('name a price that moved, which speaks neither for nor against', () => {
    expect(advise({ bought: changeOf(20_000_000, 18_000_000), month: changeOf(12_000_000, 10_000_000) }).reasons.slice(-2)).toEqual([
      { good: null, text: 'Worth 2M less than you paid (10%), before tax.' },
      { good: null, text: 'The price fell 16.7% in 30 days, by 2M.' },
    ]);
    expect(texts(advise({ bought: changeOf(8_000_000, 10_000_000), month: changeOf(400_000, 500_000), qty: 2, price: 500_000 })).slice(-2)).toEqual([
      'Worth 2M more than you paid (25%), before tax.',
      'The price rose 25% in 30 days, by 100K each.',
    ]);
    expect(texts(advise({ bought: changeOf(1000, 1001), month: changeOf(1000, 999) })).slice(-2)).toEqual([
      'Worth about what you paid, before tax.',
      'The price is about the same as 30 days ago.',
    ]);
  });

  it('name the spare copies', () => {
    expect(advise({ price: 22_500_000, qty: 2, use: use('worn', { lastWorn: '2026-12-26', wornDays: 3 }) }).reasons.slice(0, 2)).toEqual([
      { good: false, text: 'You have 2, and only one can be worn at a time.' },
      { good: true, text: 'Seen worn on 3 days since 1 Oct.' },
    ]);
  });

  it('speak of what one sold now would bring, and say so where buying it back costs much', () => {
    expect(advise({ sale: { ...SALE, loss: 0.123 } }).reasons).toContainEqual({ good: true, text: 'Selling it and buying it back would cost you 12.3%.' });
    expect(texts(advise({ sale: { ...SALE, buyBack: null, loss: null } }))).toContain('Sold now, one brings about 9.8M after tax.');
  });
});

describe('what is missing', () => {
  it('always names setups that were not read, and what is not looked at', () => {
    for (const over of [{}, { inTrade: true }, { mark: { keep: true, cost: null } }, { qty: 2 }, { use: use('worn') }, { use: use('unknown') }, { blind: 'plain' }]) {
      expect(advise({ ...over, saved: null }).missing.slice(-2)).toEqual([NOT_READ, SCOPE]);
      expect(advise({ ...over, saved: [] }).missing.slice(-2)).toEqual([NO_SETUP, SCOPE]);
      expect(advise({ ...over, saved: ['Cox'] }).missing.join()).not.toMatch(/RuneLite/);
      expect(advise({ ...over, saved: ['Cox'] }).missing.at(-1)).toBe(SCOPE);
    }
  });

  // A player without that plugin has no setups either: none with the item says nothing.
  it('holds it against no gear that no setup has it, and lets that change nothing', () => {
    for (const saved of [null, []]) {
      const { state, reasons } = advise({ saved });
      expect(state).toBe('sell');
      expect(reasons.map(({ text }) => text).join()).not.toMatch(/setup/);
    }
  });

  it('names what could not be checked also where use is unknown', () => {
    const { state, missing } = advise({ use: use('unknown', { lacks: 'fights', windowFights: 3 }), needs: null, inTrade: null });
    expect(state).toBe('unknown');
    expect(missing).toEqual(['You were seen fighting on 3 of the last 30 days. It takes at least 5.', "Which bosses need it isn't known yet.", 'My Trades could not be read.', NO_SETUP, SCOPE]);
  });

  it('goes on with the places from before while they are checked again, but holds nothing against gear that had none', () => {
    const again = (needs) => advise({ needs, isRenewing: true });
    expect(texts(again([])).join()).not.toMatch(/wouldn't pick/);
    expect(again([need('Vorkath')])).toMatchObject({
      state: 'review', line: "Not seen in use lately, but you'd wear it for Vorkath.", reasons: expect.arrayContaining([{ good: true, text: 'From your bank, GearScape would wear it for Vorkath.' }]),
      missing: ['Which bosses need it is being checked again.', NO_SETUP, SCOPE],
    });
  });

  it('does not take unknown needs, trades or setups for none', () => {
    const { reasons, missing } = advise({ needs: null, inTrade: null, saved: null });
    expect(reasons.map(({ text }) => text).join()).not.toMatch(/wouldn't pick/);
    expect(missing).toEqual(["Which bosses need it isn't known yet.", 'My Trades could not be read.', NOT_READ, SCOPE]);
  });
});

describe('the first day', () => {
  it('asks and advises nothing by use, however much gear there is', () => {
    const fresh = use('unknown', { lacks: 'new', first: TODAY, watchedDays: 1, foughtDays: 1, windowWatched: 1, windowFights: 1, thin: true, bankReads: 1 });
    const answers = Array.from({ length: 40 }, (_each, index) => advise({
      price: 2_000_000 * (index + 1), use: fresh, month: changeOf(100, 100 - index), needs: index % 2 ? [] : null, saved: null,
    }));
    expect(new Set(answers.map(({ state, line }) => `${state}: ${line}`))).toEqual(new Set(['unknown: Too early to say.']));
  });
});

// From the days as they are noted to the words: play is what a reading of the nth of 60 days showed.
describe('what is said of the days that were noted', () => {
  const [WHIP, BOW] = [4151, 20997];
  const first = addDays(TODAY, -59);
  const said = (play, id = BOW, settings = SETTINGS) => {
    let noted = emptyUse();
    for (let n = 0; n < 60; n += 1) {
      const day = addDays(first, n);
      noted = observe(noted, { day, worn: [WHIP], carried: [], fighting: false, held: [WHIP, BOW], bankDay: day, bankIsLive: true, ...play(n) }, { isGear: () => true });
    }
    return adviseOn(idle({ use: useOf(noted, [id], { today: TODAY, idleDays: settings.idleDays, watching: true, wornOn: null }) }), settings);
  };

  it('a month of fights: not seen in use', () => {
    expect(said((n) => ({ fighting: n % 3 === 0 }))).toMatchObject({ state: 'sell' });
  });

  it('a month of skilling: what is missing is fights, and not days of play', () => {
    const { state, missing } = said((n) => ({ fighting: n < 30 && n % 3 === 0 }));
    expect([state, missing[0]]).toEqual(['unknown', 'You were seen fighting on none of the last 30 days. It takes at least 5.']);
  });

  it('all fights in one stretch', () => {
    const { state, missing } = said((n) => ({ fighting: n >= 40 && n <= 50 }));
    expect([state, missing[0]]).toEqual(['unknown', 'You were seen fighting on 11 of the last 30 days, but all close together. It takes at least 15 days between the first and the last.']);
  });

  it('the inventory left out by the plugin: no count of fights that nobody could see', () => {
    const { state, missing } = said((n) => ({ carried: null, fighting: n % 2 === 0 }));
    expect([state, missing[0]]).toEqual(['unknown', "GearScape hasn't had a full look at what you wear and carry for over a week."]);
  });

  it('a drop picked up in a fight: neither used nor brought along', () => {
    const { state, reasons, missing } = said((n) => ({ carried: n === 40 ? [BOW] : [], fighting: n % 2 === 0, held: n < 40 ? [WHIP] : [WHIP, BOW] }));
    expect([state, missing[0]]).toEqual(['unknown', "GearScape has seen it since 7 Dec. It can't say more before 6 Jan 2027."]);
    expect(reasons.map(({ text }) => text).join()).not.toMatch(/seen/);
  });

  it('a special weapon brought to every fight: kept, and not called worn', () => {
    const { state, line, reasons } = said((n) => ({ carried: n % 2 === 0 ? [BOW] : [], fighting: n % 2 === 0 }));
    expect([state, line, reasons[0].text]).toEqual(['keep', 'You often bring it to a fight.', 'Seen in a fight on 29 days since 28 Oct.']);
  });

  it('one that was gone for a month and came back yesterday: too early', () => {
    const { state, missing } = said((n) => ({ fighting: n % 3 === 0, held: n < 25 || n >= 58 ? [WHIP, BOW] : [WHIP] }));
    expect([state, missing[0]]).toEqual(['unknown', "GearScape has seen it since 25 Dec. It can't say more before 24 Jan 2027."]);
  });
});

// Every combination of what an item can be, but for how its price moved.
function* everyItem() {
  const uses = [
    use('worn', { lastWorn: TODAY, wornDays: 3 }), use('often', { lastFight: '2026-12-20', fightDays: 9 }), use('recent', { lastWorn: '2026-12-12', wornDays: 1 }), use('unknown', { lacks: 'new', first: '2026-12-20' }),
    use('idle'), use('idle', { thin: true, windowWatched: 9 }), use('idle', { lastFight: '2026-10-20', fightDays: 2, seenBefore: true }),
  ];
  const lists = [null, [], [need('Vorkath')], [need('Vorkath', { wanted: 'planned' })], [need('Vorkath'), need('Zulrah'), need('Slayer')]];
  for (const inTrade of [true, false, null]) for (const mark of [null, { keep: true, cost: null }]) for (const qty of [1, 3]) for (const spent of [true, false])
    for (const blind of [null, 'skilling']) for (const boughtDaysAgo of [null, 3]) for (const each of uses) for (const needs of lists)
      for (const unchecked of [[], ['Zulrah']]) for (const saved of [null, [], ['Cox']]) for (const sale of [null, SALE, { ...SALE, loss: 0.2 }])
        for (const bankAgeMs of [DAY_MS, 9 * DAY_MS]) yield idle({ inTrade, mark, qty, spent, blind, boughtDaysAgo, use: each, needs, unchecked, saved, sale, bankAgeMs });
}

describe('a fall in price', () => {
  it('changes no assessment, however far it fell and whatever else is known', () => {
    const [small, large] = [changeOf(100, 98), changeOf(1_000_000_000, 1)];
    const falls = [{ month: small }, { month: large }, { bought: large }, { bought: small, month: large }, { bought: large, month: large }];
    const seen = new Set();
    const moved = [];
    for (const item of everyItem()) {
      const { state, about, line, missing } = adviseOn(item, SETTINGS);
      seen.add(state);
      for (const fall of falls) {
        const fallen = adviseOn({ ...item, ...fall }, SETTINGS);
        const same = fallen.state === state && fallen.about === about && fallen.line === line && fallen.missing.join() === missing.join();
        const neutral = fallen.reasons.filter(({ text }) => /less than you paid|fell/.test(text)).every(({ good }) => good === null);
        if (!same || !neutral) moved.push({ item, fall });
      }
    }
    expect(moved.slice(0, 3)).toEqual([]);
    expect([...seen].sort()).toEqual(['keep', 'review', 'sell', 'trade', 'unknown']);
  });

  // The price itself falls, and with it what a sale brings, until the gear is worth less than the limit.
  it('leads to "sell" from no other state, for one copy and for several', () => {
    const scaled = (sale, part) => sale && { ...sale, sell: sale.sell * part, tax: sale.tax * part, net: sale.net * part, buyBack: sale.buyBack * part };
    const moved = [];
    const left = { judged: 0, tooCheap: 0 };
    for (const item of everyItem()) {
      const { state, about } = adviseOn(item, SETTINGS);
      for (const part of [0.99, 0.5, 0.1, 0.099, 0.04, 0.03]) {
        const price = item.price * part;
        const fallen = adviseOn({ ...item, price, sale: scaled(item.sale, part), month: changeOf(item.price, price) }, SETTINGS);
        left[fallen === null ? 'tooCheap' : 'judged'] += 1;
        if (fallen !== null && (fallen.state !== state || fallen.about !== about)) moved.push({ item, part });
      }
    }
    expect(moved.slice(0, 3)).toEqual([]);
    expect(Math.min(...Object.values(left))).toBeGreaterThan(10_000);
  });

  it('never makes more than one copy something to sell', () => {
    for (const item of everyItem()) for (const price of [10_000_000, 500_000, 333_334]) {
      const advice = adviseOn({ ...item, price }, SETTINGS);
      if (advice?.state === 'sell') expect(advice.about).toBe(1);
    }
  });
});

describe('the words', () => {
  it('claim no more than was seen, whatever the item', () => {
    const wrong = new Set();
    for (const item of everyItem()) {
      const { line, reasons, missing } = adviseOn({ ...item, month: changeOf(100, 50) }, SETTINGS);
      for (const text of [line, ...reasons.map((reason) => reason.text), ...missing]) {
        if (/not used|never used|unused|guarantee|should sell|do not own|don't own|undefined|null|NaN/i.test(text) || !/^[A-Z].*\.$/.test(text)) wrong.add(text);
      }
    }
    expect([...wrong]).toEqual([]);
  });
});
