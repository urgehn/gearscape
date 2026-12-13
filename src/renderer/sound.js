// A short chime for when the active account finishes something (the completion-sound feature).
// It is synthesised with the Web Audio API, so the app ships no audio file — the page's content
// security policy allows no media anyway. Guarded throughout: where there is no AudioContext (a
// test, or a stripped-down runtime) playing does nothing and throws nothing.

const audioCtorOf = () => globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null;
let context = null;

// The one audio context, made on first use: a page may open one only after the user has acted, and
// a completion only ever happens well after the app is in use. null where the API is missing.
function audio() {
  const Ctor = audioCtorOf();
  if (Ctor === null) return null;
  if (context === null) context = new Ctor();
  return context;
}

// Two short sine notes, the second a little higher: a gentle "done" cue. Each note is shaped by a
// quick attack and a smooth decay so it starts and ends without a click.
export function playChime() {
  const ctx = audio();
  if (ctx === null) return;
  // A page may keep its context suspended until the user acts; resume returns a promise whose
  // rejection is of no interest and must not become an unhandled rejection.
  if (ctx.state === 'suspended') Promise.resolve(ctx.resume?.()).catch(() => {});
  const now = ctx.currentTime;
  // [offset in seconds, frequency in hertz]
  for (const [offset, frequency] of [[0, 660], [0.12, 880]]) {
    const start = now + offset;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.18, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.3);
  }
}
