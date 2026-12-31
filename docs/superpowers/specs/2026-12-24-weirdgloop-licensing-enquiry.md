# Licensing enquiry to Weird Gloop — DRAFT for owner review

**Status:** Draft. **Not sent.** The owner reviews and sends this (or approves sending).
**Date prepared:** 2026-12-24
**Purpose:** Resolve whether the GE Trading Assistant feature (see
`2026-12-24-ge-trading-assistant-design.md`) may, in a paid/commercial app, (a) display live OSRS
Wiki GE data, (b) store historical price/volume observations locally, and (c) build derived
analytics/charts/signals on them — plus any attribution/retention/redistribution terms.

**Sender identity (do not invent a contact):** Send under the GearScape project's existing public
identity — the GitHub repository `github.com/urgehn/gearscape` and the Gumroad listing
`urge.gumroad.com/l/gearscape`. A **reply contact is deliberately left as a placeholder below** —
fill in whatever address or Discord handle you want replies to go to. This draft does not use a
personal email and does not fabricate a project email address.

**Channels:** `support@weirdgloop.org` (general Weird Gloop contact) and/or the OSRS Wiki API
Discord `#api-discussion` channel (the prices-API documentation points real-time-pipeline users
there). Pick whichever you prefer; the Discord channel may get a faster, more informal answer.

---

## Draft message

> **Subject:** Commercial use, local storage & derived analytics of real-time GE price/volume data (prices.runescape.wiki)
>
> Hello,
>
> I maintain **GearScape**, an Old School RuneScape desktop helper
> (`github.com/urgehn/gearscape`, distributed via `urge.gumroad.com/l/gearscape`). GearScape has a
> paid premium tier. It already uses your real-time Grand Exchange prices API (v2) — with a
> descriptive User-Agent — to display current item prices in a couple of features, and I want to be
> a good API citizen as I extend that usage.
>
> I'm planning a new premium feature that analyses the Grand Exchange market, and I'd like to
> confirm what is and isn't acceptable before I build the parts that store data. I'd rather ask than
> assume. Specifically:
>
> 1. **Existing & live use.** GearScape currently reads `/latest` and `/mapping` to show live
>    prices. The new feature would additionally read `/5m` and `/1h` (and `/timeseries` on-demand
>    for a single item the user inspects). Is that level of use fine with a descriptive User-Agent?
>
> 2. **Live display in a commercial feature.** The feature lives in a **paid** premium tier. Is
>    displaying your live GE price/volume data inside a commercial application within the intended
>    use of the API? I'd rather not assume which licence applies, so I'll ask directly: **which
>    terms or licence do you consider to govern the numeric price/volume data served by the API**
>    (see also point 6), and **does your answer cover a paid premium tier specifically**, rather
>    than only free or community use?
>
> 3. **Local storage of history.** I'd like each user's own installation to store **hourly
>    snapshots** of GE price/volume data **locally on that user's device** — a curated set of liquid
>    items, no central server, no redistribution to anyone. Is storing historical observations
>    locally permitted for a commercial app?
>
> 4. **Derived analytics.** On top of that local data I'd compute derived things — margins after GE
>    tax, volume/liquidity reads, momentum, price-recovery and trend signals, and per-item charts —
>    shown only to the user who collected the data. Any restriction there?
>
> 5. **Terms to follow.** If the above is acceptable, what **attribution** would you like (I plan to
>    credit "prices from the OSRS Wiki real-time API, partnered with Jagex" prominently), and are
>    there any **retention** limits I should honour (my current design keeps a rolling local window
>    of roughly 90 days per installation, downsampled as it ages) or **redistribution** limits?
>
> 6. **Data vs prose.** For my own clarity: is the real-time price/volume **data** treated the same
>    as wiki prose/media under CC BY-NC-SA, or is the API data treated separately? Your Licensing
>    page covers wiki text and media but doesn't mention the prices API, so I'm unsure which terms
>    govern the data itself — hence the direct question in point 2.
>
> 7. **A written answer.** If possible, I'd appreciate your guidance in writing (an email or a
>    Discord message I can keep), so I can retain it as a record of what you've permitted.
>
> If it's easier to confirm the **live-display** side first — how I may read and show the data in a
> paid app (points 1 and 2) and the attribution you'd like me to carry (point 5) — and come back to
> the **local-storage** side (points 3 and 4, and any retention/redistribution limits) separately,
> that's completely fine. I can begin the display side while the storage questions are still being
> considered.
>
> I'm happy to follow whatever guidelines you set, add attribution wherever you'd like, and keep my
> request volume modest (a few whole-list requests per interval; at most one `/1h` request per hour
> for the local history). Thank you for providing the API and for any guidance.
>
> Best regards,
> The GearScape project — `github.com/urgehn/gearscape`
> *Reply to: [FILL IN: the email address or Discord handle you want replies sent to]*

---

## Notes for the owner

