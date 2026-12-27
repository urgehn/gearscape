import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { HttpError, createHttp, userAgent } from '../../../src/main/http.js';
import {
  HISCORE_TABLES,
  hiscoresUrl,
  parseHiscores,
  fetchHiscores,
  probeMode,
  experienceOf,
  tableOfMarket,
  isListedThere,
} from '../../../src/main/sync/hiscores.js';

const fixture = JSON.parse(
  readFileSync(new URL('../../fixtures/hiscores-main.json', import.meta.url), 'utf8'),
);

const NOW = 1791828000000; // 2026-10-12T18:00:00Z
const BASE = 'https://secure.runescape.com';

// What the Task 4 HTTP client throws for a non-2xx answer.
function statusError(status, url = `${BASE}/x`) {
  return new HttpError(`HTTP ${status}`, { url, status, kind: 'status' });
}

// A fake http client whose getJson answers per hiscores table: a value resolves, an Error rejects.
function httpByTable(answers) {
  return {
    getJson: vi.fn(async (url) => {
      const table = /\/m=([a-z_]+)\//.exec(url)[1];
      const answer = answers[table];
      if (answer instanceof Error) throw answer;
      return answer;
    }),
  };
}

describe('HISCORE_TABLES and hiscoresUrl', () => {
  it('lists the five tables the app reads', () => {
    expect(HISCORE_TABLES).toEqual({
      main: 'hiscore_oldschool',
      ironman: 'hiscore_oldschool_ironman',
      hardcore: 'hiscore_oldschool_hardcore_ironman',
      ultimate: 'hiscore_oldschool_ultimate',
      hardcoreWorlds: 'hiscore_oldschool_hardcore_mains',
    });
    expect(Object.isFrozen(HISCORE_TABLES)).toBe(true);
  });

  // "hardcore" is a mode of ironman. The worlds of that name have a table of their own.
  it('the table of Hardcore Worlds is not the one of hardcore ironmen', () => {
    expect(HISCORE_TABLES.hardcoreWorlds).not.toBe(HISCORE_TABLES.hardcore);
    expect(hiscoresUrl('Test Main', 'hardcoreWorlds')).toBe(`${BASE}/m=hiscore_oldschool_hardcore_mains/index_lite.json?player=Test%20Main`);
    expect(hiscoresUrl('Test Main', 'hardcore')).toContain('/m=hiscore_oldschool_hardcore_ironman/');
  });

  it('builds the main-table URL by default', () => {
    expect(hiscoresUrl('Tester')).toBe(`${BASE}/m=hiscore_oldschool/index_lite.json?player=Tester`);
  });

  it('percent-encodes spaces and reserved characters in the name', () => {
    expect(hiscoresUrl('Test Main')).toBe(`${BASE}/m=hiscore_oldschool/index_lite.json?player=Test%20Main`);
    expect(hiscoresUrl('a&b=c')).toBe(`${BASE}/m=hiscore_oldschool/index_lite.json?player=a%26b%3Dc`);
  });

  it('sends a non-breaking space as a plain space and trims the name', () => {
    expect(hiscoresUrl(' Test\u00a0Main ')).toBe(hiscoresUrl('Test Main'));
  });

  it('uses the table of the requested mode', () => {
    expect(hiscoresUrl('Iron Tester', 'ironman')).toBe(
      `${BASE}/m=hiscore_oldschool_ironman/index_lite.json?player=Iron%20Tester`,
    );
    expect(hiscoresUrl('Iron Tester', 'hardcore')).toContain('/m=hiscore_oldschool_hardcore_ironman/');
    expect(hiscoresUrl('Iron Tester', 'ultimate')).toContain('/m=hiscore_oldschool_ultimate/');
  });

  it('rejects a table it does not know', () => {
    expect(() => hiscoresUrl('Test Main', 'seasonal')).toThrow(RangeError);
    expect(() => hiscoresUrl('Test Main', 'constructor')).toThrow(RangeError);
  });
});

