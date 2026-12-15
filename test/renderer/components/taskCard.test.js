// The task card: the account's current Slayer task as the Slayer view and the Dashboard show it
// (amendment 11.7, 11.8; plan task 13 rule 1).
import { describe, expect, it } from 'vitest';
import { useBossIcons } from '../../../src/renderer/components/bossIcon.js';
import { OWN_TABLE_LABEL, TIER_LABELS, taskCard, taskStrip } from '../../../src/renderer/components/taskCard.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { formatNumber } from '../../../src/shared/format.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { DAY, HOSTILE, HOSTILE_ESCAPED, HOUR, NOW, count, slayerSample, slayerViewFor } from '../views/samples.js';

const DASH = formatNumber(null);
const NOT_SYNCED = 'The task appears here after RuneLite has saved its settings, which can take up to five minutes, or within seconds with the Account Data Exporter plugin.';
const LAG = escapeHtml(reasonSentence(reason('SLAYER_LAG'), { now: NOW }));
const OPEN_SETUP = '<button type="button" class="btn btn-primary" data-action="open-slayer">Open setup</button>';

const draw = (view, options) => toString(taskCard(view, NOW, options));
const viewOf = (kind) => slayerSample(kind).slayer;
// The facts of a card's line: [label, value], in the order they stand in.
const facts = (markup) => [...markup.matchAll(/<span class="task-fact"><span class="task-fact-label">([^<]*)<\/span>([^<]*)<\/span>/g)].map((match) => [match[1], match[2]]);
const nameOf = (markup) => markup.match(/<div class="task-name">([^<]*)<\/div>/)?.[1] ?? null;
const leftOf = (markup) => markup.match(/<div class="task-left">([^<]*)<\/div>/)?.[1] ?? null;
// The words of the tier, with the apostrophe the html tag escapes put back.
const tierOf = (markup) => markup.match(/<div class="task-tier">([^<]*)<\/div>/)?.[1].replaceAll('&#39;', "'") ?? null;
const unlocksOf = (markup) => markup.match(/<div class="task-unlocks"><span class="task-fact-label">Unlocks<\/span><span class="task-unlock-list">([^<]*)<\/span><\/div>/)?.[1] ?? null;
// The Slayer data of the samples is three hours old; a day and more later it is older than a day.
const LATER = NOW + 2 * DAY;

// A Blue dragons task with every part of the card set.
function blueDragons(change = () => {}) {
  const view = slayerViewFor('Blue Dragons', { name: 'Blue dragons', location: 'Taverley Dungeon' });
  view.unlocks = ['aviansies', 'redDragons'];
  change(view);
  return view;
}

