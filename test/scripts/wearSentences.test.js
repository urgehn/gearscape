// What a wiki page says of wearing its item (scripts/data/wear-sentences.mjs; the stage 3b part 2 plan,
// 3.3 and 3.4): the forms the sentences of the 402 saved item pages have, and the traps among them. A
// level to make, to buy, to catch or to mine with is no level to wear, and "no requirements" is not
// silence. The sentences are those of the saved pages, some of them shortened or put in other words, with
// their markup where the markup is the trap.
import { describe, expect, it } from 'vitest';
import { leadSentences, proposeWear, readWearSentence, wearText } from '../../scripts/data/wear-sentences.mjs';

// The quests the sentences name, and two that only look like one of them.
const QUESTS = [
  'Barbarian Training', 'Death Plateau', 'Desert Treasure I', 'Desert Treasure II - The Fallen Empire', 'Dragon Slayer I', 'Dragon Slayer II', 'Grim Tales',
  "Heroes' Quest", "Legends' Quest", 'Lost City', 'Monkey Madness I', 'Monkey Madness II', 'Recruitment Drive', 'The Fremennik Isles', 'The Fremennik Trials',
  'The Slug Menace', 'Imp Catcher', 'Scorpion Catcher',
];
const skill = (name, level) => ({ t: 'skill', skill: name, level });
const done = (quest) => ({ t: 'quest', quest, state: 'completed' });
const read = (sentence) => readWearSentence(sentence, { quests: QUESTS });
const propose = (wikitext) => proposeWear(wikitext, { quests: QUESTS });

