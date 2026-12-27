import { describe, expect, it, vi } from 'vitest';
import { CHECK_FILE_ACTIONS, CHECK_FILE_INPUTS, checkFileFold } from '../../../src/renderer/components/checkFile.js';
import { FOLDS } from '../../../src/renderer/components/fold.js';
import { toString } from '../../../src/renderer/html.js';
import settingsView from '../../../src/renderer/views/settings.js';
import { fakeContext, settingsData } from '../views/samples.js';

// 20 December 2026, 18:07:30 by the clock of the computer, whichever zone that is in.
const NOW = new Date(2026, 11, 20, 18, 7, 30).getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const OPEN = { shared: { folds: { check: true } } };

const draw = (state = {}) => toString(checkFileFold({ now: NOW, ...OPEN, ...state }));
const text = (markup) => markup.replace(/<[^>]*>/g, ' ').replaceAll('&#39;', "'").replaceAll('&quot;', '"').replace(/\s+/g, ' ').trim();
const fieldOf = (markup, name) => new RegExp(`<input[^>]*data-input="${name}"[^>]*>`).exec(markup)[0];
const valueOf = (markup, name) => /value="([^"]*)"/.exec(fieldOf(markup, name))[1];

// The page with a main process that answers that. → its context and what it asked.
function page(answer, state = {}) {
  const save = vi.fn(typeof answer === 'function' ? answer : async () => answer);
  const ctx = fakeContext(vi, { api: { checkFile: { save } }, data: settingsData(), state: { now: NOW, ...OPEN, ...state } });
  return { ctx, save };
}
const press = (ctx) => CHECK_FILE_ACTIONS['save-check-file'](ctx);
const shownLast = (ctx) => {
  const [selector, safe] = ctx.patch.mock.calls.at(-1);
  return [selector, text(toString(safe))];
};

