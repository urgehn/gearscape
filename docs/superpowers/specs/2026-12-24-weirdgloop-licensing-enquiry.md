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
>    use of the API — i.e., does the CC BY-NC-SA NonCommercial term, or any other term, bear on
>    showing the data in a paid app?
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
>    there any **retention** limits (how long local history may be kept) or **redistribution**
>    limits I should honour?
>
> 6. **Data vs prose.** Finally, for my own clarity: is the real-time price/volume **data** treated
>    the same as wiki prose/media under CC BY-NC-SA, or is the API data treated separately? Your
>    Licensing page covers wiki text and media but doesn't mention the prices API, so I'm unsure
>    which terms govern the data itself.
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
- Until this is answered, the design keeps the historical recorder **inactive**, and — per your
  instruction — the proposal does **not** claim Phase 1 is free of additional licensing exposure,
  because commercial display is one of the open questions above.
- If Weird Gloop prefers a formal written permission (their Terms of Use mention "prior consent"
  for automated use), this enquiry doubles as that request.
