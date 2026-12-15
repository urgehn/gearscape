// The opening animation. A full-screen overlay (#splash in index.html) sits over the app and
// animates the logo — the mark scales and glows in, a light sweeps across it, the wordmark rises
// in — then the whole overlay lifts and fades out to reveal the app underneath. All of the motion
// is in splash.css; this module only fills the two logo images (the overlay ground is painted from
// the HTML, so there is no flash before the images arrive) and removes the overlay once its own
// animation ends.
//
// The overlay is decorative and pointer-events:none, so it never traps the user. If the
// animationend event is ever missed, a fallback timer removes it anyway; a smoke run removes it at
// once, with no delay, so the view sweep is untouched.

const FALLBACK_MS = 3200;

// splash: the #splash element (or null). mark/wordmark: the image addresses. smoke: remove at once.
// Returns a function that forces the overlay away (used by the fallback and available to callers).
export function runSplash(splash, { mark, wordmark, smoke = false } = {}) {
  if (!splash) return () => {};

  if (mark) splash.querySelector('[data-splash-mark]')?.setAttribute('src', mark);
  if (wordmark) splash.querySelector('[data-splash-wordmark]')?.setAttribute('src', wordmark);

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    splash.remove();
  };

  if (smoke) {
    finish();
    return finish;
  }

  // Only the overlay's own animation ends the splash; a child animation ending bubbles up too.
  splash.addEventListener('animationend', (event) => {
    if (event.target === splash) finish();
  });
  setTimeout(finish, FALLBACK_MS);

  return finish;
}
