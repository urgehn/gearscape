// Gear cells of the recommended_equipment bucket (amendment 5.1 steps 3 to 9): item tokens,
// what stands between them, and the footnotes of the matching wikitext cell. Synthetic cells
// write an item as [[File:x.png|link=Name]]; real ones come from the 61 fixture rows.
import { describe, expect, it } from 'vitest';
import {
  BUCKET_SLOTS,
  GEAR_SLOTS,
  WORN_SLOTS,
  attachFootnotes,
  cellFootnotes,
  namedFootnotes,
  parseBucketCell,
} from '../../../src/shared/setup/gearCell.js';
import { findTemplates, stripInert } from '../../../src/shared/setup/wikitext.js';
import { GOLDEN, rawBucketRows, rawPage, weaponLists } from './data.js';

const item = (name) => `[[File:x.png|link=${name}]]`;
// An item as {{plink}} renders it: the picture in its span, then the text link.
const plink = (name, label = name) => `<span class="plink-template">[[File:${name}.png|link=${name}]]</span>[[${name}|${label}]]`;
// A footnote as the bucket holds it: a strip marker between two DEL characters.
const MARK = '\u007f\'"`UNIQ--ref-0000003A-QINU`"\'\u007f';

// → the wiki names of a cell as parts › tiers › alternatives.
const names = (cell) => cell.parts.map((part) => part.tiers.map((tier) => tier.alts.map((alt) => alt.wikiName)));
const alts = (cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts));
const altOf = (cell, name) => alts(cell).find((alt) => alt.wikiName === name);

// The gear tables of a golden page as [{ style, slots }], in page order.
const tablesOf = (title) =>
  rawBucketRows(title).map((row) => {
    const table = JSON.parse(row.json);
    return { style: table.style, slots: table['Recommended Equipment'] };
  });
// One real cell: wiki row `row` of a slot of the table with that style.
const rawCell = (title, style, slot, row) => tablesOf(title).find((table) => table.style === style).slots[slot][row - 1];
const realCell = (...where) => parseBucketCell(rawCell(...where));

// Which kinds of separator a parsed cell holds.
const kinds = (cell) => ({
  part: cell.parts.length > 1,
  tier: cell.parts.some((part) => part.tiers.length > 1),
  alt: cell.parts.some((part) => part.tiers.some((tier) => tier.alts.length > 1)),
});

