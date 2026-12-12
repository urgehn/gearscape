// What to pray against what a setup is fought for (the prayer rulings, P2 to P4): the answer from a
// boss's row of the curated table, and by rule from what the monsters attack with. The monsters,
// rows and accounts are invented; the levels of the three prayers are held to the saved pages by
// test/shared/data/bossPrayers.test.js.
import { describe, expect, it } from 'vitest';
import { normaliseMonsterRows } from '../../../src/shared/bosses/monsters.js';
import { MAX_RULE_PARTS, PRAYERS, PRAYER_IDS, PRAYER_WORDS, RULE_WORDS, prayerAnswer, prayerLevelOf, prayerRowOf } from '../../../src/shared/bosses/prayers.js';
import { rawMonsterRows } from '../setup/data.js';

// A MonsterRow as normaliseMonsterRows() makes it, with the attacks given as [kind, label, max, through].
const monster = (name, attacks, { page = name, sub = page } = {}) => ({
  page,
  sub,
  name,
  ids: [],
  combatLevel: null,
  slayerLevel: null,
  slayerXp: null,
  categories: [],
  assignedBy: [],
  attributes: null,
  attacks: attacks === null ? null : attacks.map(([kind, label, max = null, through = false]) => ({ kind, label, max, through })),
  isDefault: false,
});
// The same row as a monsters file cached before the attacks were read has it: without the field.
const oldRow = (name) => {
  const { attacks: _attacks, ...rest } = monster(name, []);
  return rest;
};
const ids = (part) => part.pray.map((pray) => pray.id);
const answerOf = (monsters, more = {}) => prayerAnswer({ monsters, ...more });

const MELEE = ['melee', 'Stab', 12];
const SLASH = ['melee', 'Slash', 20];
const MAGIC = ['magic', 'Magic', 30];
const RANGED = ['ranged', 'Ranged', 25];
const DRAGONFIRE = ['dragonfire', 'Dragonfire', 50];

describe('the prayers', () => {
  it('names the three protection prayers with their levels and pictures', () => {
    expect(PRAYER_IDS).toEqual(['melee', 'magic', 'missiles']);
    expect(Object.values(PRAYERS).map(({ name, level, image }) => [name, level, image])).toEqual([
      ['Protect from Melee', 43, 'Protect from Melee.png'],
      ['Protect from Magic', 37, 'Protect from Magic.png'],
      ['Protect from Missiles', 40, 'Protect from Missiles.png'],
    ]);
  });

  it('reads the account\'s Prayer level, and nothing where it is not known', () => {
    expect(prayerLevelOf({ prayer: { level: 38, xp: 30000 }, attack: { level: 70 } })).toBe(38);
    for (const skills of [null, undefined, {}, { prayer: null }, { prayer: { level: null } }, { prayer: { level: '38' } }, { prayer: { level: 0 } }, { prayer: { level: 3.5 } }]) {
      expect(prayerLevelOf(skills)).toBeNull();
    }
  });

  it('finds the row of a boss by its key', () => {
    const table = { generatedAt: '2026-12-12', rows: [{ key: 'test-boss', parts: [], note: 'No fight.' }, null] };
    expect(prayerRowOf(table, 'test-boss')).toBe(table.rows[0]);
    expect(prayerRowOf(table, 'other-boss')).toBeNull();
    expect(prayerRowOf(table, null)).toBeNull();
    expect(prayerRowOf(null, 'test-boss')).toBeNull();
  });

  it('says what the account lacks of a prayer, and nothing where its level is not known', () => {
    const scythe = [monster('Test brute', [MELEE, MAGIC, RANGED])];
    const prays = (level) => answerOf(scythe, { level }).parts[0].pray;
    // 38 Prayer: Protect from Magic is there, the other two are not.
    expect(prays(38)).toEqual([{ id: 'melee', level: 43, lacks: 5 }, { id: 'magic', level: 37, lacks: null }, { id: 'missiles', level: 40, lacks: 2 }]);
    expect(PRAYER_WORDS.needs(prays(38)[0])).toBe('Needs 43 Prayer, you have 38');
    expect(prays(1).map((pray) => pray.lacks)).toEqual([42, 36, 39]);
    expect(prays(99).map((pray) => pray.lacks)).toEqual([null, null, null]);
    // Not synced, or a value that is no level: nothing is said.
    for (const level of [null, undefined, 0, '38', 38.5]) expect(prays(level).map((pray) => pray.lacks), String(level)).toEqual([null, null, null]);
  });
});

