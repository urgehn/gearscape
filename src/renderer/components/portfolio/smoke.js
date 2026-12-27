// What a smoke run does on the Bank page: looks at the list and at a filter of it, opens the first item without a purchase
// price, writes a purchase down and takes it back. For a character that gets no prices it looks for the reason in place of the
// figures. A part that does not come up is logged, which fails the run.
import { SMOKE_REASON_SIGHT } from '../market/question.js';
import { GEAR_ACTIONS, GEAR_INPUTS } from './handlers.js';
import { isWithoutPrices, listedGear } from './list.js';

const CHECK_MS = 5000;
const POLL_MS = 100;
// A price that no record of a seeded profile has.
const PRICE = 1_234_567;

const wait = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

// getContext: gives the context of the moment, as view.smoke() gets it. failed: logs what went wrong.
export async function smokeGear(getContext, failed) {
  const act = (name, dataset = {}) => GEAR_ACTIONS[name](getContext(), dataset);
  const type = (name, value) => GEAR_INPUTS[name](getContext(), value);
  const expectSeen = (selector, what) => {
    if (getContext().seen?.(selector) !== true) failed(`${what} is not shown`);
  };
  // The purchase of the steps, as the open item lists it.
  const written = () => getContext().data?.item?.history.find(({ kind, price }) => kind === 'typed' && price === PRICE);
  const why = () => getContext().state.gearProblem?.code ?? 'no reason given';
  const expectNone = (selector, what) => {
    if (getContext().seen?.(selector) === true) failed(`${what} is shown without prices`);
  };
  const hasPrices = !isWithoutPrices(getContext().data);

  if (hasPrices) {
    // What needs the gear takes longer to work out than the list.
    const until = Date.now() + CHECK_MS;
    while (getContext().data?.needs !== 'ready' && Date.now() < until) {
      await wait(POLL_MS);
      await getContext().reload();
    }
    expectSeen('.gear-top', 'what the gear is worth');
    expectSeen('.gear-look', 'what is worth a look');
    await act('gear-filter', { filter: 'missing' });
    expectSeen('#gear-filter-missing[aria-pressed="true"]', 'the filter that was chosen');
  } else {
    expectSeen(SMOKE_REASON_SIGHT, 'why there are no prices');
    expectNone('.gear-look', 'what is worth a look');
  }
  const { data, state } = getContext();
  const [first] = listedGear(data, state).items;
  if (first === undefined) {
    failed('no gear without a purchase price is listed');
  } else {
    await act('gear-open', { key: first.key });
    expectSeen('#gear-page', 'the page of the item');
    if (hasPrices) {
      expectSeen('#gear-chart-body', 'the price chart of the item');
      if (!((getContext().state.gearChart?.series?.points ?? []).length > 0)) failed('the price history of the item did not come');
    } else {
      expectNone('#gear-chart-body', 'the price chart of the item');
    }

    type('gear-quantity', '1');
    type('gear-each', String(PRICE));
    await type('gear-undated', true);
    await act('gear-record');
    const entry = written();
    if (entry === undefined) {
      failed(`a purchase that was added is not in the list (${why()})`);
    } else {
      expectSeen(`#gear-remove-${entry.id}`, 'the button that removes a purchase');
      await act('gear-remove', { id: entry.id });
      if (written() !== undefined) failed(`a purchase that was removed is still in the list (${why()})`);
    }
    await act('gear-back');
  }
  await act('gear-filter', { filter: 'all' });
  expectSeen('#bank-slots', 'the list of the gear');
}
