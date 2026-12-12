// The table of wear requirements as scripts/data/build-wear-requirements.mjs writes it from the saved
// pages (the stage 3b part 2 plan, 3.4): one row for a page, what an override says over what the patterns
// read, and the mark of a row that was read against its sentence, which a changed row loses. Invented pages; what the
// sentences of the real ones ask is the business of wearSentences.test.js and wearRequirements.test.js.
import { describe, expect, it } from 'vitest';
import { buildWearRequirements } from '../../scripts/data/build-wear-requirements.mjs';
import { validateWearRequirements } from '../../src/shared/data/validate.js';

const page = (title, content, timestamp = '2026-10-01T00:00:00Z') => [title, { title, revid: 1, timestamp, content }];
const PAGES = new Map([
  page('Test whip', "The '''test whip''' requires 70 [[Attack]] to wield.\n\n==Trivia==\nIt once required 99 [[Attack]] to wield.", '2026-11-03T04:05:06Z'),
  page('Test cape', "The '''test cape''' has no requirements to wear."),
  page('Test amulet', "The '''test amulet''' is made with 87 [[Magic]]."),
  page('Test helm', "The '''test helm''' requires 55 [[Defence]] to wear. Players may only equip it after completing [[Test Quest]]."),
]);
const CANDIDATES = [
  { name: 'Test amulet', page: 'Test amulet' }, { name: 'Test cape', page: 'Test cape' }, { name: 'Test helm', page: 'Test helm' }, { name: 'Test whip', page: 'Test whip' },
  { name: 'Test whip (p++)', page: 'Test whip' },
];
const build = (more = {}) => buildWearRequirements({ candidates: CANDIDATES, pages: PAGES, quests: ['Test Quest'], overrides: {}, ...more });
const skill = (name, level) => ({ t: 'skill', skill: name, level });

describe('build-wear-requirements', () => {
  it('writes one row for a page with every name of its item, sorted by page, not reviewed until it was read', () => {
    const { table, also, unread } = build();

    expect(table.rows).toEqual([
      { names: ['Test amulet'], requires: null, page: 'Test amulet', sentence: null, says: 'nothing', reviewed: false },
      { names: ['Test cape'], requires: null, page: 'Test cape', sentence: 'The test cape has no requirements to wear.', says: 'none', reviewed: false },
      { names: ['Test helm'], requires: skill('defence', 55), page: 'Test helm', sentence: 'The test helm requires 55 Defence to wear.', says: 'requirement', reviewed: false },
      { names: ['Test whip', 'Test whip (p++)'], requires: skill('attack', 70), page: 'Test whip', sentence: 'The test whip requires 70 Attack to wield.', says: 'requirement', reviewed: false },
    ]);
    // The day of the newest revision a row was read from, not the day of the run.
    expect(table.generatedAt).toBe('2026-11-03');
    expect(validateWearRequirements(table)).toEqual([]);
    // The second sentence of the helm is for the one who reads the row.
    expect([...also]).toEqual([['Test helm', ['Players may only equip it after completing Test Quest.']]]);
    expect(unread).toEqual([]);
  });

  it('an override says what the patterns do not read, and an item whose page is not saved gets no row but is named', () => {
    const both = {
      requires: { t: 'all', of: [skill('defence', 55), { t: 'quest', quest: 'Test Quest', state: 'completed' }] },
      sentence: 'The test helm requires 55 Defence to wear. Players may only equip it after completing Test Quest.',
    };
    const { table, also, unread } = build({
      candidates: [...CANDIDATES, { name: 'Test ring', page: 'Test ring' }], overrides: { 'Test helm': both, 'Test amulet': { note: 'It is made with 87 Magic.' } },
    });

    expect(table.rows.map((row) => row.page)).toEqual(['Test amulet', 'Test cape', 'Test helm', 'Test whip']);
    expect(table.rows[2]).toEqual({ names: ['Test helm'], page: 'Test helm', says: 'requirement', reviewed: false, ...both });
    expect(table.rows[0]).toMatchObject({ says: 'nothing', sentence: null, note: 'It is made with 87 Magic.' });
    expect(also.size).toBe(0);
    // No row is the one thing that means "nobody has read it".
    expect(unread).toEqual(['Test ring']);
  });

  it('keeps the mark of a row that was read while its content stays, and takes it from one that changed', () => {
    const before = build().table;
    before.rows.forEach((row) => { row.reviewed = true; });
    expect(build({ before }).table).toEqual(before);

    const renewed = new Map([...PAGES, page('Test whip', "The '''test whip''' requires 75 [[Attack]] to wield.")]);
    expect(build({ before, pages: renewed }).table.rows.map((row) => [row.page, row.reviewed])).toEqual([['Test amulet', true], ['Test cape', true], ['Test helm', true], ['Test whip', false]]);
    // Another name for the item of the page changes nothing that was read.
    expect(build({ before, candidates: [...CANDIDATES, { name: 'Test whip (p)', page: 'Test whip' }] }).table.rows[3]).toMatchObject({ names: ['Test whip', 'Test whip (p++)', 'Test whip (p)'], reviewed: true });
  });
});
