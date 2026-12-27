import { describe, expect, it } from 'vitest';
import { leftOutText, otherSaveLine, otherSaveText, ownSaidLine } from '../../../src/renderer/components/otherSave.js';
import { toString } from '../../../src/renderer/html.js';

const of = (why, over = {}) => ({ why, canClaim: false, isKnown: true, name: 'Test Main', ...over });
const OTHER = "RuneLite shows another save of Test Main, so nothing of it is counted here.";
const REFUSED = { gearProblem: { key: null, field: 'save', code: 'not-now' } };

describe('another save than the own one of the account', () => {
  it.each([
    [of('other-mode'), OTHER],
    [of('experience'), OTHER],
    [of('hardcore-on-main'), OTHER],
    [of('two-names'), 'Two of your accounts had the name Test Main. Is this one playing now?'],
    [of('first-sight', { isKnown: false }), "GearScape hasn't seen Test Main before and can't tell whose save this is yet."],
    [of('first-sight'), "GearScape can't tell yet if RuneLite shows Test Main's own save, so nothing of it is counted here."],
    [of('in-doubt'), "GearScape can't tell yet if RuneLite shows Test Main's own save, so nothing of it is counted here."],
    [of('no-experience'), "RuneLite doesn't show Test Main's experience yet, so GearScape waits with it."],
  ])('is told by why it is none, %o', (otherSave, text) => {
    expect(otherSaveText(otherSave)).toBe(text);
    expect(toString(otherSaveLine(otherSave, {}))).toContain(toString([text]).replaceAll("'", '&#39;'));
  });

  // A name that is an old one, and a save the hiscores were not asked about yet, pass by themselves. So does whatever this page has no word for.
  it.each([false, null, undefined, of('old-name'), of('not-asked'), of('something new')])('says nothing of %o', (otherSave) => {
    expect(otherSaveText(otherSave)).toBe('');
    expect(otherSaveLine(otherSave, {})).toBe('');
  });

  it('has the button of the player only where a word of theirs can settle it', () => {
    const button = '<button type="button" class="btn btn-sm" id="gear-own-save" data-action="gear-own-save">This is my own save</button>';
    expect(toString(otherSaveLine(of('two-names', { canClaim: true }), {}))).toContain(button);
    expect(toString(otherSaveLine(of('experience'), {}))).not.toContain('<button');
  });

  // Where a character that was never seen plays is asked in the same breath, and the answer says both.
  it('has none where the page asks something that settles it too', () => {
    const markup = toString(otherSaveLine(of('first-sight', { canClaim: true, isKnown: false }), {}, { isAsked: true }));
    expect(markup).toContain("GearScape hasn't seen Test Main before".replace("'", '&#39;'));
    expect(markup).not.toContain('<button');
  });

  // The button goes with the line it was pressed in, and what comes in its place is what the player is to hear of.
  it('can take the keyboard, in either line', () => {
    for (const line of [otherSaveLine(of('two-names'), {}), ownSaidLine('Test Main', {})]) expect(toString(line)).toMatch(/^<div class="gear-watch-line[^"]*" id="own-save" tabindex="-1">/);
  });

  it('writes a name out, whatever is in it, and speaks of this character without one', () => {
    expect(toString(otherSaveLine(of('two-names', { name: '<b>x' }), {}))).toContain('the name &lt;b&gt;x. Is');
    for (const name of [null, '']) {
      expect(otherSaveText(of('experience', { name }))).toBe('RuneLite shows another save of this character, so nothing of it is counted here.');
      expect(otherSaveText(of('two-names', { name }))).toBe('Two of your accounts had the same name. Is this one playing now?');
    }
  });

  it('says beside the button that it could not be done, and still says it once the line is gone', () => {
    const said = 'role="alert">That can&#39;t be changed right now. Log in with RuneLite open, then try again.</span>';
    expect(toString(otherSaveLine(of('two-names', { canClaim: true }), REFUSED))).toContain(said);
    expect(toString(otherSaveLine(false, REFUSED))).toContain(said);
  });
});

describe('the word of the player that it is their own', () => {
  it('stands there while it holds, and can be taken back', () => {
    const markup = toString(ownSaidLine('Test Main', {}));
    expect(markup).toContain('<span>You said that RuneLite shows Test Main\'s own save.</span>');
    expect(markup).toContain('<button type="button" class="btn btn-sm" id="gear-own-save" data-action="gear-own-save" data-own="no">Take it back</button>');
    expect(toString(ownSaidLine('<b>x', {}))).toContain('&lt;b&gt;x');
    expect(ownSaidLine(null, {})).toBe('');
  });
});

describe('a bank that was kept out as an old copy', () => {
  it('is told with what brings it in, and no other part is', () => {
    expect(leftOutText(['inventory', 'bank'])).toBe(
      'Your bank may be from another save, such as a League, so GearScape waits for a new look. Open your bank in RuneLite with GearScape running.',
    );
    for (const parts of [[], ['skills'], null, undefined]) expect(leftOutText(parts)).toBe('');
  });
});

it('no text speaks of a main save, and none has a dash as punctuation', () => {
  const markup = [
    ...['other-mode', 'two-names', 'first-sight', 'in-doubt', 'no-experience'].map((why) => otherSaveLine(of(why, { canClaim: true }), {})), ownSaidLine('Test Main', {}), leftOutText(['bank']),
  ].map((safe) => toString([safe])).join('');
  expect(markup).not.toMatch(/main save| [-\u2013\u2014] /);
});
