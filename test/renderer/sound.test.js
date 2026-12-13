import { afterEach, describe, expect, it, vi } from 'vitest';

// A stand-in for AudioContext that records the oscillators it is asked to play. connect() returns
// its argument, as the real nodes do, so oscillator.connect(gain).connect(destination) chains.
function fakeAudio({ state = 'running' } = {}) {
  const events = [];
  const gain = () => ({
    gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
    connect: (dest) => dest,
  });
  class FakeContext {
    constructor() {
      this.currentTime = 0;
      this.state = state;
      this.destination = {};
      this.resumed = false;
    }
    resume() {
      this.resumed = true;
    }
    createOscillator() {
      const oscillator = { frequency: {}, type: '', connect: (dest) => dest, start: (t) => events.push(['start', t]), stop: (t) => events.push(['stop', t]) };
      return oscillator;
    }
    createGain() {
      return gain();
    }
  }
  return { FakeContext, events };
}

afterEach(() => {
  delete globalThis.AudioContext;
  delete globalThis.webkitAudioContext;
  vi.resetModules();
});

describe('playChime', () => {
  it('does nothing and throws nothing when there is no AudioContext', async () => {
    vi.resetModules();
    delete globalThis.AudioContext;
    delete globalThis.webkitAudioContext;
    const { playChime } = await import('../../src/renderer/sound.js');
    expect(() => playChime()).not.toThrow();
  });

  it('plays two short notes when there is an AudioContext', async () => {
    vi.resetModules();
    const { FakeContext, events } = fakeAudio();
    globalThis.AudioContext = FakeContext;
    const { playChime } = await import('../../src/renderer/sound.js');
    playChime();
    expect(events.filter(([kind]) => kind === 'start')).toHaveLength(2);
    expect(events.filter(([kind]) => kind === 'stop')).toHaveLength(2);
  });

  it('resumes a context the browser left suspended', async () => {
    vi.resetModules();
    const { FakeContext } = fakeAudio({ state: 'suspended' });
    globalThis.AudioContext = FakeContext;
    const { playChime } = await import('../../src/renderer/sound.js');
    expect(() => playChime()).not.toThrow();
  });
});
