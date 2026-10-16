// The wikitext tools the page and cell parsers stand on: what the wiki does not render is
// removed, templates are found by a balanced scan, a position knows its headings and its tab,
// a text is cut into the templates, links and words that stand side by side in it, and markup
// is reduced to the text a reader sees.
import { describe, expect, it } from 'vitest';
import { columnHeadAt, findTemplates, headingPathAt, plainText, stripInert, tabAt, topLevel } from '../../../src/shared/setup/wikitext.js';
import { GOLDEN, rawPage } from './data.js';

describe('wikitext', () => {
  it('stripInert removes comments, nowiki and pre', () => {
    expect(stripInert('a<!-- {{Inventory|x}} -->b')).toBe('ab');
    expect(stripInert('a<!--\nover\nlines\n-->b')).toBe('ab');
    expect(stripInert('a<nowiki>{{Inventory|x}}</nowiki>b')).toBe('ab');
    expect(stripInert('a<pre style="x">\n{{Inventory|x}}\n</pre>b')).toBe('ab');
    expect(stripInert('a<NOWIKI>x</NoWiki>b')).toBe('ab');
  });

  it('stripInert: an unclosed comment runs to the end', () => {
    expect(stripInert('a<!-- b {{Inventory|x}}')).toBe('a');
  });

  it('stripInert: a self-closed nowiki holds nothing and swallows nothing', () => {
    expect(stripInert('a<nowiki/>b {{Inventory|x}} c</nowiki>d')).toBe('a<nowiki/>b {{Inventory|x}} c</nowiki>d');
    expect(stripInert('a<nowiki />b<nowiki>c</nowiki>d')).toBe('a<nowiki />bd');
  });

  it('stripInert: what opens first wins, and an unclosed nowiki is text', () => {
    // The nowiki tag inside the comment opens nothing.
    expect(stripInert('a<!-- <nowiki> -->b</nowiki>c')).toBe('ab</nowiki>c');
    expect(stripInert('a<nowiki><!-- x</nowiki>b-->c')).toBe('ab-->c');
    expect(stripInert('a<nowiki>b')).toBe('a<nowiki>b');
  });

  it('stripInert keeps a commented-out parameter from replacing the real one', () => {
    // One-defence pure: an old ammo list stands in a comment inside the second gear table.
    const { content } = rawPage('One-defence pure');
    const ammo4 = (text) => findTemplates(text, 'Recommended equipment')[1].named.ammo4;

    expect(content).toContain('<!-- |ammo1 = ');
    expect(ammo4(stripInert(content))).toBe('{{plink|Rune arrow}} /</br>{{plink|Atlatl dart}}');
    // Read as written, the copy in the comment would be the last one and win.
    expect(ammo4(content)).toBe('{{plink|Atlatl dart}} -->');
  });

  it('stripInert gives an empty text for anything that is no text', () => {
    expect([undefined, null, 5, {}].map(stripInert)).toEqual(['', '', '', '']);
  });

  it('findTemplates finds nested templates and survives an unbalanced opening', () => {
    const text = 'a {{{plink|Guardian boots}} b {{Inventory|x}}';

    expect(findTemplates(text, 'Inventory')).toEqual([
      { name: 'Inventory', start: 30, end: 45, source: '{{Inventory|x}}', named: {}, positional: ['x'] },
    ]);
    // The typo leaves one brace over; the template behind it is still read.
    expect(findTemplates(text, 'plink').map((template) => template.source)).toEqual(['{{plink|Guardian boots}}']);

    // A wanted template inside another one is found as well, in document order: the first
    // stands behind "{{Inventory|1=" (14 characters), the second 30 further on, behind
    // "{{Cheap food}}|2={{MinPrice|A|", the third behind the second, "}}}} " and its own length.
    const nested = findTemplates('{{Inventory|1={{Cheap food}}|2={{MinPrice|A|{{Cheap food}}}}}} {{Cheap food}}', ['Inventory', 'Cheap food']);
    expect(nested.map((template) => [template.name, template.start])).toEqual([
      ['Inventory', 0],
      ['Cheap food', 14],
      ['Cheap food', 44],
      ['Cheap food', 63],
    ]);
    expect(nested[0].named).toEqual({ 1: '{{Cheap food}}', 2: '{{MinPrice|A|{{Cheap food}}}}' });

    // An opening that never closes is no template, and hides none that follows.
    expect(findTemplates('{{Inventory|a {{Inventory|b}}', 'Inventory').map((template) => template.source)).toEqual(['{{Inventory|b}}']);
    expect(findTemplates('{{Inventory|a', 'Inventory')).toEqual([]);
  });

  it('template names ignore first-letter case and underscores', () => {
    const text = '{{recommended_equipment|style=Melee}} {{Recommended equipment\n|style = Ranged\n}} {{ Recommended  equipment }} {{Recommended Equipment|x}}';
    const found = findTemplates(text, 'Recommended equipment');

    // Only the first letter is free: "Recommended Equipment" is another template.
    expect(found.map((template) => template.named)).toEqual([{ style: 'Melee' }, { style: 'Ranged' }, {}]);
    expect(found.every((template) => template.name === 'Recommended equipment')).toBe(true);
    expect(findTemplates('{{Efn|a}}{{efn|b}}{{NamedRef|c}}', ['efn', 'namedRef']).map((template) => template.name)).toEqual(['efn', 'efn', 'namedRef']);
    // A longer name that starts the same is not a match.
    expect(findTemplates('{{Inventory/doc|x}} {{Inventory2}}', 'Inventory')).toEqual([]);
  });

  it("a value with '=' inside a link or template stays positional", () => {
    const [template] = findTemplates('{{Inventory|[[A|b=c]]|{{plink|X|txt=y}}|3 = z|key=[[A|b=c]]|| last }}', 'Inventory');

    expect(template.positional).toEqual(['[[A|b=c]]', '{{plink|X|txt=y}}', '', 'last']);
    expect(template.named).toEqual({ 3: 'z', key: '[[A|b=c]]' });
  });

  it('findTemplates: positional keeps empty values, and the last value of a name wins', () => {
    const [template] = findTemplates('{{Inventory|A||C|1=X|1=Y|}}', 'Inventory');

    expect(template.positional).toEqual(['A', '', 'C', '']);
    expect(template.named).toEqual({ 1: 'Y' });
    expect(findTemplates(undefined, 'Inventory')).toEqual([]);
  });

  it('findTemplates reads the gear tables of every golden page', () => {
    // One {{Recommended equipment}} per bucket row; see TEMPLATE_COUNTS in fixtures.test.js.
    const counts = GOLDEN.map((title) => findTemplates(stripInert(rawPage(title).content), 'Recommended equipment').length);

    expect(counts).toEqual([6, 3, 3, 15, 3, 4, 2, 5, 3, 1, 5, 3, 8]);
  });

  it('headingPathAt', () => {
    const text = [
      'intro',
      '==Equipment==',
      'a',
      '===[[Melee]] setup===',
      'b',
      '==== Budget ====',
      'c',
      "==''Inventory''==",
      'd',
    ].join('\n');

    expect(headingPathAt(text, text.indexOf('intro'))).toEqual([]);
    expect(headingPathAt(text, text.indexOf('a\n'))).toEqual(['Equipment']);
    // A level-3 heading under a level-2 one, with its link reduced to the label.
    expect(headingPathAt(text, text.indexOf('b\n'))).toEqual(['Equipment', 'Melee setup']);
    expect(headingPathAt(text, text.indexOf('c\n'))).toEqual(['Equipment', 'Melee setup', 'Budget']);
    // A new level-2 heading closes everything below it.
    expect(headingPathAt(text, text.length)).toEqual(['Inventory']);
  });

  it('headingPathAt: a level-1 line and a line with other text are no headings', () => {
    const text = '=Top=\n==Real==\nx == y ==\n|style==Melee==\nend';

    expect(headingPathAt(text, text.length)).toEqual(['Real']);
  });

  const TABBED = [
    'before {{A}}',
    '<tabber>',
    'Ranged (crossbow)=',
    '{{B}}',
    '|-|',
    'Melee=',
    '{{C|x=1}}',
    '<tabber>',
    'Inner one={{D}}',
    '|-|Inner two=',
    '{{E}}',
    '</tabber>',
    '{{F}}',
    '|-|',
    ' Magic =',
    '{{G}}',
    '</tabber>',
    'between {{H}}',
    '<tabber class="x">',
    'Solo={{I}}',
    '</tabber>',
  ].join('\n');
  const tabOf = (name) => tabAt(TABBED, TABBED.indexOf(`{{${name}`));

  it('tabAt gives the label of the innermost tab', () => {
    expect(tabOf('B')).toEqual({ tabber: 0, tab: 0, label: 'Ranged (crossbow)' });
    // The '=' of a parameter is not the tab's first one.
    expect(tabOf('C')).toEqual({ tabber: 0, tab: 1, label: 'Melee' });
    expect(tabOf('D')).toEqual({ tabber: 1, tab: 0, label: 'Inner one' });
    expect(tabOf('E')).toEqual({ tabber: 1, tab: 1, label: 'Inner two' });
    // Behind the inner tabber the outer tab goes on: the inner separator did not end it.
    expect(tabOf('F')).toEqual({ tabber: 0, tab: 1, label: 'Melee' });
    expect(tabOf('G')).toEqual({ tabber: 0, tab: 2, label: 'Magic' });
    expect(tabOf('I')).toEqual({ tabber: 2, tab: 0, label: 'Solo' });
  });

  it('tabAt is null outside a tabber', () => {
    expect(tabOf('A')).toBeNull();
    expect(tabOf('H')).toBeNull();
    expect(tabAt('no tabs here', 3)).toBeNull();
    // An opening that never closes is no tabber.
    expect(tabAt('<tabber>\nA=\n{{X}}', 14)).toBeNull();
    expect(tabAt(undefined, 0)).toBeNull();
  });

  it('tabAt: a tab without a label has an empty one', () => {
    expect(tabAt('<tabber>\n{{X}}\n|-|\nB=\n{{Y}}\n</tabber>', 10)).toEqual({ tabber: 0, tab: 0, label: '' });
  });

  it('tabAt reads the two tabs of the Vorkath gear tables', () => {
    const text = stripInert(rawPage('Vorkath/Strategies').content);
    const tables = findTemplates(text, 'Recommended equipment');

    // Amendment 5.6: the tab is "Ranged", the style of its table "Ranged (crossbow)".
    expect(tables.map((table) => [tabAt(text, table.start).label, table.named.style])).toEqual([
      ['Ranged', 'Ranged (crossbow)'],
      ['Melee', 'Melee'],
    ]);
    expect(tables.map((table) => tabAt(text, table.start).tab)).toEqual([0, 1]);
    expect(headingPathAt(text, tables[0].start).at(-1)).toBe('Equipment');
  });
});