describe('parseHiscores', () => {
  it('reads the fixture as the full 25 + 91 row response', () => {
    expect(fixture.skills).toHaveLength(25);
    expect(fixture.activities).toHaveLength(91);
  });

  it('keys ranked skills by lower-case name, overall included', () => {
    const { skills } = parseHiscores(fixture);
    expect(skills.overall).toEqual({ level: 1591, xp: 29432073, rank: 512345 });
    expect(skills.attack).toEqual({ level: 82, xp: 2514336, rank: 203457 });
    expect(skills.construction).toEqual({ level: 63, xp: 382812, rank: 719511 });
    expect(Object.keys(skills)).toHaveLength(23);
  });

  // Review Focus 1: an unranked skill arrives as { rank: -1, level: 1, xp: 0 } and must stay unknown.
  it('omits unranked skills instead of reporting level 1', () => {
    const unranked = fixture.skills.filter((row) => row.rank === -1).map((row) => row.name);
    expect(unranked).toEqual(['Runecraft', 'Sailing']);

    const { skills } = parseHiscores(fixture);
    expect('sailing' in skills).toBe(false);
    expect('runecraft' in skills).toBe(false);
    expect(Object.values(skills).every((skill) => skill.rank > 0 && skill.level > 1)).toBe(true);
  });

  it('keys ranked activities by the exact hiscores name', () => {
    const { activities } = parseHiscores(fixture);
    expect(activities).toEqual({
      'Clue Scrolls (all)': 57,
      'Clue Scrolls (easy)': 12,
      'Clue Scrolls (medium)': 31,
      'Clue Scrolls (hard)': 14,
      'Collections Logged': 412,
      'Barrows Chests': 143,
      'Giant Mole': 85,
      Kraken: 950,
      "K'ril Tsutsaroth": 25,
      Scurrius: 40,
      Tempoross: 64,
      'TzTok-Jad': 2,
      Vorkath: 127,
      Wintertodt: 510,
      Zulrah: 312,
    });
  });

  // The collection log is no boss, but its total is all the app can know about the log: neither
  // the hiscores nor a RuneLite file lists the items. The Account view shows it by this name.
  it('keeps Collections Logged when ranked', () => {
    const row = fixture.activities.find((entry) => entry.name === 'Collections Logged');
    expect(row).toMatchObject({ rank: 157849, score: 412 });

    expect(parseHiscores(fixture).activities['Collections Logged']).toBe(412);
    // Unranked it is unknown, like every other activity: no key, not a 0.
    const unranked = { skills: [], activities: [{ id: 19, name: 'Collections Logged', rank: -1, score: -1 }] };
    expect('Collections Logged' in parseHiscores(unranked).activities).toBe(false);
  });

  // Review Focus 1: an unranked kill count is unknown, whether the score is sent as -1 or as 0.
  it('omits unranked activities, including the ones sent with score 0', () => {
    const zeroScored = fixture.activities.filter((row) => row.rank === -1 && row.score === 0);
    expect(zeroScored.map((row) => row.name)).toEqual(['Brutus', 'Mad Angel', 'Maggot King']);

    const { activities } = parseHiscores(fixture);
    expect('Brutus' in activities).toBe(false);
    expect('Abyssal Sire' in activities).toBe(false);
    expect(Object.values(activities).every((score) => score > 0)).toBe(true);
  });

  it('omits rows without a rank and skips rows whose name is not a string', () => {
    const { skills, activities } = parseHiscores({
      skills: [
        { id: 1, name: 'Attack', level: 60, xp: 273742 },
        { id: 2, name: null, rank: 5, level: 70, xp: 737627 },
        { id: 3, rank: 6, level: 71, xp: 814445 },
        null,
        { id: 4, name: 'Hitpoints', rank: 900, level: 75, xp: 1210421 },
      ],
      activities: [
        { id: 0, name: 'Zulrah', score: 50 },
        { id: 1, name: 42, rank: 3, score: 7 },
        'Vorkath',
        { id: 2, name: 'Kraken', rank: 12, score: 9 },
      ],
    });
    expect(skills).toEqual({ hitpoints: { level: 75, xp: 1210421, rank: 900 } });
    expect(activities).toEqual({ Kraken: 9 });
  });

  it('skips ranked rows that carry no usable level or score', () => {
    const { skills, activities } = parseHiscores({
      skills: [
        { id: 1, name: 'Attack', rank: 10, level: '99', xp: 13034431 },
        { id: 2, name: 'Defence', rank: 11, level: 50, xp: -1 },
      ],
      activities: [
        { id: 0, name: 'Zulrah', rank: 4, score: -1 },
        { id: 1, name: 'Vorkath', rank: 5, score: '12' },
      ],
    });
    expect(skills).toEqual({ defence: { level: 50, xp: null, rank: 11 } });
    expect(activities).toEqual({});
  });

  it('throws a TypeError when the response is not a hiscores document', () => {
    expect(() => parseHiscores(null)).toThrow(TypeError);
    expect(() => parseHiscores('<!DOCTYPE html>')).toThrow(TypeError);
    expect(() => parseHiscores({ skills: [], activities: {} })).toThrow(TypeError);
    expect(() => parseHiscores({ skills: 'none', activities: [] })).toThrow(TypeError);
    expect(() => parseHiscores({ activities: [] })).toThrow(TypeError);
  });
});

