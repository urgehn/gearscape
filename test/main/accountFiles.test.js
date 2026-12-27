import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccountFiles } from '../../src/main/accountFiles.js';

// What keeps the files of an account safe is tested through the modules made on top of this one
// (trades.test.js, portfolio/files.test.js). Here is what none of them could show of its own.

const MAIN = { id: '4821973650127784531', rsn: 'Test Main' };

let dir;
let files;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-account-files-'));
  files = createAccountFiles({
    dir,
    what: 'notes',
    version: 1,
    empty: () => ({ notes: [] }),
    isWhole: (raw) => Array.isArray(raw.notes),
    clean: (raw) => ({ value: { notes: raw?.notes ?? [] }, dropped: 0 }),
    pack: ({ notes }) => ({ notes }),
    merge: (own) => own,
  });
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('a change that gives no content back', () => {
  it.each([
    ['nothing at all', () => undefined],
    ['null', () => null],
    ['an answer without the content', () => ({ note: 'a' })],
    ['null for the content', () => ({ value: null })],
    ['an answer without the content after a wait', async () => ({})],
  ])('is a mistake in the code when it gives %s, and nothing is written', async (_label, change) => {
    await files.change(MAIN, () => ({ value: { notes: ['a'] } }));
    const names = await fs.readdir(dir);
    const before = await fs.readFile(path.join(dir, names[0]), 'utf8');

    const error = await files.change(MAIN, change).catch((caught) => caught);
    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toMatch(/^notes: /);
    expect(error.message).not.toContain(MAIN.id);

    expect(await fs.readdir(dir)).toEqual(names);
    expect(await fs.readFile(path.join(dir, names[0]), 'utf8')).toBe(before);
    expect(await files.get(MAIN)).toEqual({ notes: ['a'] });
    // And the next change goes through.
    await files.change(MAIN, ({ notes }) => ({ value: { notes: [...notes, 'b'] } }));
    expect(await files.get(MAIN)).toEqual({ notes: ['a', 'b'] });
  });
});

// A store of notes like the one above, with what a test adds. Two of them are one where each note stands once.
const notesFiles = (options = {}) =>
  createAccountFiles({
    dir,
    what: 'notes',
    version: 1,
    empty: () => ({ notes: [] }),
    isWhole: (raw) => Array.isArray(raw.notes),
    clean: (raw) => ({ value: { notes: raw?.notes ?? [] }, dropped: 0 }),
    pack: ({ notes }) => ({ notes }),
    merge: (own, other) => {
      const added = other.notes.filter((note) => !own.notes.includes(note));
      return added.length > 0 ? { notes: [...own.notes, ...added] } : own;
    },
    ...options,
  });
const noting = (text) => ({ notes }) => ({ value: { notes: [...notes, text] } });
const MAIN_FILE = `${MAIN.id}.json`;
// Every file of the folder with its text.
const bytes = async () =>
  Object.fromEntries(await Promise.all((await fs.readdir(dir)).sort().map(async (name) => [name, await fs.readFile(path.join(dir, name), 'utf8')])));

