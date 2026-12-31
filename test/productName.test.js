// The app is called PvMCore. It was GearScape until 2.4.2-beta.17, and what an installed copy is found by
// keeps that name: the folder of its data, the program, the app id and the update files' home on GitHub.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (file) => readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8');
const filesOf = (folder, ending) => readdirSync(fileURLToPath(new URL(`../${folder}`, import.meta.url)), { recursive: true })
  .map((file) => `${folder}/${String(file).replaceAll('\\', '/')}`)
  .filter((file) => file.endsWith(ending));
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/\s.*$/gm, '');
// Where the data lies is said as it is.
const DATA_FOLDER = '%APPDATA%\\\\GearScape';
const linesWith = (file, text) => text.replaceAll(DATA_FOLDER, '').split('\n').filter((line) => line.includes('GearScape')).map((line) => `${file}: ${line.trim().slice(0, 120)}`);

describe('the name people see', () => {
  it('is in no text of a page any more the old one', () => {
    const found = ['src/renderer', 'src/shared'].flatMap((folder) => filesOf(folder, '.js')).flatMap((file) => linesWith(file, withoutComments(read(file))));
    expect(found).toEqual([]);
  });

  it('is PvMCore in the window, before and after the page is there', () => {
    expect(read('src/index.html')).toContain('<title>PvMCore</title>');
    expect(linesWith('src/index.html', read('src/index.html'))).toEqual([]);
    expect(read('src/main/index.js')).toContain("title: 'PvMCore'");
  });

  it('is PvMCore in the news of every version and in what is told of a rune pouch', () => {
    expect(linesWith('releases.json', read('src/shared/releases.json'))).toEqual([]);
    const { about, ...told } = JSON.parse(read('src/shared/data/magic-usage.json'));
    expect(typeof about).toBe('string');
    expect(JSON.stringify(told)).not.toContain('GearScape');
  });
});
