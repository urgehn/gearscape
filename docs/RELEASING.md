# Releasing PvMCore

The app was called GearScape up to 2.4.2-beta.17. What an installed copy is found by keeps that name: the repository, the app id, the program `GearScape.exe`, its folder and the folder of its data. Changing one of them cuts installed copies off from their updates or their data.

What has to be true before a release, and what follows it, is in [CLAUDE.md](../CLAUDE.md). This page says how it is done.

Releases are published only by the `release` GitHub Actions workflow. It runs when a `v*` tag is pushed, or when started by hand from the Actions tab with a tag and a channel.

## The release contract

`scripts/release-contract.mjs` runs as the first step of the workflow and rejects bad combinations before anything is built or published.

- The version in `package.json` must be `X.Y.Z` (stable) or `X.Y.Z-beta.N` (beta). Anything else, such as `-rc.1`, is rejected.
- The tag must equal `v` plus the package version, for example `v2.4.2-beta.1`. electron-builder tags the release from `package.json`, so a different tag would publish to the wrong place.
- The channel must match the version. A beta version cannot be released as stable, and a stable version cannot be released as beta. On a tag push the channel is derived from the version.
- A manual dispatch is only accepted when it is started from the tag itself. The "Use workflow from" ref must be a tag, and it must equal the tag you type in. A branch dispatch, or a tag that differs from the selected ref, is rejected in the first step. This guarantees the built commit is the tagged commit.
- A beta is published as a GitHub **prerelease**. A stable is published as a normal **release**. The workflow passes this to electron-builder as `-c.publish.releaseType=...`. It also passes the electron-builder publish channel derived from the version: beta maps to `beta` (publishes `beta.yml`) and stable maps to `latest` (publishes `latest.yml`), so a beta install reads `beta.yml` directly and stable reads `latest.yml`.

Because every beta is a prerelease, `https://github.com/urgehn/gearscape/releases/latest/download/GearScape-Setup.exe` (the README stable link, under the name the newest stable release has) can never resolve to a beta. GitHub's `releases/latest` skips prereleases. The updater is unchanged: beta users get prereleases, stable users get only stable releases, and downgrades stay disabled.

Local `npm run publish` is blocked for a beta version: it exits before building and points the maintainer to the `release` GitHub Actions workflow, so a beta can never be published without the prerelease flag. For a stable version it still creates only a draft (the default in `electron-builder.yml`), which is not public.

The workflow creates the release as a draft, uploads the installer, its blockmap and the update file, and only then makes it public. If the job stops half-way, "Re-run failed jobs" picks up the same release.

GitHub's feed of the releases, which the apps read, lists a tag from the moment it is pushed, with or without a release. The files come about ten minutes later. What an app does in between depends on its version:

- From 2.4.2-beta.14 on, an app offers a version only when its update file, installer and blockmap are there and fit each other (`src/main/releases.js`). Until then it says that an update is being prepared, and looks again by itself. It says so for six hours after the tag was made. After that it passes over a tag without its files. The newest complete version below it is offered all the time. On the stable channel that is only ever the release `releases/latest` names, so a stable release is offered once it is public.
- Up to 2.4.2-beta.13, whoever presses "Check for updates" gets an error until the files are up.

So make the tag right before it is pushed, as an annotated tag: its own date is what the feed shows. Before anything is published, `scripts/check-release-files.mjs` holds the built files against the rules of the app, so a release that no app would take never goes out.

## First beta release

1. Make sure `package.json` has the beta version, for example `2.4.2-beta.1` (or bump to `2.4.2-beta.N`).
2. Commit it.
3. Create the tag `v2.4.2-beta.N` on that commit.
4. Push the tag, or start the workflow by hand with "Use workflow from" set to that tag, the same tag typed in, and channel `beta`.
5. The workflow validates the contract, runs the tests and the build, then publishes a GitHub prerelease.

The installer is available from that specific release page. `releases/latest` does not move until a stable release ships.

## Later stable release

1. Set `package.json` to `2.4.2` (no suffix).
2. Commit it.
3. Create the tag `v2.4.2`.
4. Push the tag, or start the workflow by hand with "Use workflow from" set to that tag, the same tag typed in, and channel `stable`.
5. The workflow validates the contract, runs the tests and the build, then publishes a normal release. `releases/latest/download/PvMCore-Setup.exe` now resolves to it. The first stable release under that name ends the old link, so change `GearScape-Setup.exe` in the README on `main` right after it.

## The update check

