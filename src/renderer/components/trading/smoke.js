// What a smoke run does with the trading assistant: takes the recommended trade from its start to its
// result, and looks at every part of the page. A part that does not come up is logged, which fails the run.
import { TRADE_ACTIONS, openTradeOf } from './handlers.js';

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
  expectSeen(`#trading-start-${best.id}`, 'the page of the recommended item');
  await act('trading-start', { item: String(best.id) });
  expectSeen('#trade-buy-quantity', 'the first step of a trade');
  await act('trade-record', { side: 'buy' });
  expectSeen('#trade-sell-quantity', 'the second step of a trade');
  await act('trade-record', { side: 'sell' });
  expectSeen('#trade-reopen', 'the result of a trade');
  const { data, state: shown } = getContext();
  if (openTradeOf(data, shown)?.status !== 'done') failed('a trade that is bought and sold is not finished');
  await act('trading-tab', { tab: 'mine' });
  expectSeen('#trades-item', 'the history of the trades');
  await act('trading-tab', { tab: 'alerts' });
  expectSeen('#alert-toggle', 'the switch of the alerts');
  await act('trading-tab', { tab: 'find' });
}
