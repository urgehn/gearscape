// Adding purchase prices, one item after the other: the dearest gear without one stands first, Enter writes its price down and
// goes on to the next.
import { formatGp, formatNumber } from '../../../shared/format.js';
import { parseAmount } from '../../../shared/trading/amount.js';
import { html } from '../../html.js';
import { itemIcon } from '../itemIcon.js';
import { button } from '../trading/parts.js';
import { gearName, quantityOf } from './card.js';
import { filterOf, listedGear } from './list.js';
import { problemText } from './words.js';

// The gear still to be asked for, in the order it is: what is being typed for stays where it is, and what was skipped comes
// back at the end.
function missingQueue(view, { priceDraft, priceSkipped = [] }) {
  const items = listedGear(view, { gearFilter: 'missing' }).items;
  const place = ({ key }) => (key === priceDraft?.key ? -1 : priceSkipped.indexOf(key) + 1);
  return items.toSorted((a, b) => place(a) - place(b));
}

export const typedPrice = (state, key) => (state.priceDraft?.key === key ? state.priceDraft.text : '');

// What was typed, read back as an amount.
export function readPrice(text, qty) {
  const price = parseAmount(text);
  if (price === null || price < 1) return '1.2m and 850k work too.';
  return qty > 1 ? `${formatNumber(price)} gp each, ${formatGp(price * qty)} for all ${formatNumber(qty)}` : `${formatNumber(price)} gp`;
}

export function missingPrices(view, state) {
  if (filterOf(view, state) !== 'missing' || view.totals.missing === null) return '';
  const [item, ...rest] = missingQueue(view, state);
  if (item === undefined) return '';
  const { key, name, qty } = item;
  const typed = typedPrice(state, key);
  const { gearProblem } = state;
  const problem = gearProblem?.field === 'missing' && gearProblem.key === key ? html`<span class="form-error" role="alert">${problemText(gearProblem.code)}</span>` : '';
  const on = { small: true, data: { key } };
  return html`<section class="card gear-add"><div class="gear-look-top"><h2 class="card-title">Add purchase prices</h2><span class="gear-add-rest">${rest.length === 0 ? 'This is the last one' : `${formatNumber(rest.length)} more after this one`}</span></div>
      <div class="gear-add-item">${itemIcon(item)}<div class="gear-look-body"><div class="gear-look-head">${gearName(key, name, 'add')}${quantityOf(qty)}</div><div class="gear-look-why">Worth about ${formatGp(view.items[key].value)} now${qty > 1 ? `, ${formatGp(item.price)} each` : ''}</div></div></div>
      <div class="gear-form"><label class="gear-field">Paid each (gp)<input type="text" inputmode="decimal" class="input-full" id="gear-price" data-input="gear-price" data-enter="gear-price-save" data-key="${key}" autocomplete="off" spellcheck="false" value="${typed}"></label>${[
        button('gear-price-save', 'Save', { ...on, primary: true }),
        button('gear-price-mark', "I didn't buy this", { ...on, id: 'gear-price-drop', data: { key, cost: 'drop' } }),
        button('gear-price-mark', "I don't remember", { ...on, id: 'gear-price-forgotten', data: { key, cost: 'forgotten' } }),
        rest.length === 0 ? '' : button('gear-price-skip', 'Skip', on),
      ]}</div><div class="gear-form-note">${problem}<span class="gear-hint" id="gear-price-read">${readPrice(typed, qty)}</span></div></section>`;
}
