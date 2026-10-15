// The table of transport methods as ids (Getting there, plan 5.5, D7, D9 to D12): every item
// leaf given the ids of the item index, a link or a fairy ring code of a way resolved to the
// method it names, the destination its part names added, and the ids "I have this" stores.
// The table is the real one; the item index is the fixture slice of the Setup Advisor, and a
// small index of the app's own making where the slice has no transport item of the kind.
import { describe, expect, it } from 'vitest';
import { tables } from '../../../src/shared/data/index.js';
import { buildWikiItemIndex, normaliseItemRows } from '../../../src/shared/items/wikiIndex.js';
import { buildTransportIndex, linkKey, resolveRef, unlockId } from '../../../src/shared/travel/transports.js';
import { index } from '../setup/data.js';

const { transports } = tables;

const link = (target, label = target) => ({ kind: 'link', target, label });
const code = (letters) => ({ kind: 'code', code: letters });
// An item index of a few transport items, as the wiki's bucket rows give them.
const bucketRow = (page, name, id, sub = page) => ({ page_name: page, page_name_sub: sub, item_name: name, item_id: [String(id)], default_version: true, tradeable: false });
const smallIndex = () => buildWikiItemIndex({
  itemRows: normaliseItemRows([
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => bucketRow('Games necklace', `Games necklace(${n})`, 3860 - 2 * n, `Games necklace#${n}`)),
    bucketRow('Barrows teleport (tablet)', 'Barrows teleport', 19629),
    bucketRow("Drakan's medallion", "Drakan's medallion", 22400),
    bucketRow('Dramen staff', 'Dramen staff', 772),
    bucketRow('Lunar staff', 'Lunar staff', 9084),
    bucketRow('Teleport to house (tablet)', 'Teleport to house', 8013),
  ]).rows,
});
const fixtureIndex = () => buildTransportIndex(transports, { index: index() });
const smallTransportIndex = () => buildTransportIndex(transports, { index: smallIndex() });
const resolve = (tindex, ref, part = {}) => resolveRef(tindex, ref, { words: '', links: [], ...part });
// A table of the real rows that the fixture slice resolves, with `more` rows after them.
const tableWith = (ids, more = [], top = {}) => ({ ...transports, ...top, methods: [...transports.methods.filter((method) => ids.includes(method.id)), ...more] });

describe('linkKey', () => {
  it('compares a link target with the first letter in any case, "_" as a space and without its "#" part', () => {
    expect(linkKey('games_necklace')).toBe(linkKey('Games necklace'));
    expect(linkKey('Achievement gallery#Jewellery box')).toBe(linkKey('Achievement gallery'));
    expect(linkKey('  Fairy   rings ')).toBe(linkKey('Fairy rings'));
    // Only the first letter: "Teleport to House" (the spell) and "Teleport to house" are two links.
    expect(linkKey('Teleport to House')).not.toBe(linkKey('Teleport to house'));
    expect(linkKey('')).toBeNull();
    expect(linkKey(null)).toBeNull();
  });
});

