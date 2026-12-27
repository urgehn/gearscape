// The markets a character can trade in. The main game and Hardcore Worlds each have a Grand Exchange of their own, with prices
// of their own, and a character belongs to one of them at a time. `unknown` is a market too: where GearScape cannot tell, it
// shows no price at all, and never those of the main game in their place.
//
// Not to be mixed up with the mode of an account (shared/account.js), where 'main' and 'hardcore' are an ordinary account and a
// hardcore ironman. A hardcore ironman of the main game has the mode 'hardcore' and the market 'main'. No function takes both:
// a market is always called `market`, a mode `mode`.

export const MARKETS = Object.freeze(['main', 'hardcore', 'unknown']);

export const isMarket = (value) => MARKETS.includes(value);

// When Hardcore Worlds opened. A character that is older than this began in the main game.
export const HARDCORE_OPENED = Date.UTC(2026, 10, 4, 11);

// From when back a time proves that a character is older than Hardcore Worlds. All that is known of an old trade or sight
// is what the computer's clock said then, and a clock that was an hour behind dates a trade of the first evening of
// Hardcore Worlds before the opening. That must not make a Hardcore character a main, so the line lies a day before it. A
// main whose only proof is of that last day is settled by where it is seen, as any other character is.
export const SURELY_BEFORE = HARDCORE_OPENED - 24 * 60 * 60_000;
