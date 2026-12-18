# GearScape R1: Windows manual QA, recovery and beta eligibility

This document covers what has to be checked by hand on a real Windows machine before the first beta is published, what the automated tests already cover, how to recover from a bad release, and which installs are offered which updates. Nothing here has been run yet: the first beta (`2.4.2-beta.1`) is not published, and there is no code-signing certificate, so Windows SmartScreen will warn on the installer.

## 1. The one-time Squirrel to NSIS transition

Versions up to 2.4.1 were installed by Squirrel. From `2.4.2-beta.1` the installer is NSIS (electron-builder), and electron-updater only updates NSIS installs. A Squirrel install cannot update itself into an NSIS install, so every existing user has to make this switch once, by hand. User data is not touched by it: both installers keep it in `%AppData%\GearScape`, and the NSIS config sets `deleteAppDataOnUninstall: false`.

Steps, on a machine that has 2.4.1 installed and some real use behind it (accounts, a Focus target, Advisor decisions):

1. Note the state before: the selected account, the theme, the active Focus target, a few Advisor decisions and favourites.
2. Uninstall GearScape 2.4.1 from Settings, Apps, Installed apps. Confirm the Squirrel entry is gone.
3. Confirm `%AppData%\GearScape` still exists and still holds `settings.json` and the `accounts` folder.
4. Install `GearScape-Setup.exe` for `2.4.2-beta.1`.
5. Start the app. Confirm the accounts, the selected account, the settings, the Focus target and the Advisor decisions and favourites are all as noted in step 1.
6. Confirm there is exactly one Start menu entry and one desktop shortcut, no second copy under another name, and no leftover or duplicate startup entry (check Task Manager, Startup apps).
7. Confirm the installed version shown in the app is `2.4.2-beta.1`.

Automated coverage: `test/main/data-preservation.test.js` checks that a userData folder written by a previous build loads intact through the real settings and account stores. It does not exercise either installer.

## 2. The A to B acceptance scenario

Build A is an installed beta. Build B is a later beta published to the same GitHub repository. Use two real builds, for example `2.4.2-beta.1` as A and `2.4.2-beta.2` as B, with the update channel set to Beta.

1. Install A with the NSIS installer and start it.
2. Create or select an account, set a Focus target, make an Advisor decision, and change a setting. Note all of it.
3. Publish B as a GitHub prerelease, with its installer and `beta.yml` uploaded together.
4. With A running, wait for the startup check (it runs about ten seconds after launch) or press the manual check in Settings.
5. Confirm the app reports an update is available and starts downloading in the background, with progress shown.
6. Keep using the app while it downloads. Confirm nothing blocks and nothing restarts by itself.
7. When the download finishes, confirm the app says the update is ready and waits.
8. Choose to restart and install. Confirm the app closes, installs B and relaunches.
9. Confirm the installed version is now B.
10. Confirm the account, Focus target, Advisor data and settings from step 2 are all unchanged.
11. Run the check again. Confirm it reports up to date, and that exiting the app later does not reinstall anything.

Also confirm that if the user does not choose to restart, the downloaded update installs on the next normal quit (`autoInstallOnAppQuit`), and not before.

## 3. Other cases: automated or manual

"Automated" means a test covers the logic with a faked updater. None of the automated tests touch the network or a real installer, so every case below that involves a real install or real GitHub still deserves one manual pass.

