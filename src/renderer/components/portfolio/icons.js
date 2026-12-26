// The line icons of the portfolio, drawn as those of the rest of the app: strokes in the color of the text beside them.
// Each says nothing by itself: what it stands for is told where it is used.
import { html, raw } from '../../html.js';

const icon = (paths, size = 16) =>
  html`<svg class="gear-icon" width="${size}" height="${size}" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${raw(paths)}</svg>`;

export const ICONS = Object.freeze({
  // The chest of the bank, as in the sidebar; a backpack; a body in armor; two swords.
  bank: icon('<rect x="2.5" y="7" width="13" height="8.5" rx="1"/><path d="M2.5 7c0-2.2 1.8-4 4-4h5c2.2 0 4 1.8 4 4"/><path d="M2.5 10h13"/><path d="M8 9.25h2v2.5H8z"/>'),
  carried: icon('<path d="M4 8.5C4 5.7 6.2 4 9 4s5 1.7 5 4.5v6c0 .6-.4 1-1 1H5c-.6 0-1-.4-1-1z"/><path d="M7 4V3.2C7 2.5 7.6 2 8.3 2h1.4c.7 0 1.3.5 1.3 1.2V4"/><path d="M6.5 11h5v4.5h-5z"/>'),
  worn: icon('<path d="M6 2.5 2.5 4.5l1 4 1.8-.6v7.6h7.4V7.9l1.8.6 1-4L12 2.5c-.6 1.2-1.7 1.8-3 1.8s-2.4-.6-3-1.8z"/>'),
  fight: icon('<path d="M3 3l8.5 8.5M3 3h2.4l7 7M3 3v2.4l7 7"/><path d="M15 3l-3.6 3.6M15 3h-2.4L9.8 5.8M15 3v2.4l-2.8 2.8"/><path d="M13.6 10.4l-3.2 3.2M12.8 12.8l2.2 2.2M4.4 10.4l3.2 3.2M5.2 12.8 3 15"/>'),
  up: icon('<path d="M9 14.5v-11M4.5 8 9 3.5 13.5 8"/>', 12),
  down: icon('<path d="M9 3.5v11M4.5 10 9 14.5 13.5 10"/>', 12),
  flat: icon('<path d="M3.5 9h11"/>', 12),
});