describe('gearCell', () => {
  it('names the slots of the bucket, of a gear table and of the worn gear', () => {
    expect(BUCKET_SLOTS).toEqual(['head', 'neck', 'cape', 'body', 'legs', 'weapon', '2h', 'shield', 'ammo', 'hands', 'feet', 'ring', 'special']);
    expect(GEAR_SLOTS).toEqual(['head', 'neck', 'cape', 'body', 'legs', 'weapon', 'twoHanded', 'shield', 'ammo', 'hands', 'feet', 'ring', 'special']);
    expect(WORN_SLOTS).toEqual(['weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring']);
    expect([BUCKET_SLOTS, GEAR_SLOTS, WORN_SLOTS].every(Object.isFrozen)).toBe(true);
    // Every slot key of the fixture rows is one of the bucket's.
    const seen = new Set(GOLDEN.flatMap((title) => tablesOf(title).flatMap((table) => Object.keys(table.slots))));
    expect([...seen].filter((slot) => !BUCKET_SLOTS.includes(slot))).toEqual([]);
  });

  it('"/" makes alternatives', () => {
    const cell = realCell('Vorkath/Strategies', 'Ranged (crossbow)', 'head', 1);

    expect(names(cell)).toEqual([[['Masori mask (f)', 'Void ranger helm']]]);
    expect(alts(cell).map((alt) => alt.marks)).toEqual([0, 1]);
    expect(cell.parts[0].tiers[0].alts[0]).toEqual({
      wikiName: 'Masori mask (f)',
      file: 'Masori mask (f).png',
      annotations: [],
      marks: 0,
      notes: [],
    });
    expect([cell.lead, cell.text]).toEqual([null, null]);
  });

  it('"+" binds loosest', () => {
    // "Fighter torso / Blood Moon chestplate + Crystal body"
    expect(names(realCell('Fortis Colosseum/Strategies', 'Ranged', 'body', 4))).toEqual([
      [['Fighter torso', 'Blood Moon chestplate']],
      [['Crystal body']],
    ]);
    expect(names(parseBucketCell(`${item('A')} + ${item('B')} / ${item('C')} > ${item('D')}`))).toEqual([[['A']], [['B', 'C'], ['D']]]);
    // Inferno: "Seeking dragon arrow / Blessing[note] + Dragon dart" in an ammo list.
    const inferno = realCell('Inferno/Strategies', 'First cape', 'ammo', 1);
    expect(names(inferno)).toEqual([[['Seeking dragon arrow', 'Blessing']], [['Dragon dart']]]);
    expect(alts(inferno).map((alt) => alt.marks)).toEqual([0, 1, 0]);
    // Where one stretch of text holds two kinds of sign, the loosest decides.
    expect(names(parseBucketCell(`${item('A')} > ${item('B')} > and ${item('C')} / + ${item('D')} / > ${item('E')}`))).toEqual([
      [['A'], ['B']],
      [['C']],
      [['D'], ['E']],
    ]);
  });

  it('">" makes tiers inside a part', () => {
    // "Oathplate chest > Torva platebody + Masori body (f)"
    expect(names(parseBucketCell(`${plink('Oathplate chest')} > ${plink('Torva platebody')} + ${plink('Masori body (f)')}`))).toEqual([
      [['Oathplate chest'], ['Torva platebody']],
      [['Masori body (f)']],
    ]);
  });

  it('"Bandos godsword + Elder maul > Dragon warhammer"', () => {
    const cell = realCell('Chambers of Xeric/Strategies', 'Melee', 'special', 1);

    expect(names(cell)).toEqual([[['Bandos godsword']], [['Elder maul'], ['Dragon warhammer']]]);
    // Two footnotes on the godsword, one on each of the others.
    expect(alts(cell).map((alt) => alt.marks)).toEqual([2, 1, 1]);
  });

  it('"&amp;", "and" and "with" start a part; "&gt;" starts a tier; "or" and a comma are alternatives', () => {
    const cell = parseBucketCell(
      `${item('A')} &amp; ${item('B')} and ${item('C')} With ${item('D')} &gt; ${item('E')} or ${item('F')}, ${item('G')} OR: ${item('H')}`,
    );

    expect(names(cell)).toEqual([[['A']], [['B']], [['C']], [['D'], ['E', 'F', 'G', 'H']]]);
    // The words that separate are no remarks.
    expect(alts(cell).flatMap((alt) => alt.annotations)).toEqual([]);
    // A word is a separator only as a whole word.
    expect(names(parseBucketCell(`${item('A')} wand ${item('B')} withal ${item('C')}`))).toEqual([[['A', 'B', 'C']]]);
  });

  it('"+" without a space before it', () => {
    // The sign stands directly before the line break and the next item:
    // "Scythe of Vitur +</br>Eye of Ayak +</br>Twisted bow".
    expect(rawCell('Dagannoth Kings/Strategies', 'Tribrid (All Kings)', 'weapon', 1)).toContain(' +</br><span');
    expect(names(realCell('Dagannoth Kings/Strategies', 'Tribrid (All Kings)', 'weapon', 1))).toEqual([
      [['Scythe of Vitur']],
      [['Eye of Ayak']],
      [['Twisted bow']],
    ]);
    // Row 5 of the same list also has a "/" with a space on one side only, and one with none.
    expect(names(realCell('Dagannoth Kings/Strategies', 'Tribrid (All Kings)', 'weapon', 5))).toEqual([
      [['Zombie axe', "Belle's folly"]],
      [['Warped sceptre', "Iban's staff"]],
      [['Crystal bow', 'Magic shortbow (i)']],
    ]);
    expect(names(parseBucketCell(`${item('A')}+${item('B')}`))).toEqual([[['A']], [['B']]]);
  });

  it('a bare line break makes equal alternatives', () => {
    expect(rawCell("K'ril Tsutsaroth/Strategies", 'Melee', 'body', 2)).toMatch(/\]\]<br\/><span/);
    expect(names(realCell("K'ril Tsutsaroth/Strategies", 'Melee', 'body', 2))).toEqual([[['Bandos chestplate', 'Fighter torso']]]);
    expect(names(realCell("K'ril Tsutsaroth/Strategies", 'Melee', 'legs', 3))).toEqual([[["Verac's plateskirt", "Guthan's chainskirt"]]]);
  });

  it('items that stand side by side are equal alternatives', () => {
    // Picture-only items have nothing between them.
    const cell = realCell('Yama/Strategies', 'Void flares', 'weapon', 1);

    expect(names(cell)).toEqual([[['Purging staff']], [['Occult necklace', 'Tormented bracelet']]]);
    expect(altOf(cell, 'Tormented bracelet').file).toBe('Tormented bracelet.png');
  });

  it('"/</br>" is one separator', () => {
    const cell = realCell('Vorkath/Strategies', 'Melee', 'head', 1);

    expect(names(cell)).toEqual([[['Torva full helm', 'Slayer helmet (i)']]]);
    expect(alts(cell).map((alt) => [alt.marks, alt.annotations])).toEqual([[0, []], [1, []]]);
    for (const br of ['<br>', '<br/>', '<br />', '</br>', '<BR>']) {
      expect(names(parseBucketCell(`${item('A')} /${br}${item('B')} >${br} ${item('C')}`)), br).toEqual([[['A', 'B'], ['C']]]);
    }
  });

  it('annotations are taken before the separator', () => {
    const cell = parseBucketCell(`${item('A')} (on task) / ${item('B')} POH`);

    expect(names(cell)).toEqual([[['A', 'B']]]);
    expect(alts(cell).map((alt) => alt.annotations)).toEqual([['on task'], ['POH']]);
    // A "+" or the word "with" inside a remark separates nothing.
    const remark = parseBucketCell(`${item('A')} (with a [[Crush]] weapon + shield) / ${item('B')} (40 [[Defence]] and (hard) [[Treasure Trails]])`);
    expect(names(remark)).toEqual([[['A', 'B']]]);
    expect(alts(remark).map((alt) => alt.annotations)).toEqual([['with a Crush weapon + shield'], ['40 Defence and (hard) Treasure Trails']]);
  });

  it('the bare tags are remarks, each with its star', () => {
    const cell = parseBucketCell(
      `${item('A')}<sup><span title="x">POH*</span></sup> /<br>\n${item('B')}<sup><span title="y">Situational</span>, <span title="z">STASH</span></sup> > ${item('C')} no autocast / ${item('D')} Shop skip`,
    );

    expect(names(cell)).toEqual([[['A', 'B'], ['C', 'D']]]);
    expect(alts(cell).map((alt) => alt.annotations)).toEqual([['POH*'], ['Situational', 'STASH'], ['no autocast'], ['Shop', 'skip']]);
    // Only as whole words, and as the wiki writes them.
    expect(altOf(parseBucketCell(`${item('A')} Shopkeeper`), 'A').annotations).toEqual(['Shopkeeper']);
  });

  it('a remark in a link target is not taken apart', () => {
    const cell = parseBucketCell(`${item('A')}, better chances on [[Clue scroll (hard)]] in the Wilderness`);

    expect(altOf(cell, 'A').annotations).toEqual(['better chances on Clue scroll (hard) in the Wilderness']);
  });

  it('a stray brace is dropped', () => {
    // "/ {" stands between two items on Maniacal monkey/Strategies.
    const brace = parseBucketCell(`${item('A')}/<br>{${item('B')}`);
    expect(names(brace)).toEqual([[['A', 'B']]]);
    expect(alts(brace).map((alt) => alt.annotations)).toEqual([[], []]);

    // The shape of the legs row 2 of Galvek Speed-Trialist: the bracket closes with a brace.
    const galvek = parseBucketCell(`${item('A')} / ${item('B')} (or: ${item('C')}}`);
    expect(names(galvek)).toEqual([[['A', 'B', 'C']]]);
    expect(alts(galvek).map((alt) => alt.annotations)).toEqual([[], [], []]);

    // A bracket around items is punctuation as well.
    const bracket = realCell('Yama/Strategies', 'Mage', 'head', 3);
    expect(names(bracket)).toEqual([[['Blue Moon helm'], ["Ahrim's hood"], ["Dagon'hai hat"], ['Bloodbark helm']]]);
    expect(alts(bracket).flatMap((alt) => alt.annotations)).toEqual([]);
    for (const stray of ['{', '}', '(', ')', '*', ':', '=', '-', '(*)', '()', '( )']) {
      const cell = parseBucketCell(`${item('A')} ${stray} ${item('B')} ${stray}`);
      expect(names(cell), stray).toEqual([[['A', 'B']]]);
      expect(alts(cell).flatMap((alt) => alt.annotations), stray).toEqual([]);
    }
  });

  it('a brace inside a kept remark stays as the wiki wrote it', () => {
    expect(altOf(parseBucketCell(`${item('A')} or: best {dragonhide} body`), 'A').annotations).toEqual(['or: best {dragonhide} body']);
  });

  it('half a bracket around items is no part of the remark next to it', () => {
    // "Any cape with stats (Black cape, Cabbage cape, Team-1 cape, etc.)"
    const capes = realCell('Free-to-play Melee training', '[[Melee]] gear', 'cape', 1);
    expect(capes.lead).toBe('Any cape with stats');
    expect(names(capes)).toEqual([[['Black cape', 'Cabbage cape', 'Team-1 cape']]]);
    expect(alts(capes).map((alt) => alt.annotations)).toEqual([[], [], ['etc.']]);

    const open = parseBucketCell(`${item('A')} (or best ${item('B')} for clues)`);
    expect(names(open)).toEqual([[['A', 'B']]]);
    expect(alts(open).map((alt) => alt.annotations)).toEqual([['or best'], ['for clues']]);
  });

  it('a word that separates is no remark at the end of a cell either', () => {
    // Slayer task/Kurasks: "Leaf-bladed battleaxe (Slash) or (Crush)"
    expect(altOf(parseBucketCell(`${item('A')} (Slash) or (Crush)`), 'A').annotations).toEqual(['Slash', 'Crush']);
    expect(altOf(parseBucketCell(`${item('A')} /`), 'A').annotations).toEqual([]);
  });

  it('lead text', () => {
    expect(parseBucketCell(`Crush defence ${item('A')}`)).toMatchObject({ lead: 'Crush defence', text: null });
    expect(names(parseBucketCell(`Crush defence ${item('A')}`))).toEqual([[['A']]]);

    // Free-to-play Melee training: a lead, requirement remarks, and a second label inside the cell.
    const cell = realCell('Free-to-play Melee training', '[[Melee]] gear', 'body', 1);
    expect(cell.lead).toBe('Crush defence');
    expect(names(cell)).toEqual([[['Rune chainbody', 'Rune god armour', 'Rune platebody']]]);
    expect(alts(cell).map((alt) => alt.annotations)).toEqual([
      ['40 Defence', 'Stab or slash defence'],
      ['+1 Prayer bonus'],
      ['40 Defence, Dragon Slayer I'],
    ]);
    // What only opens the list of items is not part of the lead.
    expect(parseBucketCell(`Any cape with stats (${item('A')}, ${item('B')}, etc.)`).lead).toBe('Any cape with stats');
    expect(parseBucketCell(`Keep the melee boots if using both styles /<br>\n ${item('A')}`).lead).toBe('Keep the melee boots if using both styles');
    expect(parseBucketCell(`( ${item('A')}`).lead).toBeNull();
  });

  it('text after the last item is its annotation', () => {
    const cell = parseBucketCell(`${item('Atlatl dart')} / ${item('Ruby dragon bolts (e)')} + dragon bolts`);

    expect(names(cell)).toEqual([[['Atlatl dart', 'Ruby dragon bolts (e)']]]);
    expect(alts(cell).map((alt) => alt.annotations)).toEqual([[], ['+ dragon bolts']]);
    // After the remarks in brackets and the footnotes are taken.
    const after = parseBucketCell(`${item('A')}${MARK} (on stab) or better${MARK}`);
    expect(altOf(after, 'A')).toMatchObject({ annotations: ['on stab', 'or better'], marks: 2 });
  });

  it('a remark in brackets behind words that begin another alternative belongs to those words', () => {
    // The Whisperer, ammo row 1, as the bucket holds it: "Rada's blessing 4 / Any arrow (if
    // using Venator bow)". "Any arrow" is no item; the bracket says when the arrows are worn,
    // not when the blessing is.
    const whisperer = parseBucketCell(`${plink("Rada's blessing 4")} / <br>Any [[arrow]] (if using Venator bow)`);
    expect(names(whisperer)).toEqual([[["Rada's blessing 4"]]]);
    expect(altOf(whisperer, "Rada's blessing 4").annotations).toEqual(['/ Any arrow (if using Venator bow)']);

    // A bracket that stands behind the item itself is a remark on the item, as before.
    const own = parseBucketCell(`${item('A')} (on stab) / Any other sword (if cheaper)`);
    expect(altOf(own, 'A').annotations).toEqual(['on stab', '/ Any other sword (if cheaper)']);
    // Only a sign begins another alternative. "or better" is a word about the item, and the
    // bracket behind it too.
    expect(altOf(parseBucketCell(`${item('A')} or better (on stab)`), 'A').annotations).toEqual(['on stab', 'or better']);
    // Between two items the signs at the ends of the words are the separators and are cut
    // off; the bracket stays with the words it follows.
    const between = parseBucketCell(`${item('A')} / any other sword (if cheaper) / ${item('B')}`);
    expect(names(between)).toEqual([[['A', 'B']]]);
    expect(alts(between).map((alt) => alt.annotations)).toEqual([['any other sword (if cheaper)'], []]);
    // A footnote placeholder inside such a bracket is still counted for the item.
    expect(altOf(parseBucketCell(`${item('A')} / Any arrow (cheap${MARK})`), 'A')).toMatchObject({ annotations: ['/ Any arrow (cheap)'], marks: 1 });
  });

  it('words between two items are a remark on the first and separate nothing', () => {
    const cell = parseBucketCell(`${item('Toxic blowpipe')} using ${item('Amethyst dart')} or better / ${item('Dragon dart')}`);

    expect(names(cell)).toEqual([[['Toxic blowpipe', 'Amethyst dart', 'Dragon dart']]]);
    expect(alts(cell).map((alt) => alt.annotations)).toEqual([['using'], ['or better'], []]);
    // The remark keeps its own words; only the sign that separates is cut off.
    const label = parseBucketCell(`${item('A')}<br/>Stab or slash defence<br/>${item('B')} , drop /<br>${item('C')}`);
    expect(names(label)).toEqual([[['A', 'B', 'C']]]);
    expect(alts(label).map((alt) => alt.annotations)).toEqual([['Stab or slash defence'], ['drop'], []]);
  });

  it('a trailing plain link is one more alternative', () => {
    const cell = parseBucketCell(`${plink('God blessing')} /</br>${plink("Rada's blessing 3")}/[[Rada's blessing 2|2]]${MARK}`);

    expect(names(cell)).toEqual([[['God blessing', "Rada's blessing 3", "Rada's blessing 2"]]]);
    expect(altOf(cell, "Rada's blessing 2")).toEqual({ wikiName: "Rada's blessing 2", file: null, annotations: [], marks: 1, notes: [] });
    expect(names(realCell('Dagannoth Kings/Strategies', 'Ranged', 'ammo', 2))).toEqual([[['God blessing', "Rada's blessing 3", "Rada's blessing 2"]]]);

    // Several of them, after a comma or the word "or", and with an item behind them.
    expect(names(parseBucketCell(`${plink('Ardougne cloak 4')}, [[Ardougne cloak 3|3]], [[Ardougne_cloak_2|2]] or [[Ardougne cloak 1|1]]`))).toEqual([
      [['Ardougne cloak 4', 'Ardougne cloak 3', 'Ardougne cloak 2', 'Ardougne cloak 1']],
    ]);
    expect(names(parseBucketCell(`${plink('Trident of the Seas')}/[[Trident of the Swamp|swamp]] > ${plink('Warped sceptre')}`))).toEqual([
      [['Trident of the Seas', 'Trident of the Swamp'], ['Warped sceptre']],
    ]);
  });

  it('a plain link is an alternative only where it stands like an item', () => {
    // Behind words it is part of the remark.
    const remark = parseBucketCell(`${plink('Amethyst dart')} for [[Toxic blowpipe]]`);
    expect(names(remark)).toEqual([[['Amethyst dart']]]);
    expect(altOf(remark, 'Amethyst dart').annotations).toEqual(['for Toxic blowpipe']);
    const using = parseBucketCell(`${plink('Dragon arrow')} if using [[Webweaver bow|Webweaver]]/[[Craw's bow]] or [[toxic blowpipe]]`);
    expect(names(using)).toEqual([[['Dragon arrow']]]);
    expect(altOf(using, 'Dragon arrow').annotations).toEqual(["if using Webweaver/Craw's bow or toxic blowpipe"]);

    // On a line of its own it is a label for what follows.
    const label = parseBucketCell(`${item('A')}<br/>[[Magic#Magic accuracy|Magic accuracy]]<br/>${item('B')}`);
    expect(names(label)).toEqual([[['A', 'B']]]);
    expect(altOf(label, 'A').annotations).toEqual(['Magic accuracy']);

    // Directly behind pictures it names what they show; one that only repeats a picture adds nothing.
    const mitres = parseBucketCell(`<span class="plinkp-template">${item('Ancient mitre')}</span>[[Mitre|Mitres]]${MARK}`);
    expect(names(mitres)).toEqual([[['Ancient mitre', 'Mitre']]]);
    expect(alts(mitres).map((alt) => alt.marks)).toEqual([0, 1]);
    expect(names(parseBucketCell(`${item("Rada's blessing 3")}${item("Rada's blessing 2")}[[Rada's blessing 3]]/[[Rada's blessing 2|2]]`))).toEqual([
      [["Rada's blessing 3", "Rada's blessing 2"]],
    ]);
    // Letters that follow a link belong to its label.
    const maces = parseBucketCell(`${item('Silver sickle (b)')} /${item('Dragon mace')}[[Mace]]s / ${item('Rolling pin')}`);
    expect(names(maces)).toEqual([[['Silver sickle (b)', 'Dragon mace', 'Mace', 'Rolling pin']]]);
    expect(alts(maces).flatMap((alt) => alt.annotations)).toEqual([]);
  });

  it('the text link behind a picture is that item, whatever its label', () => {
    const cell = parseBucketCell(`${plink("Explorer's ring 4", 'Explorer ring')} / ${plink('Bolt rack')}s (only if using Karil's crossbow)`);

    expect(names(cell)).toEqual([[["Explorer's ring 4", 'Bolt rack']]]);
    expect(alts(cell).map((alt) => alt.annotations)).toEqual([[], ["only if using Karil's crossbow"]]);
    // Underscores in a target are spaces.
    expect(names(parseBucketCell('[[File:God cape.png|link= God_capes#Imbuing ]]</span>[[God capes#Imbuing|Imbued god cape]]'))).toEqual([[['God capes#Imbuing']]]);
    expect(rawCell('Doom of Mokhaiotl/Strategies', 'clearing Demonic larvae', 'shield', 2)).toContain('link=Autocast#Arceuus_spellbook]]');
    expect(names(realCell('Doom of Mokhaiotl/Strategies', 'clearing Demonic larvae', 'shield', 2))).toEqual([[['Autocast#Arceuus spellbook']]]);

    // Two items of one name: what stands behind the second belongs to the second.
    const twice = parseBucketCell(
      `[[File:Saradomin platelegs.png|link=Rune god armour]]</span>[[Rune god armour|platelegs]] / [[File:Saradomin plateskirt.png|link=Rune god armour]]</span>[[Rune god armour|plateskirt]]${MARK} (hard clue)`,
    );
    expect(alts(twice).map((alt) => [alt.file, alt.marks, alt.annotations])).toEqual([
      ['Saradomin platelegs.png', 0, []],
      ['Saradomin plateskirt.png', 1, ['hard clue']],
    ]);
  });

  it('a cell with a picture and a plain link is one alternative', () => {
    const cell = parseBucketCell(
      `[[File:Saradomin kiteshield.png]] [[Rune god armour|Rune god kiteshield]]${MARK} <small>([[Clue scroll (hard)|hard]] [[Treasure Trails]] in [[Members]])</small>`,
    );

    expect(cell).toEqual({
      parts: [{
        tiers: [{
          alts: [{ wikiName: 'Rune god armour', file: 'Saradomin kiteshield.png', annotations: ['hard Treasure Trails in Members'], marks: 1, notes: [] }],
        }],
      }],
      lead: null,
      text: null,
    });
    expect(names(parseBucketCell('[[File:Ranging cape(t).png]] [[Ranging cape|Ranging cape (trimmed)]]'))).toEqual([[['Ranging cape']]]);
    // Two such pairs are two alternatives, each with its own picture.
    const legs = parseBucketCell('[[File:Saradomin platelegs.png]] [[Rune god armour|Rune god platelegs]] / [[File:Saradomin plateskirt.png]] [[Rune god armour|Rune god plateskirt]]');
    expect(alts(legs).map((alt) => [alt.wikiName, alt.file])).toEqual([
      ['Rune god armour', 'Saradomin platelegs.png'],
      ['Rune god armour', 'Saradomin plateskirt.png'],
    ]);
  });

  it('a picture that links nowhere and names no item is no item', () => {
    // The skill icon of a level requirement: it is its alt text inside the remark.
    const cell = parseBucketCell(
      `${plink('Rune full helm')} (<span class="scp" data-skill="Defence" data-level="40">[[File:Defence icon.png|link=Defence|alt=Defence]] 40 </span>)`,
    );

    expect(names(cell)).toEqual([[['Rune full helm']]]);
    expect(altOf(cell, 'Rune full helm').annotations).toEqual(['Defence 40']);
    // Not even with a text link behind it: its own link says what it is.
    const linked = parseBucketCell(`${plink('Rune full helm')} ([[File:Defence icon.png|link=Defence|alt=Defence]] [[Defence|level]] 40)`);
    expect(names(linked)).toEqual([[['Rune full helm']]]);
    expect(altOf(linked, 'Rune full helm').annotations).toEqual(['Defence level 40']);
  });

  it('"See Ranged" is a text cell', () => {
    expect(rawCell('Chambers of Xeric/Strategies', 'Melee', 'ammo', 1)).toBe('See Ranged');
    expect(realCell('Chambers of Xeric/Strategies', 'Melee', 'ammo', 1)).toEqual({ parts: [], lead: null, text: 'See Ranged' });
    expect(parseBucketCell("''See [[#phase 1 equipment|Phase 1]] recommended''").text).toBe('See Phase 1 recommended');
    // A link without a picture names no item when it stands alone.
    expect(parseBucketCell('[[Warmth#Warm clothing#Cape slot|Any warm cape]]')).toEqual({ parts: [], lead: null, text: 'Any warm cape' });
    expect(parseBucketCell('Best arrows/bolts you can afford or atlatl dart,<br />depending on weapon').text).toBe(
      'Best arrows/bolts you can afford or atlatl dart, depending on weapon',
    );
  });

  it('a text cell starting with "None" keeps its text', () => {
    expect(parseBucketCell('None if using [[two-handed weapons]].')).toEqual({ parts: [], lead: null, text: 'None if using two-handed weapons.' });
    // Its footnote has no item to go to; the marker leaves no trace in the text.
    expect(parseBucketCell(`None${MARK}`)).toEqual({ parts: [], lead: null, text: 'None' });
  });

  it('a cell that is no text or is empty is a text cell without text', () => {
    for (const cell of [undefined, null, 5, '', '  ', '<br/>']) {
      expect(parseBucketCell(cell), String(cell)).toEqual({ parts: [], lead: null, text: '' });
    }
  });

  it('hostile text in a cell comes out as text without tags', () => {
    const cell = parseBucketCell(`<script>alert(1)</script>${item('A<b>')} (<img src=x onerror=alert(1)>) &lt;script&gt;x`);

    expect(JSON.stringify(cell)).not.toMatch(/<\/?[a-z]/i);
    expect(names(cell)).toEqual([[['A']]]);
  });

  // The six gear tables of the page, in page order.
  const FORTIS_STYLES = ['Ranged', 'Mage', 'Budget', 'Melee', 'GM time', 'High efficiency'];
  const fortisCounts = (count) =>
    tablesOf('Fortis Colosseum/Strategies').map((table) => {
      const cells = Object.entries(table.slots).flatMap(([slot, list]) => list.map((cell) => ({ slot, is: kinds(parseBucketCell(cell)) })));
      return [cells.filter((cell) => cell.slot !== 'special' && count(cell.is)).length, cells.filter((cell) => count(cell.is)).length];
    });

  it('Fortis Colosseum — the cells that mix separators', () => {
    expect(tablesOf('Fortis Colosseum/Strategies').map((table) => table.style)).toEqual(FORTIS_STYLES);

    // Measured on the saved rows with the reference parser (r2_parse.mjs) on 2026-10-13.
    // Cells with more than one part, per table: [outside the special list, with it].
    expect(fortisCounts((is) => is.part)).toEqual([[16, 17], [17, 18], [5, 6], [4, 5], [11, 12], [13, 14]]);

    // Cells whose separators are of at least two of the kinds part, tier and alternative,
    // per table: 6 + 6 + 2 + 1 + 3 + 3 = 21 outside special (the figure of amendment 18.1),
    // and one more in each of the last two tables with it: 23.
    const mixed = fortisCounts((is) => Number(is.part) + Number(is.tier) + Number(is.alt) >= 2);
    expect(mixed).toEqual([[6, 6], [6, 6], [2, 2], [1, 1], [3, 4], [3, 4]]);
    expect(mixed.reduce((sum, [outside]) => sum + outside, 0)).toBe(21);
    expect(mixed.reduce((sum, [, all]) => sum + all, 0)).toBe(23);
  });

  it('Fortis Colosseum — three real mixed cells, in full', () => {
    // "Abyssal tentacle / Noxious halberd[note] + Sanguinesti staff / Trident of the Swamp
    //  + Bow of Faerdhinen & Eclipse atlatl"
    const ranged = realCell('Fortis Colosseum/Strategies', 'Ranged', 'weapon', 3);
    expect(names(ranged)).toEqual([
      [['Abyssal tentacle', 'Noxious halberd']],
      [['Sanguinesti staff', 'Trident of the Swamp']],
      [['Bow of Faerdhinen']],
      [['Eclipse atlatl']],
    ]);
    expect(alts(ranged).map((alt) => alt.marks)).toEqual([0, 1, 0, 0, 0, 0]);
    expect(alts(ranged).flatMap((alt) => alt.annotations)).toEqual([]);

    // "Oathplate chest > Torva platebody + Masori body (f)"
    expect(names(realCell('Fortis Colosseum/Strategies', 'GM time', 'body', 1))).toEqual([
      [['Oathplate chest'], ['Torva platebody']],
      [['Masori body (f)']],
    ]);

    // "Tumeken's shadow +Soulreaper axe / Blade of Saeldor + Toxic blowpipe": no space
    // between the first "+" and the item behind it.
    expect(rawCell('Fortis Colosseum/Strategies', 'Mage', 'weapon', 2)).toContain(' +<span');
    expect(names(realCell('Fortis Colosseum/Strategies', 'Mage', 'weapon', 2))).toEqual([
      [["Tumeken's shadow"]],
      [['Soulreaper axe', 'Blade of Saeldor']],
      [['Toxic blowpipe']],
    ]);
  });

  it('counts on the 61 fixture rows', () => {
    const cells = rawBucketRows().flatMap((row) => Object.values(JSON.parse(row.json)['Recommended Equipment']).flat());
    const parsed = cells.map((cell) => parseBucketCell(cell));
    const count = (test) => parsed.filter(test).length;

    // 1477 cells of the 53 rows of stage 2a and 270 of the Abyssal Sire's 8.
    expect(cells).toHaveLength(1747);
    // An item cell has no text and a text cell no parts; the two "See Ranged" cells of
    // Chambers of Xeric and the Sire's "See Phase 1 recommended" are the only text cells.
    expect(count((cell) => (cell.text === null) === (cell.parts.length === 0))).toBe(0);
    expect(count((cell) => cell.text !== null)).toBe(3);
    expect(parsed.every((cell) => cell.parts.every((part) => part.tiers.length > 0 && part.tiers.every((tier) => tier.alts.length > 0)))).toBe(true);

    // Counted once with the reference parser on the same rows: a script that reads
    // test/fixtures/setup/bucket-rows.json, runs parseCell of
    // <SAVED>/review-opus2-b41c/scripts/r2_parse.mjs on every cell and counts the cells with
    // parts.length > 1, with a part of more than one tier, and with a tier of more than one
    // alternative. It gave 140, 46 and 396 on the 53 rows of stage 2a, and 1, 8 and 19 on the
    // Abyssal Sire's 8 (2026-10-16): 141, 54 and 415.
    expect({
      multiPart: count((cell) => kinds(cell).part),
      multiTier: count((cell) => kinds(cell).tier),
      multiAlternative: count((cell) => kinds(cell).alt),
    }).toEqual({ multiPart: 141, multiTier: 54, multiAlternative: 415 });
  });

  it('the reduced weapon lists parse like the full cells', () => {
    let compared = 0;
    for (const title of GOLDEN) {
      const full = tablesOf(title).filter((table) => table.slots.weapon || table.slots['2h']);
      const reduced = weaponLists().filter((list) => list.page_name === title);

      expect(reduced, title).toHaveLength(full.length);
      full.forEach((table, i) => {
        for (const slot of ['weapon', '2h']) {
          const cells = table.slots[slot] ?? [];
          expect(reduced[i][slot].map((cell) => names(parseBucketCell(cell))), `${title} ${table.style} ${slot}`).toEqual(
            cells.map((cell) => names(parseBucketCell(cell))),
          );
          compared += cells.length;
        }
      });
    }
    // Not an empty comparison: every one of the 61 tables has a weapon list or a 2h list.
    expect(compared).toBeGreaterThan(61);
  });

  it('every cell of the weapon lists parses, and side by side tokens are two items', () => {
    const cells = weaponLists().flatMap((list) => [...list.weapon, ...list['2h']]);
    const tokens = (cell) => [...cell.matchAll(/\|link=/g)].length;

    for (const cell of cells) {
      // Every token is an alternative of its own: none is lost as the label of another.
      expect(alts(parseBucketCell(cell)).filter((alt) => alt.file !== null), cell).toHaveLength(tokens(cell));
    }
  });

  it('no string of a parsed cell holds markup', () => {
    const MARKUP = /\[\[|\]\]|UNIQ|[\ue000-\ue003\u007f]|<\/?[a-z]|''|&[a-z#]+;|\s{2}|^\s|\s$/i;
    const cells = [
      ...rawBucketRows().flatMap((row) => Object.values(JSON.parse(row.json)['Recommended Equipment']).flat()),
      ...weaponLists().flatMap((list) => [...list.weapon, ...list['2h']]),
    ];

    for (const cell of cells) {
      const parsed = parseBucketCell(cell);
      const strings = [parsed.lead, parsed.text, ...alts(parsed).flatMap((alt) => [alt.wikiName, alt.file, ...alt.annotations])];
      for (const text of strings.filter((entry) => entry !== null)) {
        expect(text, cell).not.toMatch(MARKUP);
        expect(text, cell).not.toBe('');
      }
    }
  });
});

