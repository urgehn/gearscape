export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Asks again and again until the answer is one (anything truthy), and gives it. An ask that throws
// counts as no answer yet: a page that is not there refuses, a file that is replaced is locked.
// Past `ms` it throws, with what was waited for and the last refusal.
export async function until(what, ms, ask, every = 250) {
  const end = Date.now() + ms;
  for (let refusal = ''; ;) {
    try {
      const answer = await ask();
      if (answer) return answer;
      refusal = '';
    } catch (error) {
      refusal = ` (${error.message})`;
    }
    if (Date.now() > end) throw new Error(`waited ${Math.round(ms / 1000)} s for ${what}${refusal}`);
    await sleep(every);
  }
}
