import { describe, expect, it, vi } from 'vitest';
import { quietReasonLine, quietReasonList, reasonLine, reasonList, reasonText } from '../../../src/renderer/components/reasonLine.js';
import { toString } from '../../../src/renderer/html.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { DAY, HOSTILE, HOSTILE_ESCAPED, HOUR, NOW, count } from '../views/samples.js';

const line = (given, now = NOW) => toString(reasonLine(given, now));
const bankAge = () => reason('BANK_AGE', { source: 'exporter', at: NOW - 3 * HOUR });

describe('reasonLine', () => {
  it('shows the sentence, the provenance and the severity', () => {
    expect(line(reason('WIKI_RANK', { row: 2, of: 5, tier: 1 }))).toBe(
      '<div class="reason reason-info"><span class="reason-text">Wiki choice 2 of 5 for this slot.</span>' +
        '<span class="reason-tag">Wiki</span></div>',
    );
  });

  it.each([
    ['WIKI', reason('WIKI_TOP'), 'Wiki'],
    ['RULE', reason('WEAR_NOT_CHECKED'), 'Rule'],
    ['ESTIMATE', reason('FILL_STAT', { basis: 'magicOrder' }), 'Estimate'],
    ['ACCOUNT', reason('VARIANT_USER'), 'Your account'],
  ])('tags a reason of provenance %s', (provenance, given, tag) => {
    expect(given.provenance).toBe(provenance);
    expect(line(given)).toContain(`<span class="reason-tag">${tag}</span>`);
  });

  it.each([
    ['info', reason('WIKI_TOP')],
    ['warn', reason('ON_TASK_UNKNOWN')],
    ['block', reason('BANK_UNKNOWN')],
  ])('gives a reason of severity %s its class', (severity, given) => {
    expect(given.severity).toBe(severity);
    expect(line(given)).toContain(`<div class="reason reason-${severity}">`);
  });

  it('a parameter with markup is escaped', () => {
    const markup = line(reason('NOTE_WIKI', { text: HOSTILE }));

    expect(markup).toContain(`<span class="reason-text">Wiki note: ${HOSTILE_ESCAPED}</span>`);
    expect(markup).not.toContain('<img');
  });

  it('BANK_AGE follows now', () => {
    const given = bankAge();

    expect(line(given, NOW)).toContain('Bank data: Account Data Exporter, 3 h old.');
    expect(line(given, NOW + 2 * DAY)).toContain('Bank data: Account Data Exporter, 2 d old.');
    expect(line(given, NOW + 2 * DAY)).not.toBe(line(given, NOW));
  });

  it('measures an age against the time it is given, never against the clock', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(NOW);
      const first = line(bankAge(), NOW);
      vi.setSystemTime(NOW + 3 * DAY);

      expect(line(bankAge(), NOW)).toBe(first);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows an age it has no time for as unknown, never as fresh', () => {
    const markup = toString(reasonLine(bankAge()));

    expect(markup).toContain(`Bank data: Account Data Exporter, ${String.fromCharCode(0x2014)} old.`);
    expect(markup).not.toContain('min');
  });

  // No sentence is made up for a reason the catalogue has none for: the line is left out.
  it.each([
    ['nothing', null],
    ['undefined', undefined],
    ['a code the catalogue does not have', { code: 'NO_SUCH_CODE', params: {}, provenance: 'WIKI', severity: 'info' }],
    ['a code without a sentence yet', { code: 'FILL_DPS', params: {}, provenance: 'ESTIMATE', severity: 'info' }],
    ['a reason that lacks a parameter', { code: 'WIKI_RANK', params: { row: 2 }, provenance: 'WIKI', severity: 'info' }],
    ['text', 'WIKI_TOP'],
  ])('leaves out %s', (_label, given) => {
    expect(line(given)).toBe('');
  });

  it('shows no tag for a provenance it has no label for', () => {
    const unknown = line({ ...reason('WIKI_TOP'), provenance: 'RUMOUR' });
    const inherited = line({ ...reason('WIKI_TOP'), provenance: 'constructor' });

    for (const markup of [unknown, inherited]) {
      expect(markup).toContain('The wiki&#39;s first choice for this slot.');
      expect(markup).not.toContain('reason-tag');
    }
  });

  it('reads a severity it does not know as information', () => {
    expect(line({ ...reason('WIKI_TOP'), severity: HOSTILE })).toContain('<div class="reason reason-info">');
    expect(line({ ...reason('WIKI_TOP'), severity: 'toString' })).toContain('<div class="reason reason-info">');
  });

  it('does not change the reason it is given', () => {
    const given = Object.freeze({ ...reason('WIKI_RANK', { row: 2, of: 5, tier: 1, betterNotFound: ['Twisted bow'] }) });
    Object.freeze(given.params);

    expect(() => line(given)).not.toThrow();
    expect(line(given)).toContain('Not found in your synced bank: Twisted bow.');
  });
});

