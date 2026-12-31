// What a smoke run does with the trading assistant: opens the recommended trade, and looks at what was bought and sold and at
// every other part of the page. A part that does not come up is logged, which fails the run.
import { TRADE_ACTIONS } from './handlers.js';

const CHECK_MS = 5000;
const POLL_MS = 100;

const wait = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

// getContext: gives the context of the moment, as view.smoke() gets it. failed: logs what went wrong.
export async function smokeAssistant(getContext, failed) {
  const act = (name, dataset = {}) => TRADE_ACTIONS[name](getContext(), dataset);
  const expectSeen = (selector, what) => {
    if (getContext().seen?.(selector) !== true) failed(`${what} is not shown`);
  };

  const until = Date.now() + CHECK_MS;
  while (getContext().data?.best?.state === 'checking' && Date.now() < until) {
    await wait(POLL_MS);
    await getContext().reload();
  }
  const { state, best, reason } = getContext().data?.best ?? {};
  if (state !== 'ready') {
    failed(`no trade is recommended (${state}: ${reason})`);
    return;
  }

  await act('trading-pick', { item: String(best.id) });
  expectSeen('#getrade-page', 'the page of the recommended item');
  await act('trading-tab', { tab: 'mine' });
  expectSeen('#trades-items', 'what was traded, item by item');
  expectSeen('#trades-log', 'what was bought and sold');
  await act('trading-tab', { tab: 'alerts' });
  expectSeen('#alert-toggle', 'the switch of the alerts');
  await act('trading-tab', { tab: 'find' });
}