describe('fetchHiscores', () => {
  it('asks the main table once and returns both sections stamped with now', async () => {
    const http = { getJson: vi.fn().mockResolvedValue(fixture) };
    const partial = await fetchHiscores(http, 'Test Main', NOW);

    expect(http.getJson).toHaveBeenCalledTimes(1);
    expect(http.getJson.mock.calls[0][0]).toBe(hiscoresUrl('Test Main'));
    expect(Object.keys(partial)).toEqual(['rsn', 'sections']);
    expect(partial.rsn).toBe('Test Main');
    expect(Object.keys(partial.sections)).toEqual(['skills', 'activities']);
    expect(partial.sections.skills).toEqual({
      value: parseHiscores(fixture).skills,
      at: NOW,
      source: 'hiscores',
    });
    expect(partial.sections.activities).toEqual({
      value: parseHiscores(fixture).activities,
      at: NOW,
      source: 'hiscores',
    });
  });

  it('keeps the name it was asked for, not the spelling in the response', async () => {
    const http = { getJson: vi.fn().mockResolvedValue(fixture) };
    const partial = await fetchHiscores(http, 'test_main', NOW);
    expect(partial.rsn).toBe('test_main');
  });

  // Review Focus 1: an unknown player is an HTML 404, which the HTTP client reports as HttpError 404.
  it('returns null when the player is not on the hiscores', async () => {
    const http = { getJson: vi.fn().mockRejectedValue(statusError(404)) };
    await expect(fetchHiscores(http, 'No Such Player', NOW)).resolves.toBeNull();
  });

  it('lets every other failure propagate', async () => {
    const unavailable = statusError(503);
    const offline = new HttpError('offline', { url: `${BASE}/x`, kind: 'network' });
    const html = new HttpError('not json', { url: `${BASE}/x`, status: 200, kind: 'content-type' });
    const notHttp = Object.assign(new Error('boom'), { status: 404 });

    for (const error of [unavailable, offline, html, notHttp]) {
      const http = { getJson: vi.fn().mockRejectedValue(error) };
      await expect(fetchHiscores(http, 'Test Main', NOW)).rejects.toBe(error);
    }
  });

  it('rejects with a TypeError when a 200 answer is not a hiscores document', async () => {
    const http = { getJson: vi.fn().mockResolvedValue({ error: 'maintenance' }) };
    await expect(fetchHiscores(http, 'Test Main', NOW)).rejects.toThrow(TypeError);
  });

  it('leaves out a section that has no ranked rows', async () => {
    const unrankedSkills = fixture.skills.map((row) => ({ ...row, rank: -1, level: 1, xp: 0 }));
    const unrankedActivities = fixture.activities.map((row) => ({ ...row, rank: -1, score: -1 }));

    const onlyActivities = await fetchHiscores(
      { getJson: vi.fn().mockResolvedValue({ ...fixture, skills: unrankedSkills }) },
      'Test Main',
      NOW,
    );
    expect(Object.keys(onlyActivities.sections)).toEqual(['activities']);

    const nothing = await fetchHiscores(
      { getJson: vi.fn().mockResolvedValue({ skills: unrankedSkills, activities: unrankedActivities }) },
      'Test Main',
      NOW,
    );
    expect(nothing).toEqual({ rsn: 'Test Main', sections: {} });
  });
});

