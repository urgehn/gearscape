// Shows a notification of the operating system and says whether it came through.

import { inLog } from '../inLog.js';

const WAIT_MS = 5000;

// Notification: Electron's class. onClick({ itemId }): the player clicked one.
// → notify({ itemId, title, body }) → Promise of whether it was shown.
export function createNotifier({ Notification, icon, onClick, waitMs = WAIT_MS }) {
  // A notification nobody holds on to is collected as garbage, and its click goes unheard.
  const held = new Set();

  return function notify({ itemId, title, body }) {
    if (!Notification.isSupported()) return Promise.resolve(false);
    const notification = new Notification({ title, body, icon, silent: false });
    held.add(notification);
    const drop = () => held.delete(notification);
    notification.on('click', () => {
      drop();
      onClick({ itemId });
    });
    notification.on('close', drop);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), waitMs);
      const settle = (shown) => {
        clearTimeout(timer);
        resolve(shown);
      };
      notification.on('show', () => settle(true));
      notification.on('failed', (_event, error) => {
        console.error('A notification could not be shown:', inLog(error));
        drop();
        settle(false);
      });
      notification.show();
    });
  };
}
