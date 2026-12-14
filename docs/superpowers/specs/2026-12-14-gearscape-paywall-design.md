# GearScape paywall and licensing — design

Date: 2026-12-14

## Intent and why

GearScape's author wants a modest return for the hours put into the project and
to offset the cost of the tools used to build it. This is not a business: a
small, one-time "full unlock" fee, priced low. The mechanism must take little
ongoing effort to run and must not require operating a server.

## Goals

- A freemium split: a genuinely useful free tier that draws players in, and a
  paid "full unlock" that adds clear value.
- A one-time purchase (not a subscription) that unlocks the paid features.
- Payment and license issuance handled by a third party that is a *merchant of
  record*, so sales tax / VAT is their responsibility, not the author's.
- A client-side unlock check that works offline after activation and needs no
  server of the author's.
- An owner override: a way for the author alone to turn the full version on and
  off locally, for testing and demos, without buying a key.

## Non-goals

- No subscription or recurring billing.
- No server, backend, or database operated by the author.
- No account system or login.

## Anti-goals (these would make the work a failure even if it technically works)

- A free tier so thin the app feels useless unpaid — that kills both conversion
  and goodwill.
- Taking features away from users who already had them for free: no shipping a
  free public release of the paid features first and then clawing them back.
- Spending real engineering effort fighting piracy. The check is deliberately
  soft; it targets honest users, not crackers.

## Constraints

- **Jagex Fan Content Policy.** The app is built on Jagex intellectual property
  (item names, item icons, game data). The policy as written does not permit
  commercial use of that IP (clauses 6.1.1 and 3.1.4) and is skeptical of
  standalone companion apps using it at all (6.1.3). The author has been shown
  this risk and accepts it, choosing to proceed as others in the space do.
  Required hygiene for any release: a visible "This content is not endorsed by
  or affiliated with Jagex" disclaimer, and no use of the Jagex or RuneScape
  logos.
- **Electron is inspectable.** The asar can be unpacked and the JavaScript read.
  Any client-side license check can be bypassed by a determined user. This is
  accepted, per the anti-goal above.
- **The source must stay closed.** Because the unlock is enforced client-side,
  publishing the source would let anyone compile a fully-unlocked build. The
  source repository is therefore private; only release binaries are distributed
  publicly.

## The free / paid boundary

**Governing rule.** Readiness and tracking are free across every boss; the
detailed "from your own bank" setup, the Getting-there routes, and the Upgrades
are paid wherever they appear. This keeps the hook strong (a free user sees they
are ready and how well geared) while the build itself is the paid product, and
it closes the paths where boss data leaks into otherwise-free surfaces (the
Dashboard and a Slayer task that happens to be a boss).

**Free (the hook):**

- Progression tracking: Slayer, quests, Achievement Diaries, Combat
  Achievements.
- Skilling setups (all skills).
- Dashboard, favourites, completion sound.
- The default theme.
- A taste of the boss helper: a small allow-list of popular bosses (about four
  or five) get their full setup page.

**Paid (full unlock):**

- Boss helper: the full boss list and every boss's "from your own bank" setup,
  beyond the free taste.
- Upgrades.
- Getting there routes.
- Live-gear glow.
- Premium themes (Ember, Frost).

On a free boss's page, the paid extras (routes, upgrades, live glow) are not
shown; a subtle "unlock" nudge stands in their place.

**The Dashboard stays free for all bosses.** Its "Ready bosses" and "Favorites"
cards keep showing readiness, gear-fill and state for the whole catalogue — this
is the hook. Clicking a boss that is not in the free taste leads to the unlock
nudge; a taste boss opens its full page. Readiness intelligence is free; the
detailed build is paid.

**Slayer stays free for tracking.** The current task, its count and where to go
are free, and non-boss task setups are free. When the task is a boss, that
boss's detailed setup and route follow the same gating as the boss helper
(free only if it is a taste boss). This closes the otherwise-direct bypass of
the paid boss build through a Slayer task.

**Live-gear glow is paid, so it is off for free users everywhere** — including
on the otherwise-free skilling setups and the free Dashboard and Slayer pages.
That is the direct consequence of the glow being a paid feature; a free page
simply renders without it.

## Approaches considered (payment + licensing mechanism)

1. **Lemon Squeezy** — rejected. It is shutting down: new stores closed November
   2026, payments end 31 March 2027, and its owner (Stripe) offers no license
   keys.
2. **Gumroad — chosen.** A merchant of record (worldwide sales-tax handling
   since January 2025) with built-in license keys. Its verify endpoint,
   `POST https://api.gumroad.com/v2/licenses/verify`, needs no authentication —
   the app sends only the product id and the license key — so nothing secret has
   to ship in the client. That is exactly what a no-server desktop app needs.
   Fee is roughly 10% plus processing, negligible on a small one-time price.