describe('buildTransportIndex', () => {
  it('buildTransportIndex: item names resolve to ids, and an entry that resolves to nothing is a problem', () => {
    const tindex = fixtureIndex();
    const ring = tindex.methods.get('item:ring of shadows');

    // "Ring of shadows" names the charged ring alone; the uncharged one is named apart.
    expect(ring.req).toEqual({ t: 'item', anyOf: index().idsOfName('Ring of shadows'), names: ['Ring of shadows'] });
    expect(ring.req.anyOf).toHaveLength(1);
    expect(ring.uncharged).toEqual(index().idsOfName('Ring of shadows (uncharged)'));
    expect(tindex.methods.size).toBe(transports.methods.length);
    expect(tindex.byLink.get(linkKey('ring of shadows'))).toBe('item:ring of shadows');

    // An entry the item index does not know is named; a leaf left without ids makes the row
    // unusable: it resolves as not validated, never as an item that was not found.
    const broken = buildTransportIndex(tableWith(['item:ring of shadows'], [{
      ...transports.methods.find((method) => method.id === 'item:games necklace'),
      id: 'item:test necklace',
      links: ['Test necklace'],
      req: { t: 'item', entries: [{ item: 'Test necklace' }, { item: 'Ring of shadows' }], names: ['Test necklace'] },
    }, {
      ...transports.methods.find((method) => method.id === 'item:games necklace'),
      id: 'item:test amulet',
      links: ['Test amulet'],
      req: { t: 'item', entries: [{ item: 'Test amulet' }], names: ['Test amulet'] },
    }]), { index: index() });
    expect(broken.problems).toEqual([
      'item:test necklace: the entry "Test necklace" resolves to no item',
      'item:test amulet: the entry "Test amulet" resolves to no item',
      'item:test amulet: "Test amulet" resolves to no item, so the row is not checked',
    ]);
    expect(broken.methods.get('item:test necklace')).toMatchObject({ validated: true, req: { anyOf: index().idsOfName('Ring of shadows') } });
    expect(broken.methods.get('item:test amulet')).toMatchObject({ validated: false, req: { anyOf: [] } });
    expect(resolve(broken, link('Test amulet')).check).toBe('notValidated');
  });

  it('buildTransportIndex: an uncharged glory is listed apart', () => {
    const glory = fixtureIndex().methods.get('item:amulet of glory');
    // "Amulet of glory" without charges is 1704 (the page's version "Uncharged"); the name is also
    // that of the amulet of Last Man Standing, which teleports nowhere either.
    const uncharged = index().idsOfName('Amulet of glory');

    expect(uncharged).toContain(1704);
    expect(glory.uncharged).toEqual(expect.arrayContaining(uncharged));
    expect(glory.req.anyOf).not.toEqual(expect.arrayContaining(uncharged));
    // Amulet of glory(1) to (6): the slice holds the six charged amulets.
    expect(glory.req.anyOf).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6].flatMap((n) => index().idsOfName(`Amulet of glory(${n})`))));
  });

  it('buildTransportIndex: quoted words do not reach the index', () => {
    const tindex = fixtureIndex();
    const [stranglewood] = tindex.methods.get('item:ring of shadows').destinations;
    expect(stranglewood).toEqual({
      name: 'the Stranglewood',
      words: ['stranglewood'],
      req: { t: 'unlock', id: 'travel:ring-of-shadows:stranglewood', text: 'The strangled tablet used on the ring of shadows' },
      validated: true,
    });
    expect(JSON.stringify([...tindex.methods.values()].map((method) => method.req))).not.toContain('quoted');
    expect(tindex.methods.get('other:mountain guide').req).toEqual({ t: 'unlock', id: 'travel:mountain-guide', text: 'Talked to the Mountain Guide at the summit of Mount Quidamortem' });
  });

  it('marks a row that asks for nothing as a connector, and reads the fairy codes only once their page is named', () => {
    const tindex = fixtureIndex();
    expect(tindex.methods.get('system:lovakengj minecart network').connector).toBe(true);
    expect(tindex.methods.get('other:wilderness obelisk').connector).toBe(true);
    expect(tindex.methods.get('item:ring of shadows').connector).toBe(false);
    // The shipped table reads its codes from the page "Fairy ring" (R2): 19 codes ask for more,
    // BIP, BJS and CLR among them with what leaving their ring's island takes (review of
    // 2026-10-15 after Q1, finding 1).
    expect(tindex.fairyCodesRead).toBe(true);
    expect(tindex.fairyCodes.size).toBe(19);
    expect(tindex.fairyCodes.get('BJS')).toEqual({ req: { t: 'all', of: [{ t: 'quest', quest: 'Regicide', state: 'completed' }, { t: 'skill', skill: 'agility', level: 76 }] }, validated: true });
    expect(tindex.fairyCodes.get('BIP')).toEqual({ req: { t: 'skill', skill: 'agility', level: 50 }, validated: true });
    // CLR: Monkey Madness I, 48 Agility and a ninja or kruk monkey greegree.
    expect(tindex.fairyCodes.get('CLR').req.of.map((part) => part.t)).toEqual(['quest', 'skill', 'item']);
    // A table that names no page of the codes reads none.
    const unread = buildTransportIndex({ ...transports, fairyCodesFrom: null, fairyCodes: [] }, { index: index() });
    expect(unread.fairyCodesRead).toBe(false);
    expect(unread.fairyCodes.size).toBe(0);
  });
});

