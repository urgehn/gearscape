// The introduction of GE Trading: short points, on the first visit and whenever it is asked for.
import { html } from '../../html.js';
import { button } from './parts.js';

const POINTS = [
  ['Best opportunity', 'The trade that should bring the most gp right now, checked against its last week. The other good ones stand under it, and then the ones to stay away from.'],
  ['You trade in the game', 'PvMCore never trades for you: you put in the offers yourself. They are meant to wait there for hours while you play.'],
  ['PvMCore keeps the books', 'It sees your offers through RuneLite: what you bought, how much is left, what you sold and what you really paid. You fill in nothing, and the next opportunity comes up by itself.'],
  ['Break-even', 'The lowest price that gets your money back after the 2% tax. Below it you lose money.'],
  ['My trades', 'Everything you bought and sold, what you still have and your real profit after tax. Kept on this computer only.'],
  ['Confidence', 'How well past trades support the plan. High is not certain: prices move, and offers may not fill.'],
];

export const intro = () => html`<section class="card getrade-intro" aria-labelledby="getrade-intro-title"><div class="getrade-best-top"><h2 class="card-title" id="getrade-intro-title">How GE Trading works</h2>${button('trading-intro-close', 'Got it', { small: true, primary: true })}</div><ol class="getrade-intro-points">${POINTS.map(([title, text]) => html`<li class="getrade-intro-point"><strong>${title}.</strong> ${text}</li>`)}</ol></section>`;
