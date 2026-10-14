// The Sources panel: where every section of the active account came from and how old it is, in
// one place, opened from the sync status of the top bar (plan item 7 of the simplification).
import { describe, expect, it } from 'vitest';
import { SECTION_LABELS, heldSections, sourcesPanel } from '../../../src/renderer/components/sources.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';

const NOW = Date.UTC(2026, 9, 12, 18, 0, 0);
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const HOSTILE = '"><img src=x onerror=alert(1)>';

const account = (sections) => ({ id: 'a1', rsn: 'Test Main', sections });
const rows = (markup) =>
  [...markup.matchAll(/<tr(?: class="([a-z-]+)")?><th scope="row">([^<]*)<\/th>(?:<td colspan="2">([^<]*)<\/td>|<td>([^<]*)<\/td><td class="sources-age">([^<]*)<\/td>)<\/tr>/g)].map(
    ([, kind, label, missing, source, age]) => [label, missing ?? `${source} | ${age}`, kind ?? null],
  );

describe('sourcesPanel', () => {
  it('lists every section an account can hold, with its source and its age, and "not synced" for the others', () => {
    const markup = toString(sourcesPanel(account({
      skills: { source: 'hiscores', at: NOW - 12 * MINUTE },
      bank: { source: 'exporter', at: NOW - 3 * HOUR },
      slayer: { source: 'runelite', at: NOW - 2 * DAY },
    }), NOW));

    expect(markup).toMatch(/^<div class="sources-panel" role="dialog" aria-label="Sources"><div class="sources-title">Sources<\/div><table class="sources-table">/);
    expect(rows(markup)).toEqual(SECTION_LABELS.map(([key, label]) => {
      if (key === 'skills') return [label, 'Hiscores | 12 min ago', null];
      if (key === 'bank') return [label, 'Account Data Exporter | 3 h ago', null];
      // Older than a day: the age in the colour of a caution, as the dot of a chip says it.
      if (key === 'slayer') return [label, 'RuneLite | changed 2 d ago', 'sources-old'];
      return [label, 'not synced', 'sources-missing'];
    }));
    expect(SECTION_LABELS).toHaveLength(12);
  });

  it('says the age of a file-dated source as the chip says it: when it changed', () => {
    const markup = toString(sourcesPanel(account({ bank: { source: 'questhelper', at: NOW - 30 * HOUR } }), NOW));

    expect(rows(markup)[2]).toEqual(['Bank', 'Quest Helper (last logout) | changed 1 d ago', 'sources-old']);
  });

  it('says in a line that no account is shown yet', () => {
    expect(toString(sourcesPanel(null, NOW))).toBe(
      '<div class="sources-panel" role="dialog" aria-label="Sources"><div class="sources-title">Sources</div><div class="sources-none">No account is shown yet.</div></div>',
    );
  });

  it('holds a section of a source or a moment, and not one of neither', () => {
    expect(heldSections(account({ skills: { source: 'hiscores', at: null }, bank: { source: null, at: NOW }, quests: {}, odd: { source: 'x', at: NOW } })).map(([key]) => key)).toEqual(['skills', 'bank']);
    expect(heldSections(null)).toEqual([]);
  });

  it('escapes a source it does not know', () => {
    const markup = toString(sourcesPanel(account({ bank: { source: HOSTILE, at: NOW } }), NOW));

    expect(markup).not.toContain('<img');
    expect(markup).toContain(escapeHtml(HOSTILE));
  });
});
