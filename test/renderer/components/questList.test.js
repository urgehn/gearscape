// The Quests tab of Quests & Diaries (the stage 3b part 1 plan, 5.10, D9, D10, D28): the totals with
// "at least" or "not known", the notes, and every quest in the order and with the filter chosen, its
// state, what of its requirement is missing or not known, and the state select only beside a quest
// whose state the sync does not give.
import { describe, expect, it } from 'vitest';
import { QUEST_FILTERS, QUEST_ORDERS, QUEST_STATE_LABELS, questList, shownQuests } from '../../../src/renderer/components/questList.js';
import { QUEST_STATE_INPUT } from '../../../src/renderer/components/goalRow.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { byName } from '../../../src/shared/progress/rank.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { HAND_QUESTS, HOSTILE, HOSTILE_ESCAPED, NOW, count, questsTabView } from '../views/samples.js';

const draw = (view, state = {}) => toString(questList(view, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
// The quests a markup's titles open, in order.
const opened = (markup) => [...markup.matchAll(/<button type="button" class="goal-name" id="quest-name-\d+" data-action="quests-open" data-goal="([^"]*)">/g)].map((match) => match[1]);
// The quests whose state select is drawn, by name.
const selects = (markup) => [...markup.matchAll(new RegExp(`data-input="${QUEST_STATE_INPUT}" data-quest="([^"]*)"`, 'g'))].map((match) => match[1]);

describe('questList', () => {
  it("questList: the guide's order and A–Z; the select stands only where settable is true, and saves the state it names (the handler given the strings 'FINISHED' and '', the second for Not set); a lower bound says at least", () => {
    const view = questsTabView();
    expect(QUEST_ORDERS.map(([id]) => id)).toEqual(['guide', 'name', 'state']);
    expect(QUEST_FILTERS.map(([id]) => id)).toEqual(['open', 'all']);

    // All quests, in the guide's order: the order of the view (questsView puts them so).
    const guide = draw(view, { order: 'guide', filter: 'all' });
    expect(opened(guide)).toEqual(view.rows.map((row) => row.goalId));
    // A–Z: by the name the boss list and the views sort by.
    const az = draw(view, { order: 'name', filter: 'all' });
    expect(opened(az)).toEqual(view.rows.toSorted((a, b) => byName(a.name, b.name)).map((row) => row.goalId));
    expect(opened(az)).not.toEqual(opened(guide));
    // By state: in progress, not started, not known, finished; in the guide's order inside each.
    const byState = shownQuests(view, { order: 'state', filter: 'all' });
    const rank = (row) => ['IN_PROGRESS', 'NOT_STARTED', null, 'FINISHED'].indexOf(row.state);
    expect(byState.map(rank)).toEqual(byState.map(rank).toSorted((a, b) => a - b));
    expect(byState.at(-1).state).toBe('FINISHED');
    expect(byState[0].state).not.toBe('FINISHED');
    // Inside a state, the guide's order.
    const finished = byState.filter((row) => row.state === 'FINISHED');
    expect(finished).toEqual(view.rows.filter((row) => row.state === 'FINISHED'));
    // The filter at first: the quests not finished, in the guide's order. The fixtures' mid bank has
    // finished 129 of the 140 rows (questsView.test.js).
    const open = draw(view);
    expect(opened(open)).toEqual(view.rows.filter((row) => row.state !== 'FINISHED').map((row) => row.goalId));
    expect(opened(open)).toHaveLength(140 - view.rows.filter((row) => row.state === 'FINISHED').length);
    // The switches, as positions of a track with ids, the one in effect pressed.
    expect(open).toContain('<button type="button" class="setup-seg" id="quests-order-guide" data-action="quests-order" data-order="guide" aria-pressed="true">Optimal quest guide order</button>');
    expect(open).toContain('<button type="button" class="setup-seg" id="quests-order-name" data-action="quests-order" data-order="name" aria-pressed="false">A–Z</button>');
    expect(open).toContain('<button type="button" class="setup-seg" id="quests-filter-open" data-action="quests-filter" data-filter="open" aria-pressed="true">Not finished</button>');
    expect(az).toContain('id="quests-filter-all" data-action="quests-filter" data-filter="all" aria-pressed="true">All quests</button>');
    // An order or a filter of another form is the first.
    expect(draw(view, { order: 'constructor', filter: 'x' })).toBe(open);

    // The exporter's states: no select beside a quest the sync names; a state as a word.
    expect(selects(guide)).toEqual(view.rows.filter((row) => row.settable).map((row) => escapeHtml(row.name)));
    expect(view.rows.filter((row) => row.settable).every((row) => row.stateFrom === null || row.stateFrom === 'manual')).toBe(true);
    const ds2 = view.rows.find((row) => row.name === 'Dragon Slayer II');
    expect(ds2.settable).toBe(false);
    expect(selects(guide)).not.toContain('Dragon Slayer II');
    expect(Object.values(QUEST_STATE_LABELS)).toEqual(['Not started', 'In progress', 'Finished']);

    // Without the exporter every quest but Recipe for Disaster has its select, set to "Not set".
    const none = questsTabView({ form: 'noExporter' });
    const noneMarkup = draw(none, { filter: 'all' });
    expect(selects(noneMarkup)).toHaveLength(139);
    expect(selects(noneMarkup)).not.toContain('Recipe for Disaster');
    expect(noneMarkup).toContain(`<select class="input-full input-inline goal-state" id="quest-state-0" data-input="${QUEST_STATE_INPUT}" data-quest="${escapeHtml(none.rows[0].name)}" aria-label="State of ${escapeHtml(none.rows[0].name)}"><option value="" selected>Not set</option>`);
    // A quest with parts says so, and its state is not known: no select, no number.
    const rfd = noneMarkup.slice(noneMarkup.indexOf('data-goal="quest:recipe-for-disaster"'));
    expect(rfd.slice(0, rfd.indexOf('</div></div>') + 20)).toContain(sentence(reason('QUEST_PARTS', { n: 10 })));
    // Every state the select offers saves what it names: the strings of its options.
    expect([...noneMarkup.slice(0, noneMarkup.indexOf('</select>')).matchAll(/<option value="([^"]*)"/g)].map((match) => match[1])).toEqual(['', 'NOT_STARTED', 'IN_PROGRESS', 'FINISHED']);

    // Twelve set by hand: their select shows the state set, the note says it was set by hand, and the
    // totals say "at least": 12 of 122 quests (the miniquests left out) and 32 points (questsView.test.js works both out).
    const hand = questsTabView({ form: 'hand' });
    const handMarkup = draw(hand, { filter: 'all' });
    expect(selects(handMarkup)).toContain(escapeHtml("Cook's Assistant"));
    const cook = handMarkup.slice(handMarkup.indexOf(`data-quest="${escapeHtml("Cook's Assistant")}"`));
    expect(cook.slice(0, cook.indexOf('</select>'))).toContain('<option value="FINISHED" selected>Finished</option>');
    expect(cook.slice(0, cook.indexOf('</select>'))).not.toContain('<option value="" selected>');
    expect(count(handMarkup, sentence(reason('QUEST_STATE_MANUAL')))).toBe(HAND_QUESTS.length);
    expect(hand.totals.lines).toEqual([reason('QUEST_FINISHED', { n: 12, total: 122, exact: false }), reason('QUEST_POINTS_HELD', { points: 32, exact: false })]);
    for (const line of hand.totals.lines) expect(handMarkup).toContain(sentence(line));
    expect(sentence(hand.totals.lines[0])).toContain('at least 12 of 122');
    expect(sentence(hand.totals.lines[1])).toContain('at least 32 quest points');
    // Filtered to the quests not finished, the twelve are gone.
    expect(selects(draw(hand))).not.toContain(escapeHtml("Cook's Assistant"));
  });

  it('questList: the totals are not known without a quest state, and the notes say why; the rows are quiet reason lines', () => {
    const none = draw(questsTabView({ form: 'noExporter' }));
    // No count at all: "not known", never 0.
    expect(none).toContain('<div class="progress-unknown"><span class="stat-label">Quests finished</span><span class="progress-unknown-value">not known</span></div>');
    expect(none).toContain('<div class="progress-unknown"><span class="stat-label">Quest points</span><span class="progress-unknown-value">not known</span></div>');
    expect(none).not.toContain('You have finished');
    expect(none).not.toMatch(/You have (?:at least )?[\d,]+ quest points/);
    expect(none).toContain(sentence(reason('QUEST_STATES_UNKNOWN')));

    // The exporter's states: both counts, the first exact.
    const view = questsTabView();
    const full = draw(view);
    // 122 counted (no miniquest, the review of the built work, finding 14), all but one finished.
    expect(view.totals.finished).toEqual({ value: 121, exact: true });
    for (const line of view.totals.lines) expect(full).toContain(sentence(line));
    expect(full).not.toContain('progress-unknown');

    // A row: its title opens its page, its state is a word on a badge, its difficulty and length,
    // and what of it is missing or not known; a finished quest does not say its requirements.
    const open = view.rows.find((row) => row.state !== 'FINISHED' && row.line?.code === 'GOAL_MISSING');
    const at = full.indexOf(`data-goal="${open.goalId}"`);
    const row = full.slice(full.lastIndexOf('<div class="goal-row quest-row">', at), full.indexOf('<div class="goal-row quest-row">', at));
    const BADGES = { IN_PROGRESS: ['badge-orange', 'In progress'], NOT_STARTED: ['badge-muted', 'Not started'] };
    const [badge, word] = BADGES[open.state] ?? ['badge-muted', 'Not known'];
    expect(row).toContain(`<span class="badge ${badge}">${word}</span>`);
    expect(row).toContain(sentence(open.line));
    expect(row).toContain(sentence(reason('QUEST_LENGTH', { difficulty: open.difficulty, length: open.length })));
    expect(row).not.toContain('reason-tag');
    const done = draw(view, { filter: 'all' });
    const cook = done.slice(done.indexOf('data-goal="quest:cook-s-assistant"'));
    expect(cook.slice(0, cook.indexOf('<div class="goal-row quest-row">'))).toContain('<span class="badge badge-green">Finished</span>');
    expect(cook.slice(0, cook.indexOf('<div class="goal-row quest-row">'))).not.toContain(sentence(reason('GOAL_MET')));

    // The count of the rows shown stands after the title of the card: 140 rows, 129 finished, 11 not.
    expect(full).toContain('<div class="card-title">Quests<span class="card-count">11</span></div>');
  });

  it('questList: escapes what comes from the wiki', () => {
    const view = questsTabView();
    view.rows[0] = { ...view.rows[0], name: HOSTILE, state: null, settable: true };
    const markup = draw(view, { filter: 'all' });
    expect(markup).not.toContain('<img');
    // The title, the select's quest and its name to a screen reader.
    expect(count(markup, HOSTILE_ESCAPED)).toBe(3);
  });
});