// RuneLite's plugin gives an account by its name first, and its number later. Whether the two are one player is not for
// this module to say: two characters can have had the same name.
describe('what stands under the name of an account', () => {
  const NAMED = { id: 'rsn:test main', rsn: 'Test Main' };
  const NAMED_FILE = 'rsn_test_main.json';
  // Both files, as a store that joins nothing leaves them.
  const bothFiles = async () => {
    const apart = notesFiles({ mayJoin: () => false });
    await apart.change(MAIN, noting('a'));
    await apart.change(NAMED, noting('n'));
    return bytes();
  };

  it('is folded into the account without the option, as before', async () => {
    await bothFiles();
    expect(await notesFiles().get(MAIN)).toEqual({ notes: ['a', 'n'] });
    expect(Object.keys(await bytes())).toEqual([MAIN_FILE, `${MAIN_FILE}.bak`]);
  });

  it('stays where it is while mayJoin says no: both files are there, byte for byte', async () => {
    const before = await bothFiles();
    expect(Object.keys(before)).toEqual([MAIN_FILE, NAMED_FILE]);
    const asked = [];
    const own = notesFiles({
      mayJoin: (...ids) => {
        asked.push(ids);
        return false;
      },
    });

    expect(await own.get(MAIN)).toEqual({ notes: ['a'] });
    expect(await own.get(NAMED)).toEqual({ notes: ['n'] });
    expect(await bytes()).toEqual(before);
    // Asked with the account and with its name, and not for the name alone.
    expect(asked).toEqual([[MAIN.id, NAMED.id]]);

    // A change of the one leaves the other alone too.
    await own.change(MAIN, noting('b'));
    expect(await own.get(MAIN)).toEqual({ notes: ['a', 'b'] });
    expect((await bytes())[NAMED_FILE]).toBe(before[NAMED_FILE]);
  });

  it('is folded in at the first use after a no became a yes', async () => {
    await bothFiles();
    let may = false;
    const asked = [];
    const own = notesFiles({
      mayJoin: (...ids) => {
        asked.push(ids);
        return may;
      },
    });

    expect(await own.get(MAIN)).toEqual({ notes: ['a'] });
    may = true;
    expect(await own.get(MAIN)).toEqual({ notes: ['a', 'n'] });
    expect(Object.keys(await bytes())).toEqual([MAIN_FILE, `${MAIN_FILE}.bak`]);
    // It is asked at every use, a change too.
    await own.change(MAIN, noting('b'));
    expect(asked).toEqual([[MAIN.id, NAMED.id], [MAIN.id, NAMED.id], [MAIN.id, NAMED.id]]);
  });

  it('stays where it is unless mayJoin says a plain yes', async () => {
    const before = await bothFiles();
    for (const answer of [async () => true, () => 'yes', () => 1, () => undefined, () => null]) {
      expect(await notesFiles({ mayJoin: answer }).get(MAIN)).toEqual({ notes: ['a'] });
    }
    expect(await bytes()).toEqual(before);
  });

  // Whoever answers looks at what the stores hold, and is asked from inside the queue of both files.
  it('does not stand still when mayJoin asks the store from inside a change', async () => {
    await bothFiles();
    const inside = [];
    const own = notesFiles({
      mayJoin: (id, namedId) => {
        inside.push(own.get({ id }), own.get({ id: namedId }), own.change({ id: namedId }, noting('late')));
        return false;
      },
    });

    const answer = await own.change(MAIN, noting('b'));
    expect(answer.value).toEqual({ notes: ['a', 'b'] });
    expect(await Promise.all(inside)).toEqual([{ notes: ['a', 'b'] }, { notes: ['n'] }, { value: { notes: ['n', 'late'] } }]);
    expect(await own.get(NAMED)).toEqual({ notes: ['n', 'late'] });
  });
});

