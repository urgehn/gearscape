import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { createNotifier } from '../../../src/main/trading/notifier.js';

const ALERT = { itemId: 1, title: 'Item 1', body: 'Buy 50' };

function world({ supported = true, pictureOf } = {}) {
  const made = [];
  class Notification extends EventEmitter {
    static isSupported = () => supported;
    constructor(options) {
      super();
      this.options = options;
      this.show = vi.fn();
      made.push(this);
    }
  }
  const onClick = vi.fn();
  return { made, onClick, notify: createNotifier({ Notification, icon: 'icon.png', onClick, waitMs: 20, ...(pictureOf ? { pictureOf } : {}) }) };
}

describe('the notifier', () => {
  it('shows title, body and icon, and says once the computer did', async () => {
    const { notify, made } = world();
    const shown = notify(ALERT);
    expect(made[0].options).toEqual({ title: 'Item 1', body: 'Buy 50', icon: 'icon.png', silent: false });
    expect(made[0].show).toHaveBeenCalledTimes(1);
    made[0].emit('show', {});
    expect(await shown).toBe(true);
  });

  it('shows the picture of the item, and the icon of the app where that does not come', async () => {
    const pictureOf = vi.fn(async (name) => (name === 'Item 1.png' ? 'the picture' : null));
    const { notify, made } = world({ pictureOf });
    await notify({ ...ALERT, picture: 'Item 1.png' });
    await notify({ ...ALERT, picture: 'Unknown.png' });
    pictureOf.mockRejectedValueOnce(new Error('offline'));
    await notify({ ...ALERT, picture: 'Item 1.png' });
    await notify({ ...ALERT, picture: null });
    expect(made.map(({ options }) => options.icon)).toEqual(['the picture', 'icon.png', 'icon.png', 'icon.png']);
    expect(pictureOf).toHaveBeenCalledTimes(3);
  });

  it('says no when it failed, when nothing is heard of it, and where there are no notifications', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { notify, made } = world();
    const failed = notify(ALERT);
    made[0].emit('failed', {}, 'settings');
    expect(await failed).toBe(false);
    expect(await notify(ALERT)).toBe(false);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();

    const without = world({ supported: false });
    expect(await without.notify(ALERT)).toBe(false);
    expect(without.made).toEqual([]);
  });

  it('answers a click with the item, also long after it was shown', async () => {
    const { notify, made, onClick } = world();
    const shown = notify(ALERT);
    made[0].emit('show', {});
    await shown;
    made[0].emit('click', {});
    expect(onClick).toHaveBeenCalledExactlyOnceWith({ itemId: 1 });
  });
});