describe('taskCard', () => {
  it('taskCard: the four states read as the plan writes them', () => {
    // No Slayer section: the heading and the hint, and no chip, as nothing was synced.
    const notSynced = draw(viewOf('notSynced'));
    expect(notSynced).toContain('<div class="empty-title">Slayer data not synced</div>');
    expect(notSynced).toContain(`<div class="empty-desc">${NOT_SYNCED}</div>`);
    expect(notSynced).not.toContain('class="chip');
    expect(notSynced).not.toContain('task-name');

    // No task: points and streak.
    const noTask = draw(viewOf('noTask'));
    expect(nameOf(noTask)).toBe('No current task');
    expect(facts(noTask)).toEqual([['Points', '1,250'], ['Streak', '64']]);
    expect(leftOf(noTask)).toBeNull();
    expect(tierOf(noTask)).toBeNull();

    // "Boss" without its boss: what is known of the task, and no tier.
    const unnamed = draw(viewOf('bossUnnamed'));
    expect(nameOf(unnamed)).toBe('Boss task; the boss is not known yet');
    expect(leftOf(unnamed)).toBe('25 of 25 left');
    expect(facts(unnamed)).toEqual([['Master', 'Duradel'], ['Points', '1,250'], ['Streak', '64']]);
    expect(tierOf(unnamed)).toBeNull();

    // A task: its name.
    expect(nameOf(draw(blueDragons()))).toBe('Blue dragons');

    // Each synced state says where the section came from and how old it is where it is older than
    // a day; the Sources panel of the top bar says it always.
    for (const view of [viewOf('noTask'), viewOf('bossUnnamed'), blueDragons()]) {
      expect(draw(view)).not.toContain('class="chip');
      expect(draw(view)).toContain('<div class="card-title">Slayer task</div>');
      expect(toString(taskCard(view, LATER))).toContain('<span class="chip chip-old"><span class="chip-source">Account Data Exporter</span><span class="chip-age">2 d ago</span></span>');
    }
  });

  it('taskCard: a task shows what is left of the initial amount, master, location, tier, points and streak', () => {
    const markup = draw(blueDragons());

    expect(leftOf(markup)).toBe('87 of 140 left');
    expect(tierOf(markup)).toBe('General setup; boss or monster setups can be chosen');
    expect(facts(markup)).toEqual([['Master', 'Konar quo Maten'], ['Location', 'Taverley Dungeon'], ['Points', '1,250'], ['Streak', '64']]);
    // The unlocks as a plain list of their keys in words.
    expect(unlocksOf(markup)).toBe('Aviansies, Red dragons');
    // Top to bottom: name, what is left, tier, the line of facts, the unlocks.
    const order = ['task-name', 'task-left', 'task-tier', 'task-facts task-stat-grid', 'task-unlocks'].map((name) => markup.indexOf(`class="${name}"`));
    expect(order.every((at) => at !== -1)).toBe(true);
    expect(order).toEqual(order.toSorted((a, b) => a - b));

    // A master and a location that are not known have no fact; they are not said to be none.
    const without = draw(blueDragons((view) => Object.assign(view.task, { master: null, location: null })));
    expect(facts(without)).toEqual([['Points', '1,250'], ['Streak', '64']]);

    // Every tier in its words.
    for (const [tier, words] of Object.entries(TIER_LABELS)) {
      expect(tierOf(draw(blueDragons((view) => { view.task.tier = tier; })))).toBe(words);
    }
    expect(TIER_LABELS).toEqual({
      T1: 'Task setup from the wiki',
      T2: 'General setup; boss or monster setups can be chosen',
      T3: 'General setup',
      T4: 'No data for this task',
      boss: 'Boss task',
    });
    expect(Object.isFrozen(TIER_LABELS)).toBe(true);
  });

  it("taskCard: a task that opens on the wiki's own table for it says so in place of the general setup", () => {
    // As slayer() sends an Aviansies task (the ruling on Q3 of the stage 3a plan): T2, opening on
    // the Aviansie table, which is one of its choices.
    const aviansies = blueDragons((view) => Object.assign(view.task, { opens: 'monster:aviansie', shown: 'monster:aviansie' }));
    expect(tierOf(draw(aviansies))).toBe(OWN_TABLE_LABEL);
    expect(OWN_TABLE_LABEL).toBe("Opens on the wiki's setup for this task; other setups can be chosen");
    // The general setup chosen by the user changes the tier of the task no more than a boss does:
    // the words say what the task opens on, and stay true above the general setup.
    const general = blueDragons((view) => Object.assign(view.task, { opens: 'monster:aviansie', shown: view.task.activityId }));
    expect(tierOf(draw(general))).toBe(OWN_TABLE_LABEL);
    // A task that opens on its own activity keeps the words of its tier.
    expect(tierOf(draw(blueDragons((view) => Object.assign(view.task, { shown: 'boss:vorkath' }))))).toBe(TIER_LABELS.T2);
  });

  it("taskCard: a boss task shows RuneLite's icon of its boss in front of the name", () => {
    useBossIcons({ 'zulrah.png': 'icons/zulrah.png' });
    try {
      const boss = draw(viewOf('bossTask'));
      expect(boss).toContain('<div class="task-head"><span class="task-boss-icon" aria-hidden="true"><img class="boss-icon" src="icons/zulrah.png" alt="" width="24" height="22"');
      expect(nameOf(boss)).toBe('Zulrah');
      // A task several bosses share shows the icon of the one whose setup it opens: Dagannoth
      // Prime's, in front of "Dagannoth Kings" (look and motion §8, boss icons).
      useBossIcons({ 'zulrah.png': 'icons/zulrah.png', 'dagannoth_prime.png': 'icons/dagannoth_prime.png' });
      const kingsTask = structuredClone(viewOf('bossTask'));
      Object.assign(kingsTask.task, { name: 'Dagannoth Kings', activityId: 'boss:dagannoth-prime', opens: 'boss:dagannoth-prime', shown: 'boss:dagannoth-prime' });
      const kings = draw(kingsTask);
      expect(kings).toContain('src="icons/dagannoth_prime.png"');
      expect(nameOf(kings)).toBe('Dagannoth Kings');
      // A task of a category, and a boss RuneLite has no icon of, have none.
      expect(draw(blueDragons())).not.toContain('task-boss-icon');
      useBossIcons({});
      expect(draw(viewOf('bossTask'))).not.toContain('task-boss-icon');
    } finally {
      useBossIcons({});
    }
  });

  it('taskCard: an amount that is not known is a dash, never 0', () => {
    const left = (amount, initialAmount) => leftOf(draw(blueDragons((view) => Object.assign(view.task, { amount, initialAmount }))));

    expect(left(null, 140)).toBe(`${DASH} of 140 left`);
    // Without the initial amount the line is what is left alone.
    expect(left(87, null)).toBe('87 left');
    expect(left(null, null)).toBe(`${DASH} left`);
    // A 0 that is known is 0.
    expect(left(0, 140)).toBe('0 of 140 left');
    // Points and a streak that are not known are dashes too.
    const markup = draw(blueDragons((view) => Object.assign(view, { points: null, streak: null })));
    expect(facts(markup).slice(-2)).toEqual([['Points', DASH], ['Streak', DASH]]);
    expect(markup).not.toMatch(/>0</);

    // Unlocks that are not known (RuneLite's settings hold none) are said to be not known, never
    // 0 or "none"; an account known to have none has no line for them.
    expect(unlocksOf(draw(viewOf('runelite')))).toBe('not known');
    expect(draw(blueDragons((view) => { view.unlocks = []; }))).not.toContain('task-unlocks');
  });

  it('taskCard: a task without a tier has no line for it and no "Open setup"', () => {
    const noTier = viewOf('noTier');
    const markup = draw(noTier, { setupButton: true });

    expect(nameOf(markup)).toBe('Blue dragons');
    expect(leftOf(markup)).toBe('87 of 140 left');
    expect(tierOf(markup)).toBeNull();
    expect(markup).not.toContain('open-slayer');
    // Nor does a boss task without its boss.
    expect(draw(viewOf('bossUnnamed'), { setupButton: true })).not.toContain('open-slayer');
  });

  it('taskCard: the button "Open setup" is drawn on request, for a task that has an activity', () => {
    for (const kind of ['blueDragons', 'unknown', 'bossTask']) {
      expect(count(draw(viewOf(kind), { setupButton: true }), OPEN_SETUP), kind).toBe(1);
      expect(draw(viewOf(kind)), kind).not.toContain('open-slayer');
      expect(draw(viewOf(kind), { setupButton: 'yes' }), kind).not.toContain('open-slayer');
    }
    for (const kind of ['notSynced', 'noTask']) expect(draw(viewOf(kind), { setupButton: true }), kind).not.toContain('open-slayer');
  });

  it('taskCard: a task from the RuneLite config carries the sentence about the delay; one from the exporter does not', () => {
    const runelite = draw(viewOf('runelite'));

    expect(count(runelite, LAG)).toBe(1);
    expect(toString(taskCard(viewOf('runelite'), LATER))).toContain('<span class="chip-source">RuneLite</span>');
    // RuneLite's settings name no master and no location.
    expect(facts(runelite)).toEqual([['Points', '1,250'], ['Streak', '64']]);
    expect(draw(viewOf('blueDragons'))).not.toContain(LAG);
    // A boss task without its boss carries it too where it can lag.
    const unnamed = viewOf('bossUnnamed');
    unnamed.task.canLag = true;
    expect(draw(unnamed)).toContain(LAG);
    // Only true counts.
    expect(draw(blueDragons((view) => { view.task.canLag = 'true'; }))).not.toContain(LAG);
  });

  it('taskCard: a hostile task name, master and location are escaped', () => {
    const markup = draw(slayerSample('hostile').slayer, { setupButton: true });

    expect(nameOf(markup)).toBe(HOSTILE_ESCAPED);
    expect(facts(markup).slice(0, 2)).toEqual([['Master', HOSTILE_ESCAPED], ['Location', HOSTILE_ESCAPED]]);
    expect(unlocksOf(markup)).toBe(HOSTILE_ESCAPED);
    expect(markup).not.toContain(HOSTILE);
    expect(markup).not.toMatch(/<img/);
  });

  it('is empty for a view that is none, and for a state it does not know', () => {
    for (const view of [null, undefined, 'task', 7]) expect(draw(view)).toBe('');
    expect(draw({ ...viewOf('noTask'), state: 'other' })).toBe('');
    // A task state without its task says nothing it cannot back.
    expect(draw({ ...viewOf('blueDragons'), task: null })).toBe('');
  });

  it('measures the age of the section against the time it is given', () => {
    const view = viewOf('noTask');
    expect(toString(taskCard(view, NOW + 2 * HOUR))).not.toContain('chip-age');
    expect(toString(taskCard(view, NOW + DAY + 2 * HOUR))).toContain('<span class="chip-age">1 d ago</span>');
  });
});