describe('columnHeadAt', () => {
  const table = [
    '===Setups===',
    '{| class="wikitable"',
    '!Minimum',
    "!'''Standard'''",
    '! style="width:20%" | [[Bow of Faerdhinen|Bowfa]]',
    '|-',
    '|{{Equipment',
    '|head = Helm of Neitiznot',
    '|cape = Fire cape',
    '}}',
    '|',
    '{{Equipment',
    '|head = Blood Moon helm',
    '}}',
    '|{{Equipment|head = Serpentine helm}}',
    '|-',
    '|{{Inventory|Shark}}||{{Inventory|Manta ray}}||{{Inventory|Anglerfish}}',
    '|}',
    'After the table: {{Equipment|head = Torva full helm}}',
  ].join('\n');
  const headOf = (needle, from = 0) => columnHeadAt(table, table.indexOf(needle, from));

  it('names the column a template of a wiki table stands in', () => {
    // The lines of a template that begin with "|" are its parameters, not cells of the table.
    expect(headOf('{{Equipment\n|head = Helm of Neitiznot')).toBe('Minimum');
    expect(headOf('{{Equipment\n|head = Blood Moon helm')).toBe('Standard');
    // A header cell with attributes and a link is read as its text.
    expect(headOf('{{Equipment|head = Serpentine helm')).toBe('Bowfa');
    // The row below, written on one line.
    expect(headOf('{{Inventory|Shark')).toBe('Minimum');
    expect(headOf('{{Inventory|Manta ray')).toBe('Standard');
    expect(headOf('{{Inventory|Anglerfish')).toBe('Bowfa');
  });

  it('is null outside a table, in a table without a header row, and in a column that has no header', () => {
    expect(headOf('{{Equipment|head = Torva full helm')).toBeNull();
    expect(columnHeadAt('{|\n|{{Equipment|head = Coif}}\n|}', 5)).toBeNull();
    expect(columnHeadAt('{|\n!One\n|-\n|a\n|{{Equipment|head = Coif}}\n|}', 16)).toBeNull();
    // Header cells written on one line.
    const inline = '{|\n!One!!Two\n|-\n|a\n|{{Equipment|head = Coif}}\n|}';
    expect(columnHeadAt(inline, inline.indexOf('{{Equipment'))).toBe('Two');
    // Two header rows say nothing certain about a column.
    const twoRows = '{|\n!One\n|-\n!Two\n|-\n|{{Equipment|head = Coif}}\n|}';
    expect(columnHeadAt(twoRows, twoRows.indexOf('{{Equipment'))).toBeNull();
    expect(columnHeadAt(null, 3)).toBeNull();
    expect(columnHeadAt('text', 2)).toBeNull();
  });
});