describe('a damaged file of which no copy could be read', () => {
  const GOOD = JSON.stringify({ version: 1, accountId: MAIN.id, notes: ['a'] });
  const OF_ANOTHER = JSON.stringify({ version: 1, accountId: '999', notes: ['x'] });
  const NEWER = JSON.stringify({ version: 2, accountId: MAIN.id, notes: ['a'], more: true });
  // The file of the account and the copy beside it, null for one that is not there.
  const withFiles = async (file, copy) => {
    if (file !== null) await fs.writeFile(path.join(dir, MAIN_FILE), file);
    if (copy !== null) await fs.writeFile(path.join(dir, `${MAIN_FILE}.bak`), copy);
    const aside = [];
    return { aside, own: notesFiles({ onAside: (id) => aside.push(id) }) };
  };

  it.each([
    ['the file is damaged and has no copy', 'garbage', null, 1],
    ['the file and its copy are both damaged', 'garbage', '{"version":1', 2],
    ['only a damaged copy is left', null, '', 1],
    ['the file is that of another account, and has no copy', OF_ANOTHER, null, 1],
  ])('is told of once, where %s', async (_label, file, copy, setAside) => {
    const { own, aside } = await withFiles(file, copy);
    expect(await own.get(MAIN)).toEqual({ notes: [] });
    expect(aside).toEqual([MAIN.id]);
    expect(Object.keys(await bytes()).filter((name) => name.includes('.damaged-'))).toHaveLength(setAside);

    await own.change(MAIN, noting('b'));
    expect(await own.get(MAIN)).toEqual({ notes: ['b'] });
    expect(aside).toEqual([MAIN.id]);
  });

  it.each([
    ['there is no file', null, null, []],
    ['the file is good', GOOD, null, ['a']],
    ['the file is damaged and its copy is good', 'garbage', GOOD, ['a']],
    ['only a good copy is left', null, GOOD, ['a']],
    ['the file is of a newer version', NEWER, null, ['a']],
  ])('is not told of where %s', async (_label, file, copy, notes) => {
    const { own, aside } = await withFiles(file, copy);
    expect(await own.get(MAIN)).toEqual({ notes });
    expect(aside).toEqual([]);
  });

  it('is not told of while the file cannot be set aside, and is once it could be', async () => {
    const { own, aside } = await withFiles('garbage', null);
    const rename = vi.spyOn(fs, 'rename').mockRejectedValue(Object.assign(new Error('EPERM: simulated'), { code: 'EPERM' }));
    await expect(own.get(MAIN)).rejects.toMatchObject({ code: 'EPERM' });
    rename.mockRestore();
    expect(aside).toEqual([]);
    expect(await own.get(MAIN)).toEqual({ notes: [] });
    expect(aside).toEqual([MAIN.id]);
  });

  // The file is set aside before anybody knows what the copy beside it holds.
  it.each([
    ['is told of once where it turns out to be damaged too', 'garbage too', [], [MAIN.id]],
    ['is told of once where it is gone by then', null, [], [MAIN.id]],
    ['is not told of where it turns out to be good', GOOD, ['a'], []],
  ])('with a copy that cannot be read at first %s', async (_label, copy, notes, told) => {
    const { own, aside } = await withFiles('garbage', copy);
    const { readFile } = fs;
    const read = vi.spyOn(fs, 'readFile').mockImplementation(async (file, ...rest) => {
      if (String(file).endsWith('.bak')) throw Object.assign(new Error('EBUSY: simulated'), { code: 'EBUSY' });
      return readFile(file, ...rest);
    });
    await expect(own.get(MAIN)).rejects.toMatchObject({ code: 'EBUSY' });
    read.mockRestore();
    expect(Object.keys(await bytes())).not.toContain(MAIN_FILE);
    expect(aside).toEqual([]);

    expect(await own.get(MAIN)).toEqual({ notes });
    await own.get(MAIN);
    expect(aside).toEqual(told);
  });

  // Between setting a file aside and the next write the app can end, and with a full disk that time is long.
  it.each([
    ['the file', `${MAIN.id}.damaged-5.json`],
    ['the copy beside it', `${MAIN.id}.bak.damaged-5.json`],
  ])('is told of at a later start, where nothing was written since %s was set aside', async (_label, name) => {
    const { own, aside } = await withFiles(null, null);
    await fs.writeFile(path.join(dir, name), 'garbage');
    expect(await own.get(MAIN)).toEqual({ notes: [] });
    await own.get(MAIN);
    expect(aside).toEqual([MAIN.id]);

    // From the next write on there is a file, and nothing is told twice.
    await own.change(MAIN, noting('b'));
    const later = [];
    expect(await notesFiles({ onAside: (id) => later.push(id) }).get(MAIN)).toEqual({ notes: ['b'] });
    expect(later).toEqual([]);
    expect((await bytes())[name]).toBe('garbage');
  });

  it('is not told of for what was set aside of somebody else, or is no such file', async () => {
    const { own, aside } = await withFiles(null, null);
    const names = [`${MAIN.id}5.damaged-5.json`, `5${MAIN.id}.damaged-5.json`, `${MAIN.id}.json.7.tmp`, `${MAIN.id}.damaged-5.json.tmp`, `${MAIN.id}.damaged-.json`];
    for (const name of names) await fs.writeFile(path.join(dir, name), 'garbage');
    expect(await own.get(MAIN)).toEqual({ notes: [] });
    expect(aside).toEqual([]);
  });

  it('is an error while nobody can say whether something was set aside, and is told of once somebody can', async () => {
    const { own, aside } = await withFiles(null, null);
    await fs.writeFile(path.join(dir, `${MAIN.id}.damaged-5.json`), 'garbage');
    const list = vi.spyOn(fs, 'readdir').mockRejectedValue(Object.assign(new Error('EACCES: simulated'), { code: 'EACCES' }));
    await expect(own.get(MAIN)).rejects.toMatchObject({ name: 'AccountFileError', code: 'EACCES' });
    list.mockRestore();
    expect(aside).toEqual([]);
    expect(await own.get(MAIN)).toEqual({ notes: [] });
    expect(aside).toEqual([MAIN.id]);
  });

  it('is not looked for where nobody is to be told', async () => {
    await fs.writeFile(path.join(dir, MAIN_FILE), 'garbage');
    const list = vi.spyOn(fs, 'readdir');
    expect(await notesFiles().get(MAIN)).toEqual({ notes: [] });
    expect(list).not.toHaveBeenCalled();
    list.mockRestore();
  });
});

