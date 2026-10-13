// Empty state: what a view shows in place of data it does not have. It says
// what is missing and, where the user can do something about it, how.

import { html } from '../html.js';

// title and text: strings, or markup built with html. action: optional markup
// built with html, such as a button or a small form.
export function emptyState(title, text, action) {
  return html`<div class="empty-state"><div class="empty-title">${title}</div><div class="empty-desc">${text}</div>${
    action ? html`<div class="empty-action">${action}</div>` : ''
  }</div>`;
}