| Case | Coverage | Notes |
| --- | --- | --- |
| No update available | Automated: `test/main/updater.test.js` (update-not-available gives up-to-date) | Also check once on Windows against a real feed. |
| Offline | Automated: `test/main/updater.test.js` (a throwing check lands in error and never throws to the caller) | Manual (Windows): disconnect the network, launch, confirm the app starts normally and shows no crash. |
| GitHub unavailable or rate-limited | Automated: error state with the releases page as fallback link, and the watchdog for a silent stall (`test/main/updater.test.js`) | Manual (Windows): block `github.com` with a hosts entry, confirm startup is not delayed. |
| Failed check | Automated: `test/main/updater.test.js` (error event gives `{ state: 'error', url }`) | |
| Interrupted download | Manual (Windows) | Start a download, then cut the network or kill the app. Confirm the next launch is clean and a later check can download again. electron-updater handles the partial file; we only check that nothing is left broken. |
| Bad checksum | Manual (Windows) | Publish a build whose `sha512` in the manifest is wrong on a throwaway repository. Confirm the update is rejected and the app keeps running. The check itself is electron-updater's. |
| Bad or corrupt metadata | Manual (Windows) | Publish an unparseable `beta.yml`. Confirm the app lands in error, not a crash. The app-side error handling is covered by the error-event test. |
| Beta to stable, stable to beta | Automated: `test/main/updater.test.js` (channel safety tests) | Manual (Windows): switch the channel in Settings and check. See section 5 for the expected result. |
| Repeated checks | Automated: `test/main/updater.test.js` (channel re-applied on every check) | |
| Launch after update | Manual (Windows) | Section 2, steps 8 to 10. |
| Close the app before the download completes | Manual (Windows) | Close mid-download, relaunch, confirm clean start and that a later check resumes or restarts the download. |
| User data survives | Automated: `test/main/data-preservation.test.js` | Manual: section 1 and section 2 step 10. |
| Packaged installer config | Automated: `test/main/builder-config.test.js` (NSIS settings, `deleteAppDataOnUninstall`, publish target, fuses) | |
| Production bundle is not broken by minification | Automated: `test/build/minify.test.js` | |
| Shell, CSP and asset wiring | Automated: `test/shell.test.js`, `test/assets.test.js` | |

## 4. Recovery

There is no automatic rollback. The app does not detect a bad release and go back to an earlier one, and nothing here should be read as promising that.

Because `allowDowngrade` is off, electron-updater will never move a user to a version lower than the one they have. So the way to recover from a bad release is to publish the previous known-good code as a new, higher version.

1. Take the last known-good commit or tag, for example the code of `2.4.2-beta.1`.
2. Give it a higher version number than the bad release, for example `2.4.2-beta.3` if `2.4.2-beta.2` was bad. Do not re-publish an old version number: it would not be offered to anyone already on the bad build.
3. Tag and publish it through the release workflow in the normal way (tests and build run first). The new release carries its own installer and metadata.
4. Users on the bad build receive it as an ordinary update, because its version is higher.

User data is not affected by any of this. Settings and accounts live in `%AppData%\GearScape`, outside the install folder. Updating, reinstalling and uninstalling all leave it alone (`deleteAppDataOnUninstall: false`).

If the updater itself is stuck or the bad build will not start well enough to update, the fallback is manual: download the installer of the good release from the GitHub releases page and run it over the existing install, or uninstall and reinstall. A reinstall does not remove `%AppData%\GearScape`. If a reinstall refuses because the installed version is higher, uninstall first, then install.

Before relying on this route, take a copy of `%AppData%\GearScape` as a precaution when the problem might involve data.

## 5. Which installs are offered which updates

The channel is the `updateChannel` setting, `beta` or `stable`, read by `src/main/updater.js` on every check.

- A beta install (`updateChannel` is `beta`) uses channel `beta` and `allowPrerelease` is on. It reads `beta.yml` and is offered beta releases (such as `2.4.2-beta.2`) and, through the same feed, newer versions as published to that channel.
- Switching to Stable sets channel `latest` and turns `allowPrerelease` off. The updater then reads `latest.yml` and only sees stable releases.
- `allowDowngrade` is forced off on every check. So a user on `2.4.2-beta.1` who switches to Stable is not moved back to `2.4.1` or any older stable. They stay on their current version until a stable release at or above it appears (for example `2.4.2`, which is higher than `2.4.2-beta.1`), and then they receive it.
- A stable install never sees prereleases, even if its own build version carries a prerelease tag, because `allowPrerelease` is set explicitly each time.

Release flagging matters here: betas must be published as GitHub prereleases, so that the repository's latest release, which the README link and the stable channel rely on, keeps pointing at the newest stable. This is still to be pinned in the publish config before the first publish.

## Remaining prerequisites for the first real beta

- A Windows code-signing certificate (removes the SmartScreen warning and enables publisher verification).
- A manual run of sections 1 and 2 on real hardware.
- The decision on `publish.releaseType` and prerelease flagging described above.
- The first `v2.4.2-beta.1` tag or manual dispatch, which is what actually publishes. It has not been done.
