// Keeps the view on screen in step with the clock. A view is loaded again when an event says that
// its data changed (reloadOn). One that shows how old its data is changes without any event: the
// ages go on, and data past its time is only asked for when a view asks. Such a view says
// `renews: true`, and is loaded again every RENEW_MS for as long as it is on screen in a window that
// can be seen.
//
// It is a plain reload (loader.js), so all that holds for one holds here: whether anything is
// downloaded is up to the dataset registry, its times to live and its pauses after a failure, and
// what a download brings reaches the page by the data-status event as ever. Nothing here names a DOM
// element or a global, as in loader.js.

// Ages are shown in whole minutes, so half a minute keeps every one of them right to the minute.
export const RENEW_MS = 30 * 1000;

//   loader      the loader of the page (createLoader)
//   isHidden()  whether the window cannot be seen: minimised, hidden or covered
//   isBusy()    whether the page is in a state that a rewrite would take from the user: that turn is
//               passed over
// → { navigated(), visibilityChanged() }, to be called after every navigation of the loader and
// whenever isHidden() may answer differently. There is one timer at the most, whatever is called.
export function createRenewal({ loader, isHidden, isBusy, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout }) {
  let timer = null;

  const renews = () => loader.shown().view?.renews === true;

  // Drops the wait that runs, and starts the next one where the view on screen is to be renewed.
  function wait() {
    if (timer !== null) clearTimeoutImpl(timer);
    timer = renews() && !isHidden() ? setTimeoutImpl(renew, RENEW_MS) : null;
  }

  function renew() {
    if (!isBusy()) loader.reload();
    wait();
  }

  return {
    navigated: wait,
    visibilityChanged() {
      // What stood still while nobody could see it is brought up to date at once.
      if (renews() && !isHidden()) loader.reloadSoon();
      wait();
    },
  };
}