// The file under the name goes when it is folded into the account. What was set aside of it would then lie there without a
// file, as after a loss that nobody has noted.
describe('what was set aside under the name of an account', () => {
  const NAMED = { id: 'rsn:test main', rsn: 'Test Main' };
  const NAMED_FILE = 'rsn_test_main.json';
  const doc = (accountId, notes) => JSON.stringify({ version: 1, accountId, notes });
  const put = (name, text) => fs.writeFile(path.join(dir, name), text);

  it('goes into the account with the rest, and nobody is told of a loss at the next start', async () => {
    await put(MAIN_FILE, doc(MAIN.id, ['a']));
    await put(`${MAIN.id}.damaged-5.json`, 'of the account');
    await put(NAMED_FILE, doc(NAMED.id, ['n']));
    await put('rsn_test_main.damaged-5.json', 'first');
    await put('rsn_test_main.bak.damaged-9.json', 'second');
    const aside = [];
    const onAside = (id) => aside.push(id);
    expect(await notesFiles({ onAside }).get(MAIN)).toEqual({ notes: ['a', 'n'] });
    const { [MAIN_FILE]: file, [`${MAIN_FILE}.bak`]: copy, ...others } = await bytes();
    expect([file, copy]).toEqual([doc(MAIN.id, ['a', 'n']), doc(MAIN.id, ['a', 'n'])]);
    // Each keeps its time, or takes the next one that is free.
    expect(others).toEqual({
      [`${MAIN.id}.damaged-5.json`]: 'of the account', [`${MAIN.id}.damaged-6.json`]: 'first', [`${MAIN.id}.damaged-9.json`]: 'second',
    });

    const later = notesFiles({ onAside, mayJoin: () => false });
    expect([await later.get(MAIN), await later.get(NAMED)]).toEqual([{ notes: ['a', 'n'] }, { notes: [] }]);
    expect(aside).toEqual([]);
  });

  it('makes no loss of an account that had no file and gets nothing with the fold', async () => {
    await put(NAMED_FILE, doc(NAMED.id, []));
    await put('rsn_test_main.damaged-5.json', 'first');
    const aside = [];
    const onAside = (id) => aside.push(id);
    expect(await notesFiles({ onAside }).get(MAIN)).toEqual({ notes: [] });
    expect(await notesFiles({ onAside }).get(MAIN)).toEqual({ notes: [] });
    expect(aside).toEqual([]);
    expect((await bytes())[`${MAIN.id}.damaged-5.json`]).toBe('first');
  });

  it('stays where it is while the two may not be joined, and without somebody to tell', async () => {
    await put(NAMED_FILE, doc(NAMED.id, ['n']));
    await put('rsn_test_main.damaged-5.json', 'first');
    await notesFiles({ onAside: () => {}, mayJoin: () => false }).get(MAIN);
    expect(Object.keys(await bytes())).toEqual(['rsn_test_main.damaged-5.json', NAMED_FILE]);
    await notesFiles().get(MAIN);
    expect(Object.keys(await bytes())).toEqual([MAIN_FILE, `${MAIN_FILE}.bak`, 'rsn_test_main.damaged-5.json']);
  });
});

// Before a write the content as it was goes to the copy. Where the last change matters more than having the state before it,
// that copy would bring back what was changed.
describe('the copy beside a file', () => {
  const COPY = `${MAIN_FILE}.bak`;
  const notesIn = async (name) => JSON.parse((await bytes())[name] ?? 'null')?.notes ?? null;

  it('is one write older, unless it is to say the same', async () => {
    const older = notesFiles();
    for (const text of ['a', 'b', 'c']) await older.change(MAIN, noting(text));
    expect([await notesIn(MAIN_FILE), await notesIn(COPY)]).toEqual([['a', 'b', 'c'], ['a', 'b']]);

    const same = notesFiles({ hasSameCopy: true });
    await same.change(MAIN, noting('d'));
    expect([await notesIn(MAIN_FILE), await notesIn(COPY)]).toEqual([['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd']]);
  });

  it('is there from the second write on, as without that', async () => {
    const same = notesFiles({ hasSameCopy: true });
    await same.change(MAIN, noting('a'));
    expect(Object.keys(await bytes())).toEqual([MAIN_FILE]);
  });

  it('is taken away where it cannot follow, and the change stands all the same', async () => {
    const same = notesFiles({ hasSameCopy: true });
    await same.change(MAIN, noting('a'));
    const { rename } = fs;
    let copies = 0;
    const renaming = vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      if (String(to).endsWith('.bak') && (copies += 1) === 2) throw Object.assign(new Error('ENOSPC: simulated'), { code: 'ENOSPC' });
      return rename(from, to);
    });
    expect(await same.change(MAIN, noting('b'))).toEqual({ value: { notes: ['a', 'b'] } });
    renaming.mockRestore();
    expect(copies).toBe(2);
    expect(Object.keys(await bytes())).toEqual([MAIN_FILE]);
    expect(await notesIn(MAIN_FILE)).toEqual(['a', 'b']);
  });
});
