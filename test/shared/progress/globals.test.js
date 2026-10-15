// The wiki's {{Globals}} (stage 3b part 1 plan 5.3, 5.4): the text the loader of progress-pages
// asks the wiki to expand, and the reading of the answer, as R4 asked and saved.mjs read them.
import { describe, expect, it } from 'vitest';
import { globalKey, globalKeys, globalsText, readGlobals } from '../../../src/shared/progress/globals.js';
import { caPage, diaryPage, globals } from './data.js';

describe('globals', () => {
  it('globals: the text to expand holds each key between its markers, one a line', () => {
    expect(globalsText(['quest points', 'ca gm points'])).toBe('@@GS quest points@@{{Globals|quest points}}@@/GS@@\n@@GS ca gm points@@{{Globals|ca gm points}}@@/GS@@');
  });

  it('globals: the answer is read key by key, a value that is no plain number as none', () => {
    const answer = [
      '@@GS quest points@@343@@/GS@@',
      '@@GS ca elite points@@1,100@@/GS@@',
      '@@GS ca gm points@@<strong class="error">Lua error: no such global.</strong>@@/GS@@',
      '@@GS ca easy tasks@@@@/GS@@',
    ].join('\n');

    expect(readGlobals(answer)).toEqual({ 'quest points': 343, 'ca elite points': 1100, 'ca gm points': null, 'ca easy tasks': null });
    // A key the answer does not hold is not in what is read.
    expect(readGlobals('nothing here')).toEqual({});
  });

  it('globals: the keys of the fixture pages, and a key as the wiki compares it', () => {
    expect(globalKeys(diaryPage('Lumbridge & Draynor Diary').content)).toEqual(['quest points']);
    // The table of tiers of the Combat Achievements page, three a tier, then the count of every
    // task: each a key of R4's answer, with its number.
    const keys = globalKeys(caPage().content);
    expect(keys).toHaveLength(19);
    expect(keys.every((key) => Number.isFinite(globals()[key]))).toBe(true);
    expect(globalKey(' CA  gm_points ')).toBe('ca gm points');
  });
});