- **Nothing is sent.** This is a draft for you to review, edit, and send yourself (or approve my
  sending once you've given a real reply contact).
- The enquiry maps 1:1 to the points you asked for: existing API usage; live display in a
  commercial premium feature; local storage of historical observations; derived analytics/charts/
  signals; retention/attribution/redistribution; plus the data-vs-prose licence question.
- **It does not assume CC BY-NC-SA governs the price data.** Point 2 asks Weird Gloop to identify
  which terms actually govern the numeric API data and whether their answer covers the paid tier
  specifically; point 7 asks for the reply in writing so it can be kept as compliance evidence.
  These were added after ChatGPT's independent review (`6501643966`).
- **Links verified live (2026-12-25):** `github.com/urgehn/gearscape` is a public repository, and
  `urge.gumroad.com/l/gearscape` is a live public product page (title "GearScape", active checkout).
  Both identifiers in the message are correct.
- **The one thing still needed from you — a reply contact.** The message's last line is a placeholder:
  `Reply to: [FILL IN]`. Supply the email address or Discord handle you want Weird Gloop's answer sent
  to. Recommendation: a dedicated project address you control (e.g. a GearScape project inbox) rather
  than a personal one; if you send via the OSRS Wiki API Discord `#api-discussion`, your Discord
  handle is the reply contact and no email is needed.
- **Display-first framing (C1 vs C2 scope):** the **C1 / Phase-1 bundle** is points 1 and 2 (live
  read usage + commercial display in a paid app) **plus the display-relevant attribution** from point
  5 — a positive answer there, together with the attribution already offered in the message, is what
  clears Phase 1. **C2 (Phase 3)** is point 3, point 4, and the storage/retention/redistribution parts
  of point 5. The closing invites answering the display side first so Phase 1 isn't delayed by the
  storage questions. (Refined after the second verification pass: C1 is scoped to include live-read
  use and attribution, not point 2 alone.)
- Until this is answered, the design keeps the historical recorder **inactive**, and — per your
  instruction — the proposal does **not** claim Phase 1 is free of additional licensing exposure,
  because commercial display is one of the open questions above.
- If Weird Gloop prefers a formal written permission (their Terms of Use mention "prior consent"
  for automated use), this enquiry doubles as that request.

---

## Discord-ready version for `#api-discussion` — two messages

**Channel (verified 2026-12-25):** the official prices-API doc asks real-time-pipeline users to post
in **#api-discussion** on the RuneScape Wiki Discord (invite `https://discord.gg/runescapewiki`; react
to the message in **#welcome** to reveal the channel). **Not sent** — the owner posts these under the
GearScape project identity. Each message is kept under Discord's 2,000-character limit; both request a
written answer that can be retained as compliance evidence.

**Message 1 — C1 (live/commercial display + attribution):**

> Hi — I maintain **GearScape**, an Old School RuneScape desktop helper (github.com/urgehn/gearscape,
> sold via urge.gumroad.com/l/gearscape). It has a paid premium tier. We already use your real-time GE
> prices API v2 with a descriptive User-Agent to show live prices, and I want to stay a good API
> citizen as I extend that. I'm adding a premium market-analysis feature and want to confirm the
> commercial-display side before I build:
>
> 1) **Existing/live use:** we read `/latest` and `/mapping` today; the new feature would also read
> `/5m` and `/1h` (and `/timeseries` on-demand for a single inspected item). Is that level of use fine
> with a descriptive User-Agent?
>
> 2) **Commercial display:** the feature sits in a PAID tier. Is displaying your live GE price/volume
> data in a commercial app within the intended use? I don't want to assume which licence applies, so
> I'll ask directly — which terms/licence do you consider to govern the numeric price/volume **data**
> from the API, and does that cover a paid tier specifically (not just free/community use)? Your
> Licensing page covers wiki text/media but doesn't mention the prices API, so I'm unsure which terms
> apply to the data itself.
>
> 3) **Attribution:** I plan to credit "prices from the OSRS Wiki real-time API, partnered with Jagex"
> prominently — is that the wording/placement you'd like?
>
> If it's easier to confirm this display side first, I can begin that part while the separate
> local-storage questions (in a follow-up) are still being considered. Could I get your answer in
> writing (here or by email) so I can keep it as a compliance record? Thanks!

**Message 2 — C2 follow-up (local storage, analytics, retention, redistribution):**

> Follow-up on the storage side (GearScape, github.com/urgehn/gearscape) — separate from the live
> display above. I'd like each user's own installation to keep a local history and want to check
> that's acceptable for a commercial app:
>
> 4) **Local storage:** store hourly snapshots of GE price/volume data **locally on the user's own
> device** — a curated set of liquid items, no central server, no redistribution to anyone. Is storing
> historical observations locally permitted?
>
> 5) **Derived analytics:** on that local data I'd compute derived things — margins after GE tax,
> volume/liquidity reads, momentum, price-recovery/trend signals, per-item charts — shown only to the
> user who collected the data. Any restriction there?
>
> 6) **Retention & redistribution:** my design keeps a rolling local window of ~90 days per
> installation, downsampled as it ages. Are there retention limits I should honour, or redistribution
> limits? (I don't redistribute the data.)
>
> I'll follow whatever guidelines you set and keep volume modest — a few whole-list requests per
> interval, at most one `/1h` request per hour for the local history. As with the first message, a
> written answer I can retain as a compliance record would be much appreciated. Thanks again!
