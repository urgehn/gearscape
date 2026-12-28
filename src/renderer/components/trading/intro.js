// The introduction of GE Trading: seven short points, on the first visit and whenever it is asked for.
import { html } from '../../html.js';
import { button } from './parts.js';

const POINTS = [
  ['Best trade', 'The trade that should bring the most gp right now, checked against its last 24 hours. If none brings the least profit you set, there is none. Then the best move is to wait.'],
  ['Start trade', 'Makes a page for that trade. GearScape never trades for you: you put in the offers in the game.'],
  ['Write down what you bought', 'How many, and the price you paid. In several goes if it takes that.'],
  ['Break-even', 'The lowest price that gets your money back after the 2% tax. Below it you lose money.'],
  ['Write down what you sold', 'You see at once what you earned.'],
  ['My trades', 'The trades you write down and your real profit. Kept on this computer only.'],
  ['Confidence', 'How well past trades support the plan. High is not certain: prices move, and offers may not fill.'],
];

export const intro = () => html`<section class="card getrade-intro" aria-labelledby="getrade-intro-title"><div class="getrade-best-top"><h2 class="card-title" id="getrade-intro-title">How GE Trading works</h2>${button('trading-intro-close', 'Got it', { small: true, primary: true })}</div><ol class="getrade-intro-points">${POINTS.map(([title, text]) => html`<li class="getrade-intro-point"><strong>${title}.</strong> ${text}</li>`)}</ol></section>`;
