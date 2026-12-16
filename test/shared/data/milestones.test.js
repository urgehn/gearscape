// The table of account unlocks, milestones.json (stage 3b part 1 plan D17, D18 and 5.5), and its
// validator. Every leaf of a row's requirement trees is held to a quote of a saved wiki page; the
// shipped table is held to the fixture pages here (the lead sections of the milestone pages, the
// page "Unlockable content" and the notable quest unlocks) and to every saved page by
// scripts/data/validate-curated.mjs. The doctored rows below quote the fixture pages.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tables } from '../../../src/shared/data/index.js';
import { MILESTONE_KINDS, MILESTONE_TAGS, validateMilestones } from '../../../src/shared/data/validate.js';
import { readQuestList } from '../../../src/shared/progress/quests.js';
import { milestoneLeads, questListHtml, questRows, unlockableContent, unlocksPage } from '../progress/data.js';
import { index } from '../setup/data.js';
import { fullTable } from './fullTables.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const json = (file) => JSON.parse(readFileSync(path.resolve(HERE, '../../../src/shared/data', file), 'utf8'));
// The table as it ships (stripped of its quotes) and the whole table with them put back from the
// evidence sidecar: every leaf's quote is held to a saved page, so the checks need the whole table.
const stripped = json('milestones.json');
const shipped = fullTable('milestones');
const questNameTable = json('quest-names.json');
const bossKeys = json('boss-keys.json');
const WIKI = 'https://oldschool.runescape.wiki/w/';

const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const skill = (name, level) => ({ t: 'skill', skill: name, level });
const item = (...names) => ({ t: 'item', names });

// The saved pages of the fixtures a quote may stand on, by title: the lead sections (also under
// each title the wiki led from), "Unlockable content" and the notable quest unlocks.
const fixturePages = () => new Map([
  ...[...milestoneLeads()].map(([title, page]) => [title, page.content]),
  ['Unlockable content', unlockableContent()],
  [unlocksPage().title, unlocksPage().content],
]);
// The quests a leaf may name, from the fixtures: the pages of the quest rows and of the quest
// list's rows, and the game's names of quest-names.json.
const fixtureQuests = () => [...new Set([
  ...questRows().map((row) => row.page_name),
  ...[...readQuestList(questListHtml(), { names: questNameTable }).rows.values()].map((row) => row.page),
  ...questNameTable.rows.map((row) => row.game),
])];
// Two of the names under which the Account Data Exporter writes its Slayer unlocks
// (ade_SlayerBuilder.java of the saved data): enough for the rows that name them.
const UNLOCK_NAMES = ['superiorMonsters', 'slayerHelmet'];
const data = (more = {}) => ({ pages: fixturePages(), questNames: fixtureQuests(), bossKeys, slayerUnlockNames: UNLOCK_NAMES, index: index(), ...more });

// A row written for the test on the fixture lead of Barrows gloves, which it quotes.
const gloves = (more = {}) => ({
  id: 'barrows-gloves',
  name: 'Barrows gloves',
  page: 'Barrows gloves',
  kind: 'equipment',
  requires: { t: 'all', of: [quest('Recipe for Disaster'), { t: 'gp', amount: 130000 }] },
  have: item('Barrows gloves'),
  weight: 5,
  tags: ['melee', 'ranged', 'magic'],
  evidence: [
    { page: 'Barrows gloves', quote: 'Barrows gloves are gloves that can be purchased for 130,000 coins' },
    { page: 'Barrows gloves', quote: 'after completing the entire Recipe for Disaster quest' },
  ],
  validated: true,
  source: `${WIKI}Barrows_gloves`,
  ...more,
});
const tableOf = (...rows) => ({ generatedAt: '2026-10-15', estimate: ['weight', 'tags'], rows });
const rowOf = (id) => shipped.rows.find((row) => row.id === id);
const leavesOf = (req) => (req === null ? [] : req.t === 'all' || req.t === 'any' ? req.of.flatMap(leavesOf) : [req]);