describe('wear sentences: what a sentence asks of the wearer', () => {
  it.each([
    ['Level 30 Defence is required to wear an adamant chainbody.', [skill('defence', 30)]],
    ['The adamant kiteshield is the second-best smithable kiteshield, requiring 30 Defence to wield.', [skill('defence', 30)]],
    ['Adamant platelegs are platelegs made of Adamant and, as such, require a Defence level of 30 to wear.', [skill('defence', 30)]],
    ['The Armadyl crossbow is a ranging weapon that requires a Ranged level of 70 to wield, and can fire up to and including dragon bolts.', [skill('ranged', 70)]],
    ['The willow shortbow requires a Ranged level of 20 or higher to wield.', [skill('ranged', 20)]],
    ['Wearing this helmet requires at least 5 Defence.', [skill('defence', 5)]],
    ['The Steel chainbody is the third weakest chainbody, and it can be worn by a player with level 5 Defence.', [skill('defence', 5)]],
    ['They are part of the green dragonhide armour set, and can be worn at level 40 Ranged.', [skill('ranged', 40)]],
    ['Wearing the necklace requires level 70 in Prayer, and currently offers the highest Prayer bonus of any piece of equipment available in Old School RuneScape.', [skill('prayer', 70)]],
    ['A minimum of level 40 Prayer is required to wear one.', [skill('prayer', 40)]],
    ['The Robin Hood hat is an item worn in headgear slot, requiring level 40 Ranged.', [skill('ranged', 40)]],
    ['Like the black dragonhide vambraces they are created from, this variant also requires 70 Ranged to be worn.', [skill('ranged', 70)]],
    ['A facemask is a Slayer item worn on the headgear armour slot, requiring level 10 Slayer to wear, which cannot be boosted.', [skill('slayer', 10)]],
    ['A spottier cape is a weight-reducing item requiring 66 Hunter to be equipped (unboostable), reducing weight by 4.535 kg.', [skill('hunter', 66)]],
    ['The ring of endurance is a potential reward from the Grand Hallowed Coffin and requires level 70 in the Agility skill to equip.', [skill('agility', 70)]],
    ['The bow requires level 40 Ranged to equip and can fire ammunition up to rune.', [skill('ranged', 40)]],
  ])('one level: %s', (sentence, leaves) => {
    expect(read(sentence)).toEqual({ leaves, none: false });
  });

  it.each([
    ["To wear Ahrim's hood, a player must have 70 Defence and 70 Magic.", [skill('defence', 70), skill('magic', 70)]],
    ['It requires 70 Defence and Ranged to wear.', [skill('defence', 70), skill('ranged', 70)]],
    ['Level 70 Attack and Strength are required to equip this weapon.', [skill('attack', 70), skill('strength', 70)]],
    ['The elder maul is a two-handed crush weapon that requires Attack and Strength levels of 75 to wield.', [skill('attack', 75), skill('strength', 75)]],
    ['Avernic treads are boots that require level 80 in Defence, Strength, Ranged, and Magic to wear.', ['defence', 'strength', 'ranged', 'magic'].map((each) => skill(each, 80))],
    ["Elidinis' ward is a magical shield requiring 80 Magic, Defence, and Prayer to equip.", [skill('magic', 80), skill('defence', 80), skill('prayer', 80)]],
    ['A Slayer level of 44, along with level 70 in Defence, Magic, and Ranged is required to wear them.', [skill('slayer', 44), skill('defence', 70), skill('magic', 70), skill('ranged', 70)]],
    ['At least 40 Defence is required to wear this coif, along with 70 Ranged.', [skill('defence', 40), skill('ranged', 70)]],
    ['The sword requires an Attack level of 50 and a Slayer level of 55 to wield.', [skill('attack', 50), skill('slayer', 55)]],
    ['It may be equipped in the torso slot by players with 1 Ranged and 10 Defence.', [skill('ranged', 1), skill('defence', 10)]],
    ["A red d'hide body is red dragonhide armour equipped in the body slot, requiring 60 Ranged and 40 Defence.", [skill('ranged', 60), skill('defence', 40)]],
    ['Granite legs are platelegs which require 50 defence and 50 strength to be worn.', [skill('defence', 50), skill('strength', 50)]],
    ['Requiring level 72 Magic and 50 Hitpoints to wield, it can autocast offensive standard spells as well as Ancient Magicks.', [skill('magic', 72), skill('hitpoints', 50)]],
    ['Equipping the Xerician top requires the player to have at least 10 Defence and 20 Magic.', [skill('defence', 10), skill('magic', 20)]],
    ['The arcane spirit shield requires 75 Defence, 65 Magic and 70 Prayer to wield.', [skill('defence', 75), skill('magic', 65), skill('prayer', 70)]],
    // A combat level is no skill: "40 [[Combat]]" on the page of the Black mask.
    ['It requires 20 Strength, 10 Defence, and 40 Combat to equip.', [skill('strength', 20), skill('defence', 10), { t: 'combat', level: 40 }]],
  ])('several levels: %s', (sentence, leaves) => {
    expect(read(sentence)).toEqual({ leaves, none: false });
  });

  it.each([
    ['Players must have a Defence level of at least 45 and have completed The Fremennik Trials quest in order to wear it.', [skill('defence', 45), done('The Fremennik Trials')]],
    ['To wear a farseer helm, players must have completed The Fremennik Trials quest and have a Defence level of at least 45.', [done('The Fremennik Trials'), skill('defence', 45)]],
    ["It requires 60 Defence to wield, along with completion of Legends' Quest.", [skill('defence', 60), done("Legends' Quest")]],
    ['It requires 50 Attack and 50 Magic to wield, along with completion of Desert Treasure I.', [skill('attack', 50), skill('magic', 50), done('Desert Treasure I')]],
    ['It can be wielded by players with at least 60 Attack after completion of the Lost City quest.', [skill('attack', 60), done('Lost City')]],
    ["It can only be wielded by players who have an Attack level of at least 60 and who have completed the Heroes' Quest.", [skill('attack', 60), done("Heroes' Quest")]],
    ['It can only be wielded by players who have 60 Attack and have completed the Monkey Madness I quest.', [skill('attack', 60), done('Monkey Madness I')]],
    ['It requires 20 Defence, 10 Prayer, and completion of Recruitment Drive to equip.', [skill('defence', 20), skill('prayer', 10), done('Recruitment Drive')]],
    ['A Defence level of 50, as well as completion of the quest Grim Tales, is required in order to wear the dwarven helmet.', [skill('defence', 50), done('Grim Tales')]],
    ['Climbing boots are a low-level piece of armour used in the troll quest series, requiring the completion of the Death Plateau quest to wear.', [done('Death Plateau')]],
    ['In order to wear the body, a player must first have completed the Dragon Slayer I quest and have level 40 Ranged and Defence.', [done('Dragon Slayer I'), skill('ranged', 40), skill('defence', 40)]],
    ['The heavy ballista is a two-handed crossbow that uses javelins as ammunition, requiring level 75 in Ranged and the completion of the quest Monkey Madness II to wield.', [skill('ranged', 75), done('Monkey Madness II')]],
    ['Players may only equip the helm if they have completed The Fremennik Isles quest.', [done('The Fremennik Isles')]],
    ['Players may only equip the helm after completing The Fremennik Isles.', [done('The Fremennik Isles')]],
    // The quest only has to be begun.
    ['It is tradeable, but can only be equipped if the player has started Dragon Slayer I.', [{ t: 'quest', quest: 'Dragon Slayer I', state: 'started' }]],
    // A section of a miniquest is a part of it, which the quest list does not show.
    [
      'The dragon hasta is a one-handed melee weapon that requires 60 Attack and completion of the Smithing section of the Barbarian Training miniquest to be wielded.',
      [skill('attack', 60), { t: 'quest', quest: 'Barbarian Training', state: 'partial' }],
    ],
    [
      'Equipping the lance requires level 78 Attack as well as completion of the Firemaking (not the pyre step), Fishing, and Smithing sections of the Barbarian Training miniquest.',
      [skill('attack', 78), { t: 'quest', quest: 'Barbarian Training', state: 'partial' }],
    ],
  ])('quests: %s', (sentence, leaves) => {
    expect(read(sentence)).toEqual({ leaves, none: false });
  });

  it.each([
    // One sentence, two purposes: only what the wearer needs is taken.
    ['It can be worn with at least level 30 in Defence and can be smithed with at least level 77 Smithing using 2 adamantite bars (this grants 125 Smithing experience).', [skill('defence', 30)]],
    ['It requires 61 Mining to mine with the pickaxe and 60 Attack to wield it.', [skill('attack', 60)]],
    ['The rune pickaxe requires 41 Mining to use, and 40 Attack to equip.', [skill('attack', 40)]],
    ['Like all axes, it is both a weapon (requiring 60 Attack to wield) and a tool (requiring 61 Woodcutting to use).', [skill('attack', 60)]],
    ["Red d'hide vambraces are a piece of red dragonhide armour worn in the hand slot that requires a Ranged level of 60 to equip and a Crafting level of 73 to create.", [skill('ranged', 60)]],
    // What can only be used is asked of the one who uses it, where the sentence says nothing of wearing.
    ['Black chinchompas are one-handed multi-target stackable Ranged weapons requiring level 65 Ranged to use.', [skill('ranged', 65)]],
    ['The Magic shortbow is a bow that requires level 50 Ranged in order to use and can fire arrows up to amethyst.', [skill('ranged', 50)]],
    ["The hunters' sunlight crossbow is an upgraded variant of the hunters' crossbow that requires level 66 Ranged and 50 Hunter to use.", [skill('ranged', 66), skill('hunter', 50)]],
  ])('two purposes: %s', (sentence, leaves) => {
    expect(read(sentence)).toEqual({ leaves, none: false });
  });

  it.each([
    // To make it.
    'A player can make the shield with 82 Smithing by using three adamantite bars on an anvil while carrying a hammer, granting 187.5 Smithing experience.',
    'This staff can be created at level 66 Crafting by combining an air orb and battlestaff.',
    'It is made by attaching an arcane sigil to a blessed spirit shield using a hammer at an anvil; this process requires 90 Prayer and 85 Smithing.',
    'The ring requires level 90 Magic and 80 Crafting to create (both being boostable), as well as having learnt how to combine Fremennik ring icons with ancient vestiges via Peer the Seer.',
    'It can be made by enchanting an onyx amulet using Lvl-6 Enchant, requiring a Magic level of 87.',
    'To bless the symbol using one of the books, a player must have a Prayer level of 50 or higher.',
    'A dragon chainbody can be combined with a dragon metal lump and dragon metal shard to forge a dragon platebody, requiring 90 Smithing.',
    'This staff can be created after the completion of the quest Scorpion Catcher by taking a fire battlestaff to Thormac.',
    // To get it.
    'A barb-tail harpoon is a weapon obtained after successfully trapping a barb-tailed kebbit, which requires 33 Hunter to catch.',
    "Monk's robe top is a part of Monk's robes and can be found lying on the table upstairs in the Edgeville Monastery, which requires a Prayer level of 31 to enter.",
    "The archer helm can be purchased from the Skulgrimen's Battle Gear for 78,000 coins after completing The Fremennik Trials quest.",
    'The staff may be bought once from Eblis for 80,000 coins after completing Desert Treasure I.',
    'An amulet of accuracy is a reward from the Imp Catcher quest.',
    // Of another form of the item.
    "Players can upgrade the staff to a Slayer's staff (e) by using a Slayer's enchantment on it, which increases the requirement of wielding it to 75 Magic.",
    'The body can be upgraded into a fortified variant by attaching four Armadylean plates onto it, increasing the Defence level to equip it to level 80.',
    // Nothing of a requirement: bonuses, health, and what the item does.
    'Wearing a holy symbol while being attacked by a Feral Vampyre occasionally reduces their Attack, Strength, Defence, and Magic by 25%.',
    'A player wearing one will still die if they are hit from above 10% of their maximum Hitpoints to zero (for example, being hit 15 while at 15 hitpoints), and it will not cure poison.',
    'Climbing boots are popular due to the fact that they give +2 Strength bonus with no Defence requirement.',
    'As with Attack, worn with a defender it gives 5 Strength bonus and 12 Magic experience.',
    // What is not asked, said of one quest or one skill: no answer to what the item asks.
    "Although players must complete Dragon Slayer I in order to wear the green d'hide body, completion of this quest is not required to equip the blue, red, and black dragonhide bodies.",
    'This piece of body armour is less resistant than the rune platebody in all stats except crush and magic and wearing it does not require completion of Dragon Slayer I.',
    'It does not require the completion of a quest to equip.',
    'Similarly to other dragonhide chaps, they have no Defence level requirement.',
    'The amulet is easily obtainable for new players because the quest has no requirements apart from killing imps.',
  ])('no requirement to wear: %s', (sentence) => {
    expect(read(sentence)).toEqual({ leaves: [], none: false });
  });

  it.each([
    'It is a very popular amulet, as it provides good damage bonuses, has no requirements to wear, is much less expensive than the amulet of fury, and offers useful teleports.',
    'It is created by casting Lvl-4 Enchant on a diamond amulet, and has no requirements to be worn.',
    'With no requirements to equip, they are most commonly used by low-level rangers, and often mages (as there is no magic penalty).',
    'Unlike most strength bonus providing equipment, it has no requirements to equip.',
    "The monk's robe top is useful in that it provides a +6 Prayer bonus while having no requirements to wear.",
    // The level of the players it suits is none it asks for.
    'This, combined with the fact that it has no requirements to equip, makes it the best-in-slot melee hand slot item for players with 1 Defence.',
  ])('said outright that nothing is needed: %s', (sentence) => {
    expect(read(sentence)).toEqual({ leaves: [], none: true });
  });
});

