import { describe, expect, it } from 'vitest';
import {
  FILE_DATED_SOURCES,
  SECTION_SOURCES,
  STALE_MS,
  accountSummary,
  applyPartial,
  caMarkId,
  diaryAreaSlug,
  diaryMarkId,
  emptyAccount,
  isUnlockId,
  manualMarkId,
  normaliseRsn,
  sectionValue,
  sectionWins,
} from '../../src/shared/account.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const NOW = Date.UTC(2026, 9, 12, 12, 0, 0);

const section = (source, at, value) => ({ value, at, source });
const skills = (attack) => ({ attack: { level: attack, xp: null, rank: null } });
const bank = (...ids) => ({ items: ids.map((id) => ({ id, qty: 1 })) });

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

// An account that already holds the given sections, built through the code under test.
function accountWith(sections, extra = {}) {
  return applyPartial(emptyAccount('rsn:test main', 'Test Main'), { sections, ...extra }, NOW).account;
}

describe('SECTION_SOURCES', () => {
  it('lists the sources of every section, most trusted first', () => {
    expect(SECTION_SOURCES).toEqual({
      skills: ['exporter', 'hiscores'],
      activities: ['hiscores'],
      bank: ['exporter', 'questhelper'],
      inventory: ['exporter'],
      equipment: ['exporter'],
      quests: ['exporter'],
      // The game's count of quest points, where the exporter's file carries one (stage 3b part 1, D9).
      questPoints: ['exporter'],
      diaries: ['exporter'],
      ca: ['exporter'],
      slayer: ['exporter', 'runelite'],
      rlKillcount: ['runelite'],
      rlPersonalBest: ['runelite'],
      storage: ['exporter'],
    });
  });

  it('account: the section questPoints comes from the exporter alone and is merged like any other', () => {
    const at = 1_800_000_000_000;
    const points = (value, source = 'exporter') => ({ rsn: 'Test Main', sections: { questPoints: { value: { points: value }, at, source } } });
    const { account, changed } = applyPartial(emptyAccount('rsn:test main', 'Test Main'), points(3), at);
    expect(changed).toBe(true);
    expect(sectionValue(account, 'questPoints')).toEqual({ points: 3 });
    // No other source may write it.
    expect(applyPartial(emptyAccount('rsn:test main', 'Test Main'), points(3, 'hiscores'), at).changed).toBe(false);
    // A repeat is no change, a new count is.
    expect(applyPartial(account, points(3), at).changed).toBe(false);
    expect(sectionValue(applyPartial(account, points(5), at + 1).account, 'questPoints')).toEqual({ points: 5 });
  });

  it('uses a 24 hour staleness window', () => {
    expect(STALE_MS).toBe(24 * HOUR);
  });

  it('names the two sources whose time is the time of RuneLite\'s profile file', () => {
    expect(FILE_DATED_SOURCES).toEqual(['questhelper', 'runelite']);
    expect(Object.isFrozen(FILE_DATED_SOURCES)).toBe(true);
  });
});

describe('normaliseRsn', () => {
  it.each([
    ['Test_Main'],
    ['test main'],
    ['TEST-MAIN'],
    ['Test\u00a0Main'],
    ['  test   main '],
  ])('turns %j into "test main"', (spelling) => {
    expect(normaliseRsn(spelling)).toBe('test main');
  });

  it('keeps digits and mixes of separators', () => {
    expect(normaliseRsn('Iron_Tester-99')).toBe('iron tester 99');
    expect(normaliseRsn('_Iron\u00a0-Tester_')).toBe('iron tester');
  });

  it('returns an empty string for a missing or non-string name', () => {
    expect(normaliseRsn('')).toBe('');
    expect(normaliseRsn('   ')).toBe('');
    expect(normaliseRsn(null)).toBe('');
    expect(normaliseRsn(undefined)).toBe('');
    expect(normaliseRsn(42)).toBe('');
  });
});