describe('footnotes', () => {
  const PAGE = [
    '{{Recommended equipment',
    '|head1 = {{plink|A}}{{efn|First, with a [[Slayer task|task]]}} / {{plink|B}}{{efn|name=two|Second {{plink|X}} note}}',
    '|head2 = {{plink|C}}{{efn|name=two}}{{refn|Fourth|group=n}} {{NamedRef|six}} <ref group="n">Sixth</ref><ref name="six" />',
    '}}',
    'Text with a late definition.<ref name="six">Defined \'\'below\'\' the table</ref>',
  ].join('\n');
  const NAMED = namedFootnotes(PAGE);

  it('the seven constructs are read in order', () => {
    const cell = '{{plink|A}}{{efn|One}} {{efn|name=two|Two}} {{efn|name=two}} {{refn|Four}} {{NamedRef|six}} <ref>Six</ref> <ref name=six />';

    expect(cellFootnotes(cell, NAMED)).toEqual([
      { text: 'One', name: null },
      { text: 'Two', name: 'two' },
      { text: 'Second note', name: 'two' },
      { text: 'Four', name: null },
      { text: 'Defined below the table', name: 'six' },
      { text: 'Six', name: null },
      { text: 'Defined below the table', name: 'six' },
    ]);
  });

  it('namedFootnotes maps every name defined on the page to its plain text', () => {
    expect([...NAMED]).toEqual([['two', 'Second note'], ['six', 'Defined below the table']]);
    // The first definition of a name is the one the wiki shows.
    expect(namedFootnotes('{{efn|name=a|First}}{{efn|name=a|Second}}<ref name="a">Third</ref>').get('a')).toBe('First');
    expect(namedFootnotes('{{efn|Only an inline note}}<ref>and another</ref>{{efn|name=reuse}}').size).toBe(0);
    expect(namedFootnotes(undefined).size).toBe(0);
  });

  it('names are read in every spelling the pages use', () => {
    const named = namedFootnotes([
      '<ref name = parch>Protect it with a [[Trouver parchment]]</ref>',
      '<ref group="n"  name="crystal">Uses no charges</ref>',
      "<ref name='single' group=n>Single quotes</ref>",
      '{{refn|Only with the full set|name=Void|group=s}}',
      '{{efn|Use one special attack||name=dwh}}',
      '{{efn|name="quoted"|Quoted}}',
    ].join('\n'));

    expect(Object.fromEntries(named)).toEqual({
      parch: 'Protect it with a Trouver parchment',
      crystal: 'Uses no charges',
      single: 'Single quotes',
      Void: 'Only with the full set',
      dwh: 'Use one special attack',
      quoted: 'Quoted',
    });
    expect(cellFootnotes('{{NamedRef|Void|group=s}}{{NamedRef|name="quoted"}}<ref name=parch/>{{Efn|name = dwh}}', named).map((note) => note.name)).toEqual([
      'Void',
      'quoted',
      'parch',
      'dwh',
    ]);
  });

  it('a named reuse takes the definition from anywhere on the page', () => {
    const head2 = PAGE.split('\n')[2].slice('|head2 = '.length);

    // "two" is defined in the row above, "six" below the table, in running text.
    expect(cellFootnotes(head2, NAMED)).toEqual([
      { text: 'Second note', name: 'two' },
      { text: 'Fourth', name: null },
      { text: 'Defined below the table', name: 'six' },
      { text: 'Sixth', name: null },
      { text: 'Defined below the table', name: 'six' },
    ]);
  });

  it('an undefined name gives no note', () => {
    expect(cellFootnotes('{{plink|A}}{{efn|name=gone}} {{NamedRef|gone}} <ref name="gone" />{{efn|Kept}}', NAMED)).toEqual([{ text: 'Kept', name: null }]);
    // Names are told apart by case, as on the wiki.
    expect(cellFootnotes('{{efn|name=Two}}', NAMED)).toEqual([]);
    expect(cellFootnotes('{{efn|name=two}}', new Map())).toEqual([]);
    expect(cellFootnotes('{{efn|name=two}}', undefined)).toEqual([]);
  });

  it('a note inside a note is not a note of the cell', () => {
    expect(cellFootnotes('{{efn|Outer {{efn|inner}} text<ref>inner too</ref>}}{{efn|Next}}', NAMED).map((note) => note.text)).toEqual([
      'Outer text',
      'Next',
    ]);
    expect(cellFootnotes('<ref>Outer {{efn|inner}} text</ref>{{efn|Next}}', NAMED).map((note) => note.text)).toEqual(['Outer text', 'Next']);
  });

  it('a note keeps no tag and no markup', () => {
    const [note] = cellFootnotes("{{efn|<script>alert(1)</script>'''Set''' to [[crush]] &amp; see the [https://tools.runescape.wiki/osrs-dps/ DPS calculator]}}", NAMED);

    expect(note.text).toBe('alert(1)Set to crush & see the DPS calculator');
  });

  it('the notes of a real page: the bowfa note of Vorkath is defined once and used again', () => {
    const page = stripInert(rawPage('Vorkath/Strategies').content);
    const named = namedFootnotes(page);

    expect(named.size).toBeGreaterThan(5);
    for (const [name, text] of named) {
      expect(name, name).not.toBe('');
      expect(text, name).not.toMatch(/[[\]{}<>]|''/);
    }
  });
});