describe('taskCard: the way to the wiki', () => {
  it('is a small Wiki button at the head of the card, as on the page of a boss, only where it is asked for', () => {
    const view = slayerSample('blueDragons').slayer;
    const link = { label: 'Blue dragons', url: 'https://oldschool.runescape.wiki/w/Slayer_task/Blue_dragons' };
    const wiki = `<button type="button" class="btn btn-sm" data-action="open-external" data-url="${link.url}" title="Blue dragons on the wiki">Wiki</button>`;

    const both = toString(taskCard(view, NOW, { setupButton: true, wiki: link }));
    expect(both).toContain(`<div class="card-header"><div class="card-title">Slayer task</div><div class="task-card-end">${wiki}</div></div>`);
    expect(both).toContain('<div class="task-actions"><button type="button" class="btn btn-primary" data-action="open-slayer">Open setup</button></div>');
    expect(toString(taskCard(view, NOW))).not.toContain('open-external');
    // A task without a tier has no link either: it has no page the app could name.
    expect(toString(taskCard(slayerSample('noTier').slayer, NOW, { wiki: link }))).not.toContain('open-external');
  });
});

describe('taskStrip', () => {
  const strip = (view) => toString(taskStrip(view, NOW));

  it('taskStrip: draws the hint quietly, and nothing without one', () => {
    const hint = reason('ROUTE_HINT', { methods: ['Fairy ring AKQ', 'Test boat'], place: 'Taverley Dungeon' });
    const markup = strip(blueDragons((view) => {
      view.travelHint = hint;
    }));

    // After the facts and before the end of the line, as a quiet line with its source's mark.
    expect(markup).toContain(`<span class="task-fact"><span class="task-fact-label">Master</span>Konar quo Maten</span><div class="task-strip-hint"><div class="reason reason-quiet reason-info"><span class="reason-text">${escapeHtml(reasonSentence(hint, { now: NOW }))}</span><span class="reason-src reason-src-account" role="img" aria-label="Your account" title="Your account"></span></div></div><span class="task-strip-end">`);
    expect(markup).toContain('Suggested way to Taverley Dungeon: Fairy ring AKQ, then Test boat.');
    // Without one, and with what is no reason, nothing.
    for (const travelHint of [null, undefined, 'Fairy ring AKQ', { code: 'NO_SUCH_CODE' }]) {
      expect(strip(blueDragons((view) => {
        view.travelHint = travelHint;
      })), String(travelHint)).not.toContain('task-strip-hint');
    }
    // The card of the Slayer view does not draw it: Getting there stands below it there.
    expect(draw(blueDragons((view) => {
      view.travelHint = hint;
    }))).not.toContain('Suggested way');
    // Escaped as every sentence is.
    expect(strip(blueDragons((view) => {
      view.travelHint = reason('ROUTE_HINT', { methods: [HOSTILE], place: HOSTILE });
    }))).toContain(`Suggested way to ${HOSTILE_ESCAPED}: ${HOSTILE_ESCAPED}.`);
  });

  it('is the task in one line: name, what is left, location and master, and "Open setup"', () => {
    const markup = strip(blueDragons());

    expect(markup).toMatch(/^<section class="card task-strip" aria-label="Slayer task"><span class="task-strip-label">Slayer task<\/span>/);
    expect(markup).toContain('<span class="task-name">Blue dragons</span><span class="task-left">87 of 140 left</span>');
    expect(facts(markup)).toEqual([['Location', 'Taverley Dungeon'], ['Master', 'Konar quo Maten']]);
    expect(count(markup, OPEN_SETUP.replace('btn btn-primary', 'btn btn-primary btn-sm'))).toBe(1);
    // Points, the streak and the unlocks stay on the Slayer view.
    expect(markup).not.toMatch(/Points|Streak|Unlocks/);
    expect(markup).not.toContain('class="chip');
    expect(toString(taskStrip(blueDragons(), LATER))).toContain('chip-old');
  });

  it('says the other states in a word, and offers a setup only for a task that has one', () => {
    expect(strip(viewOf('noTask'))).toContain('<span class="task-name">No current task</span>');
    expect(strip(viewOf('notSynced'))).toContain(`<span class="task-strip-note">${NOT_SYNCED}</span>`);
    expect(strip(viewOf('bossUnnamed'))).toContain('<span class="task-name">Boss task; the boss is not known yet</span>');
    for (const kind of ['noTask', 'notSynced', 'bossUnnamed', 'noTier']) expect(strip(viewOf(kind)), kind).not.toContain('open-slayer');
    for (const view of [null, 'task', { ...viewOf('noTask'), state: 'other' }]) expect(strip(view)).toBe('');
    expect(strip(slayerSample('hostile').slayer)).not.toContain(HOSTILE);
  });

  describe('taskStrip gating', () => {
    const OPEN = 'data-action="open-slayer"';
    const HINT = 'task-strip-hint';
    const taskOf = (activityId, tier = 'boss') => {
      const view = slayerViewFor('Blue Dragons', { name: 'Task' });
      Object.assign(view.task, { activityId, tier, opens: activityId, shown: activityId });
      view.travelHint = reason('ROUTE_HINT', { methods: ['Fairy ring AKQ'], place: 'Somewhere' });
      return view;
    };
    const strip = (view, unlocked) => toString(taskStrip(view, NOW, unlocked));

    it('drops the button and the route hint for a locked paid boss task', () => {
      const markup = strip(taskOf('boss:vorkath'), false);
      expect(markup).not.toContain(OPEN);
      expect(markup).not.toContain(HINT);
      expect(markup).toContain('class="task-name"');
    });

    it('keeps both when unlocked, for a taste boss, and for a non-boss task', () => {
      for (const [view, unlocked] of [[taskOf('boss:vorkath'), true], [taskOf('boss:zulrah'), false], [taskOf('slayer:gargoyles', 'T3'), false]]) {
        const markup = strip(view, unlocked);
        expect(markup).toContain(OPEN);
        expect(markup).toContain(HINT);
      }
      expect(strip(taskOf('boss:vorkath'))).toContain(OPEN);
    });
  });
});
