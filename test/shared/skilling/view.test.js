import { describe, expect, it } from 'vitest';
import { reqContext } from '../../../src/shared/setup/context.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { buildSkilling } from '../../../src/shared/skilling/catalogue.js';
import { guideOf } from '../../../src/shared/skilling/guides.js';
import { buildSkillIndex } from '../../../src/shared/skilling/skillIndex.js';
import { skillView, skillsView } from '../../../src/shared/skilling/view.js';
import { SKILLING_SKILLS } from '../../../src/shared/skills.js';
import { SKILLING_GOLDEN, accountWith, activityEnv, bank, contextFor, index, skillIndex, skillingCatalogue, skillingParsedPage, tables } from '../setup/data.js';

const idOf = (name) => index().equipmentIdsOfName(name)[0] ?? index().idsOfName(name)[0];
const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: 0, rank: null }]));
const holding = (names, skills = null, { mode = 'main', ...more } = {}) => contextFor({ ...accountWith({
  bank: Array.isArray(names) ? names.map((name) => ({ id: idOf(name), qty: 1 })) : bank(names), ...(skills === null ? {} : { skills: levels(skills) }), ...more,
}), mode });
const boss = (key) => ({ key, name: key, activity: {}, hard: [], wilderness: null });
const view = (skill, ctx, { catalogue = skillingCatalogue(), bossOf = boss, pagesHeld = true } = {}) => skillView(skill, { catalogue, ctx, reqCtx: reqContext(ctx, null), bossOf, pagesHeld });
const nextLines = (shown) => shown.next.map((line) => reasonSentence(line));
const choice = (shown, id) => shown.choices.find((each) => each.activityId === id);

describe('skillsView', () => {
  it('names every skill with its level, the tool it is worked with and how many places it has', () => {
    const { skills } = skillsView({ catalogue: skillingCatalogue(), ctx: holding(['Rune pickaxe', 'Dragon pickaxe'], { mining: 45, attack: 30, cooking: 1 }) });

    expect(skills).toHaveLength(17);
    expect(skills.find((row) => row.key === 'mining')).toEqual({ key: 'mining', name: 'Mining', level: 45, tool: { wikiName: 'Rune pickaxe', kind: 'item', id: idOf('Rune pickaxe'), image: 'Rune pickaxe.png' }, places: 5 });
    expect(skills.find((row) => row.key === 'cooking')).toEqual({ key: 'cooking', name: 'Cooking', level: 1, tool: null, places: 1 });
    expect(skills.find((row) => row.key === 'sailing')).toMatchObject({ level: null, tool: null });
    expect(skillsView({ catalogue: skillingCatalogue(), ctx: contextFor(accountWith({ skills: levels({ mining: 45 }) })) }).skills.every((row) => row.tool === null)).toBe(true);
  });
});

