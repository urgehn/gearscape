// Labels of the sync sources: the names the providers store in a section's `source`, as the app
// shows them. Shared, so that the freshness chip and the reason sentences name a source alike.

export const SOURCE_LABELS = Object.freeze({
  exporter: 'Account Data Exporter',
  hiscores: 'Hiscores',
  // Quest Helper writes the bank when the player logs out, not while playing.
  questhelper: 'Quest Helper (last logout)',
  runelite: 'RuneLite',
});

export function sourceLabel(source) {
  if (typeof source !== 'string' || source === '') return 'Unknown source';
  return Object.hasOwn(SOURCE_LABELS, source) ? SOURCE_LABELS[source] : source;
}