describe('the rule', () => {
  it('one class: the prayer that blocks it', () => {
    const answer = answerOf([monster('Test demon', [MELEE, SLASH])], { level: 70 });
    expect(answer).toEqual({
      parts: [{ name: null, pray: [{ id: 'melee', level: 43, lacks: null }], text: 'Every attack is melee: Protect from Melee blocks it.', from: 'rule', source: 'Test demon' }],
      attacks: [
        { kind: 'melee', label: 'Stab', max: 12, through: false, prayer: 'melee' },
        { kind: 'melee', label: 'Slash', max: 20, through: false, prayer: 'melee' },
      ],
      note: null,
      missing: null,
    });
    expect(answerOf([monster('Test archer', [RANGED])]).parts[0]).toMatchObject({ pray: [{ id: 'missiles' }], text: 'Every attack is ranged: Protect from Missiles blocks it.' });
    expect(answerOf([monster('Test mage', [MAGIC])]).parts[0].text).toBe('Every attack is magic: Protect from Magic blocks it.');
    // The hybrid styles by the class of attacks.js: magical melee is melee.
    expect(ids(answerOf([monster('Test hybrid', [['melee', 'Magical melee', 25]])]).parts[0])).toEqual(['melee']);
  });

  it('several classes: no one prayer is named, and each attack stands with the prayer that blocks it', () => {
    const answer = answerOf([monster('Test king', [RANGED, MAGIC, SLASH])]);
    expect(answer.parts).toHaveLength(1);
    expect(ids(answer.parts[0])).toEqual(['missiles', 'magic', 'melee']);
    expect(answer.parts[0].text).toBe('Ranged, magic and melee attacks: no one prayer blocks them all.');
    expect(answer.attacks.map((attack) => [attack.label, attack.prayer])).toEqual([['Ranged', 'missiles'], ['Magic', 'magic'], ['Slash', 'melee']]);
    expect(answerOf([monster('Test duo', [MELEE, MAGIC])]).parts[0].text).toBe('Melee and magic attacks: no one prayer blocks them all.');
  });

  it('through: full prayer penetration and typeless attacks are blocked by no prayer', () => {
    const kraken = answerOf([monster('Test kraken', [['magic', 'Magic', 28, true]])]);
    expect(kraken.parts).toEqual([{ name: null, pray: [], text: 'Protection prayers do not block these attacks.', from: 'rule', source: 'Test kraken' }]);
    expect(kraken.attacks).toEqual([{ kind: 'magic', label: 'Magic', max: 28, through: true, prayer: null }]);
    expect(answerOf([monster('Test spirit', [['typeless', 'Typeless', null, true]])]).parts[0]).toMatchObject({ pray: [], text: 'Protection prayers do not block these attacks.' });
    // Beside a class a prayer blocks: that prayer, and the attack that goes through by its words.
    const beside = answerOf([monster('Test wyrm', [SLASH, ['typeless', 'Typeless Ranged', 9, true]])]);
    expect(ids(beside.parts[0])).toEqual(['melee']);
    expect(beside.parts[0].text).toBe('Protect from Melee blocks the melee attacks; no protection prayer blocks the typeless ranged.');
    expect(beside.attacks.map((attack) => attack.prayer)).toEqual(['melee', null]);
  });

  it('a penetrating attack of a class a prayer also blocks is told apart, not a contradiction', () => {
    // Two versions of one monster: one magic attack a prayer blocks, one that goes through it. The
    // bare word "magic" in both clauses would read as blocking and not blocking the same thing.
    const eel = answerOf([
      monster('Test eel', [['magic', 'Magic', 20]], { sub: 'Test eel#Calm' }),
      monster('Test eel', [['magic', 'Magic', 28, true]], { sub: 'Test eel#Raging' }),
    ]);
    expect(eel.parts).toHaveLength(1);
    expect(ids(eel.parts[0])).toEqual(['magic']);
    expect(eel.parts[0].text).toBe('Protect from Magic blocks the magic attacks; no protection prayer blocks the magic that goes through prayer.');
  });

  it('dragonfire beside melee: Protect from Melee, and the line that dragonfire takes a shield or antifire', () => {
    const answer = answerOf([monster('Test dragon', [SLASH, DRAGONFIRE])], { level: 50 });
    expect(answer.parts).toEqual([{
      name: null,
      pray: [{ id: 'melee', level: 43, lacks: null }],
      text: 'Protect from Melee blocks the melee attacks; dragonfire takes an anti-dragon shield or antifire, not a prayer.',
      from: 'rule',
      source: 'Test dragon',
    }]);
    expect(answer.attacks.map((attack) => [attack.kind, attack.prayer])).toEqual([['melee', 'melee'], ['dragonfire', null]]);
    // Dragonfire alone, and beside several classes.
    expect(answerOf([monster('Test breath', [DRAGONFIRE])]).parts[0]).toMatchObject({ pray: [], text: 'Dragonfire takes an anti-dragon shield or antifire, not a protection prayer.' });
    expect(answerOf([monster('Test brutal', [SLASH, MAGIC, DRAGONFIRE])]).parts[0].text)
      .toBe('Melee and magic attacks: no one prayer blocks them all; dragonfire takes an anti-dragon shield or antifire, not a prayer.');
  });

  it('a style no prayer is said to block is named by the wiki\'s word; a monster of such styles alone says nothing', () => {
    expect(answerOf([monster('Test snake', [MELEE, ['other', 'Poison']])]).parts[0].text)
      .toBe('Protect from Melee blocks the melee attacks; no prayer is said to block what the wiki calls "Poison".');
    const unknown = answerOf([monster('Test blob', [['other', 'Various']])]);
    expect(unknown).toEqual({ parts: [], attacks: [{ kind: 'other', label: 'Various', max: null, through: false, prayer: null }], note: RULE_WORDS.unknownStyles, missing: null });
  });

  it('a monster that does not attack needs no prayer', () => {
    expect(answerOf([monster('Test guardian', [])])).toEqual({
      parts: [{ name: null, pray: [], text: 'It does not attack: no protection prayer is needed.', from: 'rule', source: 'Test guardian' }],
      attacks: [],
      note: null,
      missing: null,
    });
  });

  it('no data: nothing is said', () => {
    expect(prayerAnswer()).toBeNull();
    expect(answerOf(null)).toBeNull();
    expect(answerOf([])).toBeNull();
    // The wiki gives no attack style for the monster.
    expect(answerOf([monster('Test shade', null)])).toBeNull();
    expect(answerOf([null, 'row', { page: 'No name' }])).toBeNull();
  });

  it('versions of one monster are one monster, and of one style the highest figure is said', () => {
    const answer = answerOf([
      monster('Test titan', [['melee', 'Crush', 20]], { sub: 'Test titan#Solo' }),
      monster('Test titan', [['melee', 'Crush', 34], MAGIC], { sub: 'Test titan#Group' }),
    ]);
    expect(answer.parts.map((part) => [part.name, ids(part)])).toEqual([[null, ['melee', 'magic']]]);
    expect(answer.attacks.map((attack) => [attack.label, attack.max])).toEqual([['Crush', 34], ['Magic', 30]]);
    // A version without one figure leaves the style without one.
    expect(answerOf([monster('Test titan', [['melee', 'Crush', 20]]), monster('Test titan', [['melee', 'Crush', null]], { sub: 'Test titan#Hard' })]).attacks[0].max).toBeNull();
  });

  it('monsters that only share a name across pages are not one monster', () => {
    // Cave kraken#Whirlpool (magic, blockable) and Kraken#Whirlpool (magic, 100% penetration) are
    // different monsters: grouping by bare name merged them into one self-contradictory part.
    const answer = answerOf([
      monster('Whirlpool', [['magic', 'Magic', 13]], { page: 'Cave kraken', sub: 'Cave kraken#Whirlpool' }),
      monster('Whirlpool', [['magic', 'Magic', 28, true]], { page: 'Kraken', sub: 'Kraken#Whirlpool' }),
    ]);
    expect(answer.parts.map((part) => [ids(part), part.text])).toEqual([
      [['magic'], 'Every attack is magic: Protect from Magic blocks it.'],
      [[], 'Protection prayers do not block these attacks.'],
    ]);
    for (const part of answer.parts) expect(part.text).not.toMatch(/blocks the magic attacks;.*no protection prayer blocks the magic\b/);
  });
});