describe('emptyAccount', () => {
  it('builds an account with nothing known', () => {
    expect(emptyAccount('4821973650127784531', 'Test Main')).toEqual({
      id: '4821973650127784531',
      rsn: 'Test Main',
      mode: 'unknown',
      modeSource: null,
      sections: {},
      manual: { owned: [], unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {}, focus: null, playstyle: { preferences: {}, decisions: [], favourites: [], doing: [] }, trading: { watchlist: [] } },
      revision: 0,
      updatedAt: 0,
    });
  });

  it('has the nine manual fields', () => {
    expect(emptyAccount('rsn:test main', 'Test Main').manual).toEqual({
      owned: [],
      unlocks: {},
      quests: {},
      unusable: [],
      variantChoice: {},
      slayerVariant: {},
      focus: null,
      playstyle: { preferences: {}, decisions: [], favourites: [], doing: [] },
      trading: { watchlist: [] },
    });
  });

  it('gives every account its own containers', () => {
    const a = emptyAccount('rsn:a', 'A');
    const b = emptyAccount('rsn:b', 'B');
    expect(a.sections).not.toBe(b.sections);
    // focus is null, a value rather than a container, so it is not compared by identity.
    for (const field of Object.keys(a.manual).filter((name) => name !== 'focus')) {
      expect(a.manual[field], field).not.toBe(b.manual[field]);
    }
  });

  it('stores the display name with plain single spaces', () => {
    expect(emptyAccount('rsn:test main', ' Test\u00a0Main ').rsn).toBe('Test Main');
    expect(emptyAccount('4821973650127784531', undefined).rsn).toBe('');
  });
});

