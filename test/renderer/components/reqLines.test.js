// The requirement lines of a step (the stage 3b part 1 plan, 5.10): each leaf's sentence with its
// notes, "I have this" beside a leaf only the user can answer, "Undo" beside one the user marked, and
// the advice under a heading of its own after what is required.
import { describe, expect, it } from 'vitest';
import { quietReasonLine, reasonLine } from '../../../src/renderer/components/reasonLine.js';
import { MARK_LABELS, SOFT_TITLE, leafMarks, markButton, reqLines } from '../../../src/renderer/components/reqLines.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { HOSTILE, HOSTILE_ESCAPED, NEXT_GOALS, NOW, count, goalDetail } from '../views/samples.js';

const draw = (leaves, options) => toString(reqLines(leaves, NOW, options));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const leaf = (fields) => ({ key: 'k', req: { t: 'manual', text: 'x' }, status: 'met', reason: reason('REQ_MET', { text: 'Mining 15' }), soft: false, notes: [], mark: null, gap: null, goal: null, ...fields });

describe('reqLines', () => {
  it('reqLines: a markable leaf has I have this, a marked one Undo, another neither; a forQuest level shows its note', () => {
    // Easy Western Provinces of the sample account: eight leaves met, and the chompy line, which only
    // the user can answer.
    const open = goalDetail(NEXT_GOALS.marked).goal.leaves;
    const chompy = open.find((entry) => entry.mark !== null);
    expect(chompy.mark).toEqual({ id: 'progress:manual:reach-30-chompy-or-jubbly-bird-kills', have: false });
    const markup = draw(open, { prefix: 'p' });
    const at = open.indexOf(chompy);
    expect(markup).toContain(
      `<div class="goal-req-main">${toString(reasonLine(chompy.reason, NOW))}<button type="button" class="btn btn-sm goal-mark" id="p-mark-${at}" data-action="progress-mark" data-mark="${chompy.mark.id}" data-have="yes">I have this</button></div>`,
    );
    expect(count(markup, 'data-action="progress-mark"')).toBe(1);
    expect(MARK_LABELS).toEqual({ yes: 'I have this', undo: 'Undo' });

    // Marked: the same leaf is met by the mark, with its own sentence, and "Undo" in the place of the
    // button, under the same id.
    const marked = goalDetail(NEXT_GOALS.marked, { form: 'marked' }).goal.leaves;
    const done = marked.find((entry) => entry.mark !== null);
    expect(done).toMatchObject({ status: 'met', mark: { id: chompy.mark.id, have: true } });
    expect(done.reason.code).toBe('REQ_MARKED');
    const undone = draw(marked, { prefix: 'p' });
    expect(undone).toContain(sentence(done.reason));
    expect(undone).toContain(`id="p-mark-${marked.indexOf(done)}" data-action="progress-mark" data-mark="${chompy.mark.id}" data-have="undo">Undo</button>`);
    expect(undone).not.toContain('I have this');

    // A level the wiki lists for a quest of the tier: its note quietly under its line, with the
    // wiki's word on a boost.
    const ranged = open.find((entry) => entry.req.t === 'skill' && entry.req.skill === 'ranged');
    expect(ranged.notes.map((note) => note.code)).toEqual(['DIARY_LEVELS_NOTE', 'REQ_BOOSTABLE']);
    const line = markup.slice(markup.indexOf(sentence(ranged.reason)));
    expect(line).toMatch(/^[^]*?<div class="goal-req-notes"><div class="reason reason-quiet reason-info"><span class="reason-text">No task of this tier names this level/);
    expect(markup).toContain(sentence(ranged.notes[1]));
    // Every leaf is a line, in order.
    const said = [...markup.matchAll(/<div class="reason reason-[a-z]+"><span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);
    expect(said).toEqual(open.map((entry) => sentence(entry.reason)));
  });

  it('puts the advice under its heading after what is required, and draws nothing for no leaf', () => {
    const hard = leaf({ reason: reason('REQ_MISSING', { text: 'Agility 71', have: 70 }), status: 'unmet' });
    const soft = leaf({ soft: true, reason: reason('REQ_UNKNOWN', { text: 'Ability to defeat a level 300 monster' }), status: 'unknown' });
    const markup = draw([soft, hard]);

    expect(markup.indexOf(sentence(hard.reason))).toBeLessThan(markup.indexOf(SOFT_TITLE));
    expect(markup.indexOf(SOFT_TITLE)).toBeLessThan(markup.indexOf(sentence(soft.reason)));
    expect(markup).toContain(`<div class="goal-sub">${SOFT_TITLE}</div>`);
    expect(draw([hard])).not.toContain(SOFT_TITLE);
    for (const none of [[], null, undefined, [null, 'x']]) expect(draw(none)).toBe('');
  });

  it('offers only a mark of the shape a leaf carries, and lists the marks a list offers', () => {
    const marks = [
      leaf({ mark: { id: 'progress:manual:a', have: false } }),
      leaf({ mark: { id: 'progress:manual:b', have: true } }),
      leaf({ mark: { id: 'progress:manual:c' } }),
      leaf({ mark: 'progress:manual:d' }),
      leaf({ mark: null }),
    ];
    expect(leafMarks(marks)).toEqual(['progress:manual:a', 'progress:manual:b']);
    expect(count(draw(marks), 'data-action="progress-mark"')).toBe(2);
    expect(leafMarks(null)).toEqual([]);
    // A button without an id where none is given.
    expect(toString(markButton({ id: 'progress:ca:hard', have: false }))).toBe('<button type="button" class="btn btn-sm goal-mark" data-action="progress-mark" data-mark="progress:ca:hard" data-have="yes">I have this</button>');
  });

  it('reqLines: in a list the lines are quiet, their source a mark (quiet: true), as a list of Quests & Diaries draws them', () => {
    const open = goalDetail(NEXT_GOALS.marked).goal.leaves;
    const chompy = open.find((entry) => entry.mark !== null);
    const markup = draw(open, { prefix: 'q', quiet: true });
    expect(markup).not.toContain('reason-tag');
    expect(markup).toContain(`<div class="goal-req-main">${toString(quietReasonLine(chompy.reason, NOW))}<button type="button" class="btn btn-sm goal-mark" id="q-mark-${open.indexOf(chompy)}"`);
    // The same lines, the same marks, as without it.
    const said = [...markup.matchAll(/<div class="reason reason-quiet reason-[a-z]+"><span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);
    expect(said.filter((text) => open.some((entry) => sentence(entry.reason) === text))).toEqual(open.map((entry) => sentence(entry.reason)));
    expect(count(markup, 'data-action="progress-mark"')).toBe(1);
  });

  // The review of the built work, finding 2: the alternatives of a choice that is not met stand
  // together under its sentence, and a leaf outside it stands alone.
  it('reqLines: the alternatives of a choice that is not met stand under its heading, and nothing else does', () => {
    const choice = { key: 'choice:0', alt: 0, status: 'unknown', text: 'Rope or Hard Desert Diary', reason: reason('REQ_CHOICE_UNKNOWN') };
    const before = leaf({ key: 'a', reason: reason('REQ_MET', { text: 'Attack 60' }) });
    const rope = leaf({ key: 'b', status: 'unknown', reason: reason('REQ_UNKNOWN', { text: 'Rope' }), choice });
    const desert = leaf({ key: 'c', status: 'unmet', reason: reason('REQ_MISSING', { text: 'Hard Desert Diary' }), choice: { ...choice, alt: 1 } });
    const after = leaf({ key: 'd', reason: reason('REQ_MET', { text: 'Strength 60' }) });
    const markup = draw([before, rope, desert, after]);

    expect(count(markup, 'class="goal-req-choice"')).toBe(1);
    const block = markup.slice(markup.indexOf('<div class="goal-req-choice">'));
    expect(block.startsWith(`<div class="goal-req-choice">${toString(reasonLine(choice.reason, NOW))}<div class="goal-reqs goal-req-alts">`)).toBe(true);
    // The two alternatives inside it, the leaves before and after outside it.
    const inside = block.slice(0, block.indexOf(sentence(after.reason)));
    expect(inside).toContain(sentence(rope.reason));
    expect(inside).toContain(sentence(desert.reason));
    expect(markup.indexOf(sentence(before.reason))).toBeLessThan(markup.indexOf('goal-req-choice'));
    // Quiet in a list, as every line there.
    expect(draw([rope, desert], { quiet: true })).toContain(toString(quietReasonLine(choice.reason, NOW)));
    // Two choices side by side are two blocks.
    const other = leaf({ key: 'e', status: 'unmet', reason: reason('REQ_MISSING', { text: 'Test item' }), choice: { ...choice, key: 'choice:1' } });
    expect(count(draw([rope, desert, other]), 'class="goal-req-choice"')).toBe(2);
  });

  it('escapes what comes from the wiki', () => {
    const markup = draw([leaf({ reason: reason('REQ_UNKNOWN', { text: HOSTILE }), notes: [reason('REQ_BOOSTABLE', { skill: HOSTILE, boostable: true })], mark: { id: HOSTILE, have: false } })]);

    expect(markup).not.toContain('<img');
    expect(count(markup, HOSTILE_ESCAPED)).toBe(3);
  });
});