describe('plainText', () => {
  it('links, templates, quotes and entities', () => {
    expect(plainText('[[Slayer task|task]] only')).toBe('task only');
    expect(plainText('if using [[Toxic blowpipe]]')).toBe('if using Toxic blowpipe');
    // Letters that follow a link belong to its label.
    expect(plainText('400 [[Castle wars ticket]]s')).toBe('400 Castle wars tickets');
    expect(plainText('See [[#Ranged|Ranged]] or [[:Category:Bosses]]')).toBe('See Ranged or Category:Bosses');
    expect(plainText('Needs {{SCP|Slayer|75}} first{{efn|x {{plink|Y}} z}}.')).toBe('Needs first.');
    expect(plainText("'''Warning:''' ''always'' skulled, the player's risk")).toBe("Warning: always skulled, the player's risk");
    expect(plainText('Fire &amp; ice &gt; 5 &lt; 9&nbsp;&quot;x&quot; &#91;UK&#93; &#x5B;US&#x5d;')).toBe('Fire & ice > 5 < 9 "x" [UK] [US]');
    expect(plainText('  a\n\n b\t c<br/>d</br>e  ')).toBe('a b c d e');
  });

  it('an entity is decoded once, and one it does not know stays', () => {
    expect(plainText('&amp;lt;b&amp;gt; &ndash; &#0; &bogus;')).toBe('&lt;b&gt; &ndash; &#0; &bogus;');
    // Names every object has are no entities either.
    expect(plainText('&constructor; &toString; &__proto__;')).toBe('&constructor; &toString; &__proto__;');
  });

  it('a link to another site is its label', () => {
    expect(plainText('see the [https://tools.runescape.wiki/osrs-dps/ DPS calculator] or [//example.org] [1]')).toBe('see the DPS calculator or [1]');
  });

  it('a picture is its alt text, else nothing', () => {
    expect(plainText('a [[File:Defence icon.png|link=Defence|alt=Defence]] 20')).toBe('a Defence 20');
    expect(plainText('a [[File:X.png|20px]] b [[Image:Y.png]] c')).toBe('a b c');
    // The link in the caption goes with its picture.
    expect(plainText('a [[File:X.png|thumb|A [[Vorkath|blue dragon]]]] b')).toBe('a b');
  });

  it('braces that do not pair up stay as the wiki wrote them', () => {
    expect(plainText('(or: Blessed body}')).toBe('(or: Blessed body}');
    expect(plainText('a {{ b {{x}} c')).toBe('a {{ b c');
    expect(plainText('{{{plink|Guardian boots}} left')).toBe('left');
  });

  it('tags in a footnote do not survive as tags', () => {
    expect(plainText('<script>alert(1)</script>x')).toBe('alert(1)x');
    expect(plainText('<small>(40 [[Defence]])</small> 1<sup class="x">st</sup> floor')).toBe('(40 Defence) 1st floor');
    // Two halves that only meet once the tag between them is gone, however deep.
    expect(plainText('<scr<script>ipt>alert(1)</scr</script>ipt>')).not.toMatch(/</);
    expect(plainText('<s<s<s<s<b>cript>cript>cript>cript>x')).toBe('x');
    // Nor does one that was written with entities.
    expect(plainText('&lt;img src=x onerror=alert(1)&gt;y &#60;b&#62;z')).toBe('y z');
    // A sign that opens no tag is text.
    expect(plainText('5 < 9 and a<b')).toBe('5 < 9 and a<b');
  });

  it('gives an empty text for anything that is no text', () => {
    expect([undefined, null, 7, ['a']].map(plainText)).toEqual(['', '', '', '']);
  });
});

