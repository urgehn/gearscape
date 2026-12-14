# GearScape paywall: distribution note

- The source repo stays PRIVATE.
- A SEPARATE public repo holds only the release binaries. Point `UPDATE_REPO` in `src/main/index.js` at that public releases repo. The owner sets the real name; it is an ops step and is not guessed in code.
- The Gumroad product sells the license key and hosts the installer download.
- Before release the owner must set:
  - `GUMROAD_PRODUCT_ID` and `OWNER_HASH` (placeholders in `src/main/index.js`)
  - the real Buy URL in `src/renderer/components/unlockNudge.js`. It may be either `gumroad.com/l/<slug>` or `<seller>.gumroad.com/l/<slug>`; both pass the open-external host check (other hosts stay exact-match)
