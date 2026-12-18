# UrsaDeFi Real-Time Bitcoin Sentiment Index — White Paper

A four-pillar, real-money and live-intent sentiment index for Bitcoin running live at https://www.ursadefi.com/btc-sentiment. Structurally sharper inputs than Alternative.me's Crypto Fear & Greed Index; predictive value not yet proven.

**White paper. Revision 4. December 18, 2026.**
**Author:** VERT

## Key takeaways

- **Structurally sharper inputs, not yet proven predictive.** The UrsaDeFi composite replaces backward-looking price math (50% of Alternative.me) and a paused survey (15%) with live, mostly real-money signals and forward-looking search/social intent. Predictive superiority can only be judged after 30–90+ days of logged history.
- **Four fixed-weight pillars, decomposed in public.** Weights are fixed at Social & search intent (`30%`: X buy/sell posts + 7d self-normalised Google Trends), US spot ETF flows (`25%`), derivatives positioning (`25%`), and prediction-market touch odds from Polymarket's international markets (`20%`), each published with raw inputs, timestamps, and freshness status at [www.ursadefi.com/btc-sentiment](https://www.ursadefi.com/btc-sentiment).
- **Live rev4 production reading (Dec 18, 2026, 12:08 PM CT): `28.3` vs Alternative.me `10`.** With Coinbase BTC-USD at `$45,701.74` (Binance BTC/USDT `$45,749.29`), ETF outflows pulled the ETF pillar down to `9.8` (`-$1,112.2M` 5d flow), derivatives stood at `24.2`, Google Trends 7d surge fallback scored `36.9` (`buy bitcoin -23% vs 7d` vs `sell bitcoin -16% vs 7d`), and neutral-corrected Polymarket scored `43.6`. Historical Day-1 `rev3` prototype (`2026-12-17`) read `36.0` vs Alternative.me `8`.
- **Kalshi is a read-only CFTC cross-check (`0%` weight).** A visual downside-odds chart compares Kalshi (`KXBTCMINY-27JAN01-40000.00`, mid `32.5%`) against Polymarket's matching "dip to $40,000 in December?" contract (mid `29.8%`, divergence `+2.7 pp`, `aligned`), alongside a `±5.0 pp` divergence meter and tick history, never scored into Pillar 4 or the composite.
- **No silent re-weighting and no premature labels.** Composite reads `unavailable` if fewer than 3 pillars are live, `degraded` if 3 are live, omits Fear/Greed word labels until 30+ days of composite history are logged, and discloses single-feed fallback explicitly whenever X counts or Google Trends is offline.

## About this paper

