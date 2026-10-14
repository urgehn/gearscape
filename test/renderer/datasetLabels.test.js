import { describe, expect, it } from 'vitest';
import { datasetLabel } from '../../src/renderer/datasetLabels.js';
import { datasets } from './views/samples.js';

describe('datasetLabel', () => {
  it('names every dataset of the registry', () => {
    expect(datasets().map((dataset) => datasetLabel(dataset.name))).toEqual([
      'Item list',
      'Grand Exchange prices',
      'Equipment',
      'Item variants',
      'Wiki gear tables',
      'Item names',
      'Monsters',
      'Boss requirements',
      'Money making guides',
      'Combat Achievements',
      'Slayer task pages',
      'Places and monster pages',
    ]);
  });

  it('names the Slayer task pages', () => {
    expect(datasetLabel('slayer-tasks')).toBe('Slayer task pages');
  });

  it('datasetLabels: travel-pages has its label', () => {
    expect(datasetLabel('travel-pages')).toBe('Places and monster pages');
  });

  it('shows a dataset it has no label for by its name', () => {
    expect(datasetLabel('training-guides')).toBe('training-guides');
    // A name every object carries is no label either.
    expect(datasetLabel('constructor')).toBe('constructor');
    expect(datasetLabel('toString')).toBe('toString');
  });
});
