// View registry: every view of the app, in the order the sidebar lists them.
// The first one is the view the app opens with.
import account from './account.js';
import bank from './bank.js';
import bosses from './bosses.js';
import dashboard from './dashboard.js';
import next from './next.js';
import quests from './quests.js';
import settings from './settings.js';
import skilling from './skilling.js';
import slayer from './slayer.js';

export const VIEWS = [dashboard, account, bank, bosses, slayer, next, quests, skilling, settings];