describe('reasonList', () => {
  it('shows every reason as a line, in the order given', () => {
    const markup = toString(reasonList([reason('ON_TASK_UNKNOWN'), reason('WEAR_NOT_CHECKED'), bankAge()], NOW));

    expect(count(markup, '<div class="reason ')).toBe(3);
    expect(markup.indexOf('Your Slayer task is not known')).toBeLessThan(markup.indexOf('Level and quest requirements'));
    expect(markup.indexOf('Level and quest requirements')).toBeLessThan(markup.indexOf('3 h old.'));
    expect(markup).toMatch(/^<div class="reason-list">.*<\/div>$/);
  });

  it.each([[[]], [null], [undefined], ['WIKI_TOP'], [{ length: 2 }]])('is empty for %j', (reasons) => {
    expect(toString(reasonList(reasons, NOW))).toBe('');
  });

  it('is empty when no reason of the list has a sentence', () => {
    expect(toString(reasonList([null, { code: 'NO_SUCH_CODE' }], NOW))).toBe('');
  });
});

describe('reasonText', () => {
  it('is the sentence as plain text, for a title or a label', () => {
    expect(reasonText(reason('NOTE_WIKI', { text: HOSTILE }), NOW)).toBe(`Wiki note: ${HOSTILE}`);
    expect(reasonText(bankAge(), NOW)).toBe('Bank data: Account Data Exporter, 3 h old.');
  });

  it('is empty for a reason without a sentence', () => {
    expect(reasonText(null, NOW)).toBe('');
    expect(reasonText({ code: 'NO_SUCH_CODE' }, NOW)).toBe('');
  });
});

describe('quietReasonLine', () => {
  const quiet = (given, now = NOW) => toString(quietReasonLine(given, now));

  it('shows the same sentence, with its source as a mark that names it', () => {
    expect(quiet(reason('WIKI_RANK', { row: 2, of: 5, tier: 1 }))).toBe(
      '<div class="reason reason-quiet reason-info"><span class="reason-text">Wiki choice 2 of 5 for this slot.</span>' +
        '<span class="reason-src reason-src-wiki" role="img" aria-label="Wiki" title="Wiki"></span></div>',
    );
  });

  it.each([
    [reason('WIKI_TOP'), 'reason-src-wiki', 'Wiki'],
    [reason('WEAR_NOT_CHECKED'), 'reason-src-rule', 'Rule'],
    [reason('FILL_STAT', { basis: 'magicOrder' }), 'reason-src-estimate', 'Estimate'],
    [reason('VARIANT_USER'), 'reason-src-account', 'Your account'],
  ])('marks %j quietly, by the name its tag has', (given, className, label) => {
    expect(quiet(given)).toContain(`<span class="reason-src ${className}" role="img" aria-label="${label}" title="${label}"></span>`);
    expect(quiet(given)).not.toContain('reason-tag');
  });

  it('says what reasonLine says, word for word, with the class of the severity', () => {
    for (const given of [reason('ON_TASK_UNKNOWN'), reason('BANK_UNKNOWN'), bankAge(), reason('NOTE_WIKI', { text: HOSTILE })]) {
      const sentenceOf = (markup) => markup.match(/<span class="reason-text">([^<]*)<\/span>/)[1];
      expect(sentenceOf(quiet(given))).toBe(sentenceOf(line(given)));
      expect(quiet(given)).toContain(`reason-${given.severity}"`);
    }
    expect(quiet(reason('NOTE_WIKI', { text: HOSTILE }))).toContain(HOSTILE_ESCAPED);
  });

  it('is empty for a reason without a sentence', () => {
    expect(quiet(null)).toBe('');
    expect(quiet({ code: 'NO_SUCH_CODE' })).toBe('');
  });
});

describe('quietReasonList', () => {
  it('shows every reason as a quiet line, in the order given', () => {
    const markup = toString(quietReasonList([reason('ON_TASK_UNKNOWN'), null, bankAge()], NOW));

    expect(count(markup, '<div class="reason reason-quiet ')).toBe(2);
    expect(markup).toMatch(/^<div class="reason-list">.*<\/div>$/);
    expect(toString(quietReasonList([], NOW))).toBe('');
  });
});
