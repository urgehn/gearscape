// The wiki datasets by the names the app shows for them: in the table of the Settings view,
// and wherever a view says that a dataset has not been downloaded yet.

const DATASET_LABELS = {
  mapping: 'Item list',
  prices: 'Grand Exchange prices',
  'prices-5m': 'GE prices (5-min avg)',
  'prices-1h': 'GE prices (1-hour avg)',
  equipment: 'Equipment',
  aliases: 'Item variants',
  'gear-tables': 'Wiki gear tables',
  'item-index': 'Item names',
  monsters: 'Monsters',
  'boss-pages': 'Boss requirements',
  'money-making': 'Money making guides',
  'combat-achievements': 'Combat Achievements',
  'slayer-tasks': 'Slayer task pages',
  quests: 'Quests',
  'progress-pages': 'Diaries, quest guide and Combat Achievements',
  'quest-list': 'Quest list',
  'travel-pages': 'Places and monster pages',
};

// → the label of a dataset; a dataset without one is shown by its own name.
export function datasetLabel(name) {
  return Object.hasOwn(DATASET_LABELS, name) ? DATASET_LABELS[name] : String(name);
}
