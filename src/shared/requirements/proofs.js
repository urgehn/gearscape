// What proves a requirement the wiki writes in words (`manual`), where the synced account can: a
// kill count, an item found, a sum of levels. Only the user can answer such a line otherwise.
//
// A proof says yes and never no: the count of a boss may be missing, and an item may be gone. The
// one exception is a line whose rule is known whole (`exact`): the Warriors' Guild lets in who has
// 130 levels in Attack and Strength together or 99 in one of them, and nobody else.
//
// The lines are those of the wiki's diary and quest pages, as plain text (saved 2026-10-15).

const kc = (boss, n = 1) => ({ t: 'kc', boss, n });
const all = (...of) => ({ t: 'all', of });
const any = (...of) => ({ t: 'any', of });
const item = (names, ids) => ({ t: 'item', anyOf: ids, names });

// A piece in every state but the mangled one, with its ornament and its locked copy.
const VOID_HELM = item(['Void mage helm', 'Void ranger helm', 'Void melee helm'], [
  11663, 24183, 20477, 33468, 26473, 27005, 11664, 24184, 20479, 33472, 26475, 27006, 11665, 24185, 20481, 33464, 26477, 27007,
]);
const VOID_TOP = item(['Void knight top', 'Elite void top'], [8839, 24177, 20465, 33476, 26463, 27000, 13072, 24178, 20467, 33480, 26469, 27003]);
const VOID_ROBE = item(['Void knight robe', 'Elite void robe'], [8840, 24179, 20469, 33484, 26465, 27001, 13073, 24180, 20471, 33488, 26471, 27004]);
const VOID_GLOVES = item(['Void knight gloves'], [8842, 24182, 20475, 33492, 26467, 27002]);

// The cape of the Fight Caves, which is given for the last wave alone, and what is made of it.
const FIRE_CAPE = item(['Fire cape', 'Fire max cape'], [6570, 24223, 20445, 13329, 24134, 20447]);
const FIGHT_CAVE = any(kc('tztok-jad'), kc('tzkal-zuk'), FIRE_CAPE, item(['Infernal cape', 'Infernal max cape'], [21295, 24224, 21287, 33500, 21285, 24133, 21289, 33496]));

// The cape of one of the three gods, which the Mage Arena gives with its spell.
const GOD_CAPE = item(['God cape', 'Imbued god cape'], [
  2412, 2413, 2414, 21791, 24248, 24236, 21793, 24249, 24240, 21795, 24250, 24244,
  21776, 24232, 24238, 21784, 24234, 24242, 21780, 24233, 24246,
]);

const PROOFS = [
  ['Completion of the TzHaar Fight Cave', FIGHT_CAVE],
  // Jad is the 63rd wave, after the first Ket-Zek.
  ['Defeat a Ket-Zek in the TzHaar Fight Cave on the 31st wave', FIGHT_CAVE],
  ['Completion of the Chambers of Xeric', any(kc('chambers-of-xeric'), kc('chambers-of-xeric-challenge-mode'))],
  ['Defeat all God Wars Dungeon generals, except Nex', all(kc('general-graardor'), kc('commander-zilyana'), kc('kreearra'), kc('kril-tsutsaroth'))],
  ['Defeat each of the Dagannoth Kings', all(kc('dagannoth-prime'), kc('dagannoth-rex'), kc('dagannoth-supreme'))],
  ['Defeat the Crazy archaeologist, Chaos fanatic, and Scorpia', all(kc('crazy-archaeologist'), kc('chaos-fanatic'), kc('scorpia'))],
  ["Defeat Callisto/Artio, Venenatis/Spindel, and Vet'ion/Calvar'ion", all(any(kc('callisto'), kc('artio')), any(kc('venenatis'), kc('spindel')), any(kc('vetion'), kc('calvarion')))],
  ['Acquire and wear any complete void set', all(VOID_HELM, VOID_TOP, VOID_ROBE, VOID_GLOVES)],
  ['Acquire a prospector helmet from the Motherlode Mine', item(['Prospector helmet', 'Golden prospector helmet'], [12013, 25549])],
  ['Access to at least one of the three god spells', GOD_CAPE],
  ["Access to the Warriors' Guild", any({ t: 'skillSum', skills: ['attack', 'strength'], level: 130 }, { t: 'skill', skill: 'attack', level: 99 }, { t: 'skill', skill: 'strength', level: 99 }), { exact: true }],
];

// Lower case, single spaces, no full stop at the end: the form two spellings of a line share.
const lineKey = (text) => (typeof text === 'string' ? text.toLowerCase().replace(/\s+/g, ' ').replace(/[\s.]+$/, '').trim() : '');
const BY_LINE = new Map(PROOFS.map(([text, req, { exact = false } = {}]) => [lineKey(text), Object.freeze({ text, req, exact })]));

// text: the words of a manual requirement. → { text, req, exact } or null: the requirement that
// proves it, and whether not meeting it says no as well.
export const proofOf = (text) => BY_LINE.get(lineKey(text)) ?? null;
// Every proof, for the checks of the tests.
export const allProofs = () => [...BY_LINE.values()];