3. **Polar.sh** — viable (modern merchant of record, license-key API, lower fee
   ~4%), but validation requires an organization bearer token that must not ship
   in a client, so it would need a proxy server. Rejected against the no-server
   goal.
4. **Offline signed keys** — rejected. No payment automation, manual key
   issuance per sale, and the author would handle tax themselves.

## How it works (decided)

### Distribution

- There is **one installer**, freely downloadable. The paid unlock is a
  **license key**, not a separate build: buying does not change the binary, it
  unlocks features in the app the user already installed.
- A **private source repository** holds the code.
- The free app's update check (already built, `src/main/update.js`) reads
  `releases/latest` without authentication. A private repository's releases are
  also private, so a **separate public repository holds only the release
  binaries** (no source), and the update check points at that public repository.
  (Repo names to confirm with the owner.)
- Gumroad sells the license key (a product with license keys enabled). The
  installer itself is downloaded from the public releases.

### Licensing in the app

- A new main-process `licensing` module.
- **Activation:** the user enters their Gumroad license key in the app. The app
  calls the Gumroad verify endpoint with the embedded product id and the key,
  checks `success`, checks the purchase is not `refunded` or `disputed`, and
  stores an "unlocked" record locally in settings. The app's HTTP client is
  GET-only today, so a POST method is added for this call; the Gumroad host
  joins the external-host allow-list (alongside the wiki, hiscores, RuneLite and
  GitHub).
- **Offline after activation:** the unlocked record is cached locally; the app
  does not force re-verification, so it keeps working offline. (An occasional
  background re-verify could be added later; left out of v1 to stay
  offline-friendly and non-naggy.)
- **Storage and tamper-resistance:** the unlocked record lives in the settings
  file. Given the soft-check stance it is only lightly obfuscated (for example a
  keyed hash of the license plus an app secret), enough to stop trivial
  hand-editing, not a cracker.
- **Owner override:** a hidden control (in Settings or About) accepts a secret
  passphrase the author holds; only a hash of the passphrase is embedded in the
  app. Entering it toggles full unlock locally, and it can be toggled off again
  (hence "temporary"). Independent of Gumroad, works offline.

### Feature gating

- A single `isUnlocked()` (true if a valid license is stored OR the owner
  override is on) drives all gating.
- Paid surfaces (Upgrades, Getting-there, the premium-theme options, the
  live-gear glow, and the boss helper beyond the free taste) check it. A locked
  view renders an "unlock" screen or nudge with a Buy button (opens the Gumroad
  checkout through the existing external-link path — the Gumroad host joins the
  allow-list) and a field to enter a license key.
- The free-boss allow-list is a small constant (owner picks the bosses; a
  sensible default of about four or five popular ones is proposed).
- The Dashboard's "Ready bosses" and "Favorites" cards stay free for all bosses
  (readiness, gear-fill, state). A click on a non-taste boss routes to the
  unlock nudge instead of its paid setup page.
- The Slayer view's task tracking and non-boss task setups stay free. A
  boss-task's detailed setup and route check `isUnlocked()` (allowed for taste
  bosses).
- The premium-theme options check `isUnlocked()`; a stored premium theme falls
  back to the default theme while locked, so a lapsed/removed unlock never
  leaves the app on a paid theme.

### Price

- Set on Gumroad, not in code. The author's call; "doesn't need to be much", so
  a low one-time figure. The price can change on Gumroad any time with no change
  to the app.

## Sequencing (recommended)

- Do not publish a free public release of the current 2.3.0 features first.
  Live-gear, the boss helper, Upgrades and Getting-there are destined to be paid;
  releasing them free and then clawing them back is the anti-goal above. Hold
  the first public release until the paywall is in, and ship those features
  already gated.
- The 2.3.0 work (live-gear glow, the GitHub update offer, the spellbook note)
  stays committed locally and becomes part of the first paywalled release rather
  than a separate free public one.
- Confirmed with the owner: nothing has been released publicly (no Git remote,
  no tags, the `urgehn/gearscape` repository does not exist) and there is no
  existing free userbase to grandfather. The first public build is the paywalled
  one; no clawback problem arises.

## What is left to the builder

- Exact Gumroad verify request/response handling and the edge cases: refunded,
  disputed, invalid key, rate limits, and the messaging for a network failure
  during activation.
- The unlock UI copy and layout, and the nudge shown in place of paid extras.
- The format of the lightly-obfuscated local unlock record.
- The owner-override entry point and how the passphrase hash is embedded.
- The two-repository setup (private source, public releases) and repointing the
  update check at the public releases repository, including its name.
- The contents of the free-boss allow-list.
- Confirming the current Gumroad license API details at build time (verify
  endpoint parameters and behaviour).
