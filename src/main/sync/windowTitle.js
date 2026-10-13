// RSNs of logged-in RuneLite clients, read from the titles of their windows.
//
// RuneLite titles its window "RuneLite" at the login screen and "RuneLite - <RSN>" once a player is
// logged in. Window titles can only be listed on Windows here; every other platform reports "not
// running" and the app relies on its other detection sources.
//
// Any process whose title starts with "RuneLite" is listed (a browser tab can match), so the names
// returned are candidates. The caller keeps only those that belong to a known account.

const TITLE_PREFIX = 'RuneLite';
const LOGGED_IN_PREFIX = 'RuneLite - ';

const POWERSHELL_ARGS = [
  '-NoProfile',
  '-NonInteractive',
  '-Command',
  "Get-Process | Where-Object { $_.MainWindowTitle -like 'RuneLite*' } | ForEach-Object { $_.MainWindowTitle }",
];
const EXEC_OPTIONS = { timeout: 5000, windowsHide: true };

// PowerShell writes to a pipe in the OEM code page, so a non-breaking space in a title reaches Node
// as U+FFFD. A player name holds no other non-ASCII character, so both are read as a plain space.
const SPACE_LIKE = /[\u00A0\uFFFD]/g;

function titleLines(stdout) {
  return String(stdout ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

export function parseRuneliteTitles(stdout) {
  const rsns = [];
  const seen = new Set();
  for (const line of titleLines(stdout)) {
    if (!line.startsWith(LOGGED_IN_PREFIX)) continue;
    const name = line.slice(LOGGED_IN_PREFIX.length).replace(SPACE_LIKE, ' ').trim();
    if (name === '') continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    rsns.push(name);
  }
  return rsns;
}

export async function detectRuneliteWindows({ execFileImpl, platform }) {
  if (platform !== 'win32') return { running: false, rsns: [] };
  try {
    const { stdout } = await execFileImpl('powershell.exe', [...POWERSHELL_ARGS], { ...EXEC_OPTIONS });
    return {
      running: titleLines(stdout).some((line) => line.startsWith(TITLE_PREFIX)),
      rsns: parseRuneliteTitles(stdout),
    };
  } catch {
    // PowerShell missing, blocked by policy, or killed by the timeout: the answer is "cannot tell",
    // which the app treats the same as "not running".
    return { running: false, rsns: [] };
  }
}
