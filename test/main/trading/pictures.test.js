import { describe, expect, it, vi } from 'vitest';
import { createPictures } from '../../../src/main/trading/pictures.js';

function world({ ok = true, toImage = (bytes) => `image of ${bytes.length}` } = {}) {
  const fetchImpl = vi.fn(async () => ({ ok, arrayBuffer: async () => new Uint8Array(5).buffer }));
  return { fetchImpl, pictureOf: createPictures({ fetchImpl, userAgent: 'Agent', toImage, timeoutMs: 20 }) };
}

describe('the picture of an item for a notification', () => {
  it('is the one the page shows, asked for once', async () => {
    const { pictureOf, fetchImpl } = world();
    expect(await pictureOf('Dragon claws.png')).toBe('image of 5');
    expect(await pictureOf('Dragon claws.png')).toBe('image of 5');
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith('https://oldschool.runescape.wiki/images/Dragon_claws.png', { headers: { 'User-Agent': 'Agent' }, signal: expect.any(AbortSignal) });
  });

  it('is none where the wiki has none, where it is no picture, and where it does not come', async () => {
    expect(await world({ ok: false }).pictureOf('a.png')).toBeNull();
    expect(await world({ toImage: () => null }).pictureOf('a.png')).toBeNull();
    const offline = world();
    offline.fetchImpl.mockRejectedValueOnce(new Error('offline'));
    expect(await offline.pictureOf('a.png')).toBeNull();
    // It is asked for again with the next alert.
    expect(await offline.pictureOf('a.png')).toBe('image of 5');
  });

  it('holds twenty at the most', async () => {
    const { pictureOf, fetchImpl } = world();
    for (let i = 0; i < 21; i += 1) await pictureOf(`${i}.png`);
    await pictureOf('20.png');
    expect(fetchImpl).toHaveBeenCalledTimes(21);
    await pictureOf('0.png');
    expect(fetchImpl).toHaveBeenCalledTimes(22);
  });
});
