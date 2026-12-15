import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runSplash } from '../../src/renderer/splash.js';

// A stand-in for the #splash element and its two <img> children. No DOM in this
// environment, so the element is faked: it records the listeners added to it,
// whether it was removed, and the src set on each image.
function fakeSplash() {
  const listeners = {};
  const images = {
    '[data-splash-mark]': { src: null, setAttribute(_n, v) { this.src = v; } },
    '[data-splash-wordmark]': { src: null, setAttribute(_n, v) { this.src = v; } },
  };
  const splash = {
    removed: 0,
    remove() { this.removed += 1; },
    querySelector(sel) { return images[sel] ?? null; },
    addEventListener(type, cb) { (listeners[type] ??= []).push(cb); },
    fire(type, event) { (listeners[type] ?? []).forEach((cb) => cb(event)); },
    markSrc() { return images['[data-splash-mark]'].src; },
    wordSrc() { return images['[data-splash-wordmark]'].src; },
  };
  return splash;
}

describe('runSplash', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fills the logo images from the given addresses', () => {
    const splash = fakeSplash();
    runSplash(splash, { mark: 'mark.png', wordmark: 'word.png' });
    expect(splash.markSrc()).toBe('mark.png');
    expect(splash.wordSrc()).toBe('word.png');
  });

  it('removes the overlay at once in a smoke run', () => {
    const splash = fakeSplash();
    runSplash(splash, { mark: 'm', wordmark: 'w', smoke: true });
    expect(splash.removed).toBe(1);
  });

  it('keeps the overlay until its own animation ends, then removes it once', () => {
    const splash = fakeSplash();
    runSplash(splash, { mark: 'm', wordmark: 'w' });
    expect(splash.removed).toBe(0);
    // An animation that ends on a child must not remove it...
    splash.fire('animationend', { target: {} });
    expect(splash.removed).toBe(0);
    // ...only the overlay's own end does.
    splash.fire('animationend', { target: splash });
    expect(splash.removed).toBe(1);
    // A second end, or the fallback, never removes it twice.
    splash.fire('animationend', { target: splash });
    vi.advanceTimersByTime(10000);
    expect(splash.removed).toBe(1);
  });

  it('removes the overlay on a fallback timer if the animation never ends', () => {
    const splash = fakeSplash();
    runSplash(splash, { mark: 'm', wordmark: 'w' });
    expect(splash.removed).toBe(0);
    vi.advanceTimersByTime(3200);
    expect(splash.removed).toBe(1);
  });

  it('does nothing and does not throw when there is no overlay', () => {
    expect(() => runSplash(null, { smoke: true })).not.toThrow();
  });
});
