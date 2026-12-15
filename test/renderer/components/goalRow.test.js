// A step of Next steps as a row (the stage 3b part 1 plan, 5.10): the title that opens it, a quiet
// label of its kind, what it says of itself, why it stands where it does, what it leads to and gives,
// and, for a step whose state the sync cannot give, that state and the control only the user can
// answer it with.
import { describe, expect, it } from 'vitest';
import { GOAL_TYPE_LABELS, QUEST_STATE_INPUT, QUEST_STATE_OPTIONS, goalControl, goalRow } from '../../../src/renderer/components/goalRow.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { GOAL_TYPES } from '../../../src/shared/progress/goals.js';
import { reasonSentence } from '../../../src/shared/setup/reasons.js';
import { HOSTILE, HOSTILE_ESCAPED, NOW, count, nextStepsView } from '../views/samples.js';

const draw = (goal, options) => toString(goalRow(goal, NOW, options));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const goalsOf = (view, group) => view.groups.find((entry) => entry.id === group).goals;
// The sentences of a row in order.
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);

describe('goalRow', () => {
  it('goalRow: the title opens the goal; the line, GOAL_WHY, leads and rewards are reason lines; a quest row shows QUEST_LENGTH; a row of unknown state shows GOAL_STATE_UNKNOWN and its control', () => {
    const view = nextStepsView();
    // Zulrah, first of "Do now": met, with its kill count and rate, why, and what it leads to.
    const [zulrah] = goalsOf(view, 'now');
    const markup = draw(zulrah, { ids: { name: 'n-0', control: 'c-0' } });
    expect(markup.startsWith(
      '<div class="goal-row"><div class="goal-head"><span class="goal-status goal-status-bossLearn" aria-hidden="true"></span><button type="button" class="goal-name" id="n-0" data-action="open-goal" data-goal="learn:zulrah">Zulrah</button><span class="goal-type">Boss to learn</span></div>',
    )).toBe(true);
    // What it says of itself first, then why it stands there and what it leads to, a size smaller.
    expect(sentencesIn(markup)).toEqual([zulrah.line, ...zulrah.extra, zulrah.why, zulrah.leads].map(sentence));
    expect(markup).toContain(`<div class="goal-why"><div class="reason reason-quiet reason-info"><span class="reason-text">${sentence(zulrah.why)}</span>`);
    expect(zulrah.why.code).toBe('GOAL_WHY');
    expect(zulrah.leads.code).toBe('GOAL_LEADS_TO');
    // Each line is quiet: its source a mark, not a tag.
    expect(markup).not.toContain('reason-tag');
    expect(count(markup, 'class="reason-src ')).toBe(sentencesIn(markup).length);
    // No control on a step whose state is known.
    expect(markup).not.toMatch(/goal-control|<select|progress-mark/);

    // A step with rewards: they close the row.
    const rewarded = goalsOf(view, 'now').find((goal) => goal.rewards !== null);
    expect(sentencesIn(draw(rewarded)).at(-1)).toBe(sentence(rewarded.rewards));

    // A quest says its difficulty and length.
    const quest = view.groups.flatMap((group) => group.goals).find((goal) => goal.type === 'quest' && goal.group !== 'unknown');
    expect(quest.extra[0].code).toBe('QUEST_LENGTH');
    expect(draw(quest)).toContain(sentence(quest.extra[0]));

    // Without the exporter: a quest whose state is not known, with its select set to "Not set", and a
    // milestone with "I have this".
    const unknown = goalsOf(nextStepsView({ form: 'noExporter', task: false }), 'unknown');
    const cook = unknown.find((goal) => goal.id === 'quest:cook-s-assistant');
    const select = draw(cook, { ids: { control: 'c-1' } });
    expect(select).toContain(sentence(cook.state));
    expect(cook.state).toMatchObject({ code: 'GOAL_STATE_UNKNOWN', params: { kind: 'quest' } });
    expect(select).toContain(
      `<div class="goal-control"><select class="input-full input-inline goal-state" id="c-1" data-input="${QUEST_STATE_INPUT}" data-quest="Cook&#39;s Assistant" aria-label="State of Cook&#39;s Assistant"><option value="" selected>Not set</option><option value="NOT_STARTED">Not started</option><option value="IN_PROGRESS">In progress</option><option value="FINISHED">Finished</option></select></div>`,
    );
    expect(QUEST_STATE_OPTIONS.map(([value]) => value)).toEqual(['', 'NOT_STARTED', 'IN_PROGRESS', 'FINISHED']);
    const milestone = unknown.find((goal) => goal.control?.kind === 'mark' && goal.type === 'unlock');
    const marked = draw(milestone, { ids: { control: 'c-2' } });
    expect(marked).toContain(sentence(milestone.state));
    expect(marked).toContain(`<div class="goal-control"><button type="button" class="btn btn-sm goal-mark" id="c-2" data-action="progress-mark" data-mark="${milestone.control.id}" data-have="yes">I have this</button></div>`);
    // A step of unknown state stands in no order: it says no why.
    expect(milestone.why).toBeNull();
  });

  // The review of the built work, finding 6: a met step that advice keeps out of Do now carries the
  // mark of that advice, where the view asks for it (Next steps) and the step has no control of its own.
  it('goalRow: a step held by advice not known carries "I have this" of that advice where the view asks for it', () => {
    const base = nextStepsView().groups[0].goals[0];
    const advice = { id: 'progress:manual:the-ability-to-defeat-a-test-monster', have: false };
    const held = { ...base, advice };
    const button = `<div class="goal-control"><button type="button" class="btn btn-sm goal-mark" id="c-3" data-action="progress-mark" data-mark="${advice.id}" data-have="yes">I have this</button></div>`;
    expect(draw(held, { ids: { control: 'c-3' }, advice: true })).toContain(button);
    // Not where the view does not ask (the Dashboard), and not beside a control of the step's own.
    expect(draw(held, { ids: { control: 'c-3' } })).not.toContain('progress-mark');
    const own = draw({ ...held, control: { kind: 'mark', id: 'progress:milestone:test', have: false } }, { ids: { control: 'c-3' }, advice: true });
    expect(count(own, 'data-action="progress-mark"')).toBe(1);
    expect(own).toContain('data-mark="progress:milestone:test"');
    // A mark of another shape is none.
    expect(draw({ ...base, advice: { id: 'x' } }, { advice: true })).not.toContain('progress-mark');
  });

  it('says the Slayer task by its own line, not that every requirement is met', () => {
    const { pinned } = nextStepsView();
    const markup = draw(pinned);

    expect(sentencesIn(markup)).toEqual([sentence(pinned.extra[0])]);
    expect(pinned.extra[0].code).toBe('GOAL_SLAYER');
    expect(markup).toContain('<span class="goal-type">Slayer task</span>');
  });

  it('labels every kind of step, and draws a control only of the two shapes it knows', () => {
    expect(Object.keys(GOAL_TYPE_LABELS)).toEqual([...GOAL_TYPES]);
    const base = nextStepsView().groups[0].goals[0];
    for (const control of [null, { kind: 'mark' }, { kind: 'mark', id: 'progress:ca:hard' }, { kind: 'questState' }, { kind: 'other', id: 'x' }, 'questState']) {
      expect(toString(goalControl({ ...base, control }))).toBe('');
    }
    expect(toString(draw({ ...base, type: 'other' }))).not.toContain('goal-type');
  });

  it('escapes what comes from the wiki and the account', () => {
    const base = nextStepsView().groups[0].goals[0];
    const markup = draw({ ...base, id: HOSTILE, title: HOSTILE, control: { kind: 'questState', name: HOSTILE } });

    expect(markup).not.toContain('<img');
    // The id, the title, the quest of the select and the name of the select.
    expect(count(markup, HOSTILE_ESCAPED)).toBe(4);
  });
});