describe('the check file in Settings', () => {
  it('stands closed at the end of the card of the data', () => {
    expect(FOLDS).toContain('check');
    const markup = toString(settingsView.render(settingsData(), { now: NOW }));
    const card = markup.slice(markup.indexOf('id="settings-data"'), markup.indexOf('</section>', markup.indexOf('id="settings-data"')));
    expect(text(card)).toMatch(/Check GearScape against the game$/);
    expect(card).toContain('id="fold-check"');
    expect(card).not.toContain('save-check-file');
    // Drawn once more while the data is refreshed, it is still there.
    const open = toString(settingsView.render(settingsData(), { now: NOW, ...OPEN }));
    expect(open).toContain('data-action="save-check-file"');
    expect(settingsView.actions['save-check-file']).toBe(CHECK_FILE_ACTIONS['save-check-file']);
    expect(settingsView.inputs).toMatchObject(CHECK_FILE_INPUTS);
  });

  it('says what the file has and what it does not', () => {
    const said = text(draw());
    expect(said).toContain('Played for a while and want to know if GearScape got your offers right? Save a file of what it saw and compare it with your own list.');
    expect(said).toContain(
      'It has your Grand Exchange offers between the two times and the gear Bank wrote down from them: item, price, amount, gp and how many minutes in. '
      + 'It also says when you logged in, when GearScape was closed, if the world was an ordinary or a Hardcore one, and if GearScape took it for your own save. '
      + "If you played more than one account they are called 1 and 2. Your names, account numbers, experience, world numbers and dates aren't in it. Nothing is sent anywhere.",
    );
    expect(said).toContain('Save a check file');
    expect(said).not.toMatch(/[\u2013\u2014]| - /);
  });

  it('begins with the last six hours, by the clock of the player', () => {
    const markup = draw();
    expect(valueOf(markup, 'check-from')).toBe('2026-12-20T12:07');
    // The minute that runs is in it.
    expect(valueOf(markup, 'check-to')).toBe('2026-12-20T18:08');
    for (const name of ['check-from', 'check-to']) expect(fieldOf(markup, name)).toContain('type="datetime-local"');
    expect(markup).toMatch(/<label[^>]*for="check-from"[^>]*>From<\/label>/);
    expect(markup).toMatch(/<label[^>]*for="check-to"[^>]*>To<\/label>/);
  });

  it('keeps what was typed, written out safely', () => {
    const { ctx } = page({ saved: true });
    CHECK_FILE_INPUTS['check-from'](ctx, '2026-12-19T09:30');
    CHECK_FILE_INPUTS['check-to'](ctx, '"><b>');
    const markup = draw(ctx.state);
    expect(valueOf(markup, 'check-from')).toBe('2026-12-19T09:30');
    expect(markup).not.toContain('<b>');
  });

  it('asks for the times that stand in the fields', async () => {
    const { ctx, save } = page({ saved: true });
    await press(ctx);
    expect(save.mock.calls).toEqual([[{ from: NOW - 30_000 - 6 * HOUR, to: NOW + 30_000 }]]);
    CHECK_FILE_INPUTS['check-from'](ctx, '2026-12-20T17:00');
    CHECK_FILE_INPUTS['check-to'](ctx, '2026-12-20T17:45');
    await press(ctx);
    expect(save.mock.calls[1]).toEqual([{ from: new Date(2026, 11, 20, 17).getTime(), to: new Date(2026, 11, 20, 17, 45).getTime() }]);
  });

  it.each([
    [{ saved: true }, 'Saved.'],
    [{ error: 'nothing-seen' }, 'GearScape saw no offers between those times.'],
    [{ error: 'not-read' }, "GearScape couldn't read its notes. Try again."],
    [{ error: 'not-saved' }, "The file couldn't be saved. Try another folder."],
  ])('says what came of it: %j', async (answer, said) => {
    const { ctx } = page(answer);
    await press(ctx);
    expect(shownLast(ctx)[0]).toBe('#check-file');
    expect(shownLast(ctx)[1]).toContain(said);
    expect(draw(ctx.state)).toContain(`role="${answer.saved ? 'status' : 'alert'}"`);
    // The next answer takes the place of this one.
    ctx.api.checkFile.save.mockResolvedValue({ saved: false });
    await press(ctx);
    expect(shownLast(ctx)[1]).not.toContain(said);
  });

  it('says nothing when no place was picked', async () => {
    const { ctx } = page({ saved: false });
    await press(ctx);
    expect(draw(ctx.state)).not.toContain('role=');
  });

  it.each([
    ['the same time twice', '2026-12-20T17:00', '2026-12-20T17:00', '"From" has to be before "To".'],
    ['the later one first', '2026-12-20T17:01', '2026-12-20T17:00', '"From" has to be before "To".'],
    ['a field that is empty', '', '2026-12-20T17:00', '"From" has to be before "To".'],
    ['a minute more than seven days', '2026-12-13T16:59', '2026-12-20T17:00', 'Pick 7 days or less.'],
  ])('asks for nothing with %s', async (_what, from, to, said) => {
    const { ctx, save } = page({ saved: true }, { checkFrom: from, checkTo: to });
    await press(ctx);
    expect(save).not.toHaveBeenCalled();
    expect(shownLast(ctx)[1]).toContain(said);
  });

  it('takes seven days to the minute', async () => {
    const { ctx, save } = page({ saved: true }, { checkFrom: '2026-12-13T17:00', checkTo: '2026-12-20T17:00' });
    await press(ctx);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('asks once while one is being made, and can be pressed again after a failure', async () => {
    let answer;
    const { ctx, save } = page(() => new Promise((resolve, reject) => { answer = { resolve, reject }; }));
    const first = press(ctx);
    expect(toString(ctx.patch.mock.calls.at(-1)[1])).toMatch(/data-action="save-check-file"[^>]*disabled/);
    await press(ctx);
    expect(save).toHaveBeenCalledTimes(1);
    answer.reject(new Error('the window is closing'));
    await expect(first).rejects.toThrow('the window is closing');
    expect(draw(ctx.state)).not.toMatch(/data-action="save-check-file"[^>]*disabled/);
    const second = press(ctx);
    expect(save).toHaveBeenCalledTimes(2);
    answer.resolve({ saved: true });
    await second;
  });
});