describe('milestones.json', () => {
  it('milestones: the shipped table has the shape of 5.5, unique ids, and only kinds and tags of the list', () => {
    expect(tables.milestones).toEqual(stripped);
    expect(Object.keys(shipped)).toEqual(['generatedAt', 'about', 'estimate', 'rows']);
    // weight and tags are the table's judgement, provenance ESTIMATE, and the table says so.
    expect(shipped.estimate).toEqual(['weight', 'tags']);
    expect(shipped.about).toMatch(/provenance ESTIMATE/);
    expect(validateMilestones(shipped, { bossKeys })).toEqual([]);

    // About seventy rows (D17): 68, by kind as below.
    expect(shipped.rows).toHaveLength(68);
    for (const row of shipped.rows) {
      expect(Object.keys(row), row.id).toEqual(['id', 'name', 'page', 'kind', 'requires', 'have', 'weight', 'tags', 'evidence', 'validated', 'source']);
      expect(MILESTONE_KINDS, row.id).toContain(row.kind);
      expect(row.tags.every((tag) => MILESTONE_TAGS.includes(tag)), row.id).toBe(true);
      expect(Number.isInteger(row.weight) && row.weight >= 1 && row.weight <= 5, row.id).toBe(true);
      expect(row.evidence.length, row.id).toBeGreaterThan(0);
    }
    expect(new Set(shipped.rows.map((row) => row.id)).size).toBe(68);
    expect(MILESTONE_KINDS.map((kind) => shipped.rows.filter((row) => row.kind === kind).length)).toEqual([6, 7, 19, 4, 5, 13, 9, 5]);
    expect(MILESTONE_KINDS).toEqual(['prayer', 'cape', 'equipment', 'slayer', 'spell', 'transport', 'access', 'other']);
    expect(MILESTONE_TAGS).toEqual(['melee', 'ranged', 'magic', 'prayer', 'slayer', 'transport', 'money', 'qol']);

    // The rows D17 names, where R5, R6 or the sources of Getting there brought their pages.
    for (const id of [
      'protect-from-melee', 'piety', 'rigour', 'augury', 'preserve', 'fire-cape', 'infernal-cape', 'god-capes', 'quest-point-cape', 'avas-accumulator', 'avas-assembler',
      'barrows-gloves', 'dragon-defender', 'fighter-torso', 'berserker-ring-i', 'imbued-heart', 'ferocious-gloves', 'slayer-helmet-i', 'malevolent-masquerade',
      'bigger-and-badder', 'ring-bling', 'herb-sack', 'ancient-magicks', 'lunar-spellbook', 'vengeance', 'ice-barrage', 'thralls', 'fairy-rings', 'spirit-trees',
      'ardougne-cloak-1', 'explorers-ring-2', 'morytania-legs-3', 'kandarin-headgear-1', 'radas-blessing-4', 'royal-seed-pod', 'slayer-ring-eternal', 'god-wars-dungeon',
      'warriors-guild', 'myths-guild', 'bonecrusher', 'ornate-rejuvenation-pool', 'book-of-the-dead', 'zenyte-shard',
    ]) expect(rowOf(id), id).toBeDefined();
    // Every row but one is validated. Thralls: the Magic level of the resurrection spells (38) stands
    // in a column of the Arceuus spellbook's table without the word Magic, and the page Thrall's lead
    // names no level, so no quote names it and the app does not read the row.
    expect(shipped.rows.filter((row) => !row.validated).map((row) => row.id)).toEqual(['thralls']);
    expect(leavesOf(rowOf('thralls').requires)).toContainEqual(skill('magic', 38));

    // Every mark of "I have this" in a tree is the mark of a row (D10): the activity, the scrolls,
    // the Ring bling unlock and the pool, which no sync can see.
    const marks = [...new Set(shipped.rows.flatMap((row) => [...leavesOf(row.requires), ...leavesOf(row.have)]).filter((leaf) => leaf.t === 'unlock').map((leaf) => leaf.id))];
    expect(marks).toEqual([
      'progress:milestone:knight-waves-training-ground', 'progress:milestone:rigour', 'progress:milestone:augury', 'progress:milestone:preserve',
      'progress:milestone:ring-bling', 'progress:milestone:ornate-rejuvenation-pool',
    ]);
    // The Slayer unlocks are the exporter's: Bigger and Badder and Malevolent masquerade.
    const unlocks = shipped.rows.flatMap((row) => [...leavesOf(row.requires), ...leavesOf(row.have)]).filter((leaf) => leaf.t === 'slayerUnlock');
    expect([...new Set(unlocks.map((leaf) => `${leaf.key}: ${leaf.text}`))]).toEqual(['superiorMonsters: Bigger and Badder', 'slayerHelmet: Malevolent masquerade']);
  });

  it('milestones: the trees of a few rows, as their pages state them', () => {
    // Barrows gloves: the whole of Recipe for Disaster and 130,000 coins; had by the gloves found.
    expect([rowOf('barrows-gloves').requires, rowOf('barrows-gloves').have]).toEqual([
      { t: 'all', of: [quest('Recipe for Disaster'), { t: 'gp', amount: 130000 }] }, item('Barrows gloves'),
    ]);
    // Piety: the levels, King's Ransom and the Knight Waves Training Grounds, which only the user
    // can confirm (the row's mark of that activity); had once all of it is met (have null).
    expect(rowOf('piety').requires).toEqual({
      t: 'all',
      of: [skill('prayer', 70), skill('defence', 70), quest("King's Ransom"), { t: 'unlock', id: 'progress:milestone:knight-waves-training-ground', text: 'The Knight Waves Training Grounds completed', quoted: 'Knight Waves Training Grounds' }],
    });
    expect(rowOf('piety').have).toBeNull();
    // Fairy rings: Fairytale I, Fairytale II started, and a staff or the elite Lumbridge & Draynor Diary.
    expect(rowOf('fairy-rings').requires).toEqual({
      t: 'all',
      of: [quest('Fairytale I - Growing Pains'), quest('Fairytale II - Cure a Queen', 'partial'), { t: 'any', of: [item('Dramen staff'), item('Lunar staff'), { t: 'diary', area: 'Lumbridge & Draynor', tier: 'elite' }] }],
    });
    // The fire cape: a kill of TzTok-Jad (boss-keys.json); had by the cape, or by the infernal cape
    // it is given up for.
    expect([rowOf('fire-cape').requires, rowOf('fire-cape').have]).toEqual([{ t: 'kc', boss: 'tztok-jad', n: 1 }, { t: 'any', of: [item('Fire cape'), item('Infernal cape')] }]);
    // The Warriors' Guild and the Dragon defender (the review of the built work, finding 4): "a
    // combined Attack and Strength level of at least 130 (or level 99 in either skill)", which the
    // sync answers from its levels, as a sum of levels and not as a line only the user can confirm.
    const guild = { t: 'any', of: [skill('attack', 99), skill('strength', 99), { t: 'skillSum', skills: ['attack', 'strength'], level: 130 }] };
    expect(rowOf('warriors-guild').requires).toEqual(guild);
    expect(rowOf('dragon-defender').requires).toEqual(guild);
    // The Quest point cape (finding 5): "completed all quests (excluding miniquests)", every quest.
    expect([rowOf('quest-point-cape').requires, rowOf('quest-point-cape').have]).toEqual([{ t: 'allQuests' }, item('Quest point cape')]);
    // A Slayer unlock is had by the exporter's slayer.unlocks; the points only the user can say.
    expect([rowOf('bigger-and-badder').requires, rowOf('bigger-and-badder').have]).toEqual([{ t: 'manual', text: '50 Slayer reward points' }, { t: 'slayerUnlock', key: 'superiorMonsters', text: 'Bigger and Badder' }]);
  });

  it('milestones: the rows whose pages are among the fixtures pass against them', () => {
    const pages = fixturePages();
    const onFixtures = (row) => pages.has(row.page) && row.evidence.every((entry) => pages.has(entry.page));
    // The rows that quote a page of Getting there's sources (sources_0.json, which the fixtures do not
    // hold whole) are held to it by validate-curated.mjs alone.
    expect(shipped.rows.filter((row) => !onFixtures(row)).map((row) => row.id)).toEqual([
      'ancient-magicks', 'lunar-spellbook', 'vengeance', 'thralls', 'spirit-trees', 'royal-seed-pod', 'ectophial', 'gnome-glider', 'eagle-transport-system',
      'balloon-transport-system', 'drakans-medallion', 'kharedsts-memoirs',
    ]);
    const held = shipped.rows.filter(onFixtures);
    expect(held).toHaveLength(56);
    expect(validateMilestones({ ...shipped, rows: held }, data())).toEqual([]);
    // Held so, a quote moved to the wrong page is found.
    const moved = held.map((row) => (row.id === 'piety' ? { ...row, evidence: [{ ...row.evidence[0], page: 'Chivalry' }] } : row));
    expect(validateMilestones({ ...shipped, rows: moved }, data())).toEqual(['row "piety": the page "Chivalry" does not hold the quote given for it']);
  });
});