// The same lookups through the real HTTP client with a fake fetch. This pins the whole path from
// the raw answer of the hiscores server to the result, across this module and src/main/http.js.
describe('hiscores through the real HTTP client', () => {
  // What the hiscores send for an unknown player: status 404 and an HTML page, not JSON.
  const NOT_FOUND_PAGE =
    '<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>404 - Page not found</title></head></html>';
  const notFoundAnswer = () =>
    new Response(NOT_FOUND_PAGE, { status: 404, headers: { 'content-type': 'text/html' } });
  const jsonAnswer = () =>
    new Response(JSON.stringify(fixture), { status: 200, headers: { 'content-type': 'application/json' } });

  function httpWith(answer) {
    const fetchImpl = vi.fn(async (url) => answer(String(url)));
    return { http: createHttp({ fetchImpl, userAgent: userAgent('2.0.0') }), fetchImpl };
  }

  it('reads a JSON answer into a partial', async () => {
    const { http, fetchImpl } = httpWith(jsonAnswer);
    const partial = await fetchHiscores(http, 'Test Main', NOW);

    expect(String(fetchImpl.mock.calls[0][0])).toBe(hiscoresUrl('Test Main'));
    expect(partial.sections.skills.value.slayer).toEqual({ level: 77, xp: 1532420, rank: 625683 });
    expect(partial.sections.activities.value.Zulrah).toBe(312);
    expect('sailing' in partial.sections.skills.value).toBe(false);
  });

  // Review Focus 1: the lookup of an unknown player ends as "not found", not as a parse crash.
  it('reports the HTML 404 page of an unknown player as not found', async () => {
    const { http, fetchImpl } = httpWith(notFoundAnswer);
    await expect(fetchHiscores(http, 'No Such Player', NOW)).resolves.toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('fails instead of parsing when an HTML page arrives with status 200', async () => {
    const { http } = httpWith(
      () => new Response(NOT_FOUND_PAGE, { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    await expect(fetchHiscores(http, 'Test Main', NOW)).rejects.toMatchObject({
      name: 'HttpError',
      kind: 'content-type',
    });
  });

  it('probes the mode tables until one of them knows the player', async () => {
    const { http, fetchImpl } = httpWith((url) =>
      url.includes('/m=hiscore_oldschool_ironman/') ? jsonAnswer() : notFoundAnswer(),
    );
    await expect(probeMode(http, 'Iron Tester')).resolves.toBe('ironman');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});

describe('fetchHiscores, by table', () => {
  it('asks the table it is told, and the main one unless told', async () => {
    const asked = async (...table) => {
      const http = { getJson: vi.fn().mockResolvedValue(fixture) };
      const partial = await fetchHiscores(http, 'Test Main', NOW, ...table);
      expect(partial.sections.skills).toEqual({ value: parseHiscores(fixture).skills, at: NOW, source: 'hiscores' });
      return http.getJson.mock.calls.map(([url]) => url);
    };
    expect(await asked()).toEqual([hiscoresUrl('Test Main', 'main')]);
    expect(await asked('main')).toEqual([hiscoresUrl('Test Main', 'main')]);
    expect(await asked('hardcoreWorlds')).toEqual([hiscoresUrl('Test Main', 'hardcoreWorlds')]);
  });

  it('gives null for a name the table does not know, whichever table', async () => {
    const http = httpByTable({ hiscore_oldschool_hardcore_mains: statusError(404), hiscore_oldschool: fixture });
    expect(await fetchHiscores(http, 'Test Main', NOW, 'hardcoreWorlds')).toBeNull();
    expect(await fetchHiscores(http, 'Test Main', NOW)).not.toBeNull();
  });

  it('asks nothing of a table it does not know', async () => {
    const http = { getJson: vi.fn().mockResolvedValue(fixture) };
    await expect(fetchHiscores(http, 'Test Main', NOW, 'seasonal')).rejects.toThrow(RangeError);
    expect(http.getJson).not.toHaveBeenCalled();
  });
});

describe('tableOfMarket', () => {
  it('is the table of Hardcore Worlds for that market, and the main one for every other', () => {
    expect(tableOfMarket('hardcore')).toBe('hardcoreWorlds');
    expect(tableOfMarket('main')).toBe('main');
    expect(tableOfMarket('unknown')).toBe('main');
    // What is no market at all is asked for as before this version.
    for (const odd of [undefined, null, '', 'other', 'hardcoreWorlds', 'Hardcore', 7]) expect(tableOfMarket(odd), String(odd)).toBe('main');
    // Each answer names a table that can be asked.
    for (const market of ['main', 'hardcore', 'unknown']) expect(Object.hasOwn(HISCORE_TABLES, tableOfMarket(market))).toBe(true);
  });
});

describe('isListedThere', () => {
  const M = 1_000_000;
  // What a table or a snapshot says of a character: that in all, and of each skill.
  const xp = (total, skills = {}) => ({ xp: total, skills });

  it('is true where the table of Hardcore Worlds gives the total the snapshot has, 100,000 up or down', () => {
    expect(isListedThere(xp(2 * M), null, xp(2 * M))).toBe(true);
    expect(isListedThere(xp(2 * M), null, xp(2_099_999))).toBe(true);
    expect(isListedThere(xp(2 * M), null, xp(2_100_000))).toBe(true);
    expect(isListedThere(xp(2 * M), null, xp(2_100_001))).toBe(false);
    expect(isListedThere(xp(2_099_999), null, xp(2 * M))).toBe(true);
    expect(isListedThere(xp(2_100_000), null, xp(2 * M))).toBe(true);
    expect(isListedThere(xp(2_100_001), null, xp(2 * M))).toBe(false);
  });

  it('is false where one skill both of them name is more than 100,000 off', () => {
    const there = xp(2 * M, { attack: M, strength: M });
    expect(isListedThere(there, null, xp(2 * M, { attack: M, strength: M }))).toBe(true);
    expect(isListedThere(there, null, xp(2 * M, { attack: 1_100_000, strength: 900_000 }))).toBe(true);
    expect(isListedThere(there, null, xp(2 * M, { attack: 1_100_001, strength: 899_999 }))).toBe(false);
    expect(isListedThere(there, null, xp(2 * M, { attack: 899_999, strength: 1_100_001 }))).toBe(false);
    // A skill only one of them names says nothing, and neither does a snapshot that names none.
    expect(isListedThere(there, null, xp(2 * M, { magic: 5 * M }))).toBe(true);
    expect(isListedThere(xp(2 * M, { magic: 5 * M }), null, xp(2 * M, { attack: M }))).toBe(true);
    expect(isListedThere(there, null, { xp: 2 * M, skills: null })).toBe(true);
  });

  // A name is one character on each table. Where the main table knows it with more than a new character has, nobody can say
  // from the hiscores which of the two is played.
  it('is false where the main table knows the name with more than a new character has', () => {
    expect(isListedThere(xp(2 * M), xp(5000), xp(2 * M))).toBe(false);
    expect(isListedThere(xp(2 * M), xp(2 * M), xp(2 * M))).toBe(false);
    expect(isListedThere(xp(2 * M), xp(1155), xp(2 * M))).toBe(false);
    // 1,154 is what a character starts with, all of it in Hitpoints.
    expect(isListedThere(xp(2 * M), xp(1154, { hitpoints: 1154 }), xp(2 * M))).toBe(true);
    expect(isListedThere(xp(2 * M), xp(0), xp(2 * M))).toBe(true);
    expect(isListedThere(xp(2 * M), null, xp(2 * M))).toBe(true);
  });

  it('is false where the table does not know the name, or one of them gives no total', () => {
    expect(isListedThere(null, null, xp(2 * M))).toBe(false);
    expect(isListedThere(undefined, null, xp(2 * M))).toBe(false);
    expect(isListedThere(xp(2 * M), null, null)).toBe(false);
    expect(isListedThere(xp(2 * M), null, undefined)).toBe(false);
    for (const none of [null, undefined, Number.NaN, '2000000', -1]) {
      expect(isListedThere(xp(none), null, xp(2 * M)), String(none)).toBe(false);
      expect(isListedThere(xp(2 * M), null, xp(none)), String(none)).toBe(false);
    }
    // A total below nothing is none, however near the other one is.
    expect(isListedThere(xp(-1), null, xp(50_000))).toBe(false);
    expect(isListedThere(xp(50_000), null, xp(-1))).toBe(false);
    expect(isListedThere(xp(50_000), xp(-1), xp(50_000))).toBe(false);
    // A skill given as less than nothing says nothing, like one that is not named.
    expect(isListedThere(xp(2 * M, { attack: -1 }), null, xp(2 * M, { attack: 500_000 }))).toBe(true);
    // A main table that answered without a total says nothing of how much it knows: not listed for sure.
    expect(isListedThere(xp(2 * M), xp(null), xp(2 * M))).toBe(false);
    expect(isListedThere(xp(2 * M), {}, xp(2 * M))).toBe(false);
  });

  it('takes what experienceOf() makes of an answer', async () => {
    const there = experienceOf(await fetchHiscores({ getJson: async () => fixture }, 'Test Main', NOW, 'hardcoreWorlds'));
    expect(isListedThere(there, null, { xp: there.xp + 50_000, skills: there.skills })).toBe(true);
    expect(isListedThere(there, null, { xp: there.xp + 150_000, skills: there.skills })).toBe(false);
  });
});

describe('probeMode', () => {
  const notFound = statusError(404);

  // Which market a character plays in is never a mode of the account.
  it('never looks for a mode in the table of a market', async () => {
    const http = httpByTable({
      hiscore_oldschool_ultimate: notFound,
      hiscore_oldschool_hardcore_ironman: notFound,
      hiscore_oldschool_ironman: notFound,
      hiscore_oldschool_hardcore_mains: fixture,
    });
    await expect(probeMode(http, 'Test Main')).resolves.toBe('main');
    expect(http.getJson.mock.calls.map(([url]) => url)).toEqual([
      hiscoresUrl('Test Main', 'ultimate'),
      hiscoresUrl('Test Main', 'hardcore'),
      hiscoresUrl('Test Main', 'ironman'),
    ]);
  });

  it('reports ultimate after one request when the ultimate table knows the player', async () => {
    const http = httpByTable({ hiscore_oldschool_ultimate: fixture });
    await expect(probeMode(http, 'Iron Tester')).resolves.toBe('ultimate');
    expect(http.getJson.mock.calls.map(([url]) => url)).toEqual([hiscoresUrl('Iron Tester', 'ultimate')]);
  });

  it('reports hardcore before ironman, because a hardcore account is on both tables', async () => {
    const http = httpByTable({
      hiscore_oldschool_ultimate: notFound,
      hiscore_oldschool_hardcore_ironman: fixture,
      hiscore_oldschool_ironman: fixture,
    });
    await expect(probeMode(http, 'Iron Tester')).resolves.toBe('hardcore');
    expect(http.getJson.mock.calls.map(([url]) => url)).toEqual([
      hiscoresUrl('Iron Tester', 'ultimate'),
      hiscoresUrl('Iron Tester', 'hardcore'),
    ]);
  });

  it('reports ironman when only the ironman table knows the player', async () => {
    const http = httpByTable({
      hiscore_oldschool_ultimate: notFound,
      hiscore_oldschool_hardcore_ironman: notFound,
      hiscore_oldschool_ironman: fixture,
    });
    await expect(probeMode(http, 'Iron Tester')).resolves.toBe('ironman');
  });

  it('reports main when all three tables answer 404', async () => {
    const http = httpByTable({
      hiscore_oldschool_ultimate: notFound,
      hiscore_oldschool_hardcore_ironman: notFound,
      hiscore_oldschool_ironman: notFound,
    });
    await expect(probeMode(http, 'Test Main')).resolves.toBe('main');
    expect(http.getJson.mock.calls.map(([url]) => url)).toEqual([
      hiscoresUrl('Test Main', 'ultimate'),
      hiscoresUrl('Test Main', 'hardcore'),
      hiscoresUrl('Test Main', 'ironman'),
    ]);
  });

  it('propagates a failure that is not a 404 and stops probing', async () => {
    const timeout = new HttpError('timed out', { url: `${BASE}/x`, kind: 'timeout' });
    const http = httpByTable({
      hiscore_oldschool_ultimate: notFound,
      hiscore_oldschool_hardcore_ironman: timeout,
      hiscore_oldschool_ironman: fixture,
    });
    await expect(probeMode(http, 'Iron Tester')).rejects.toBe(timeout);
    expect(http.getJson).toHaveBeenCalledTimes(2);
  });
});

// Whose save a snapshot shows is told by it: the account has at least what the hiscores list (shared/portfolio/save.js).
describe('experienceOf', () => {
  const partialOf = async (json) => fetchHiscores({ getJson: async () => json }, 'Test Main', NOW);
  const skill = (name, xp, rank = 100) => ({ id: 1, name, rank, level: rank > 0 ? 50 : 1, xp });

  it('is the experience of Overall, and of each skill that is ranked', async () => {
    const { xp, skills } = experienceOf(await partialOf(fixture));
    expect(xp).toBe(29432073);
    expect(skills).toMatchObject({ attack: 2514336, construction: 382812 });
    expect(Object.keys(skills)).toHaveLength(22); // not Runecraft and Sailing
    expect(experienceOf(await partialOf({ skills: [skill('Overall', 500), skill('Attack', 300)], activities: [] }))).toEqual({ xp: 500, skills: { attack: 300 } });
  });

  it('is the sum of the ranked skills for a player whose Overall is not ranked', async () => {
    const skills = [skill('Overall', 0, -1), skill('Attack', 300), skill('Defence', -1, -1), skill('Ranged', 250)];
    expect(experienceOf(await partialOf({ skills, activities: [] }))).toEqual({ xp: 550, skills: { attack: 300, ranged: 250 } });
    expect(experienceOf(await partialOf({ skills: [skill('Overall', undefined), skill('Attack', 300)], activities: [] }))).toEqual({ xp: 300, skills: { attack: 300 } });
  });

  it('is null where the hiscores say nothing of it', async () => {
    expect(experienceOf(await partialOf({ skills: [skill('Overall', 0, -1)], activities: [{ id: 0, name: 'Zulrah', rank: 5, score: 60 }] }))).toBeNull();
    expect(experienceOf(await partialOf({ skills: [skill('Attack', undefined)], activities: [] }))).toBeNull();
  });
});