describe('wear sentences: the text of a page', () => {
  it('wearText reads the level an icon template carries, the message a page quotes, and no footnote, table or picture', () => {
    // plainText() alone drops the template, and "it requires to wield" is left.
    expect(wearText('Like most [[adamant weapons]], it requires {{SCP|Attack|30|link=yes}} to wield.')).toBe('Like most adamant weapons, it requires 30 Attack to wield.');
    expect(wearText('It will result in the message {{mes|The ring slips off.}}')).toBe('It will result in the message "The ring slips off."');
    expect(wearText("The '''dual macuahuitl''' (roughly {{Respell|mah|KWAH|weetl}}) is")).toBe('The dual macuahuitl (roughly mah-KWAH-weetl) is');
    expect(wearText('A {{plink|Dragon dagger}} costs {{Coins|12}} each.')).toBe('A Dragon dagger costs each.');
    expect(wearText("It requires 70 [[Attack]]<ref>Some 75 [[Magic]] note.</ref> to ''wield''.<!-- 80 [[Attack]] -->")).toBe('It requires 70 Attack to wield.');
    expect(wearText('{{Infobox Item\n|name = X\n|quest = [[Imp Catcher]]\n}}\n[[File:X detail.png|left|130px]]\nOne.\n{|class="wikitable"\n!Amount\n|-\n|350\n|}\n\nTwo.')).toBe('One.\nTwo.');
    expect(wearText(null)).toBe('');
  });

  it('leadSentences reads the part above the first heading, and starts a sentence at a figure', () => {
    const page = "The '''infinity hat''' is worn in the [[headwear slot]]. 50 [[Magic]] and 25 [[Defence]] is required to wear the infinity hat.\n\nIt weighs 0.4 kg.\n\n==Trivia==\nIt requires 99 [[Magic]] to wear.";
    expect(leadSentences(page)).toEqual(['The infinity hat is worn in the headwear slot.', '50 Magic and 25 Defence is required to wear the infinity hat.', 'It weighs 0.4 kg.']);
  });
});