describe('topLevel', () => {
  const kinds = (text) => topLevel(text).map((piece) => piece.kind);

  it('cuts a text into templates, links and the text between them', () => {
    const text = 'a {{plink|Rope|pic=Rope (x2)}} or [[Desert Diary|Hard Desert Diary]] b';

    expect(topLevel(text)).toEqual([
      { kind: 'text', start: 0, end: 2, source: 'a ' },
      { kind: 'template', start: 2, end: 30, source: '{{plink|Rope|pic=Rope (x2)}}', name: 'plink', named: { pic: 'Rope (x2)' }, positional: ['Rope'] },
      { kind: 'text', start: 30, end: 34, source: ' or ' },
      { kind: 'link', start: 34, end: 68, source: '[[Desert Diary|Hard Desert Diary]]', target: 'Desert Diary', label: 'Hard Desert Diary' },
      { kind: 'text', start: 68, end: 70, source: ' b' },
    ]);
  });

  it('the pieces cover the text without a gap', () => {
    for (const title of GOLDEN) {
      const content = stripInert(rawPage(title).content);
      const pieces = topLevel(content);

      expect(pieces.map((piece) => piece.source).join(''), title).toBe(content);
      expect(pieces.every((piece) => content.slice(piece.start, piece.end) === piece.source), title).toBe(true);
    }
  });

  it('a link without a label is labelled by its target, and an underscore is a space', () => {
    expect(topLevel('[[Gemstone_Crab]]')).toEqual([
      { kind: 'link', start: 0, end: 17, source: '[[Gemstone_Crab]]', target: 'Gemstone Crab', label: 'Gemstone Crab' },
    ]);
    expect(topLevel('[[:Category:Bosses|]]')[0]).toMatchObject({ target: 'Category:Bosses', label: 'Category:Bosses' });
    expect(topLevel('[[Yama#Contracts|the contracts]]')[0]).toMatchObject({ target: 'Yama#Contracts', label: 'the contracts' });
  });

  it('a picture is a piece of its own kind, with the links of its caption inside it', () => {
    const pieces = topLevel('[[File:Culinaromancer.png|thumb|right|The [[Culinaromancer]]|150px]] [[Image:Y.png]] [[Dragonfire]]');

    expect(pieces.map((piece) => [piece.kind, piece.target ?? null])).toEqual([
      ['file', 'File:Culinaromancer.png'], ['text', null], ['file', 'Image:Y.png'], ['text', null], ['link', 'Dragonfire'],
    ]);
    expect(Object.keys(pieces[0])).toEqual(['kind', 'start', 'end', 'source', 'target']);
  });

  it('a leading colon makes a picture a link to the page of its file, as on the wiki', () => {
    expect(topLevel('[[:File:Vorkath.png|the picture]]')).toEqual([
      { kind: 'link', start: 0, end: 33, source: '[[:File:Vorkath.png|the picture]]', target: 'File:Vorkath.png', label: 'the picture' },
    ]);
    expect(topLevel('[[ : Image:Vorkath.png]]')[0]).toMatchObject({ kind: 'link', target: 'Image:Vorkath.png', label: 'Image:Vorkath.png' });
    expect(topLevel('[[image:Vorkath.png|50px]]')[0]).toMatchObject({ kind: 'file', target: 'image:Vorkath.png' });
  });

  it('what stands inside a template or a link is no piece of its own', () => {
    expect(kinds('{{efn|The [[ring of 3rd age]] is listed {{plink|x}} elsewhere.}}')).toEqual(['template']);
    expect(kinds('[[A|{{b}} c]]')).toEqual(['link']);
    // The bar of the inner link separates no parameter of the template.
    expect(topLevel('{{efn|see [[A|B]]|name=x}}')[0]).toMatchObject({ positional: ['see [[A|B]]'], named: { name: 'x' } });
  });

  it('a template name is given as written, tidied', () => {
    expect(topLevel('{{ Rune_pouch |Fire rune}}{{SCP|Quest}}{{NA}}').map((piece) => piece.name)).toEqual(['Rune pouch', 'SCP', 'NA']);
  });

  it('an opening that never closes is text', () => {
    expect(topLevel('a {{b [[c')).toEqual([{ kind: 'text', start: 0, end: 9, source: 'a {{b [[c' }]);
    expect(kinds('a [[b {{c}} d')).toEqual(['text', 'template', 'text']);
    // One brace too many, as on a real page: the template behind it is still read.
    expect(topLevel('{{{plink|Guardian boots}} left').map((piece) => [piece.kind, piece.source])).toEqual([
      ['text', '{'], ['template', '{{plink|Guardian boots}}'], ['text', ' left'],
    ]);
  });

  it('gives no piece for an empty text and for anything that is no text', () => {
    expect(['', undefined, null, 7, ['a']].map(topLevel)).toEqual([[], [], [], [], []]);
  });
});