describe('sectionWins', () => {
  it('takes a listed source when nothing is stored yet', () => {
    expect(sectionWins(section('questhelper', NOW, bank(4151)), undefined, 'bank', NOW)).toBe(true);
  });

  it('same source: the newer capture wins, and so does an equally old one', () => {
    const current = section('hiscores', NOW - HOUR, skills(70));
    expect(sectionWins(section('hiscores', NOW, skills(71)), current, 'skills', NOW)).toBe(true);
    expect(sectionWins(section('hiscores', NOW - HOUR, skills(71)), current, 'skills', NOW)).toBe(true);
  });

  it('same source: an older capture loses', () => {
    const current = section('hiscores', NOW - HOUR, skills(70));
    expect(sectionWins(section('hiscores', NOW - 2 * HOUR, skills(69)), current, 'skills', NOW)).toBe(false);
  });

  it('a higher source replaces a lower one, even when the lower one is newer', () => {
    const current = section('hiscores', NOW, skills(70));
    expect(sectionWins(section('exporter', NOW - HOUR, skills(71)), current, 'skills', NOW)).toBe(true);
  });

  it('a lower source does not replace a higher one that is under 24 hours old', () => {
    const current = section('exporter', NOW - 23 * HOUR, skills(70));
    expect(sectionWins(section('hiscores', NOW, skills(71)), current, 'skills', NOW)).toBe(false);
  });

  it('24 h rule: a newer lower source replaces a higher one that is over 24 hours old', () => {
    const current = section('exporter', NOW - 25 * HOUR, bank(4151));
    expect(sectionWins(section('questhelper', NOW - HOUR, bank(4151, 11802)), current, 'bank', NOW)).toBe(true);
  });

  it('24 h rule, other direction: a stale higher source does not replace a newer lower one', () => {
    const current = section('questhelper', NOW - HOUR, bank(4151, 11802));
    expect(sectionWins(section('exporter', NOW - 25 * HOUR, bank(4151)), current, 'bank', NOW)).toBe(false);
  });

  it('a stale higher source still wins over a lower one that is even older', () => {
    const exporter = section('exporter', NOW - 25 * HOUR, bank(4151));
    const questhelper = section('questhelper', NOW - 30 * HOUR, bank(1215));
    expect(sectionWins(exporter, questhelper, 'bank', NOW)).toBe(true);
    expect(sectionWins(questhelper, exporter, 'bank', NOW)).toBe(false);
  });

  it('exactly 24 hours old is not yet stale', () => {
    const current = section('exporter', NOW - STALE_MS, skills(70));
    expect(sectionWins(section('hiscores', NOW, skills(71)), current, 'skills', NOW)).toBe(false);
    const justOver = section('exporter', NOW - STALE_MS - 1, skills(70));
    expect(sectionWins(section('hiscores', NOW, skills(71)), justOver, 'skills', NOW)).toBe(true);
  });

  // The exporter dates a bank by when the bank was last opened, while the plugin itself writes a
  // snapshot every few seconds. "Stale" is about the source, not about that one section.
  it('24 h rule: judges staleness by when the source was last heard from', () => {
    const exporterBank = section('exporter', NOW - 47 * HOUR, bank(4151));
    const questHelperBank = section('questhelper', NOW - 5 * MINUTE, bank(1215));

    const reporting = { exporter: NOW - 1000, questhelper: NOW - 5 * MINUTE };
    expect(sectionWins(questHelperBank, exporterBank, 'bank', NOW, reporting)).toBe(false);
    expect(sectionWins(exporterBank, questHelperBank, 'bank', NOW, reporting)).toBe(true);

    const silent = { exporter: NOW - 25 * HOUR, questhelper: NOW - 5 * MINUTE };
    expect(sectionWins(questHelperBank, exporterBank, 'bank', NOW, silent)).toBe(true);
    expect(sectionWins(exporterBank, questHelperBank, 'bank', NOW, silent)).toBe(false);
  });

  it('24 h rule: without a "heard" time for the source, the time of the section itself decides', () => {
    const exporterBank = section('exporter', NOW - 47 * HOUR, bank(4151));
    const questHelperBank = section('questhelper', NOW - 5 * MINUTE, bank(1215));
    expect(sectionWins(questHelperBank, exporterBank, 'bank', NOW)).toBe(true);
    expect(sectionWins(questHelperBank, exporterBank, 'bank', NOW, {})).toBe(true);
    expect(sectionWins(questHelperBank, exporterBank, 'bank', NOW, { hiscores: NOW })).toBe(true);
    // A "heard" time that is older than the section, or no time at all, takes nothing away from it.
    const fresh = section('exporter', NOW - HOUR, bank(4151));
    expect(sectionWins(questHelperBank, fresh, 'bank', NOW, { exporter: NOW - 90 * 24 * HOUR })).toBe(false);
    expect(sectionWins(questHelperBank, fresh, 'bank', NOW, { exporter: Number.NaN })).toBe(false);
  });

  it('a source that is not listed for the section never wins', () => {
    const fromHiscores = section('hiscores', NOW, bank(4151));
    expect(sectionWins(fromHiscores, undefined, 'bank', NOW)).toBe(false);
    expect(sectionWins(fromHiscores, section('exporter', NOW - 90 * 24 * HOUR, bank()), 'bank', NOW)).toBe(false);
    expect(sectionWins(section('manual', NOW, {}), undefined, 'quests', NOW)).toBe(false);
  });

  it('storage is stored from the exporter only', () => {
    const seeds = { items: [{ id: 5295, qty: 15 }] };
    expect(sectionWins(section('exporter', NOW, seeds), undefined, 'storage', NOW)).toBe(true);
    expect(sectionWins(section('runelite', NOW, seeds), undefined, 'storage', NOW)).toBe(false);
    expect(sectionWins(section('questhelper', NOW, seeds), undefined, 'storage', NOW)).toBe(false);
  });

  it('an unknown section name never wins', () => {
    expect(sectionWins(section('exporter', NOW, {}), undefined, 'collectionLog', NOW)).toBe(false);
    expect(sectionWins(section('exporter', NOW, {}), undefined, 'constructor', NOW)).toBe(false);
  });

  it('a listed source replaces a stored section whose source is no longer listed', () => {
    const legacy = section('wikisync', NOW, bank(4151));
    expect(sectionWins(section('questhelper', NOW - 48 * HOUR, bank(1215)), legacy, 'bank', NOW)).toBe(true);
  });
});

