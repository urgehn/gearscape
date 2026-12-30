// What the update check asks Windows: which GearScape is installed, which processes run, and to
// close a window as a user does. Everything goes through one PowerShell per question.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

// command: PowerShell that leaves its answer in the pipeline. → the answer as a list.
async function ask(command) {
  // Encoded, so that no quote and no line break of it meets the rules of a command line.
  const encoded = Buffer.from(`$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; ConvertTo-Json -Compress -Depth 4 -InputObject @(${command})`, 'utf16le').toString('base64');
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { maxBuffer: 32 * 1024 * 1024, timeout: 60000 });
  return stdout.trim() === '' ? [] : JSON.parse(stdout);
}

const UNINSTALL = ['HKCU:\\Software', 'HKLM:\\Software', 'HKLM:\\Software\\WOW6432Node'].map((root) => `'${root}\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'`).join(', ');

// → every PvMCore, or GearScape as it was called, that Windows lists as installed: [{ name, version, folder }]. folder: where it is,
// read off its uninstaller, which stands next to the app.
export async function installedApps() {
  const found = await ask(`Get-ItemProperty -Path ${UNINSTALL} -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'PvMCore*' -or $_.DisplayName -like 'GearScape*' } | ForEach-Object { @{ name = [string]$_.DisplayName; version = [string]$_.DisplayVersion; uninstall = [string]$_.UninstallString } }`);
  return found.map(({ name, version, uninstall }) => ({ name, version, folder: path.win32.dirname(/^"([^"]+)"/.exec(uninstall)?.[1] ?? uninstall) }));
}

// → the app each shortcut in the Start menu is of that carries `id`: [{ name, target }]. A notification comes
// with the id of the app that sent it, and Windows shows the name of this shortcut as its sender.
export const shortcutsOf = (id) => ask(`$shell = New-Object -ComObject Shell.Application; Get-ChildItem "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs", "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs" -Recurse -Filter *.lnk | ForEach-Object { $link = $shell.Namespace($_.DirectoryName).ParseName($_.Name); if ($link.ExtendedProperty('System.AppUserModel.ID') -eq '${id}') { @{ name = $_.BaseName; target = [string]$link.ExtendedProperty('System.Link.TargetParsingPath') } } }`);

// → the processes whose name or path has to do with the app: [{ pid, path, command, started }],
// started in epoch milliseconds. The installer an update is started with is among them.
export const processes = () => ask("Get-CimInstance Win32_Process | Where-Object { $_.Name -like '*gearscape*' -or $_.ExecutablePath -like '*gearscape*' } | ForEach-Object { @{ pid = [int]$_.ProcessId; path = [string]$_.ExecutablePath; command = [string]$_.CommandLine; started = [DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds() } }");

// list: processes(). exe: the installed program. → those of them that are the app itself: Chromium
// starts its helpers from the same program and names their kind on the command line.
export function mainProcesses(list, exe) {
  return list.filter(({ path: at, command }) => typeof at === 'string' && at.toLowerCase() === exe.toLowerCase() && !/\s--type=/.test(command ?? ''));
}

// → the title of the window of a process, '' where it has none.
export async function windowTitle(pid) {
  const [title] = await ask(`Get-Process | Where-Object { $_.Id -eq ${Number(pid)} } | ForEach-Object { $_.MainWindowTitle }`);
  return title ?? '';
}

// Closes the window of a process as the X in its corner does. → whether there was one to close.
export async function closeWindow(pid) {
  const [closed] = await ask(`Get-Process | Where-Object { $_.Id -eq ${Number(pid)} } | ForEach-Object { $_.CloseMainWindow() }`);
  return closed === true;
}

export async function windowsName() {
  const [name] = await ask("Get-CimInstance Win32_OperatingSystem | ForEach-Object { \"$($_.Caption) $($_.Version)\" }");
  return name;
}

// A picture of the whole screen, for what has no page to take one of.
export async function shootScreen(file) {
  await ask(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save('${file.replace(/'/g, "''")}'); 1`);
}

// output: what the app printed in smoke mode. → { ok, line } from the line it gives its verdict in
// (smokeReport in src/main/smoke.js), or null where it gave none.
export function smokeVerdict(output) {
  const line = output.split(/\r?\n/).map((text) => text.trim()).find((text) => /^SMOKE (?:OK(?: \(|$)|FAIL:)/.test(text));
  return line === undefined ? null : { ok: line.startsWith('SMOKE OK'), line };
}