describe('a category of monsters that differ', () => {
  const trolls = [
    monster('Test troll', [['melee', 'Crush', 10]]),
    monster('Test troll', [['melee', 'Crush', 12]], { sub: 'Test troll#Level 2' }),
    monster('Test mountain troll', [['melee', 'Crush', 11]]),
    monster('Test thrower troll', [RANGED]),
    monster('Test troll general', [['melee', 'Crush', 15]]),
    monster('Test troll mage', [MAGIC]),
    monster('Test troll king', [SLASH, MAGIC, RANGED]),
    monster('Test troll ghost', null),
  ];

  it('groups the monsters that come out the same, and names those of each part, at most three parts', () => {
    const answer = answerOf(trolls);
    expect(answer.parts.map((part) => [part.name, ids(part), part.source])).toEqual([
      ['Test troll, Test mountain troll and Test troll general', ['melee'], 'Test troll'],
      ['Test thrower troll', ['missiles'], 'Test thrower troll'],
      // The rest in the third: the mage and the king, whose prayers between them are two.
      ['Test troll mage and Test troll king', ['magic', 'melee', 'missiles'], 'Test troll mage'],
    ]);
    expect(answer.parts).toHaveLength(MAX_RULE_PARTS);
    expect(answer.parts[2].text).toBe('Magic, melee and ranged attacks: no one prayer blocks them all.');
    expect(answer.parts.every((part) => part.from === 'rule')).toBe(true);
    // Every style of the task once, the crush with the highest figure of the trolls'.
    expect(answer.attacks.map((attack) => PRAYER_WORDS.attack(attack))).toEqual(['Crush, up to 15', 'Ranged, up to 25', 'Magic, up to 30', 'Slash, up to 20']);
  });

  it('names at most three monsters of a part', () => {
    const many = ['A', 'B', 'C', 'D', 'E'].map((letter) => monster(`Test goblin ${letter}`, [MELEE]));
    const answer = answerOf([...many, monster('Test goblin archer', [RANGED])]);
    expect(answer.parts.map((part) => part.name)).toEqual(['Test goblin A, Test goblin B, Test goblin C and 2 more', 'Test goblin archer']);
  });

  it('a category whose monsters come out the same is one part for the whole task', () => {
    const answer = answerOf([monster('Test bat', [MELEE]), monster('Test giant bat', [['melee', 'Bite', 4]])]);
    expect(answer.parts.map((part) => [part.name, ids(part)])).toEqual([[null, ['melee']]]);
  });

  it('the monster the setup is for: the one picked for the task', () => {
    const answer = answerOf(trolls, { picked: 'Test thrower troll' });
    expect(answer.parts).toEqual([{ name: null, pray: [{ id: 'missiles', level: 40, lacks: null }], text: 'Every attack is ranged: Protect from Missiles blocks it.', from: 'rule', source: 'Test thrower troll' }]);
    expect(answer.attacks.map((attack) => attack.label)).toEqual(['Ranged']);
    // A page that is none of the rows' leaves the task's monsters as they are.
    expect(answerOf(trolls, { picked: 'Test unicorn' })).toEqual(answerOf(trolls));
  });
});