describe('resolveRef', () => {
  it("resolveRef: a link by its label's target, with the first letter in any case and '_' as space", () => {
    const tindex = smallTransportIndex();
    const necklace = resolve(tindex, link('games_necklace', 'a games necklace'));
    expect(necklace).toEqual({
      id: 'item:games necklace',
      name: 'Games necklace',
      kind: 'item',
      req: { t: 'item', anyOf: smallIndex().idsOfPage('Games necklace'), names: ['Games necklace'] },
      code: null,
      dest: null,
      runes: false,
      uncharged: [],
      connector: false,
      perPlace: false,
      check: 'ok',
    });
    expect(resolve(tindex, link('Games necklace#Charged'))?.id).toBe('item:games necklace');
    // A spell says that its runes are not checked; its book and level are its row of the bucket (R1).
    expect(resolve(tindex, link('Barrows Teleport'))).toMatchObject({ id: 'spell:barrows teleport', kind: 'spell', runes: true, check: 'ok' });
  });

  it('resolveRef: a link that names one row only in another case of a later letter names it, and is not checked', () => {
    // Slayer Tower writes "[[Kharyrll teleport]]"; the row lists "Kharyrll Teleport". The wiki may
    // redirect one to the other, or not: the method is named, and never checked on the spelling.
    const games = { ...transports, methods: transports.methods.map((method) => (method.id === 'item:games necklace' ? { ...method, validated: true } : method)) };
    const tindex = buildTransportIndex(games, { index: smallIndex() });
    // The check says why (review of 2026-10-15 after Q1, finding 4): the spelling, with the link as
    // the wiki writes it; a row that is not validated is said as that.
    expect(resolve(tindex, link('Games Necklace'))).toMatchObject({ id: 'item:games necklace', check: 'otherSpelling', link: 'Games Necklace' });
    expect(resolve(tindex, link('Kharyrll teleport'))).toMatchObject({ id: 'spell:kharyrll teleport', check: 'otherSpelling', link: 'Kharyrll teleport' });
    const unchecked = buildTransportIndex({ ...games, methods: games.methods.map((method) => (method.id === 'spell:kharyrll teleport' ? { ...method, validated: false } : method)) }, { index: smallIndex() });
    expect(resolve(unchecked, link('Kharyrll teleport'))).toMatchObject({ id: 'spell:kharyrll teleport', check: 'notValidated' });
    // A spelling the table lists itself is checked as the row says.
    expect(resolve(tindex, link('games necklace'))).toMatchObject({ id: 'item:games necklace', check: 'ok' });
    // Where two rows differ only in case (the spell and its tablet), the spelling decides, and only it.
    expect(resolve(tindex, link('Annakarl Teleport'))?.id).toBe('spell:annakarl teleport');
    expect(resolve(tindex, link('Annakarl teleport'))?.id).toBe('item:annakarl teleport (tablet)');
    expect(resolve(tindex, link('ANNAKARL TELEPORT'))).toBeNull();
  });

  it('resolveRef: a fairy ring code, not validated while the page Fairy rings is not read', () => {
    // A table that has not read the page of the codes: every code is not checked (D10).
    const unread = buildTransportIndex({ ...transports, fairyCodesFrom: null, fairyCodes: [] }, { index: smallIndex() });
    expect(resolve(unread, code('BKR'))).toMatchObject({ id: 'system:fairy ring', name: 'Fairy ring', kind: 'system', code: 'BKR', dest: null, check: 'notValidated' });
    // The shipped table has read it: BKR asks for nothing more, BJS for Regicide and the 76 Agility
    // that leaving its island takes (review of 2026-10-15 after Q1, finding 1).
    const tindex = smallTransportIndex();
    const ringReq = tindex.methods.get('system:fairy ring').req;
    expect(resolve(tindex, code('BKR'))).toMatchObject({ code: 'BKR', req: ringReq, check: 'ok' });
    expect(resolve(tindex, code('BJS'))).toMatchObject({ code: 'BJS', req: { t: 'all', of: [ringReq, { t: 'all', of: [{ t: 'quest', quest: 'Regicide', state: 'completed' }, { t: 'skill', skill: 'agility', level: 76 }] }] }, check: 'ok' });

    // Once the page is read, a code it lists adds its requirement, and one it does not list has none.
    const agility = { t: 'skill', skill: 'agility', level: 50 };
    const ring = transports.methods.find((method) => method.id === 'system:fairy ring');
    const read = buildTransportIndex(tableWith([], [{ ...ring, validated: true }], {
      fairyCodesFrom: { page: 'Fairy rings', revid: 1 },
      fairyCodes: [{ code: 'BIP', req: agility, validated: true, evidence: [], source: 'https://oldschool.runescape.wiki/w/Fairy_rings' },
        { code: 'DLP', req: null, validated: false, evidence: [], source: 'https://oldschool.runescape.wiki/w/Fairy_rings' }],
    }), { index: smallIndex() });
    const base = read.methods.get('system:fairy ring').req;
    expect(resolve(read, code('BIP'))).toMatchObject({ code: 'BIP', req: { t: 'all', of: [base, agility] }, check: 'ok' });
    expect(resolve(read, code('BKR'))).toMatchObject({ code: 'BKR', req: base, check: 'ok' });
    expect(resolve(read, code('DLP')).check).toBe('notValidated');
    // A code with no fairy ring row resolves to nothing.
    expect(resolve(buildTransportIndex(tableWith([]), { index: smallIndex() }), code('BKR'))).toBeNull();
  });

  it('resolveRef: a tablet that has no row', () => {
    expect(resolve(smallTransportIndex(), link('Barrows teleport (tablet)', 'Barrows teleport tablet'))).toEqual({
      id: 'item:barrows teleport (tablet)',
      name: 'Barrows teleport (tablet)',
      kind: 'item',
      req: { t: 'item', anyOf: smallIndex().idsOfPage('Barrows teleport (tablet)'), names: ['Barrows teleport (tablet)'] },
      code: null,
      dest: null,
      runes: false,
      uncharged: [],
      connector: false,
      perPlace: false,
      check: 'ok',
    });
    // A tablet the item index does not know is no method.
    expect(resolve(smallTransportIndex(), link('Test teleport (tablet)'))).toBeNull();
  });

  it('resolveRef: the house tablet is no tablet to a place', () => {
    const house = resolve(smallTransportIndex(), link('Teleport to house (tablet)', 'tablet'));
    expect(house).toMatchObject({ id: 'poh:house', kind: 'poh', perPlace: true, req: { t: 'unlock', id: 'travel:poh:house' }, check: 'ok' });
    // Also without a row for it, the rule of tablets leaves the house tablet alone.
    expect(resolve(buildTransportIndex(tableWith([]), { index: smallIndex() }), link('Teleport to house (tablet)'))).toBeNull();
  });

  it('resolveRef: a link to a place is no method', () => {
    const tindex = smallTransportIndex();
    for (const target of ['Barrows', 'Canifis', 'Ferox Enclave', 'Player-owned house', 'Desert Treasure I', 'Agility']) {
      expect(resolve(tindex, link(target)), target).toBeNull();
    }
  });

  it('resolveRef: a destination named by a word of the part takes its requirement', () => {
    const tindex = fixtureIndex();
    // Vardorvis: "Using the [[ring of shadows]] to teleport to the Stranglewood Temple entrance."
    const words = 'using the ring of shadows to teleport to the stranglewood temple entrance. this requires having used the strangled tablet on it, which is a 1/25 drop from vardorvis.';
    const ring = resolve(tindex, link('ring of shadows'), { words, links: ['ring of shadows', 'strangled tablet'] });
    expect(ring).toMatchObject({
      id: 'item:ring of shadows',
      name: 'Ring of shadows to the Stranglewood',
      dest: 'the Stranglewood',
      req: { t: 'all', of: [{ t: 'item', names: ['Ring of shadows'] }, { t: 'unlock', id: 'travel:ring-of-shadows:stranglewood' }] },
      uncharged: index().idsOfName('Ring of shadows (uncharged)'),
      connector: false,
      check: 'ok',
    });
    // "the Scar, by the abyssal rift … the scarred tablet": the word, not a part of another.
    expect(resolve(tindex, link('ring of shadows'), { words: 'using the ring of shadows to teleport to the scar, by the abyssal rift. this requires the scarred tablet.' }).dest).toBe('the Scar');
    // The destination the part names first wins: Ver Sinhaza, then Slepe (Phosani's Nightmare).
    const medallion = (text) => resolve(smallTransportIndex(), link("Drakan's medallion"), { words: text });
    expect(medallion("teleporting to ver sinhaza via drakan's medallion, then running north. once players pass the small dock, run east to arrive at slepe.").dest).toBe('Ver Sinhaza');
    expect(medallion("teleporting directly to slepe via drakan's medallion after unlocking this teleport via slepey tablet")).toMatchObject({ dest: 'Slepe', check: 'ok' });
    // Darkmeyer asks for Sins of the Father ("Darkmeyer (after completion of Sins of the Father)").
    expect(medallion("teleporting to darkmeyer via drakan's medallion, then running north.")).toMatchObject({
      dest: 'Darkmeyer', req: { t: 'all', of: [{ t: 'item', names: ["Drakan's medallion"] }, { t: 'quest', quest: 'Sins of the Father' }] }, check: 'ok',
    });
    // A destination that is not validated makes the method not validated.
    const unchecked = { ...transports, methods: transports.methods.map((method) => (method.id === "item:drakan's medallion" ? { ...method, destinations: method.destinations.map((each) => ({ ...each, validated: each.name !== 'Darkmeyer' })) } : method)) };
    expect(resolve(buildTransportIndex(unchecked, { index: smallIndex() }), link("Drakan's medallion"), { words: "teleporting to darkmeyer via drakan's medallion" })).toMatchObject({ dest: 'Darkmeyer', check: 'notValidated' });
    // A link target of the part names a destination too.
    expect(resolve(smallTransportIndex(), link('Spirit tree'), { words: 'use a spirit tree to the gnome stronghold', links: ['Spirit tree', 'Tree Gnome Stronghold'] }).dest).toBe('the Tree Gnome Stronghold');
  });

  it('resolveRef: a row with destinations and no sharedBase, with no destination named, is noDestination', () => {
    // Sarachnis: "[[Spirit tree]] (player-grown) just south of the dungeon entrance."
    const tree = resolve(smallTransportIndex(), link('Spirit tree'), { words: 'spirit tree (player-grown) just south of the dungeon entrance.', links: ['Spirit tree'] });
    expect(tree).toMatchObject({ id: 'system:spirit tree', name: 'Spirit tree', dest: null, req: { t: 'quest', quest: 'Tree Gnome Village' }, check: 'noDestination' });
    // With sharedBase the base requirement answers: the magic carpet to Pollnivneach needs nothing.
    const carpet = resolve(smallTransportIndex(), link('Magic carpet'), { words: 'getting to pollnivneach can be done by magic carpet' });
    expect(carpet).toMatchObject({ dest: null, check: 'ok', connector: true });
    expect(resolve(smallTransportIndex(), link('Magic carpet'), { words: 'the magic carpet system can be used to travel to sophanem' })).toMatchObject({ dest: 'Sophanem', connector: false });
  });

  it('resolveRef: a row that is not validated resolves with check notValidated', () => {
    const tindex = smallTransportIndex();
    // Zalcano: "a [[scroll of redirection]] on a [[teleport to house (tablet)|tablet]]".
    expect(resolve(tindex, link('scroll of redirection'))).toMatchObject({ id: 'item:scroll of redirection', check: 'notValidated' });
    // The Lassar tablet: no saved page ties it to Desert Treasure I.
    expect(resolve(tindex, link('Lassar teleport (tablet)'))).toMatchObject({ id: 'item:lassar teleport (tablet)', check: 'notValidated' });
    // The Book of the Dead's teleport to Hosidius is not validated (its page is not saved), though
    // its row is.
    expect(resolve(tindex, link('Book of the Dead'), { words: 'the book of the dead to lunch by the lancalliums' }))
      .toMatchObject({ dest: 'Lunch by the Lancalliums', check: 'notValidated' });
    // Port Sarim's grown tree is validated by the page Spirit tree (R2).
    expect(resolve(tindex, link('spirit tree patch'), { words: 'the minigame teleport to the rat pits, port sarim spirit tree patch, and explorer\'s ring' }))
      .toMatchObject({ dest: 'Port Sarim', check: 'ok' });
  });
});

describe('unlockId', () => {
  it('unlockId: a perPlace method adds the place key, another does not', () => {
    const tindex = smallTransportIndex();
    const portal = resolve(tindex, link('Portal nexus'));
    const guide = resolve(tindex, link('Mountain Guide'));

    expect(unlockId(portal.req, portal, 'barrows')).toBe('travel:poh:portal@barrows');
    expect(unlockId(guide.req, guide, 'barrows')).toBe('travel:mountain-guide');
    expect(unlockId({ t: 'unlock', id: 'travel:poh:house' }, tindex.methods.get('poh:house'), 'label-wilderness-level-31-35-near-vet-ion'))
      .toBe('travel:poh:house@label-wilderness-level-31-35-near-vet-ion');
  });
});