describe('validateMilestones', () => {
  it('milestones: a row written on a fixture page passes, and so does it without the data it is held to', () => {
    expect(validateMilestones(tableOf(gloves()), data())).toEqual([]);
    expect(validateMilestones(tableOf(gloves()), {})).toEqual([]);
    // A gate: had once what it needs is met (D18).
    const zanaris = {
      ...gloves(),
      id: 'zanaris',
      name: 'Zanaris',
      page: 'Zanaris',
      kind: 'access',
      requires: quest('Lost City'),
      have: null,
      weight: 2,
      tags: ['transport'],
      evidence: [{ page: 'Unlockable content', quote: '|Zanaris||||Lost City quest||' }],
      source: `${WIKI}Zanaris`,
    };
    expect(validateMilestones(tableOf(gloves(), zanaris), data())).toEqual([]);
  });

  it('milestones: validateMilestones finds each problem on a doctored row', () => {
    const say = (row, more = {}) => validateMilestones(tableOf(row), data(more));

    // A quote not on its page.
    expect(say(gloves({ evidence: [...gloves().evidence, { page: 'Barrows gloves', quote: 'Barrows gloves are worn by every player' }] }))).toEqual([
      'row "barrows-gloves": the page "Barrows gloves" does not hold the quote given for it',
    ]);
    // validated: true with a leaf named in no quote.
    const higher = gloves({ requires: { t: 'all', of: [...gloves().requires.of, skill('defence', 99)] } });
    expect(say(higher)).toEqual(['row "barrows-gloves": no quote names defence 99']);
    // validated: false with every leaf named; and validated: false where a leaf is not named is sound.
    expect(say(gloves({ validated: false }))).toEqual(['row "barrows-gloves": every quote holds and names every leaf, so the row must say validated: true']);
    expect(say({ ...higher, validated: false })).toEqual([]);
    // An unknown quest (also named in no quote).
    const catastrophe = gloves({ requires: quest('Recipe for Catastrophe'), validated: false });
    expect(say(catastrophe)).toEqual(['row "barrows-gloves": the quest "Recipe for Catastrophe" is no quest of the quest bucket or the quest list']);
    // An unknown Slayer unlock key, and one the exporter writes.
    const unlock = (key) => gloves({ requires: { t: 'slayerUnlock', key, text: 'Bigger and Badder' }, validated: false });
    expect(say(unlock('testUnlock'))).toEqual(['row "barrows-gloves": the Slayer unlock "testUnlock" is no unlock the Account Data Exporter writes']);
    expect(say(unlock('superiorMonsters'))).toEqual([]);
    // An unknown item: held to the index where it is whole (complete), as the fixture slices are not.
    const nothing = gloves({ have: item('Test Nothing'), validated: false });
    expect(say(nothing)).toEqual([]);
    expect(say(nothing, { complete: true })).toEqual(['row "barrows-gloves": no item of the item index is called "Test Nothing"']);
    expect(say(gloves(), { complete: true })).toEqual([]);
    // A sum of levels of one skill, or of a skill twice, is none; one named in no quote is found.
    const sum = (skills, level) => gloves({ requires: { t: 'skillSum', skills, level }, validated: false });
    const SUM_PROBLEM = 'row "barrows-gloves": requires: a sum of levels names two skills or more, each once, and a level the levels can add up to';
    expect(say(sum(['attack'], 99))).toEqual([SUM_PROBLEM]);
    expect(say(sum(['attack', 'attack'], 130))).toEqual([SUM_PROBLEM]);
    expect(say(sum(['attack', 'strength'], 199))).toEqual([SUM_PROBLEM]);
    expect(say(sum(['attack', 'strength'], 130))).toEqual([]);
    expect(say({ ...sum(['attack', 'strength'], 130), validated: true })).toEqual(['row "barrows-gloves": no quote names attack and strength 130 combined']);
    // A duplicate id.
    expect(validateMilestones(tableOf(gloves(), gloves()), data())).toEqual(['row "barrows-gloves": the id stands twice']);
  });

  it('milestones: a quote on a page that is not saved, a row whose page is not saved, and no quote at all are problems', () => {
    const say = (row) => validateMilestones(tableOf(row), data());
    expect(say(gloves({ evidence: [{ page: 'Test Page', quote: 'Test words' }] }))).toEqual([
      'row "barrows-gloves": the page "Test Page" is not saved',
      'row "barrows-gloves": no quote names the quest "Recipe for Disaster"',
      'row "barrows-gloves": no quote names 130,000 coins',
      'row "barrows-gloves": no quote names the item "Barrows gloves"',
    ]);
    expect(say(gloves({ page: 'Test Page', source: `${WIKI}Test_Page` }))).toEqual(['row "barrows-gloves": its page "Test Page" is not saved']);
    expect(say(gloves({ evidence: [] }))).toEqual([
      'row "barrows-gloves": no quote names the quest "Recipe for Disaster"',
      'row "barrows-gloves": no quote names 130,000 coins',
      'row "barrows-gloves": no quote names the item "Barrows gloves"',
      'row "barrows-gloves": validated: true needs a quote of a saved page',
    ]);
  });

  it('milestones: each leaf is named by its own words in one quote', () => {
    const page = 'Piety';
    const piety = (requires, quote) => ({
      ...gloves(), id: 'piety', name: 'Piety', page, kind: 'prayer', requires, have: null, tags: ['prayer'], source: `${WIKI}Piety`,
      evidence: [{ page, quote }],
    });
    const KNIGHTS = 'To gain access to this prayer, players must complete the quest King\'s Ransom and the Knight Waves Training Grounds activity, along with having level 70 Defence and 70 Prayer.';
    const waves = { t: 'unlock', id: 'progress:milestone:piety', text: 'The Knight Waves Training Grounds completed', quoted: 'Knight Waves Training Grounds' };
    expect(validateMilestones(tableOf(piety({ t: 'all', of: [skill('prayer', 70), skill('defence', 70), quest("King's Ransom"), waves] }, KNIGHTS)), data())).toEqual([]);
    // A level and a skill named apart, in two quotes, name no leaf.
    const apart = { ...piety(skill('prayer', 70), KNIGHTS), evidence: [{ page, quote: 'having level 70 Defence' }, { page, quote: 'Piety is the third highest level Prayer' }] };
    expect(validateMilestones(tableOf(apart), data())).toEqual(['row "piety": no quote names prayer 70']);
    // A diary by its area and tier, a Combat Achievement tier by its name, a kill by the boss's name
    // (boss-keys.json), a Slayer unlock and a manual line by their words.
    const named = (requires, quotePage, quote) => validateMilestones(tableOf({ ...piety(requires, ''), evidence: [{ page: quotePage, quote }] }), data());
    expect(named({ t: 'diary', area: 'Ardougne', tier: 'easy' }, 'Ardougne cloak 1', 'The Ardougne cloak 1 is a reward from completing the easy Ardougne Diary')).toEqual([]);
    expect(named({ t: 'diary', area: 'Ardougne', tier: 'hard' }, 'Ardougne cloak 1', 'The Ardougne cloak 1 is a reward from completing the easy Ardougne Diary')).toEqual([
      'row "piety": no quote names the hard Ardougne Diary',
    ]);
    expect(named({ t: 'ca', tier: 'Hard' }, 'Black mask', 'or 625,000 with the hard tier of Combat Achievements')).toEqual([]);
    expect(named({ t: 'kc', boss: 'tztok-jad', n: 1 }, 'Fire cape', 'players must survive all waves of TzHaar Fight Caves and defeat TzTok-Jad')).toEqual([]);
    expect(named({ t: 'kc', boss: 'tzkal-zuk', n: 1 }, 'Fire cape', 'players must survive all waves of TzHaar Fight Caves and defeat TzTok-Jad')).toEqual([
      'row "piety": no quote names 1 kill of tzkal-zuk',
    ]);
    expect(named({ t: 'slayerUnlock', key: 'superiorMonsters', text: 'Bigger and Badder' }, 'Imbued heart', 'after purchasing the unlock Bigger and Badder for 50 Slayer reward points')).toEqual([]);
    expect(named({ t: 'manual', text: '375 honour points in all four roles' }, 'Fighter torso', 'It can be purchased from Commander Connad for 375 honour points in all four roles')).toEqual([]);
    // A spell's level is a Magic level: "a level 94 Lunar spell" names Magic 94.
    expect(named(skill('magic', 94), 'Vengeance', 'Vengeance is a level 94 Lunar spell')).toEqual([]);
    expect(named(skill('prayer', 94), 'Vengeance', 'Vengeance is a level 94 Lunar spell')).toEqual(['row "piety": no quote names prayer 94']);
  });

  it('milestones: the shape of a row, of its trees and of the table', () => {
    const say = (row) => validateMilestones(tableOf(row), {});
    expect(validateMilestones(null, {})).toEqual(['the table is not an object']);
    expect(validateMilestones({}, {})).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'estimate must name weight and tags, the two judgements of the table (provenance ESTIMATE)',
      'rows must be a list',
    ]);
    expect(validateMilestones({ ...tableOf(), estimate: ['weight'] }, {})).toEqual(['estimate must name weight and tags, the two judgements of the table (provenance ESTIMATE)']);
    expect(validateMilestones(tableOf(null), {})).toEqual(['row 1: is not an object']);
    expect(say(gloves({ id: 'Barrows Gloves' }))).toEqual(['row "Barrows Gloves": the id is lower-case words joined by hyphens']);
    expect(say(gloves({ name: '', page: ' ' }))).toEqual(['row "barrows-gloves": the name and the page are words']);
    expect(say(gloves({ kind: 'gloves' }))).toEqual([`row "barrows-gloves": "gloves" is no kind of milestone (${MILESTONE_KINDS.join(', ')})`]);
    expect(say(gloves({ weight: 6 }))).toEqual(['row "barrows-gloves": the weight is a whole number of 1 to 5']);
    expect(say(gloves({ tags: ['melee', 'gloves', 'melee'] }))).toEqual([
      `row "barrows-gloves": "gloves" is no tag of a milestone (${MILESTONE_TAGS.join(', ')})`,
      'row "barrows-gloves": the tag "melee" stands twice',
    ]);
    expect(say(gloves({ source: `${WIKI}Barrows` }))).toEqual([`row "barrows-gloves": the source is not the address of its page, ${WIKI}Barrows_gloves`]);
    expect(say(gloves({ evidence: [{ page: 'Barrows gloves' }] }))).toEqual(['row "barrows-gloves": evidence must be a list of { page, quote }']);
    expect(say(gloves({ validated: 'yes' }))).toEqual(['row "barrows-gloves": validated must be true or false']);
    // Item leaves name their items; the catalogue gives them their ids (5.4).
    expect(say(gloves({ have: { t: 'item', anyOf: [7462], names: ['Barrows gloves'] } }))).toEqual([
      'row "barrows-gloves": have: an item of a milestone names its items (names) and no ids, which the catalogue gives',
    ]);
    expect(say(gloves({ requires: { t: 'all', of: [] } }))).toEqual(['row "barrows-gloves": requires: the requirement all needs a list of requirements']);
    expect(say(gloves({ requires: null }))).toEqual(['row "barrows-gloves": requires: a requirement is an object']);
    expect(say(gloves({ requires: { t: 'slayerUnlock', key: 'superiorMonsters' } }))).toEqual([
      'row "barrows-gloves": requires: a Slayer unlock names the exporter\'s key and its words (text)',
    ]);
    // A mark of "I have this" is the mark of a milestone of the table, with its words.
    const marked = (id) => gloves({ requires: { t: 'unlock', id, text: 'Test words', quoted: 'Test words' } });
    expect(say(marked('progress:milestone:barrows-gloves'))).toEqual([]);
    expect(say(marked('progress:milestone:test-milestone'))).toEqual([
      'row "barrows-gloves": requires: the unlock "progress:milestone:test-milestone" is no mark of a milestone of the table (progress:milestone:<id>)',
    ]);
    expect(say(marked('travel:test'))).toEqual([
      'row "barrows-gloves": requires: the unlock "travel:test" is no mark of a milestone of the table (progress:milestone:<id>)',
    ]);
    // A kill names a boss of boss-keys.json where the table is given.
    const kill = gloves({ requires: { t: 'kc', boss: 'test-boss', n: 1 } });
    expect(validateMilestones(tableOf(kill), { bossKeys })).toEqual(['row "barrows-gloves": requires: a kill requirement names the key of a row and a number of kills']);
  });
});