describe('applyPartial', () => {
  it('takes a section the account does not have yet', () => {
    const account = emptyAccount('rsn:test main', 'Test Main');
    const result = applyPartial(account, { sections: { skills: section('hiscores', NOW - 5, skills(70)) } }, NOW);

    expect(result.changed).toBe(true);
    expect(result.account.sections.skills).toEqual(section('hiscores', NOW - 5, skills(70)));
    expect(result.account.revision).toBe(1);
    expect(result.account.updatedAt).toBe(NOW);
  });

  it('never mutates the account or the partial', () => {
    const account = deepFreeze(accountWith({ skills: section('hiscores', NOW - HOUR, skills(70)) }));
    const partial = deepFreeze({
      rsn: 'Test_Main',
      mode: 'ironman',
      modeSource: 'exporter',
      sections: {
        skills: section('exporter', NOW, skills(71)),
        bank: section('exporter', NOW, bank(4151)),
      },
    });
    const accountBefore = structuredClone(account);
    const partialBefore = structuredClone(partial);

    const result = applyPartial(account, partial, NOW + 1);

    expect(result.changed).toBe(true);
    expect(result.account).not.toBe(account);
    expect(account).toEqual(accountBefore);
    expect(partial).toEqual(partialBefore);
  });

  it('does not share section values with the partial', () => {
    const partial = { sections: { bank: section('exporter', NOW, bank(4151)) } };
    const { account } = applyPartial(emptyAccount('rsn:test main', 'Test Main'), partial, NOW);

    partial.sections.bank.value.items.push({ id: 11802, qty: 1 });

    expect(account.sections.bank.value).toEqual(bank(4151));
  });

  it('is idempotent: the same partial again changes nothing and keeps the revision', () => {
    const partial = {
      rsn: 'Test Main',
      mode: 'main',
      modeSource: 'hiscores',
      sections: { skills: section('hiscores', NOW, skills(70)), bank: section('questhelper', NOW, bank(4151)) },
    };
    const first = applyPartial(emptyAccount('rsn:test main', 'Test Main'), partial, NOW);
    const second = applyPartial(first.account, structuredClone(partial), NOW + HOUR);

    expect(first.account.revision).toBe(1);
    expect(second.changed).toBe(false);
    expect(second.account.revision).toBe(1);
    expect(second.account.updatedAt).toBe(NOW);
    // nothing new: the very same object comes back, so callers can compare by reference
    expect(second.account).toBe(first.account);
  });

  it('counts a new capture time, a new value or a new source as a change', () => {
    const account = accountWith({ skills: section('hiscores', NOW, skills(70)) });

    const later = { sections: { skills: section('hiscores', NOW + 1, skills(70)) } };
    const laterSameValue = applyPartial(account, later, NOW + 1);
    expect(laterSameValue.changed).toBe(true);
    expect(laterSameValue.account.sections.skills.at).toBe(NOW + 1);

    const levelUp = { sections: { skills: section('hiscores', NOW, skills(71)) } };
    const sameTimeNewValue = applyPartial(account, levelUp, NOW + 1);
    expect(sameTimeNewValue.changed).toBe(true);
    expect(sameTimeNewValue.account.sections.skills.value).toEqual(skills(71));

    const otherSource = { sections: { skills: section('exporter', NOW, skills(70)) } };
    const newSource = applyPartial(account, otherSource, NOW + 1);
    expect(newSource.changed).toBe(true);
    expect(newSource.account.sections.skills.source).toBe('exporter');
  });

  // RuneLite keeps every account in one profile file and rewrites it every few minutes. The file
  // time is all the config reader can give as a capture time, so the same value under a newer
  // file time is the same capture again.
  it('file-dated sources: the same value with a newer file time changes nothing', () => {
    const slayer = { task: 'Gargoyles', amount: 112, initialAmount: 140, location: null, points: 890, streak: 37 };
    const saved = (at) => ({
      rsn: 'Test Main',
      sections: {
        bank: section('questhelper', at, bank(4151, 11802)),
        rlKillcount: section('runelite', at, { vorkath: 212 }),
        rlPersonalBest: section('runelite', at, { vorkath: 75 }),
        slayer: section('runelite', at, slayer),
      },
    });
    const first = applyPartial(emptyAccount('rsn:test main', 'Test Main'), saved(NOW - 5 * MINUTE), NOW);

    const again = applyPartial(first.account, saved(NOW + HOUR), NOW + HOUR);

    expect(again.changed).toBe(false);
    expect(again.account).toBe(first.account);
    expect(again.account.revision).toBe(1);
    for (const name of ['bank', 'rlKillcount', 'rlPersonalBest', 'slayer']) {
      expect(again.account.sections[name].at).toBe(NOW - 5 * MINUTE);
    }
  });

  // The exporter and the hiscores stamp their data with the moment it was captured, so for them
  // the same value under a newer time is a newer capture and the time moves.
  it('sources with a real capture time: the same value with a newer time moves the time', () => {
    const account = accountWith({
      skills: section('exporter', NOW - 5 * MINUTE, skills(75)),
      activities: section('hiscores', NOW - 5 * MINUTE, { Vorkath: 212 }),
    });
    const result = applyPartial(
      account,
      { sections: { skills: section('exporter', NOW, skills(75)), activities: section('hiscores', NOW, { Vorkath: 212 }) } },
      NOW,
    );

    expect(result.changed).toBe(true);
    expect(result.account.revision).toBe(account.revision + 1);
    expect(result.account.sections.skills.at).toBe(NOW);
    expect(result.account.sections.activities.at).toBe(NOW);
  });

  it('file-dated sources: a changed value takes the new file time, section by section', () => {
    const account = accountWith({
      bank: section('questhelper', NOW - 5 * MINUTE, bank(4151)),
      rlKillcount: section('runelite', NOW - 5 * MINUTE, { vorkath: 212 }),
    });
    const result = applyPartial(
      account,
      {
        sections: {
          bank: section('questhelper', NOW + HOUR, bank(4151)),
          rlKillcount: section('runelite', NOW + HOUR, { vorkath: 213 }),
        },
      },
      NOW + HOUR,
    );

    expect(result.changed).toBe(true);
    expect(result.account.sections.rlKillcount).toEqual(section('runelite', NOW + HOUR, { vorkath: 213 }));
    expect(result.account.sections.bank.at).toBe(NOW - 5 * MINUTE); // the bank did not change
  });

  it('keeps the bank of an exporter that is still reporting, however long ago the bank was opened', () => {
    // The snapshot is a second old; the bank in it was last opened 47 hours ago.
    const snapshot = {
      sections: {
        skills: section('exporter', NOW - 1000, skills(75)),
        bank: section('exporter', NOW - 47 * HOUR, bank(4151)),
      },
    };
    const profileSave = { sections: { bank: section('questhelper', NOW - 5 * MINUTE, bank(1215)) } };

    // The profile is read after the snapshot ...
    const exporterFirst = applyPartial(accountWith(snapshot.sections), profileSave, NOW);
    expect(exporterFirst.changed).toBe(false);
    expect(exporterFirst.account.sections.bank).toEqual(section('exporter', NOW - 47 * HOUR, bank(4151)));

    // ... or before it, as in the first cycle of a run.
    const profileFirst = applyPartial(accountWith(profileSave.sections), snapshot, NOW);
    expect(profileFirst.account.sections.bank).toEqual(section('exporter', NOW - 47 * HOUR, bank(4151)));
  });

  it('lets Quest Helper take over the bank once the exporter has been silent for 24 hours', () => {
    // The last snapshot the plugin ever wrote is 25 hours old.
    const lastSnapshot = {
      skills: section('exporter', NOW - 25 * HOUR, skills(75)),
      bank: section('exporter', NOW - 47 * HOUR, bank(4151)),
    };
    const profileSave = { sections: { bank: section('questhelper', NOW - 5 * MINUTE, bank(1215)) } };

    const result = applyPartial(accountWith(lastSnapshot), profileSave, NOW);
    expect(result.changed).toBe(true);
    expect(result.account.sections.bank).toEqual(section('questhelper', NOW - 5 * MINUTE, bank(1215)));

    // Reading that old snapshot again (the file is still in the folder) does not bring its bank back.
    const reread = applyPartial(result.account, { sections: lastSnapshot }, NOW);
    expect(reread.changed).toBe(false);
    expect(reread.account.sections.bank.source).toBe('questhelper');
  });

  it('keeps a fresh higher-preference section when a lower source brings newer data', () => {
    const account = accountWith({ skills: section('exporter', NOW - HOUR, skills(75)) });
    const result = applyPartial(account, { sections: { skills: section('hiscores', NOW, skills(74)) } }, NOW);

    expect(result.changed).toBe(false);
    expect(result.account.sections.skills.source).toBe('exporter');
    expect(result.account.revision).toBe(account.revision);
  });

  it('lets a lower source take over once the higher one is more than 24 hours old', () => {
    const account = accountWith({ skills: section('exporter', NOW - 25 * HOUR, skills(75)) });
    const result = applyPartial(account, { sections: { skills: section('hiscores', NOW, skills(76)) } }, NOW);

    expect(result.changed).toBe(true);
    expect(result.account.sections.skills).toEqual(section('hiscores', NOW, skills(76)));
  });

  it('leaves sections alone that the partial does not mention', () => {
    const account = accountWith({ bank: section('exporter', NOW - HOUR, bank(4151)) });
    const result = applyPartial(account, { sections: { inventory: section('exporter', NOW, bank(385)) } }, NOW);

    expect(result.changed).toBe(true);
    expect(result.account.sections.bank).toEqual(section('exporter', NOW - HOUR, bank(4151)));
    expect(result.account.sections.inventory).toEqual(section('exporter', NOW, bank(385)));
  });

  it('ignores unknown section names and sources that are not listed for a section', () => {
    const account = emptyAccount('rsn:test main', 'Test Main');
    const result = applyPartial(
      account,
      {
        sections: {
          collectionLog: section('exporter', NOW, { obtained: 12 }),
          bank: section('hiscores', NOW, bank(4151)),
          quests: section('manual', NOW, { 'Dragon Slayer I': 'FINISHED' }),
        },
      },
      NOW,
    );

    expect(result.changed).toBe(false);
    expect(result.account.sections).toEqual({});
    expect(result.account.revision).toBe(0);
  });

  it('ignores malformed sections', () => {
    const account = emptyAccount('rsn:test main', 'Test Main');
    const result = applyPartial(
      account,
      {
        sections: {
          skills: { value: skills(70), source: 'hiscores' },
          bank: section('exporter', NOW, null),
          slayer: null,
          equipment: { value: bank(4151), at: 'yesterday', source: 'exporter' },
        },
      },
      NOW,
    );

    expect(result.changed).toBe(false);
    expect(result.account.sections).toEqual({});
  });

  it('accepts a partial without a sections object', () => {
    const account = emptyAccount('rsn:test main', 'Test Main');
    expect(applyPartial(account, { rsn: 'Test Main' }, NOW).changed).toBe(false);
  });

  it('applies a different rsn and ignores an empty one', () => {
    const account = emptyAccount('4821973650127784531', 'Test Main');

    const renamed = applyPartial(account, { rsn: 'Iron Tester', sections: {} }, NOW);
    expect(renamed.changed).toBe(true);
    expect(renamed.account.rsn).toBe('Iron Tester');
    expect(renamed.account.revision).toBe(1);

    expect(applyPartial(account, { rsn: 'Test Main', sections: {} }, NOW).changed).toBe(false);
    expect(applyPartial(account, { rsn: '', sections: {} }, NOW).changed).toBe(false);
    expect(applyPartial(account, { sections: {} }, NOW).changed).toBe(false);
  });

  it('treats a non-breaking space in the rsn as a plain space', () => {
    const account = emptyAccount('4821973650127784531', 'Test Main');
    expect(applyPartial(account, { rsn: 'Test\u00a0Main', sections: {} }, NOW).changed).toBe(false);

    const renamed = applyPartial(account, { rsn: 'Iron\u00a0Tester', sections: {} }, NOW);
    expect(renamed.account.rsn).toBe('Iron Tester');
  });

  describe('mode precedence', () => {
    const base = emptyAccount('rsn:test main', 'Test Main');
    const fromHiscores = applyPartial(base, { mode: 'ironman', modeSource: 'hiscores', sections: {} }, NOW).account;
    const fromExporter = applyPartial(base, { mode: 'hardcore', modeSource: 'exporter', sections: {} }, NOW).account;

    it('takes the hiscores probe when nothing better is known', () => {
      expect(fromHiscores.mode).toBe('ironman');
      expect(fromHiscores.modeSource).toBe('hiscores');
      expect(fromHiscores.revision).toBe(1);
    });

    it('lets the exporter replace a hiscores mode', () => {
      const result = applyPartial(fromHiscores, { mode: 'group', modeSource: 'exporter', sections: {} }, NOW);
      expect(result.changed).toBe(true);
      expect(result.account.mode).toBe('group');
      expect(result.account.modeSource).toBe('exporter');
    });

    it('does not let hiscores replace an exporter mode', () => {
      const result = applyPartial(fromExporter, { mode: 'main', modeSource: 'hiscores', sections: {} }, NOW);
      expect(result.changed).toBe(false);
      expect(result.account.mode).toBe('hardcore');
      expect(result.account.modeSource).toBe('exporter');
    });

    it('lets the exporter replace its own earlier mode', () => {
      const result = applyPartial(fromExporter, { mode: 'ironman', modeSource: 'exporter', sections: {} }, NOW);
      expect(result.changed).toBe(true);
      expect(result.account.mode).toBe('ironman');
    });

    it('lets a later hiscores probe replace an earlier one', () => {
      const result = applyPartial(fromHiscores, { mode: 'main', modeSource: 'hiscores', sections: {} }, NOW);
      expect(result.changed).toBe(true);
      expect(result.account.mode).toBe('main');
    });

    it('records the exporter as the source when it confirms the same mode', () => {
      const result = applyPartial(fromHiscores, { mode: 'ironman', modeSource: 'exporter', sections: {} }, NOW);
      expect(result.changed).toBe(true);
      expect(result.account.mode).toBe('ironman');
      expect(result.account.modeSource).toBe('exporter');
    });

    it('changes nothing when mode and source are already stored', () => {
      const result = applyPartial(fromExporter, { mode: 'hardcore', modeSource: 'exporter', sections: {} }, NOW);
      expect(result.changed).toBe(false);
    });

    it('never replaces a known mode with "unknown" or an unrecognised value', () => {
      for (const mode of ['unknown', 'deadman', '', null, undefined]) {
        const result = applyPartial(fromHiscores, { mode, modeSource: 'exporter', sections: {} }, NOW);
        expect(result.changed).toBe(false);
        expect(result.account.mode).toBe('ironman');
        expect(result.account.modeSource).toBe('hiscores');
      }
    });
  });

  it('raises the revision by one per call, however much changed', () => {
    const account = accountWith({ skills: section('hiscores', NOW, skills(70)) });
    const result = applyPartial(
      account,
      {
        rsn: 'Iron Tester',
        mode: 'ironman',
        modeSource: 'exporter',
        sections: {
          skills: section('exporter', NOW + 1, skills(71)),
          bank: section('exporter', NOW + 1, bank(4151)),
          equipment: section('exporter', NOW + 1, bank(1215)),
        },
      },
      NOW + 2,
    );

    expect(result.account.revision).toBe(account.revision + 1);
    expect(result.account.updatedAt).toBe(NOW + 2);
  });

  it('keeps the id and the manual entries', () => {
    const account = {
      ...emptyAccount('4821973650127784531', 'Test Main'),
      manual: { owned: [4151], unlocks: { piety: true }, quests: { 'Dragon Slayer I': 'FINISHED' } },
    };
    const result = applyPartial(
      account,
      { accountHash: '999', sections: { skills: section('hiscores', NOW, skills(70)) } },
      NOW,
    );

    expect(result.account.id).toBe('4821973650127784531');
    expect(result.account.manual).toEqual(account.manual);
  });
});

