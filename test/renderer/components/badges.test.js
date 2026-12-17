// The shared badges (badges.js): the tier chip the Bosses view and the Playstyle view both draw.
import { describe, expect, it } from 'vitest';
import { tierBadge } from '../../../src/renderer/components/badges.js';
import { toString } from '../../../src/renderer/html.js';

describe('tierBadge', () => {
  it('draws the tier as a blue badge', () => {
    expect(toString(tierBadge('Grandmaster'))).toBe('<span class="badge badge-blue">Grandmaster</span>');
  });

  it('draws nothing for a boss without a tier', () => {
    for (const none of [null, undefined, '', 5]) expect(toString(tierBadge(none))).toBe('');
  });
});
