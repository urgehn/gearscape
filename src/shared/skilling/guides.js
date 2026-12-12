// The wiki's training guide of each skill, as its navigation box names the guides for members
// (Template:Training guides, read on 2026-12-12): a skill that can be trained without membership has a
// guide for each kind of world, any other has one guide for all.

import { skillName } from './tools.js';

const FREE_TO_PLAY = ['cooking', 'crafting', 'firemaking', 'fishing', 'mining', 'prayer', 'runecraft', 'smithing', 'woodcutting'];

// key: the key of a skill that is not trained by fighting. → the title of its guide on the wiki.
export const guideOf = (key) => `${FREE_TO_PLAY.includes(key) ? 'Pay-to-play ' : ''}${skillName(key)} training`;