describe('a row of the curated table', () => {
  const row = {
    key: 'test-boss',
    parts: [
      { name: 'Phase 1', pray: ['missiles'], text: 'Against its spawns.', quote: 'a quote of the page', source: 'Test boss/Strategies' },
      { name: 'Phase 2', pray: ['magic', 'melee', 'magic', 'ranged'], text: 'Switch as its head changes colour.', quote: 'another quote', source: 'Test boss/Strategies' },
      { name: null, pray: [], text: 'No prayer stops the stomp.', quote: 'a third quote', source: 'Test boss' },
      null,
      { name: 'Broken', pray: ['melee'] },
    ],
    note: null,
  };
  const boss = [monster('Test boss', [SLASH, MAGIC])];

  it('says what the row says, from the wiki, with what the boss attacks with', () => {
    const answer = prayerAnswer({ row, monsters: boss, level: 40 });
    expect(answer.parts).toEqual([
      { name: 'Phase 1', pray: [{ id: 'missiles', level: 40, lacks: null }], text: 'Against its spawns.', from: 'wiki', source: 'Test boss/Strategies' },
      // Each prayer once, and none the table does not know.
      { name: 'Phase 2', pray: [{ id: 'magic', level: 37, lacks: null }, { id: 'melee', level: 43, lacks: 3 }], text: 'Switch as its head changes colour.', from: 'wiki', source: 'Test boss/Strategies' },
      { name: null, pray: [], text: 'No prayer stops the stomp.', from: 'wiki', source: 'Test boss' },
    ]);
    expect(answer.attacks.map((attack) => attack.label)).toEqual(['Slash', 'Magic']);
    expect(answer.note).toBeNull();
    expect(answer.missing).toBeNull();
  });

  it('a fight that is no fight: no part, and the row\'s note', () => {
    const answer = prayerAnswer({ row: { key: 'test-skilling', parts: [], note: 'A skilling boss: nothing attacks.' }, monsters: [] });
    expect(answer).toEqual({ parts: [], attacks: [], note: 'A skilling boss: nothing attacks.', missing: null });
  });

  it('the row stands where the wiki gives no attacks, and beside monsters that differ', () => {
    expect(prayerAnswer({ row, monsters: [monster('Test boss', null)] }).parts).toHaveLength(3);
    expect(prayerAnswer({ row, monsters: null }).attacks).toEqual([]);
  });
});

