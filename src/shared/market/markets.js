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
