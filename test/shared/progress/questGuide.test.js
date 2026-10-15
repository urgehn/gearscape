// The Optimal quest guide and its notable quest unlocks (stage 3b part 1 plan 5.3), read from the
// fixture pages cut from the saved answer of R1. No count of rows by kind is pinned (plan 2.4).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readGuide, readUnlocks } from '../../../src/shared/progress/questGuide.js';
import { guidePage, unlocksPage } from './data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const names = JSON.parse(readFileSync(path.resolve(HERE, '../../../src/shared/data/quest-names.json'), 'utf8'));

const guide = () => readGuide(guidePage().content, { names });
const rowOf = (page) => guide().rows.find((row) => row.page === page);

describe('questGuide', () => {
  it('questGuide: the rows in the guide\'s order, with their experience and the training markers before them', () => {
    const { rows, problems } = guide();
    expect(problems).toEqual([]);
    // |- data-rowid="Tutorial Island" / |[[Learning the Ropes]] / |''N/A'' / |{{Optimal quest|hitpoints=1154}}
    expect(rows.slice(0, 3)).toEqual([
      { at: 1, kind: 'quest', name: 'Learning the Ropes', page: 'Learning the Ropes', xp: { hitpoints: 1154 }, train: [] },
      { at: 2, kind: 'quest', name: "Cook's Assistant", page: "Cook's Assistant", xp: { cooking: 300 }, train: [] },
      { at: 3, kind: 'quest', name: 'Sheep Shearer', page: 'Sheep Shearer', xp: { crafting: 150 }, train: [] },
    ]);
    expect(rows.map((row) => row.at)).toEqual(rows.map((_, i) => i + 1));
    // {{Optimal quest/train|fletching|10}} stands between The Knight's Sword and The Tourist Trap.
    expect(rowOf('The Tourist Trap')).toMatchObject({ kind: 'quest', xp: { agility: 9300 }, train: [{ skill: 'fletching', level: 10 }] });
    expect(rowOf("Icthlarin's Little Helper")).toMatchObject({
      xp: { agility: 4000, thieving: 4500, woodcutting: 4000 },
      train: [{ skill: 'agility', level: 35 }, { skill: 'prayer', level: 37 }],
    });
    // A row without experience, and a part of Recipe for Disaster by the game's name.
    expect(rowOf("Recipe for Disaster/Another Cook's Quest")).toMatchObject({ kind: 'quest', name: "Recipe for Disaster - Another Cook's Quest", xp: {}, train: [] });
    // The Restless Ghost is written behind a sort key: |data-sort-value="Restless Ghost, The"|[[The Restless Ghost]]
    expect(rowOf('The Restless Ghost')).toMatchObject({ kind: 'quest', name: 'The Restless Ghost', xp: { prayer: 1125 } });
    // Every place is a row once; four unlocks share the page "Balloon transport system", each
    // named by its own words.
    expect(new Set(rows.map((row) => `${row.kind}:${row.name}:${row.tier ?? ''}`)).size).toBe(rows.length);
  });

  it('questGuide: an "Unlock:" row is of kind unlock, and a diary tier of kind diary', () => {
    // |Unlock: [[Stronghold of Security]]
    expect(rowOf('Stronghold of Security')).toMatchObject({ kind: 'unlock', name: 'Stronghold of Security', xp: {} });
    // |Unlock: [[Varrock Museum]] [[Kudos]] / |{{Optimal quest|slayer=3000|mining=3500|crafting=2500}}
    expect(guide().rows.find((row) => row.name === 'Varrock Museum Kudos')).toMatchObject({ kind: 'unlock', page: 'Varrock Museum', xp: { slayer: 3000, mining: 3500, crafting: 2500 } });
    // | Easy [[Ardougne Diary]], and | [[Desert Diary#Easy|Easy Desert Diary]] with its rowspan cells.
    expect(rowOf('Ardougne Diary')).toMatchObject({ kind: 'diary', name: 'Ardougne Diary', tier: 'easy', xp: { agility: 2500 } });
    expect(guide().rows.find((row) => row.page === 'Desert Diary' && row.tier === 'easy')).toMatchObject({ kind: 'diary', xp: { smithing: 22500 } });
    expect(guide().rows.find((row) => row.page === 'Fremennik Diary' && row.tier === 'easy')).toMatchObject({ kind: 'diary', xp: {} });
  });

  it('questGuide: experience written as a product is its value; another value is a problem', () => {
    // |{{Optimal quest|slayer=(7500*10)}}
    expect(guide().rows.some((row) => row.xp.slayer === 75000)).toBe(true);
    const doctored = guidePage().content.replace('{{Optimal quest|cooking=300}}', '{{Optimal quest|cooking=lots}}');
    const { rows, problems } = readGuide(doctored, { names });
    expect(problems).toEqual(['the guide\'s row "Cook\'s Assistant": the experience "lots" of cooking is no number']);
    expect(rows[1].xp).toEqual({});
    expect(readGuide('', { names })).toEqual({ rows: [], problems: ['the guide has no table of quests'] });
  });

  it('questGuide: a notable unlock written "Starting [[X]]" is partial', () => {
    const { byQuest, problems } = readUnlocks(unlocksPage().content, { names });
    expect(problems).toEqual([]);
    // *[[At First Light]] — Unlocks master-tier [[Hunters' Rumours]]
    expect(byQuest.get('at first light')).toEqual([
      { group: 'Skills and training methods', partial: false, text: "Unlocks master-tier Hunters' Rumours", links: ["Hunters' Rumours"] },
    ]);
    // *Starting [[Fallen From Grace]] — Grants access to [[Mortimer]]; completing the quest unlocks …
    // A second bullet of the quest, under Transportation, comes with finishing it.
    expect(byQuest.get('fallen from grace')).toMatchObject([{ group: 'Skills and training methods', partial: true }, { group: 'Transportation', partial: false }]);
    // *Progressing [[The Fremennik Isles]] — Grants access to [[Jatizso]] and [[Neitiznot]]; …
    expect(byQuest.get('fremennik isles')).toMatchObject([
      { group: 'Areas and activities', partial: true, links: ['Jatizso', 'Neitiznot', 'The Fremennik Trials'] },
      // *[[The Fremennik Isles]] — Rewards the [[helm of Neitiznot]]
      { group: 'Equipment and item access', partial: false, text: 'Rewards the helm of Neitiznot', links: ['Helm of Neitiznot'] },
    ]);
    // A quest named in two groups has an entry in each, in page order.
    expect(byQuest.get('dragon slayer ii').map((entry) => entry.group)).toEqual(['Skills and training methods', 'Areas and activities', 'Equipment and item access']);
    // A part of Recipe for Disaster by the game's name.
    expect(byQuest.get('recipe for disaster - evil dave')).toMatchObject([{ partial: false, links: ['Spicy stew'] }]);
    expect(readUnlocks('', { names })).toEqual({ byQuest: new Map(), problems: ['the notable quest unlocks hold no bullet'] });
  });
});
