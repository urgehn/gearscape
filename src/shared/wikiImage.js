// Where the OSRS Wiki has the picture of an item. The page loads it from there by itself, and the main process does for a
// notification.

export const WIKI_IMAGES = 'https://oldschool.runescape.wiki/images/';

// `image` is a wiki file name such as "Abyssal whip.png". The wiki stores it
// with underscores. Encoding the rest keeps a file name from the data inside
// the images folder, whatever characters it holds.
export function wikiImageUrl(image) {
  return WIKI_IMAGES + encodeURIComponent(image.replaceAll(' ', '_'));
}