describe('wear sentences: what a page is proposed as', () => {
  it('takes the first sentence that says what wearing asks for, as one requirement or all of several', () => {
    expect(propose("The '''abyssal whip''' is a [[weapon]] which requires an [[Attack]] level of 70 to wield. It is dropped by [[abyssal demon]]s.")).toEqual({
      requires: skill('attack', 70), sentence: 'The abyssal whip is a weapon which requires an Attack level of 70 to wield.', says: 'requirement', also: [],
    });
    expect(propose('It requires 40 [[Defence]] and completion of the [[quest]] [[Dragon Slayer I]] to equip.').requires).toEqual({ t: 'all', of: [skill('defence', 40), done('Dragon Slayer I')] });
  });

  it('a page that says outright that nothing is needed is none, a page without a sentence is nothing', () => {
    expect(propose('The ring has no requirements to wear.')).toEqual({ requires: null, sentence: 'The ring has no requirements to wear.', says: 'none', also: [] });
    expect(propose('The amulet can be made with 87 [[Magic]].')).toEqual({ requires: null, sentence: null, says: 'nothing', also: [] });
    expect(propose('')).toEqual({ requires: null, sentence: null, says: 'nothing', also: [] });
  });

  it('names the later sentences that ask for something else, for the person who reads the row', () => {
    const helm = 'The helm is awarded to players upon completing [[The Fremennik Isles]] quest and requires a [[Defence]] level of 55 to wear. Players may only equip the helm if they have completed [[The Fremennik Isles]] quest.';
    expect(propose(helm)).toEqual({
      requires: skill('defence', 55),
      sentence: 'The helm is awarded to players upon completing The Fremennik Isles quest and requires a Defence level of 55 to wear.',
      says: 'requirement',
      also: ['Players may only equip the helm if they have completed The Fremennik Isles quest.'],
    });
    // A second sentence that says the same again is none.
    expect(propose('It requires 60 [[Attack]] to wield. Players need 60 Attack to wield it.').also).toEqual([]);
    // A level after "no requirements" is one of those.
    expect(propose('It has no requirements to equip. Those who lack 40 [[Ranged]] to equip green vambraces use it.')).toMatchObject({ says: 'none', also: ['Those who lack 40 Ranged to equip green vambraces use it.'] });
  });
});
