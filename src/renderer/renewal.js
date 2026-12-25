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
// How long an open dropdown holds up the load of a view whose data has run out.
export const RAN_OUT_MS = 5 * 1000;

//   loader      the loader of the page (createLoader)
//   isHidden()  whether the window cannot be seen: minimised, hidden or covered
//   isBusy()    whether the page is in a state that a rewrite would take from the user: one turn is
//               then passed over, and no more than one in a row
// → { navigated(), drawn(), visibilityChanged(), holds() }. The first three are to be called after
// every navigation of the loader, whenever it has drawn a view, and whenever isHidden() may answer
// differently. There is one timer at the most, whatever is called.
export function createRenewal({ loader, isHidden, isBusy, now = Date.now, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout }) {
  let timer = null;
  let due = 0; // when the turn that is waited for comes
  let passed = false; // whether the last turn was passed over, since the view was opened or seen again

  const renews = () => loader.shown().view?.renews === true;

  // Until when what is on screen holds good, or null.
  function expiry() {
    const { view, data } = loader.shown();
    return data === null ? null : view?.expiresAt?.(data) ?? null;
  }

  // Drops the wait that runs, and starts the next one where the view on screen is to be renewed.
  function wait(ms = RENEW_MS) {
    if (timer !== null) clearTimeoutImpl(timer);
    due = now() + ms;
    timer = renews() && !isHidden() ? setTimeoutImpl(renew, ms) : null;
  }

  // Brings the turn forward to the time at which what is on screen runs out. What has run out already
  // when it is drawn waits for its turn.
  function drawn() {
    const until = expiry();
    if (timer !== null && until !== null && until > now() && until < due) wait(until - now());
  }

  function renew() {
    passed = isBusy() && !passed;
    if (!passed) loader.reload();
    const until = expiry();
    wait(passed && until !== null && until <= now() ? RAN_OUT_MS : RENEW_MS);
    drawn();
  }

  return {
    navigated() {
      passed = false;
      wait();
    },
    drawn,
    visibilityChanged() {
      passed = false;
      // What stood still while nobody could see it is brought up to date at once.
      if (renews() && !isHidden()) loader.reloadSoon();
      wait();
      drawn();
    },
    // Whether a reload that data brings is better left to the turn that is to come.
    holds: () => timer !== null && isBusy(),
  };
}
