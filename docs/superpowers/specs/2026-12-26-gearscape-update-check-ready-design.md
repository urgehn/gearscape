# Offer an update only once it is complete

Date: 2026-12-26. Base: `26f416e` (v2.4.2-beta.13). Branch: `work/update-check-ready`.

## The problem

GitHub lists a pushed tag in `releases.atom` at once, also when there is no release for it yet. The release workflow needs about seven minutes from the tag to the public files, and longer or for ever when a job fails: `v2.4.2-beta.12` is a tag without a release. electron-updater takes the first entry of that feed, asks for its `beta.yml`, gets a 404 and ends in an error. "Check for updates" then says "Couldn't check for updates".

Seen on the public repository on 2026-12-26:

- `v2.4.2-beta.12` is in the feed, and `beta.yml` and the installer of it answer 404.
- `releases/latest` names `v2.4.1`, which has no `latest.yml`. So everybody who picks Stable in Settings gets an error at every check, although nothing newer than their version is out.
- The installer answers a range request with 206 and `content-range: bytes 0-0/123978755`, the size in `beta.yml`. The block map unpacks to blocks that end at that size.

## What it should do

1. Offer a version only when its update file, its installer and its block map are all there and fit each other.
2. Treat a version whose files are not (all) there as one that is being published: no error, no offer.
3. Try again by itself, less and less often, and never run two checks or two downloads at once.
4. Tell apart: nothing new, a new version being published, GitHub not reachable, an update ready, a download that failed, an installation that failed.
5. Leave alone: the beta channel, the order of versions, no downgrades, sha512 of the downloaded installer, silent install and restart, install on quit, and how already installed versions get their updates.
6. Never hold back for good what today's updater could install.

Not part of this: code signing, the order of steps in the release workflow, the README's download link.

## Approaches

- **A. Look first, then let electron-updater look by itself.** Smallest change, but electron-updater still takes the first entry of the feed. While a tag without files is on top, nobody can get the complete version below it, and a tag that never gets a release blocks updates until the next one.
- **B. Find the version ourselves and hand it to electron-updater (chosen).** electron-updater has a supported way in for this: `setFeedURL({ provider: 'custom', updateProvider })`. Our part decides which version; downloading, sha512, the cache, the silent installer and the restart stay electron-updater's.
- **C. Make the tag only when the files are up.** Takes the window away at its source also for installed versions, but turns the release contract around (the tag is what starts a release and proves which commit was built). Not needed once the app copes, and a larger risk for this task.

## Design

### `src/main/releases.js`: which version can be installed

`createReleases({ http, repo, now, logger })` gives `newest({ current, channel })`:

- `{ state: 'none' }`: nothing newer than `current` that can be had.
- `{ state: 'preparing', version }`: something newer is being published.
- `{ state: 'ready', info }`: `info` is the whole parsed update file of the newest complete version, with its `tag`.
- It rejects when GitHub could not be asked: no connection, a timeout, any status but 2xx and 404, a feed or a latest release that names no version of GearScape.

Which versions are looked at:

- `beta`: the entries of `https://github.com/<repo>/releases.atom`, betas and stable ones, as today.
- `latest`: the one release `https://github.com/<repo>/releases/latest` names, as today, and never a beta. A release is a draft until its files are up, and until then that address names the one before it. So when it leads to no update, the feed is asked too, and a stable tag in it that is newer than both the running version and that release is one being published, for as long as any other (below). It is never offered on the word of the feed.
- Only tags of the form `vX.Y.Z` and `vX.Y.Z-beta.N` (docs/RELEASING.md) that are newer than the running version. The highest version first. In the feed the newest is also the first, so this is today's order.

A version is complete when all of this holds. The first complete one is the answer.

1. `beta.yml` (of a beta) or `latest.yml` (of a stable one) is there and can be read. Its version is the one of the tag. It names at least one `.exe`, each by a plain file name with a sha512 of 64 bytes in base64 and a size.
2. Every installer it names is there. It is asked for one byte; if the answer tells the whole size, it is the size in the update file.
3. The `.blockmap` of each is there, unpacks, and its blocks end at that size.