describe('skillView', () => {
  it('says of each choice what it asks and whether the account meets it', () => {
    const shown = view('mining', holding('skiller', { mining: 45 }));

    expect(shown).toMatchObject({ skill: { key: 'mining', name: 'Mining' }, level: 45, methods: null });
    expect(shown.choices[0]).toEqual({ activityId: 'skilling:mining', label: 'General', kind: 'general', page: null, state: 'open', requires: [], note: null, wilderness: null, tool: true, outfit: true });
    expect(choice(shown, 'skilling:blast-mine')).toMatchObject({ kind: 'place', state: 'open', requires: [{ text: 'Mining 43', status: 'met' }] });
    expect(choice(shown, 'skilling:volcanic-mine')).toMatchObject({ state: 'locked', requires: [{ text: 'Mining 50', status: 'unmet' }, { text: 'Bone Voyage', status: 'unknown' }] });
    expect(choice(view('mining', holding('skiller')), 'skilling:blast-mine')).toMatchObject({ state: 'unknown', requires: [{ text: 'Mining 43', status: 'unknown' }] });
    // A requirement of several parts is a list of them; a place in the Wilderness has its zone.
    expect(choice(view('hunter', holding('skiller', { hunter: 80 })), 'skilling:black-chinchompas')).toMatchObject({
      requires: [{ text: 'Hunter 73', status: 'met' }, { text: "Eagles' Peak (partial completion)", status: 'unknown' }], wilderness: { zone: 'in', minLevel: 32, maxLevel: 36 },
    });
  });

  it('says of no other choice that its page has no table', () => {
    const notes = (more) => view('mining', holding('skiller'), more).choices.map(({ note }) => note).filter((note) => note !== null);
    const broken = (id) => { throw new Error(id); };

    expect(notes()).toEqual([]);
    // A boss without a setup is in the words of the page; a page that cannot be read is no page without one.
    expect(notes({ bossOf: (key) => ({ ...boss(key), activity: null }) })).toEqual([]);
    const shown = view('mining', holding('skiller'), { catalogue: { ...skillingCatalogue(), activity: broken } });
    expect(shown.choices.filter(({ kind }) => kind === 'place').map(({ state, note }) => [state === 'noTable', note])).toEqual(Array(4).fill([false, null]));
  });

  it('names the wiki page of a place and of a boss', () => {
    const { choices } = view('mining', holding('skiller'), { bossOf: (key) => ({ ...boss(key), wikiPage: 'Zalcano' }) });
    expect(Object.fromEntries(choices.map(({ activityId, page }) => [activityId, page]))).toEqual({
      'skilling:mining': null, 'skilling:volcanic-mine': 'Volcanic Mine', 'skilling:shooting-stars': 'Shooting Stars', 'skilling:blast-mine': 'Blast mine/Strategies', 'skilling:sandstone-rocks': 'Sandstone rocks', 'boss:zalcano': 'Zalcano',
    });
  });

  it('says which setups use the tool of the skill and its outfit: not one in the gear of a fight', () => {
    const uses = (skill, more) => Object.fromEntries(view(skill, holding('skiller'), more).choices.map(({ activityId, tool, outfit }) => [activityId.replace('skilling:', ''), [tool, outfit]]));

    expect(uses('mining')).toMatchObject({ mining: [true, true], 'shooting-stars': [true, true], 'blast-mine': [true, true] });
    // The page of a boss that is not held says nothing of either.
    expect(uses('mining', { bossOf: (key) => ({ ...boss(key), activity: null }) })).toMatchObject({ 'boss:zalcano': [false, false] });
    expect(uses('hunter')).toEqual({ hunter: [false, true], 'black-chinchompas': [false, false] });
    expect(uses('prayer')).toEqual({ prayer: [false, true], 'chaos-temple': [false, false] });
    expect(uses('cooking')).toEqual({ cooking: [false, false], 'trouble-brewing': [false, false] });
  });

  it('names the training guide of the wiki', () => {
    expect(view('mining', holding('skiller')).guide).toBe('Pay-to-play Mining training');
    // As Template:Training guides links them: one guide for both worlds where a skill is for members alone.
    expect(Object.fromEntries(SKILLING_SKILLS.map((key) => [key, guideOf(key)]))).toEqual({
      agility: 'Agility training', construction: 'Construction training', cooking: 'Pay-to-play Cooking training', crafting: 'Pay-to-play Crafting training', farming: 'Farming training',
      firemaking: 'Pay-to-play Firemaking training', fishing: 'Pay-to-play Fishing training', fletching: 'Fletching training', herblore: 'Herblore training', hunter: 'Hunter training',
      mining: 'Pay-to-play Mining training', prayer: 'Pay-to-play Prayer training', runecraft: 'Pay-to-play Runecraft training', sailing: 'Sailing training',
      smithing: 'Pay-to-play Smithing training', thieving: 'Thieving training', woodcutting: 'Pay-to-play Woodcutting training',
    });
  });

  it('a boss of the skill is a choice with what the boss list asks of it', () => {
    const asks = (key) => ({ ...boss(key), hard: [{ t: 'skill', skill: 'mining', level: 70 }, { t: 'quest', quest: 'Song of the Elves', state: 'completed' }] });
    expect(choice(view('mining', holding('skiller', { mining: 45 }), { bossOf: asks }), 'boss:zalcano')).toMatchObject({ label: 'Zalcano', kind: 'boss', state: 'locked', requires: [{ text: 'Mining 70', status: 'unmet' }, { status: 'unknown' }] });
    expect(choice(view('mining', holding('skiller', { mining: 45 }), { bossOf: (key) => ({ ...boss(key), activity: null }) }), 'boss:zalcano')).toMatchObject({ state: 'noTable' });
    // Without the wiki's requirements of a boss they are not known.
    expect(choice(view('mining', holding('skiller'), { bossOf: (key) => ({ ...boss(key), hard: null }) }), 'boss:zalcano')).toMatchObject({ state: 'unknown', requires: [] });
  });

  it('a place whose page has lost its gear table says so and names the general setup', () => {
    const pages = (title) => (title === 'Shooting Stars' ? { ...skillingParsedPage(title), variants: [] } : SKILLING_GOLDEN.includes(title) ? skillingParsedPage(title) : null);
    const build = (given) => buildSkilling({ table: tables().skilling, skillIndex: skillIndex(), pages: given, bossName: () => null, env: activityEnv() });

    expect(choice(view('mining', holding('skiller', { mining: 45 }), { catalogue: build(pages) }), 'skilling:shooting-stars')).toMatchObject({
      state: 'noTable', note: reason('SKILL_NO_TABLE', { place: 'Shooting Stars', skill: 'Mining' }),
    });
    // While the gear pages are not downloaded nothing is said of them: the view says what is missing.
    expect(choice(view('mining', holding('skiller', { mining: 45 }), { catalogue: build(null), pagesHeld: false }), 'skilling:shooting-stars')).toMatchObject({ state: 'noTable', note: null });
  });

  it('names one step up in tools: what can be used now and was not found, else the next by level', () => {
    const next = (names, skills, more) => view('mining', holding(names, skills, more)).next.map((line) => reasonSentence(line));

    expect(next(['Iron pickaxe'], { mining: 45 })).toEqual([expect.stringMatching(/^Usable at your level and not found in your synced bank: Rune pickaxe \(level 41\)\. About /)]);
    // An ironman buys nothing.
    expect(next(['Iron pickaxe'], { mining: 45 }, { mode: 'ironman' })).toEqual(['Usable at your level and not found in your synced bank: Rune pickaxe (level 41).']);
    expect(next(['Rune pickaxe'], { mining: 45 })).toEqual(['Next: Dragon pickaxe at level 61. You have 45.']);
    // A Crystal pickaxe asks for a quest too, and a level alone promises nothing.
    expect(next(['Dragon pickaxe'], { mining: 65 })).toEqual([]);
    expect(next(['Dragon pickaxe'], { mining: 65 }, { quests: { 'Song of the Elves': 'FINISHED' } })).toEqual(['Next: Crystal pickaxe at level 71. You have 65.']);
    expect(next(['Rune pickaxe'], null)).toEqual([]);
    expect(view('cooking', holding('mid', { cooking: 40 })).next).toEqual([]);
    expect(view('mining', contextFor(accountWith({ skills: levels({ mining: 45 }) }))).next).toEqual([reason('KIT_TOOL_NEXT', { tool: 'Dragon pickaxe', level: 61, have: 45 })]);
  });

  it('says nothing of a next tool where the held ones cannot be told', () => {
    const ctx = holding(['Dragon pickaxe'], { mining: 65, attack: 60 });
    const nameless = { equipmentIdsOfName: () => [], idsOfName: () => [], family: () => [], equipmentRow: () => null, equipmentFor: () => null };
    const blind = { ...ctx, skilling: buildSkillIndex(tables().skilling, nameless) };

    expect(nextLines(view('mining', ctx))).toEqual([]);
    expect(nextLines(view('mining', { ...blind, account: { ...ctx.account, sections: { ...ctx.account.sections, skills: { ...ctx.account.sections.skills, value: levels({ mining: 45 }) } } } }))).toEqual([]);
  });

  it('speaks of the costume room where a piece of the outfit was not found, and only then', () => {
    expect(view('mining', holding('skiller')).house).toEqual(reason('SKILL_HOUSE'));
    const kit = ['Prospector helmet', 'Prospector jacket', 'Prospector legs', 'Prospector boots'];
    expect(view('mining', holding(kit)).house).toBeNull();
    expect(view('cooking', holding(kit)).house).toBeNull();
    expect(view('mining', contextFor(accountWith({}))).house).toBeNull();
  });

  it('is null for a skill the table does not have', () => {
    expect(view('attack', holding('mid'))).toBeNull();
  });
});
