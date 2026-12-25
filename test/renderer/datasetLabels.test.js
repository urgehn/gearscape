import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { datasetDefinitions } from '../../src/main/wiki/index.js';
import { datasetLabel } from '../../src/renderer/datasetLabels.js';
import { datasets } from './views/samples.js';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data');

describe('datasetLabel', () => {
  it('names every dataset of the samples', () => {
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

  it('datasetLabels: the three progress datasets have their labels', () => {
    expect(datasetLabel('quests')).toBe('Quests');
    expect(datasetLabel('quest-list')).toBe('Quest list');
    expect(datasetLabel('progress-pages')).toBe('Diaries, quest guide and Combat Achievements');
  });

  it('datasetLabels: the averaged price datasets have their labels', () => {
    expect(datasetLabel('prices-5m')).toBe('GE prices (5-min avg)');
    expect(datasetLabel('prices-1h')).toBe('GE prices (1-hour avg)');
  });

  it("datasetLabels: every dataset of the app's registry has a label of its own", () => {
    // The registry as src/main/index.js builds it, with the two tables it is handed.
    const table = (file) => JSON.parse(readFileSync(path.join(DATA, file), 'utf8'));
    const names = Object.keys(datasetDefinitions({ travelTitles: table('travel-pages.json'), questNames: table('quest-names.json') }));

    expect(names).toHaveLength(17);
    expect(names.filter((name) => datasetLabel(name) === name)).toEqual([]);
    expect(new Set(names.map(datasetLabel)).size).toBe(names.length);
  });

  it('shows a dataset it has no label for by its name', () => {
    expect(datasetLabel('training-guides')).toBe('training-guides');
    // A name every object carries is no label either.
    expect(datasetLabel('constructor')).toBe('constructor');
    expect(datasetLabel('toString')).toBe('toString');
  });
});