A 404, or a part that does not fit, means "not complete". What happens then depends on the age of the version, which is the feed's `updated` held against the `Date` of the feed's own answer, so a wrong clock on the player's machine does not matter. `releases/latest` tells no date; when its release is incomplete the feed is asked for it.

- **Younger than six hours, or an unreadable date: being published.** The answer is `preparing`, unless a complete version stands below it.
- **Older, and the update file answers 404:** a tag that never got its release (beta.12). It counts for nothing.
- **Older, and only the block map is missing or does not fit:** complete. electron-updater downloads the whole installer when it cannot use the block map, and checks it by sha512.
- **Older, and anything else does not fit:** the check rejects, and the error says that GitHub was reached (`unfit`). "You're up to date" would be untrue, for example behind a filter that answers with its own page.

**Doubt about the installer or the block map.** Any answer to those two requests that is neither a file nor a 404 (a timeout, 403, 405, 416, 429, 5xx) makes that one check of the version reject. At the next check the version is handed over all the same. Some networks do not let a request for one byte of an `.exe` through, or scan the whole file first. Today they get their updates, and they must go on getting them. A real failure then shows as a failed download.

Requests of a check: when nothing is new one on the beta channel and two on the stable one (today two on both); three more for a new version; one more for each version without a release above it. All with `cache: 'no-store'`, no cookies, one at a time, 15 seconds each, through a client of their own.

### `src/main/updateProvider.js`: handing it over

A subclass of electron-updater's exported `Provider`, made for one `info`. `getLatestVersion()` gives that `info`. `resolveFiles()` gives the address of each file under the release of its tag, with the file entry itself (its sha512 is what electron-updater checks the download by), and throws when an entry has none. One range per request, as electron-updater's own GitHub provider has it.

It is set with `setFeedURL` right before each `checkForUpdates()`, so electron-updater can never fall back to its own search, and what it is given is exactly what was found complete.

### `src/main/updater.js`: the state machine

A check is: find; then `up-to-date`, `preparing`, or hand over. From electron-updater's `update-available` on there is an offer, and its events lead on as today.

- New state `preparing`. `error` carries `reason`: `check`, `download` or `install`.
- **The running check and the offer are kept apart from the state that was announced last.** An event of electron-updater counts only where it belongs: `error` and `update-not-available` while a version is handed over, `download-progress` and `update-downloaded` while an offer is being downloaded. (A failed download can still send progress for a while. That must not bring `downloading` back.) An `error` that arrives once the update is `downloaded` is logged and changes nothing, because the update can still be installed. `checking-for-update` is not listened to.
- **One check at a time.** While one runs, another request does nothing, and its result answers both. From the offer on, a request only says again where things are, with version, address and percent.
- **The channel** is read again when the finder has answered. If the player has changed it meanwhile, the answer is dropped and the finder asked again within the same check.
- **A check that takes two minutes is given up** (as today). What it still finds is ignored.
- **A download on which nothing arrives for ten minutes is given up.** electron-updater's own time limit does not work inside Electron. It counts as a failed download, and its requests are ended (`updateRequests.js`), because electron-updater starts no other download before the one it began has ended.
- **Retries.** After `preparing` or a failed check in 2, 5, 10, 20, 30 and 60 minutes, then only with the regular check every six hours. The count starts anew when a check ends in up-to-date or in an offer, and when `preparing` names another version than before. After a failed download in 5 and 30 minutes, counted per version, then with the regular check. None after a failed installation.
- Only a retry that ran by itself moves the count on. Every check, however it was started, first clears the waiting retry, so there is never more than one, and pressing the button does not use them up.
- Only a check somebody asked for says `checking`. The app's own (at the start, every six hours, and the retries) say what they end in and nothing before, so nothing flashes on the page.
- Both promises electron-updater gives back (of the check and of the download) are followed and their rejections swallowed; the `error` event has told it already.

**An installation that fails.** electron-updater starts the installer and quits the app without looking whether it started. So:

- `install()` first looks whether the downloaded installer is still there (an antivirus may have taken it). If not: `error` with reason `install`, and the app stays open.
- Before the app quits, the version is written to the settings (`updateInstalling`, which only the main process writes). When a later start still runs an older version, that installation failed. The next time this version is ready, the `downloaded` status carries `failedBefore: true` and the page says so. The note goes away once that version or a newer one runs.

### `src/main/updateRequests.js`: the requests of electron-updater

electron-updater looks at a cancelled download only when the next bytes come in, and closing the connections of its session ends requests over HTTP/2 but not over HTTP/1.1 (which a proxy or an antivirus may bring about). Then every later attempt would end in "already in progress" until the app is started again. So `autoUpdater.httpExecutor.createRequest` is wrapped:

- every part of an answer that arrives counts as a sign of life. electron-updater's `download-progress` is not enough: it says nothing where an answer does not tell its length;
- `end(error)` ends every open request, and whoever waits for one is given the error. electron-updater does not listen to an answer with a status of 400 or more, so the wrapper listens to the errors of every answer itself. Otherwise such an error would stop the app.

### What the user sees

| Situation | Where | Text |
|---|---|---|
| Nothing new | notice, only after "Check for updates" | You're up to date. |
| Being published | notice, only after "Check for updates" | A new update is being prepared. Please check again shortly. |
| GitHub not reachable | notice, only after "Check for updates" | Couldn't check GitHub for updates right now. GearScape will try again by itself. |
| Downloading | banner | Downloading update X. 42% |
| Ready | banner | Update X is ready. [Restart to update] |
| Ready, but it failed to install before | banner | Update X couldn't be installed last time. [Restart to update] [Download] |
| Download failed | banner | Couldn't download update X. GearScape will try again by itself. [Download] |
| Installation could not start | banner | Couldn't install update X. [Download] |

(Today the downloading line says "GearScape will restart", which it only does when asked to.)

What an update status does to the page becomes one pure function, tested with sequences and not only single states:

- A notice of an update check is marked as one. It goes away as soon as a new check is asked for. While it is on screen it follows what the app finds out by itself: another answer takes its place, and an offer takes it away. Only that a check of the app's own could not reach GitHub changes nothing. (One that did reach it and found a version that will not get its files any more is told, as "being prepared" would be untrue from then on.) Other notices are left alone.
- An answer that comes in before `checking` belongs to a check that ended in the moment the button was pressed. The player's own check still gets its answer.
- `up-to-date`, `preparing` and `error` with reason `check` take an earlier offer off the page. Only a failed download or installation stays while a retry in the background cannot reach GitHub.

### Proving it

- Unit tests for the finder against an invented GitHub, for the state machine with fakes, and for the texts.
- The same flow with the real electron-updater (its Windows updater) against a web server on the same machine: missing files, a broken installer, a broken block map, a server error and recovery, a server that goes silent, many checks at once, and the way versions up to beta.13 look for updates.
- A second workflow beside `update-check`: a push to `update-check-build/<anything>` builds the installer of that commit under an old version number, on GitHub's Windows machine, and lets that app update itself to the newest public release. This shows that the new updater works before anybody depends on it. Otherwise a fault in it would only show one release later, when people can no longer be reached. The run must see in the app's log that the new finder handed the version over, that the block map was used (no fallback to a full download), and that the installed app is the build of that commit.
- After the release, `update-check` as always: the version before it updates itself to it.
- During the real release, from the tag until the files are public, the finder is asked against github.com itself: first `preparing`, then `ready`.

### Release side

Apps with this finder refuse a release that does not fit its rules. So the release workflow holds the built files against the same rules before it publishes anything.

### Documents

`docs/RELEASING.md` and a comment in `release.yml` say that an app does not see a release before its files are up. That is wrong for the time between the tag and the release and is put right. RELEASING.md also says that a tag is made right before it is pushed, because the feed shows the time in the tag.

## Limits

- Versions up to beta.13 keep their old check until they have updated. During a release they can still show the old message when somebody presses "Check for updates".
- A release job that is run again more than six hours after its tag was made is not announced as "being prepared". Apps find it with the regular check once its files are up.
- An installation that fails when the app is simply closed (not by "Restart to update") is not told. The update is offered again at the next start.
