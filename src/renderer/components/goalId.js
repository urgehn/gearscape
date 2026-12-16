// The ids of the steps, as the main process takes them (5.9): only these are asked for or put into a
// selector of the page. It lives here, below the views, so the goal focus button (goalPanel.js) and
// Next steps (views/next.js, which re-exports isGoalId) can share it without a component importing a
// view. slayer:current is the one id that is no goal page id but is still asked for.
const GOAL_ID = /^(?:(?:quest|diary|ca|unlock|learn|farm|skill):[a-z0-9 :'(),.&/-]{1,160}|slayer:current)$/;
export const isGoalId = (value) => typeof value === 'string' && GOAL_ID.test(value);