describe('sectionValue', () => {
  it('returns the value of a known section and null for an unknown one', () => {
    const account = accountWith({ bank: section('exporter', NOW, bank(4151)) });
    expect(sectionValue(account, 'bank')).toEqual(bank(4151));
    expect(sectionValue(account, 'inventory')).toBeNull();
    expect(sectionValue(account, 'constructor')).toBeNull();
  });
});

describe('accountSummary', () => {
  it('reports identity, mode, age and which data exists', () => {
    const account = accountWith(
      { skills: section('hiscores', NOW, skills(70)), bank: section('questhelper', NOW, bank(4151)) },
      { mode: 'ironman', modeSource: 'hiscores' },
    );

    expect(accountSummary(account)).toEqual({
      id: 'rsn:test main',
      rsn: 'Test Main',
      mode: 'ironman',
      updatedAt: NOW,
      has: { skills: true, bank: true, quests: false },
    });
  });

  it('reports nothing available for an empty account', () => {
    expect(accountSummary(emptyAccount('rsn:iron tester', 'Iron Tester'))).toEqual({
      id: 'rsn:iron tester',
      rsn: 'Iron Tester',
      mode: 'unknown',
      updatedAt: 0,
      has: { skills: false, bank: false, quests: false },
    });
  });
});

// The marks of "I have this" of progress (the stage 3b part 1 plan, D8 and D10).
describe('marks', () => {
  it('account: isUnlockId takes progress: ids of the alphabet and refuses others', () => {
    for (const id of [
      'travel:poh:portal@barrows', 'progress:milestone:piety', 'progress:manual:reach-30-chompy-or-jubbly-bird-kills',
      'progress:diary:kourend-and-kebos:hard', 'progress:ca:grandmaster', "progress:manual:a (b), c. & d's",
    ]) {
      expect(isUnlockId(id), id).toBe(true);
    }
    for (const id of [
      'progress:', 'progress:milestone:', 'progress:piety', 'progress:quest:dragon-slayer-ii', 'progress:Milestone:piety',
      'progress:manual:Piety', 'progress:diary:varrock@hard', 'progress:ca:elite\n', 'progress:manual:a/b', 'PROGRESS:ca:elite',
      `progress:manual:${'a'.repeat(185)}`, 'manual:piety', 7, null,
    ]) {
      expect(isUnlockId(id), String(id)).toBe(false);
    }
    // 200 characters in all are taken, 201 are not.
    expect(isUnlockId(`progress:manual:${'a'.repeat(184)}`)).toBe(true);
  });

  it('account: the ids of the marks of a manual requirement, a diary tier and a Combat Achievement tier', () => {
    expect(manualMarkId('Reach 30 [[chompy bird|chompy]] or jubbly bird kills')).toBe('progress:manual:reach-30-chompy-bird-chompy-or-jubbly-bird-kills');
    expect(manualMarkId('Access to the Kalphite Lair')).toBe('progress:manual:access-to-the-kalphite-lair');
    // At most 200 characters in all, and every id one isUnlockId takes.
    const long = manualMarkId('word '.repeat(80));
    expect(long.length).toBeLessThanOrEqual(200);
    expect(isUnlockId(long)).toBe(true);
    expect(manualMarkId('…')).toBeNull();
    expect(manualMarkId(null)).toBeNull();

    expect(diaryMarkId('Lumbridge & Draynor', 'elite')).toBe('progress:diary:lumbridge-and-draynor:elite');
    expect(diaryMarkId('Lumbridge and Draynor Diary', 'Elite')).toBe('progress:diary:lumbridge-and-draynor:elite');
    expect(diaryAreaSlug('Kourend & Kebos Diary')).toBe('kourend-and-kebos');
    expect(diaryMarkId('', 'easy')).toBeNull();
    expect(diaryMarkId('Varrock', null)).toBeNull();

    expect(caMarkId('Grandmaster')).toBe('progress:ca:grandmaster');
    expect(caMarkId(null)).toBeNull();
    for (const id of [diaryMarkId('Western Provinces', 'easy'), caMarkId('Elite')]) expect(isUnlockId(id), id).toBe(true);
  });
});