This research note documents the live `rev4` production methodology, live December 18, 2026 reading, and red-team audit trail of the **UrsaDeFi Real-Time Bitcoin Sentiment Index** — an experimental Bitcoin Fear & Greed indicator live at [www.ursadefi.com/btc-sentiment](https://www.ursadefi.com/btc-sentiment), with methodology published at [www.ursadefi.com/whitepaper/btc-sentiment-index](https://www.ursadefi.com/whitepaper/btc-sentiment-index). All figures are verified directly against live exchange, Federal Reserve, Farside, Polymarket, Kalshi, Alternative.me, and Google Trends (SerpApi) feeds.

This is an assessment of indicator construction, not a forecast and not financial advice. The weights (`30/25/25/20`) and scaling constants are judgment calls awaiting live 30-day and 90-day public grading.

## Contents

[TOC]

## 1. Plain-Language Glossary

Exhibit 1: Core terms used across the index methodology and live dashboard
| Term | Plain-language meaning |
| --- | --- |
| Fear & Greed Index (Crypto) | A 0–100 score published by Alternative.me that tries to summarise whether the Bitcoin market is fearful (low) or greedy (high). Used here only as a reference line. |
| Alternative.me | The third-party website that publishes the Crypto Fear & Greed Index. Its method is proprietary; it is a non-primary reference source, not an exchange or government feed. |
| UrsaDeFi index / composite | The 0–100 score described in this paper: a weighted average of four pillars (weights 30% / 25% / 25% / 20%). 0 = most fearful, 100 = most greedy. |
| Pillar | One of the four scored inputs: Social & search intent (X posts + Google Trends), US spot ETF flows, derivatives positioning, and prediction-market odds from Polymarket's international markets. |
| Farside ETF flows | Daily net money flowing into or out of the US spot Bitcoin ETFs, as compiled by Farside Investors (`farside.co.uk/btc/`) from the ETF issuers' own published data. Farside is an aggregator, so it is a non-primary source. |
| Spot ETF | An exchange-traded fund that holds actual Bitcoin. Net inflows mean buyers are adding exposure through regulated funds; net outflows mean the reverse. |
| Perpetual funding rate | A periodic payment between traders holding perpetual futures (futures with no expiry). When positive, longs pay shorts, a sign of bullish leverage demand; when negative, shorts pay longs. |
| Perpetual futures (perp) | A futures contract with no expiry date whose price is kept near spot by the funding payments. |
| Futures basis | How much more (or less) a dated futures contract costs than the spot price, converted to a yearly percentage: `(future / index - 1) * 365 / days_to_expiry`. |
| Constant-90-day basis | A basis measured at a fixed 90-day maturity by interpolating between the two futures expiries that bracket 90 days, so the reading does not jump when one contract rolls. |
| SOFR | Secured Overnight Financing Rate: the New York Fed's main US-dollar overnight interest rate (`4.17%` live on 2026-12-18). Used as the neutral futures basis. |
| Polymarket's international markets | The crypto-settled prediction markets run by Polymarket (separate from CFTC-designated QCX LLC d/b/a Polymarket US, designated 2025-07-09 under CFTC filing 49571). |
| Polymarket log-symmetric touch odds | The probability that Bitcoin touches `S * e^+k` vs `S * e^-k` before month end (with `k in {0.10, 0.20}`). |
| Driftless neutral | The up-vs-down touch share expected if Bitcoin has zero drift: `100 / (1 + e^k)`, which equals `47.50` at `k=0.10` and `45.02` at `k=0.20` (average `46.26`). |
| Neutral correction | Shifting raw touch share so zero-drift reads 50: `score = clamp(100 * share - 100 * neutral + 50, 0, 100)`. |
| Kalshi | A CFTC-designated US prediction-market exchange (KalshiEX LLC, CFTC press release 8302-20). Shown strictly as a read-only `0%`-weight cross-check chart. |
| Divergence (pp) | Gap between Kalshi and Polymarket downside probabilities in percentage points: `round((kalshi_mid - pm_mid) * 100, 1)`. Up to `±5.0 pp` is labelled aligned; above `±5.0 pp` is divergent. |
| BRTI proxy | CF Benchmarks Bitcoin Real-Time Index settles Kalshi contracts and has no free public API, so Coinbase `BTC-USD` is fetched back-to-back and displayed alongside the cross-check chart. |
| Rolling 24h window | Count of X posts over the trailing 24 completed UTC hours, avoiding midnight UTC resets. |
| Google Trends 7d surge | Comparing a keyword group's trailing 24h search interest against its own prior 6-day hourly baseline in two independent requests (`bull` vs `bear`), removing structural baseline volume skew (`"buy bitcoin"` vs `"sell bitcoin"`). |
| Z-score & tanh scaling | `z = (F5 - mean_60d) / stdev_60d`, mapped smoothly into `0–100` via `50 + 50 * tanh(x / s)`. |
| Stale / dropped | `Stale` = older than freshness limit; `dropped` = missing or below sample floor. Both are displayed visibly. |
Source: UrsaDeFi Sentiment Index specification `rev4` (2026-12-18).

## 2. Executive Summary and Honest Thesis

> **Takeaway.** The UrsaDeFi index is structurally sharper than Alternative.me's Crypto Fear & Greed Index: it replaces lagging price-derived inputs with live, mostly real-money signals and decomposes every input publicly at https://www.ursadefi.com/btc-sentiment. **It is not yet proven to predict better.** Live tracking began on December 17–18, 2026; predictive superiority can only be judged after 30–90+ days of logged history are graded in public.

In `rev4`, all four pillars are live in production on [www.ursadefi.com/btc-sentiment](https://www.ursadefi.com/btc-sentiment). Pillar 1 combines X buy/sell keyword counts (`x-posts-v2`, dropping noisy `@grok` queries) with a self-normalised 7-day Google Trends surge score (`gtrends-v2`) and discloses single-feed fallback cleanly whenever only one sub-feed is active. Pillar 4 uses Polymarket's international monthly touch ladder only, with driftless neutral correction and live Binance `BTC/USDT` anchoring. Kalshi serves solely as a visual read-only CFTC cross-check chart at `0%` weight. At `12:08 PM CT` on December 18, 2026, the live `rev4` composite reads **`28.3`** against Alternative.me's **`10`**.

### 2.1 What Alternative.me's index is built from

Exhibit 2: Alternative.me Crypto Fear & Greed Index component weights
| Input | Weight | Nature |
| --- | ---: | --- |
| Volatility (vs 30/90-day averages) | 25% | Backward-looking price math |
| Market momentum / volume (vs 30/90-day averages) | 25% | Backward-looking price and volume math |
| Social media | 15% | Sentiment |
| Surveys | 15% | Currently paused, per Alternative.me |
| Bitcoin dominance | 10% | Market-structure proxy |
| Google Trends | 10% | Search interest |
Source: Alternative.me methodology page (`alternative.me/crypto/fear-and-greed-index`, verified 2026-12-17).

Half of Alternative.me's published index is backward-looking volatility and momentum, and 15% is a paused survey. That explains why it stayed pinned between `5` and `10` through mid-December 2026: it largely reports selloffs that already happened.

### 2.2 What the UrsaDeFi index does differently

- **Real money, not just price history.** ETF flows (institutional fund flows), perpetual funding and constant-90-day futures basis vs. SOFR (leveraged traders' positioning), and prediction-market odds (Polymarket's international markets) reflect forward-looking positioning.
- **Live & bias-corrected intent.** Pillar 1 tracks public X buy vs. sell post counts over a rolling 24h UTC window (`x-posts-v2`) blended 50/50 with self-normalised 7-day Google Trends search surges (`gtrends-v2`, separating bull vs. bear terms so high baseline `"buy bitcoin"` volume does not distort the signal).
- **Transparent decomposition.** Every pillar publishes raw inputs, sub-scores, timestamp, and freshness status so readers can see *who* is fearful or greedy instead of staring at a single opaque score.
- **Visual CFTC cross-check.** A Kalshi CFTC-regulated downside contract is charted side by side against the matching Polymarket international downside contract (with bid–ask spreads, a `±5.0 pp` divergence meter, and tick history) at `0%` weight.
- **Real-time running trend.** Scored server-side in UTC on Supabase (`0014_btc_sentiment.sql`) and displayed in US Central Time (`CT`) so the public track record builds openly.

### 2.3 What is not claimed

- No claim that the index leads price turns better than Alternative.me; that requires 30–90+ days of logged data across real market turns.
- Weights (`30/25/25/20`) and scaling constants are judgment calls, not backtested or calibrated.
- Scores are not comparable one-for-one with Alternative.me: `28.3` (`rev4`) and `10` sit on separate, uncalibrated scales.
- No Fear/Greed word labels are shown until 30+ days of history are logged and cut-offs are calibrated from the empirical distribution.
- No claim that Kalshi's traders are an independent pool from Polymarket's; trader overlap between venues is unconfirmed.

**Confidence.** Structural advantage: about 75% (design reasoning, not a measured result). Predictive advantage: not assessable yet.

### 2.4 Audit and production changelog (rev1 to rev4)

Exhibit 3: Audit progression from rev1 prototype to rev4 live production
| Revision | What changed | Outcome and verification |
| --- | --- | --- |
| rev1 (Dec 17, 2:01 PM CT) | Initial 4-pillar prototype; Pillar 4 Polymarket scored without neutral correction (`43.1`). Composite `35.6`. | SuperGrok review: NOT CLEAR due to partial-day X window, strike anchor, silent re-weighting, and freshness gaps (`M1–M9`, `S1–S8`). |
| rev2 (Dec 17, 2:39 PM CT) | Tested 60/40 blend of Polymarket (`42.5`) + Kalshi race contract `KXBTC40VS50` (`43.1`). Composite `35.3`. | SuperGrok review: NOT CLEAR; Kalshi blend rejected due to thin asks (`~$620` vs `$61k–$128k` on Polymarket), quote twitchiness, rollover churn, and fallback cliff (`K1–K5`). |
| rev3 (Dec 17, 2:58 PM CT) | Reverted Pillar 4 to Polymarket international touch ladder only (`20%`) with driftless neutral correction and Binance anchor (`46.4`); Kalshi demoted to `0%` read-only check. Prototype composite `36.0`. | Applied `M1–M9`, `S1–S8`, `K1`, and `K5` in code spec and Supabase schema `0014_btc_sentiment.sql` prior to live launch. |
| rev4 (Dec 18, 12:08 PM CT) | Deployed live to [www.ursadefi.com/btc-sentiment](https://www.ursadefi.com/btc-sentiment): fixed live Gamma filtering (excluding annual `"hit in 2026?"`, adding `pt` half-strikes `47pt5k`/`42pt5k` and month-slug fetches), added authenticated Farside ingest (`403` resilient), built visual Kalshi vs. Polymarket cross-check chart, removed `@grok` from Pillar 1 (`x-posts-v2`), and added 7d self-normalised Google Trends (`gtrends-v2`) fixing raw `"buy bitcoin"` bias (`98.1` → `36.9`). | **Verified live (`4/4` pillars):** Composite **`28.3`** vs. Alternative.me **`10`** (`2026-12-18 12:08 PM CT`), `0` runtime errors. |
Source: SuperGrok `REVIEW.md` / `REVIEW_REV2.md` (2026-12-17) and live `ursadefi.com` deployment logs (2026-12-18).

## 3. Review Status and Fix Checklist

Exhibit 4: Must-fix and Should-fix audit checklist mapping in rev4
| Item | Requirement | Live status in rev4 |
| --- | --- | --- |
| M1 | Rolling 24h X window; drop X sub-feed if `< 200` posts | Implemented in `scoreXIntent` (`scoring.ts`) |
| M2 | Server-side X & Trends ingestion with bounded API budgets | `/api/cron/btc-sentiment-x`, `/api/cron/btc-sentiment-trends`, `/api/ingest/btc-sentiment-x`, `/api/ingest/btc-sentiment-trends` |
| M3 | Polymarket matched by slug/ID/threshold, spread `<= 30%`, deduped, annual events excluded | Implemented & tested (`normalizePolymarketLadder`, `selectPolymarketEvent`) |
| M4 | Monthly rollover by UTC `endDate`, switch within `72h` when next month brackets both `k` | Implemented & tested in `scoring.ts` |
| M5 | Driftless neutral correction; strikes anchored to Binance `BTC/USDT` | Active in production (`43.6` live at Dec 18, 12:08 PM CT) |
| M6 | No silent re-weighting; `3` live = `degraded`; `< 3` live = `unavailable`; single-feed Pillar 1 fallback disclosed explicitly | Active in `computeComposite` & `combineSocialIntentPillar` |
| M7 | Per-pillar freshness limits and visible `stale`/`dropped` badges | Limits: X `2h`, Trends `12h`, Deriv/PM/Kalshi `30m`, ETF `1` US business day |
| M8 | UTC storage for all history; US Central Time (`CT`) display formatting | `btc_sentiment_ticks` stored in UTC; UI formatted in `America/Chicago` |
| M9 | Experimental / Not financial advice / Not calibrated disclosures | Page header, footer disclaimer, and §8 |
| S1 | 7-day settled multi-venue funding | Live across OKX, Deribit, and Kraken Futures (`scoring.ts` / `fetchers.ts`) |
| S2 | Constant-90-day interpolated futures basis minus NY Fed SOFR | Live (`2.24%` basis vs. `4.17%` live SOFR on Dec 18) |
| S3 | ETF 60d z-score scaling (provisional fallback `< 60d`), dash rows excluded, `non-primary` badge | Active (`10/60d` provisional scale + Cloudflare `403` ingest fallback) |
| S4 | Cleaned X queries (`x-posts-v2`, `@grok` & noisy terms removed) + 7d normalised Google Trends (`gtrends-v2`) | `src/lib/sentiment/x-queries.v1.ts` |
| S5 | Chart: BTC axis from `$0` (or `% chg`), Alternative.me reference line, `0–100` sentiment axis, gap breaks | Live at [www.ursadefi.com/btc-sentiment](https://www.ursadefi.com/btc-sentiment) |
| S6 | No Fear/Greed word labels before `30+` logged days | Enforced in `SentimentDashboard.tsx` |
| S7 | Hourly UTC dedupe on `7d`/`30d`/`all` chart endpoints | Implemented in `downsampleTicks` (`scoring.ts`) |
| S8 | Show X sample count `N` / `±95%` band and Google Trends sub-scores & 7d deltas | Displayed on Pillar 1 card (`SentimentDashboard.tsx`) |
| K1 | Neutral-corrected Polymarket fixtures & SQL seed | `0014_btc_sentiment.sql` & Vitest (`btc-sentiment.test.ts`) |
| K5 | Coinbase `BTC-USD` as BRTI proxy fetched back-to-back; Kalshi rendered as visual `0%` cross-check | Active (`KalshiCrossCheckChart`, `+2.7 pp` aligned) |
Source: UrsaDeFi `rev4` production audit (2026-12-18).

## 4. Live Production Snapshot, rev4 (2026-12-18, 12:08 PM CT)

At **12:08 PM CT (`18:08:50 UTC`) on December 18, 2026**, Coinbase `BTC-USD` stood at **`$45,701.74`**, Binance `BTC/USDT` stood at **`$45,749.29`**, and Alternative.me's Crypto Fear & Greed Index read **`10`** ("Extreme Fear", separate uncalibrated scale).

Exhibit 5: Live rev4 pillar breakdown vs Alternative.me reference (2026-12-18, 12:08 PM CT)
```chart
{
  "type": "bar",
  "x": ["Social & Trends (30%)", "ETF flows (25%)", "Derivatives (25%)", "Polymarket (20%)", "Live rev4 Composite"],
  "series": [
    { "name": "Live rev4 Score (0-100)", "values": [36.9, 9.8, 24.2, 43.6, 28.3] }
  ],
  "yMin": 0,
  "yMax": 100,
  "refLines": [
    { "value": 10, "label": "Alternative.me F&G = 10 (ref)" },
    { "value": 50, "label": "Midpoint (50)" }
  ]
}
```
Source: Live production tick `2026-12-18T18:00:00Z` on `www.ursadefi.com/btc-sentiment`. Note: Alternative.me = 10 sits on a separate, uncalibrated scale and is plotted as a reference line only.

Exhibit 6: Detailed rev4 live pillar inputs and scoring table (2026-12-18, 12:08 PM CT)
| Pillar (weight) | Score | Raw input at live tick | Source |
| --- | ---: | --- | --- |
| Social & search intent (`30%`) | 36.9 | Google Trends 7d surge fallback (`gtrends-v2`, `23` recent hourly points): bull ratio `0.77x` (`buy bitcoin -23%`, `bitcoin bull -1%` vs. 7d) vs. bear ratio `0.88x` (`sell bitcoin -16%`, `bitcoin crash -3%` vs. 7d) -> `36.91`. X posts sub-feed visibly marked `dropped` pending `X_BEARER_TOKEN`. | Google Trends via SerpApi (push & X API v2 ready) |
| US spot ETF flows (`25%`) | 9.8 | 5-day completed net flow `-$1,112.2M` (`12-11` `-197.2`, `12-14` `-293.2`, `12-15` `-250.8`, `12-16` `-281.6`, `12-17` `-89.4`), provisional `10/60d` scale: `50 + 50 * tanh(-1112.2 / 1000) = 9.76` | Farside Investors (`non-primary`, ingested cache) |
| Derivatives (`25%`) | 24.2 | 7d settled funding `7.9` (`-12.27%/yr` excess over `10.95%/yr` baseline across OKX & Deribit); constant-90d basis `40.5` (`2.24%` vs. live NY Fed SOFR `4.17%`) | OKX, Deribit, NY Fed SOFR |
| Polymarket intl (`20%`) | 43.6 | Log-symmetric December touch ladder (`S = $45,749.29` Binance, `$1,536,213` liquidity): `k=0.10` score `47.97` (`share 45.48` vs `47.50`), `k=0.20` score `39.30` (`share 34.32` vs `45.02`) | Polymarket Gamma API; Binance |
| Live composite (`rev4`) | 28.3 | `(36.91*30 + 9.7581*25 + 24.2*25 + 43.6*20) / 100 = 28.28` | `/api/btc-sentiment` (`2026-12-18T18:00:00Z`) |
Source: Live `/api/btc-sentiment` payload on `www.ursadefi.com` (2026-12-18, 12:08 PM CT).

### 4.1 Read-only CFTC cross-check (0% weight)

Exhibit 7: Live Kalshi vs Polymarket international downside check (2026-12-18, 12:08 PM CT)
| Item | Live value at 12:08 PM CT |
| --- | --- |
| Kalshi `KXBTCMINY-27JAN01-40000.00` ("Below $40,000.00") | Bid `$0.32` / Ask `$0.33` -> mid `0.325` (`32.5%`). Open interest `574,919` contracts (`open_interest_fp`). Ends `2027-01-01 05:00 UTC`. |
| Polymarket international ("Will Bitcoin dip to $40,000 in December?") | Bid `$0.293` / Ask `$0.304` -> mid `0.2985` (`29.8%` / `29.9%`). Ends `2027-01-01 05:00 UTC`. |
| Divergence & badge status | `round((0.325 - 0.2985) * 100, 1) = +2.7 pp` -> **`aligned`** (`abs(divergence) <= 5.0 pp`). |
| Coinbase `BTC-USD` (BRTI proxy) | `$45,701.74` (`-12.5%` from spot to `$40k` strike; Kalshi, Coinbase, and Polymarket fetched back-to-back within `~1s`). |
Source: Kalshi public API v2, Polymarket Gamma API, Coinbase Exchange `BTC-USD` (2026-12-18, 12:08 PM CT).

### 4.2 The insight: institutional outflows & depressed funding vs. steadier prediction markets

US spot ETF flows (`9.8`, after five consecutive outflow days totaling `-$1,112.2M`) and negative perpetual funding (`-12.27%/yr`, dragging Derivatives to `24.2`) remain clearly bearish. Google search intent (`36.9`, capturing a sharper `-23%` drop in bull searches at ratio `0.77x` vs. a shallower `-12%` dip across bear searches at ratio `0.88x`) confirms cautious retail appetite once structural volume asymmetry is stripped out, while Polymarket's December touch odds (`43.6`) sit closer to neutral. Together they place the live composite at **`28.3`**.

### 4.3 Logged trajectory: prototype rev3 to live rev4

Exhibit 8: Initial logged composite ticks vs Alternative.me reference (Dec 17 – Dec 18, 2026)
```chart
{
  "type": "line",
  "x": ["12/17 2:45 PM CT (rev3)", "12/18 10:45 AM CT (degraded)", "12/18 12:00 PM CT (rev4)"],
  "series": [
    { "name": "UrsaDeFi Composite", "values": [35.98, 25.01, 28.28] },
    { "name": "Alternative.me F&G (ref)", "values": [8, 10, 10] }
  ],
  "yMin": 0,
  "yMax": 100,
  "refLines": [
    { "value": 50, "label": "Midpoint (50)" }
  ]
}
```
Source: `public.btc_sentiment_ticks` on `www.ursadefi.com/btc-sentiment` (12/17 seed baseline `36.0`, 12/18 degraded `3/4` run `25.0`, 12/18 live `4/4` `rev4` run `28.3`).

## 5. Four-Pillar Quantitative Methodology (Production Spec, rev4)

All pillars emit a uniform JSON contract `{ score | null, status, source_url, source_time_utc, fetched_utc, n_or_liquidity, note }`. All database timestamps are stored in UTC and formatted in US Central Time (`CT`) on the site.

```text
Composite = (30 * SocialSearch + 25 * ETF + 25 * Derivatives + 20 * Polymarket) / 100
Shown only when >= 3 pillars are live (stale != live).
Exactly 3 live -> composite_status = 'degraded' with explicit weights_used & dropped_reasons.
Fewer than 3 live -> composite_status = 'unavailable', composite = null.
Kalshi cross-check weight = 0% (visual chart only, never scored).
```

### 5.1 Pillar 1 — Social & search intent (X posts + Google Trends), 30%

```text
X_posts = 100 * G / (G + F)                      [trailing 24 completed UTC hours, N >= 200, <= 2h fresh]
ratio_s = (mean_24h(s) + 1) / (mean_prior_6d(s) + 1)   [bull & bear queries pulled separately on "now 7-d"]
GTrends = 50 + 50 * tanh(ln(ratio_bull / ratio_bear) / 0.5)   [self-normalised surge, <= 12h fresh]
Pillar 1 = (X_posts + GTrends) / 2               [50/50 when both live; explicit single-feed fallback if one offline]
```

Pillar 1 drops the prototype `@grok` query subset (`x-posts-v2`, 2 X queries per run covering `greed_core` and `fear_core`, `~48` calls/day hourly or `~24` calls/day at 2h intervals) and blends X intent 50/50 with self-normalised 7-day Google Trends search surges (`gtrends-v2`: bullish `"buy bitcoin", "bitcoin bull"` and bearish `"sell bitcoin", "bitcoin crash"` pulled in two separate `now 7-d` comparative series every `8h` via SerpApi or `/api/ingest/btc-sentiment-trends`, so baseline volume asymmetry between `"buy bitcoin"` and `"sell bitcoin"` cancels out completely). Noisy prototype terms (`"how to buy"`, `"btc 100k"`, `"btc 80k"`, `"bitcoin 100k"`) remain excluded. When only one sub-feed is live, Pillar 1 scores from the live half and labels the offline sub-feed explicitly on the dashboard and in tick metadata.

### 5.2 Pillar 2 — US spot ETF flows, 25%

```text
F5 = sum of last 5 completed US spot ETF daily totals (USD M)
With >= 60 daily rows: z = (F5 - mean_60d(F5)) / stdev_60d(F5); ETF = 50 + 50 * tanh(z / 1.5)
With < 60 rows: provisional scale ETF = 50 + 50 * tanh(F5 / 1000)
```

Incomplete rows containing dash cells are excluded (`S3`). Data older than 1 completed US trading day is marked `stale`; if Farside blocks automated HTTP fetches (Cloudflare `403`), completed rows cached in `btc_sentiment_daily` remain active and operators can push newly completed rows via the authenticated `/api/ingest/btc-sentiment-etf` route.

### 5.3 Pillar 3 — Derivatives positioning, 25%

```text
Funding_7d = mean across settled venues of [mean_7d(rate * (365 * 24h / interval) * 100) - 10.95%/yr]
Funding score = 50 + 50 * tanh(Funding_7d / 10)
Basis_90d = linear interpolation of annualised Deribit futures basis at constant 90d maturity
Basis score = 50 + 50 * tanh((Basis_90d - SOFR_pct) / 10)
Derivatives = (Funding score + Basis score) / 2
```

Notice `0.01%` per 8h equals `10.95%/yr` (`0.0001 * 3 * 365 * 100`), subtracted in annualized percentage points. Constant-90d interpolation excludes expiries under 20 days when valid bracketing contracts exist. Derivatives readings older than 30 minutes are marked `stale`.

### 5.4 Pillar 4 — Prediction markets: Polymarket international touch ladder, 20%

```text
For k in {0.10, 0.20}:
  Pu(k) = P(BTC touches S * e^+k by month end)    [S = Binance BTC/USDT]
  Pd(k) = P(BTC touches S * e^-k by month end)
  share(k) = Pu / (Pu + Pd)
  neutral(k) = 1 / (1 + e^k)                     [0.4750 at k=0.10; 0.4502 at k=0.20]
  score(k) = clamp(100 * share(k) - 100 * neutral(k) + 50, 0, 100)
Pillar 4 = (score(0.10) + score(0.20)) / 2
```

Markets are matched via `conditionId`, `slug` strike/direction parsing (`reach`/`above` vs `dip`/`below`, including `pt`-encoded half strikes such as `47pt5k` and `42pt5k`), and explicit exclusion of full-year events (`"hit in 2026"`). Only open, `acceptingOrders` contracts with both bid and ask and relative spread `<= 30%` qualify; duplicates keep the tightest spread then highest liquidity. Within 72h of monthly `endDate` (UTC), the selector rolls to next month's event if both `±20%` targets are bracketed; otherwise it drops visibly.

#### 5.4.1 Kalshi read-only CFTC-regulated cross-check chart (0% weight)

```text
kalshi_mid    = (yes_bid_dollars + yes_ask_dollars) / 2
pm_mid        = (bestBid + bestAsk) / 2
divergence_pp = round((kalshi_mid - pm_mid) * 100, 1)
xcheck_status = unavailable  if either quote missing, stale > 30m, spread > $0.05, or open_interest_fp <= 0
              = aligned      if |divergence_pp| <= 5.0
              = divergent    if |divergence_pp| > 5.0
```

Primary contract is Kalshi `KXBTCMINY-27JAN01-40000.00` ("Below $40,000.00") vs Polymarket international `"Will Bitcoin dip to $40,000 in December?"`, with Coinbase `BTC-USD` fetched back-to-back as the BRTI proxy. When inactive, dynamic fallback picks the nearest active downside strike below spot from `KXBTCMINMON` or `KXBTCMINY` (using live `open_interest_fp > 0`, `close_time`, and numeric `yes_bid_dollars` / `yes_ask_dollars`), never falling back to race contracts (`KXBTC*VS*`). The dashboard renders venue midpoints and bid–ask spreads on a zero-baseline bar chart, a `±5.0 pp` divergence meter, and an over-time tick chart.

### 5.5 Composite safeguards and sources

Exhibit 9: Authoritative data sources and classification
| Data | Source | Type |
| --- | --- | --- |
| BTC price (display & BRTI proxy) | Coinbase Exchange `BTC-USD` | Exchange (USD price standard) |
| BTC price (Polymarket strikes) | Binance `BTC/USDT` via `data-api.binance.vision` | Exchange (resolution venue) |
| ETF flows | Farside Investors (`farside.co.uk/btc/`) | Non-primary aggregator |
| Funding & dated futures | OKX, Deribit, Kraken Futures | Derivatives exchanges |
| Risk-free carry benchmark (SOFR) | Federal Reserve Bank of New York | Primary, official |
| Prediction odds (scored `20%`) | Polymarket Gamma API (international markets) | Prediction venue (crypto-settled) |
| Prediction odds (`0%` cross-check) | Kalshi public API v2 (`api.elections.kalshi.com`) | CFTC-designated US exchange |
| X intent (`15%` sub-feed) | X API v2 recent counts (`btc_sentiment_x_hourly`) | Social platform |
| Google search intent (`15%` sub-feed) | Google Trends (`now 7-d` self-normalised via SerpApi / push) | Search interest |
| Reference benchmark | Alternative.me Fear & Greed API | Non-primary, proprietary |
Source: UrsaDeFi `rev4` live specification (2026-12-18).

## 6. Real-Time Architecture on ursadefi.com

The live indicator runs at [www.ursadefi.com/btc-sentiment](https://www.ursadefi.com/btc-sentiment) (methodology at [www.ursadefi.com/whitepaper/btc-sentiment-index](https://www.ursadefi.com/whitepaper/btc-sentiment-index)) on Next.js 16 and Supabase (`0014_btc_sentiment.sql`):

1. **Scheduled & cached computation, never per page view.** Core scoring executes server-side via `/api/cron/btc-sentiment` (Vercel daily schedule plus optional 15-minute `pg_cron` snippet `supabase/snippets/btc_sentiment_pg_cron.sql`), writing idempotent 15-minute UTC rows into `btc_sentiment_ticks`. Inside that cycle, SerpApi Google Trends refreshes are automatically throttled to `8h` (`~180` calls/month) and cached in Supabase so page loads never call third-party APIs.
2. **Cached public read endpoint.** `GET /api/btc-sentiment` queries Supabase only (`s-maxage=60, stale-while-revalidate=300`) and downsamples `7d`/`30d`/`all` series to one tick per UTC hour.
3. **Authenticated ingest endpoints.** Operators and scheduled collectors can push X buckets (`/api/ingest/btc-sentiment-x`), Google Trends payloads (`/api/ingest/btc-sentiment-trends`), or Farside daily ETF rows (`/api/ingest/btc-sentiment-etf`) using `x-sentiment-ingest-secret`, alongside dedicated pull endpoints (`/api/cron/btc-sentiment-x`, `/api/cron/btc-sentiment-trends`).
4. **Hard key isolation.** `SERPAPI_API_KEY`, `X_BEARER_TOKEN`, `CRON_SECRET`, `SENTIMENT_INGEST_SECRET`, and `SUPABASE_SECRET_KEY` remain strictly server-only (`sensitive` Vercel env vars). Client tables allow public read (`SELECT`) of non-personal market data while revoking client writes.

## 7. Calibration, Public Grading and Limitations

Exhibit 10: Public grading checkpoints
| Checkpoint | What is published |
| --- | --- |
| Launch | Live dashboard (`https://www.ursadefi.com/btc-sentiment`), methodology (`https://www.ursadefi.com/whitepaper/btc-sentiment-index`), fixed weights, versioned query/keyword lists, raw sub-inputs, composite ticks, and Kalshi cross-check chart & history. |
| Day 30 | Composite distribution, empirically calibrated label bands, stale/dropped uptime share, and initial 7d/30d forward-return checks with sample size. |
| Day 90 | Extended forward-return comparison against Alternative.me with confidence intervals across market turns. |
Source: UrsaDeFi `rev4` public grading schedule (2026-12-18).

Known limitations: two days of ticks at `rev4` publication; judgment-based weights (`30/25/25/20`); X posts sub-feed awaiting `X_BEARER_TOKEN` (leaving Pillar 1 on disclosed 7d Google Trends fallback until X counts connect); 7d Google Trends self-normalisation cancels baseline buy-volume bias but reflects only a rolling 1-week window; US business-day ETF latency and occasional Cloudflare `403` challenges on Farside; exchange dead zones on funding; constant-driftless neutral assumption ignores volatility/time-decay nuances; and trader overlap between Kalshi and Polymarket international markets is unknown.

## 8. Disclaimer

Experimental prototype. Not financial advice. Not calibrated. Weights are judgment-based. Alternative.me is a third-party reference on a separate, uncalibrated scale. Kalshi cross-check data is informational only (0% weight). No Fear/Greed word labels are published until 30+ days of composite history are logged.