Every release is followed by the job `update-check` in the same run. It shows that people who have the version before get the new one. On a fresh Windows machine of GitHub's, `scripts/update-check.mjs`:

1. downloads the installer of the version before, compares it with the checksum in its release, and installs it silently;
2. starts it on the profile of an invented user (two accounts, settings, a watchlist, recorded trades, wiki data) and changes settings and account data through the app, so that the old version has written them;
3. waits until the app has found and downloaded the new version by itself, puts files of purchases, of used gear and of Grand Exchange notes into the profile for the second account, and clicks "Restart to update";
4. checks that the installed app was replaced and started again by itself, and closes it;
5. starts it again and checks the version it shows, every view in the navigation, the accounts, the settings and all files of the profile value by value, and that its updater now says it is up to date;
6. checks that the new version makes the files of the first account in `portfolio/` and `gear-use/` when there is something to write down and not before, that it notes in `ge-notes/` the Grand Exchange offer the game shows, that it can read the purchases and days of the second account, and that all files of the second account are the same byte for byte at the end;
7. runs the installed app once in its smoke mode, which is offline and has the paid views open.

The page of the run shows every check as passed, failed or not run, with what was seen. The artifact `update-check-<attempt>` holds the same as `result.json` and `summary.md`, with pictures and the output of the app. A check that was not come to is "not run", and the run is then red. The only checks that may be left out are those the result gives a reason for, such as the watchlist or the recorded trades when the old version had none, or the notes of offers when the new version is older than 2.4.2-beta.15.

If it fails, the release is already public. Read the result first. "Re-run failed jobs" repeats the check without releasing anything again. Do not use "Re-run all jobs": it builds the installer anew and replaces the public one. If the fault is in the release, fix it with a new version: a released tag is never moved.

To run it without a release, push a commit to a branch named `update-check/<anything>` and delete the branch afterwards. It then takes the two newest public versions. ("Run workflow" in the Actions tab, where the versions can be typed in, appears only once the workflow is on the default branch.) The new version must be the newest one its channel offers, because the app updates to nothing else.

The script refuses to run anywhere but on a machine GitHub hosts, and also there if it finds GearScape or its profile. Do not work around that: it installs and ends GearScape and writes into its profile folder.

What it cannot show:

- No licence is used. In the updated app the paid views are seen locked; only the smoke run opens them, on test data and offline.
- The installer is not code-signed. The check downloads it without a browser, so the SmartScreen warning a user may get is not seen.
- No game is played. The file the RuneLite plugin would write is an invented one, for one account and a few minutes.
- It runs on one version of Windows, the Windows Server behind `windows-latest` (the result names it), and as an administrator. Windows 10 and 11 at home may differ.
- The watchlist and the recorded trades are put into the old version's profile as files, because the app lets nobody without a licence change them. The preferences of GE Trading are changed through the app.
- It updates from one version only, the one before. A user who skipped versions is not tried unless that version is given as `from`.

### Before a release that changes the updater

The check above starts from a public version, so it tries the updater of the version before. A fault in the updater of the new version would only show one release later, when those who have it can no longer be reached. So before every release that changes the updater or electron-updater, let the workflow `update-check-build` run on the very commit that is to be released: push that commit to a branch named `update-check-build/<anything>`, read the result, and delete the branch afterwards. If the commit changes after that, run it again.

The workflow gives the app the number of the public version before the newest one (`scripts/update-check/old-version.mjs`), builds and packs it as the release does, and publishes nothing. Then the same script as above installs that build in place of the old version and lets it update itself to the newest public version. The result calls it the build of the commit, and has three more checks:

- the installed app is the build of this commit, by the stamp in its main process;
- its own updater found the new version complete at its first look and handed it to electron-updater, by the output of the app;
- the new version was downloaded by the block map, and not as a whole.

What this run cannot show, besides the limits above:

- Users do not make this update. That people who have the public version before get the new one is shown only by `update-check` after the release.
- The build is not the installer that is released. That one is built again, under its own number.
- The app it ends with is the newest public version, which is older code than the commit. Its version, its views and its smoke run say nothing about the commit. Settings it does not know are named in the result and not compared, and a commit that stores accounts, trades or gear in a new way can fail the comparison here without a fault of its own.
- Versions up to 2.4.2-beta.13 end their search in an error while a tag without a release stands first in the feed. If one of them is the newest public version then, the checks that it is up to date fail, although the update itself worked.

## Still pending

Code signing is not set up, so Windows SmartScreen will warn on the installer. That is outside this contract.
