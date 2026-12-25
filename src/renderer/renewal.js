// Keeps the view on screen in step with the clock. A view is loaded again when an event says that
// its data changed (reloadOn). One that shows how old its data is changes without any event: the
// ages go on, and data past its time is only asked for when a view asks. Such a view says
// `renews: true`, and is loaded again every RENEW_MS for as long as it is on screen in a window that
// can be seen. One that shows what must not be shown past a certain time says until when
// (expiresAt(data) → ms or null), and is loaded again at that time.
//
// It is a plain reload (loader.js), so all that holds for one holds here: whether anything is
// downloaded is up to the dataset registry, its times to live and its pauses after a failure, and
// what a download brings reaches the page by the data-status event as ever. Nothing here names a DOM
// element or a global, as in loader.js.

// Ages are shown in whole minutes. Half a minute keeps them right to the minute, and leaves room to
// pass over one turn without any age standing still for longer than that.
export const RENEW_MS = 30 * 1000;
// How long an open dropdown holds up what is to be drawn over data that has run out.
const RAN_OUT_MS = 5 * 1000;
// Data is asked for again this long after its time: the main process judges it by a clock of its own,
// which can be some milliseconds behind. What had run out by the time it was drawn is asked for sooner
// than the next turn as well.
const CLOCK_MS = 50;
const AGAIN_MS = 1000;

//   loader      the loader of the page (createLoader)
//   isHidden()  whether the window cannot be seen: minimised, hidden or covered
//   isBusy()    whether the page is in a state that a rewrite would take from the user, who is then
//               left in it once: a turn is passed over, or what a load brings is not drawn
// → { navigated(), defers(), drawn(), visibilityChanged(), holds() }. To be called: navigated() after
// every navigation of the loader, defers() before anything is drawn that the user did not ask for,
// drawn() after everything that was, visibilityChanged() whenever isHidden() may answer differently.
// There is one timer at the most, whatever is called.
export function createRenewal({ loader, isHidden, isBusy, now = Date.now, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout }) {
  let timer = null;
  let due = 0; // when the turn that is waited for comes
  let passed = false; // whether the user was left in it since something was last drawn
  let held = false; // whether that still goes on: it does until the next turn

  const renews = () => loader.shown().view?.renews === true;

  // Drops the wait that runs, and starts the next one where the view on screen is to be renewed.
  function wait(ms = RENEW_MS) {
    if (timer !== null) clearTimeoutImpl(timer);
    due = now() + ms;
    timer = renews() && !isHidden() ? setTimeoutImpl(renew, ms) : null;
  }

  function bringForward(ms) {
    if (timer !== null && now() + ms < due) wait(ms);
  }

  // Brings the turn forward to when the data runs out, or to `late` ms from now where it has.
  function mindExpiry(late) {
    const { view, data } = loader.shown();
    const until = data === null ? null : view?.expiresAt?.(data) ?? null;
    if (until !== null) bringForward(until > now() ? until - now() + CLOCK_MS : late);
  }

  function leave(on) {
    passed = on;
    held = on;
  }

  function renew() {
    const passes = isBusy() && !passed;
    held = false;
    if (passes) leave(true);
    else loader.reload();
    wait();
    mindExpiry(passes ? RAN_OUT_MS : RENEW_MS);
  }

  return {
    navigated() {
      leave(false);
      wait();
    },
    // Whether what a load brought is not to be drawn now: the user has opened a dropdown since the
    // load began. It is loaded again at the next turn, a few seconds later, and drawn then.
    defers() {
      if (timer === null || !isBusy() || (passed && !held)) return false;
      if (!held) {
        leave(true);
        bringForward(RAN_OUT_MS);
      }
      return true;
    },
    drawn() {
      leave(false);
      mindExpiry(AGAIN_MS);
    },
    visibilityChanged() {
      leave(false);
      // What stood still while nobody could see it is brought up to date at once.
      if (renews() && !isHidden()) loader.reloadSoon();
      wait();
      mindExpiry(RENEW_MS);
    },
    // Whether a reload that data brings is better left to the turn that is to come.
    holds: () => timer !== null && isBusy(),
  };
}
