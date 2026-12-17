// Badges the Bosses view and the Playstyle view both draw, kept in one place so the two cannot drift.
import { html } from '../html.js';

// A boss's difficulty tier (Easy ... Grandmaster). A boss without a tier gets no badge.
export const tierBadge = (tier) => (typeof tier === 'string' && tier !== '' ? html`<span class="badge badge-blue">${tier}</span>` : '');