describe('attachFootnotes', () => {
  const note = (text, name = null) => ({ text, name });
  const notesOf = (cell) => alts(cell).map((alt) => alt.notes.map((entry) => entry.text));

  it('the k-th note goes to the item before the k-th placeholder', () => {
    const cell = parseBucketCell(`${item('A')}${MARK}${MARK} + <br>${item('B')}${MARK} > ${item('C')} / ${item('D')}${MARK}`);
    const notes = [note('one'), note('two', 'x'), note('three'), note('four')];
    const attached = attachFootnotes(cell, notes);

    expect(notesOf(attached)).toEqual([['one', 'two'], ['three'], [], ['four']]);
    expect(altOf(attached, 'A').notes).toEqual([{ text: 'one', name: null }, { text: 'two', name: 'x' }]);
    expect(names(attached)).toEqual(names(cell));
    // A new cell: the one given and its notes are left as they were.
    expect(notesOf(cell)).toEqual([[], [], [], []]);
    attached.parts[0].tiers[0].alts[0].notes[0].text = 'changed';
    expect(notes[0].text).toBe('one');
  });

  it('a placeholder before the first item counts for the first item', () => {
    const cell = parseBucketCell(`Crush defence${MARK} ${item('A')}${MARK} / ${item('B')}${MARK}`);

    expect(alts(cell).map((alt) => alt.marks)).toEqual([2, 1]);
    expect(notesOf(attachFootnotes(cell, [note('lead'), note('a'), note('b')]))).toEqual([['lead', 'a'], ['b']]);
  });

  it('all notes go to the first item when the counts differ', () => {
    const cell = parseBucketCell(`${item('A')} / ${item('B')}${MARK} + ${item('C')}${MARK}`);

    expect(notesOf(attachFootnotes(cell, [note('one')]))).toEqual([['one'], [], []]);
    expect(notesOf(attachFootnotes(cell, [note('one'), note('two'), note('three')]))).toEqual([['one', 'two', 'three'], [], []]);
    expect(notesOf(attachFootnotes(cell, []))).toEqual([[], [], []]);
    expect(notesOf(attachFootnotes(cell, undefined))).toEqual([[], [], []]);
  });

  it('a text cell has no item to carry a note', () => {
    const cell = parseBucketCell(`None${MARK}`);

    expect(attachFootnotes(cell, [note('if using a two-handed weapon')])).toEqual({ parts: [], lead: null, text: 'None' });
  });

  it('a note without text is counted and then left out', () => {
    const cell = parseBucketCell(`${item('A')}${MARK} / ${item('B')}${MARK}`);

    expect(notesOf(attachFootnotes(cell, [note(''), note('b')]))).toEqual([[], ['b']]);
  });

  it('the real cell: Chambers of Xeric "Bandos godsword + Elder maul > Dragon warhammer"', () => {
    const page = stripInert(rawPage('Chambers of Xeric/Strategies').content);
    const melee = findTemplates(page, 'Recommended equipment').find((table) => table.named.style === 'Melee');
    // {{efn|name=defence}} stands behind all three items; its text is given behind the second.
    const notes = cellFootnotes(melee.named.special1, namedFootnotes(page));
    const attached = attachFootnotes(realCell('Chambers of Xeric/Strategies', 'Melee', 'special', 1), notes);

    const DEFENCE =
      'The special attack of this weapon is guaranteed to reduce the defensive stats of Tekton, regardless of whether or not a successful hit is rolled.';
    expect(notes.map((entry) => entry.name)).toEqual(['defence', 'bgs', 'defence', 'defence']);
    expect(Object.fromEntries(alts(attached).map((alt) => [alt.wikiName, alt.notes.map((entry) => entry.text)]))).toEqual({
      'Bandos godsword': [DEFENCE, 'Additional special attacks granted by the Lightbearer allow the BGS to outperform Elder maul / DWH'],
      'Elder maul': [DEFENCE],
      'Dragon warhammer': [DEFENCE],
    });
  });

  it('on the golden pages every cell has as many notes as placeholders', () => {
    let notes = 0;
    let attachedNotes = 0;
    for (const title of GOLDEN) {
      const page = stripInert(rawPage(title).content);
      const named = namedFootnotes(page);
      const templates = findTemplates(page, 'Recommended equipment');
      const tables = tablesOf(title);
      const style = (text) => (text ?? '').replace(/\[\[|\]\]/g, '').trim();
      expect(templates.map((table) => style(table.named.style)), title).toEqual(tables.map((table) => style(table.style)));

      templates.forEach((table, t) => {
        // The template shows five rows unless its rows parameter says otherwise; a parameter
        // above that is not shown and the bucket does not hold it.
        const shown = /^[1-9]\d*$/.test(table.named.rows ?? '') ? Number(table.named.rows) : 5;
        for (const slot of BUCKET_SLOTS) {
          const rows = Object.keys(table.named)
            .filter((key) => key.startsWith(slot) && /^[1-9]\d*$/.test(key.slice(slot.length)) && table.named[key] !== '')
            .map((key) => Number(key.slice(slot.length)))
            .filter((row) => row <= shown)
            .sort((a, b) => a - b);
          const cells = tables[t].slots[slot] ?? [];
          expect(rows.length, `${title} ${table.named.style} ${slot}`).toBe(cells.length);

          rows.forEach((row, k) => {
            const cell = parseBucketCell(cells[k]);
            const own = cellFootnotes(table.named[`${slot}${row}`], named);
            const attached = attachFootnotes(cell, own);
            expect(own.length, `${title} ${table.named.style} ${slot}${row}`).toBe((cells[k].match(/UNIQ--/g) ?? []).length);
            // Aligned, so every item carries exactly the notes of its own placeholders.
            if (cell.text === null) expect(alts(attached).map((alt) => alt.notes.length)).toEqual(alts(cell).map((alt) => alt.marks));
            notes += own.length;
            attachedNotes += alts(attached).reduce((sum, alt) => sum + alt.notes.length, 0);
          });
        }
      });
    }

    // Every placeholder of the 61 bucket rows got its note, and none went missing on the way.
    const placeholders = rawBucketRows().reduce((sum, row) => sum + (row.json.match(/UNIQ--/g) ?? []).length, 0);
    expect(placeholders).toBeGreaterThan(200);
    expect(notes).toBe(placeholders);
    expect(attachedNotes).toBe(placeholders);
  });
});
