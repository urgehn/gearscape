import { describe, expect, it } from 'vitest';
import { SECTION_SOURCES } from '../../src/shared/account.js';
import { SOURCE_LABELS, sourceLabel } from '../../src/shared/sources.js';
import { sourceLabel as chipSourceLabel } from '../../src/renderer/components/freshnessChip.js';

describe('sourceLabel', () => {
  it.each([
    ['exporter', 'Account Data Exporter'],
    ['hiscores', 'Hiscores'],
    ['questhelper', 'Quest Helper (last logout)'],
    ['runelite', 'RuneLite'],
  ])('names %s as %s', (source, label) => {
    expect(sourceLabel(source)).toBe(label);
  });

  it('passes a source it does not know through as it is', () => {
    expect(sourceLabel('wikisync')).toBe('wikisync');
    // Names every object has must not be mistaken for labels.
    expect(sourceLabel('constructor')).toBe('constructor');
    expect(sourceLabel('toString')).toBe('toString');
  });

  it.each([[undefined], [null], [''], [7], [{}], [['exporter']]])('says so when the source is %j', (source) => {
    expect(sourceLabel(source)).toBe('Unknown source');
  });
});

describe('SOURCE_LABELS', () => {
  it('has a label for every source a section can come from', () => {
    const sources = [...new Set(Object.values(SECTION_SOURCES).flat())].sort();

    expect(Object.keys(SOURCE_LABELS).sort()).toEqual(sources);
  });

  it('cannot be changed', () => {
    expect(Object.isFrozen(SOURCE_LABELS)).toBe(true);
  });
});

describe('the freshness chip', () => {
  it('still hands out the same sourceLabel', () => {
    expect(chipSourceLabel).toBe(sourceLabel);
  });
});