describe('an old monsters file', () => {
  it('without attacks the rule says nothing but why, and a row stands without its attack line', () => {
    expect(answerOf([oldRow('Test demon'), oldRow('Test imp')])).toEqual({ parts: [], attacks: [], note: null, missing: RULE_WORDS.oldData });
    const row = { key: 'test-boss', parts: [{ name: null, pray: ['melee'], text: 'Keep it up.', quote: 'q', source: 'Test boss' }], note: null };
    const answer = prayerAnswer({ row, monsters: [oldRow('Test boss')], level: 50 });
    expect(answer).toEqual({
      parts: [{ name: null, pray: [{ id: 'melee', level: 43, lacks: null }], text: 'Keep it up.', from: 'wiki', source: 'Test boss' }],
      attacks: [],
      note: null,
      missing: 'What it attacks with comes with the next fetch of the monster data.',
    });
  });
});

describe('the monster rows of the fixture', () => {
  it('a boss, a category and a monster each read to an answer', () => {
    const { rows } = normaliseMonsterRows(rawMonsterRows());
    const ofPage = (page) => rows.filter((row) => row.page === page);
    // The Kraken: magic with full prayer penetration.
    expect(prayerAnswer({ monsters: rows.filter((row) => row.sub === 'Kraken#Kraken') }).parts[0]).toMatchObject({ pray: [], from: 'rule', source: 'Kraken' });
    // A category: every row that carries it.
    const kalphite = prayerAnswer({ monsters: rows.filter((row) => row.categories.includes('Kalphite')) });
    expect(kalphite.parts.length).toBeGreaterThan(0);
    expect(kalphite.parts.length).toBeLessThanOrEqual(MAX_RULE_PARTS);
    expect(kalphite.attacks.length).toBeGreaterThan(0);
    // Vorkath: several classes and dragonfire.
    const vorkath = prayerAnswer({ monsters: ofPage('Vorkath') });
    expect(vorkath.parts[0].pray.length).toBeGreaterThan(1);
    expect(vorkath.attacks.some((attack) => attack.kind === 'dragonfire' && attack.prayer === null)).toBe(true);
  });
});
