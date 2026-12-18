# UrsaDeFi Real-Time Bitcoin Sentiment Index — White Paper

A four-pillar, real-money and live-intent sentiment index for Bitcoin, designed to run as a live trend on ursadefi.com. Structurally sharper inputs than Alternative.me's Crypto Fear & Greed Index; predictive value not yet proven.

**White paper. Revision 3. December 17, 2026.**
**Author:** VERT

## Key takeaways

- **Structurally sharper inputs, not yet proven predictive.** The UrsaDeFi composite replaces backward-looking price math (50% of Alternative.me) and a paused survey (15%) with live, mostly real-money signals and X buyer/seller intent. Predictive superiority can only be judged after 30–90+ days of logged history.
- **Four fixed-weight pillars, decomposed in public.** Weights are fixed at X BTC intent (30%), US spot ETF flows (25%), derivatives positioning (25%), and prediction-market touch odds from Polymarket's international markets (20%), each published with raw inputs, timestamps, and freshness status.
- **Live rev3 benchmark: 36.0 vs Alternative.me 8.** At 2:58 PM CT on December 17, 2026 (Coinbase BTC-USD $46,052.10; Binance BTC/USDT $46,095.36), ETF outflows pulled the ETF pillar down to 10.6 while X intent (46.0), derivatives (41.0), and neutral-corrected Polymarket (46.4) sat closer to neutral.
- **Kalshi is a read-only CFTC cross-check (0% weight).** Kalshi (`KXBTCMINY-27JAN01-40000.00`, mid 30.5%) is displayed side by side against Polymarket's matching "dip to $40,000 in December?" contract (mid 31.9%, divergence -1.4 pp, aligned), never scored into Pillar 4 or the composite.
- **No silent re-weighting and no premature labels.** Composite reads "unavailable" if fewer than 3 pillars are live, "degraded" if 3 are live, and omits Fear/Greed word labels until 30+ days of composite history are logged.

## About this paper

This research note documents the rev3 specification, live benchmark snapshot, and red-team audit trail of the **UrsaDeFi Real-Time Bitcoin Sentiment Index** — an experimental Bitcoin Fear & Greed indicator built for [ursadefi.com/btc-sentiment](/btc-sentiment). Every figure from the December 17, 2026 prototype snapshot was independently checked against public exchange, Federal Reserve, Farside, Polymarket, Kalshi, and X API sources.

This is an assessment of indicator construction, not a forecast and not financial advice. The weights (30/25/25/20) and scaling constants are judgment calls awaiting live 30-day and 90-day public grading.

## Contents

[TOC]

## 1. Plain-Language Glossary

Exhibit 1: Core terms used across the index methodology and live dashboard
| Term | Plain-language meaning |
| --- | --- |
| Fear & Greed Index (Crypto) | A 0–100 score published by Alternative.me that tries to summarise whether the Bitcoin market is fearful (low) or greedy (high). Used here only as a reference line. |
| Alternative.me | The third-party website that publishes the Crypto Fear & Greed Index. Its method is proprietary; it is a non-primary reference source, not an exchange or government feed. |
| UrsaDeFi index / composite | The 0–100 score described in this paper: a weighted average of four pillars (weights 30% / 25% / 25% / 20%). 0 = most fearful, 100 = most greedy. |
| Pillar | One of the four scored inputs: X BTC intent, US spot ETF flows, derivatives positioning, and prediction-market odds from Polymarket's international markets. |
| Farside ETF flows | Daily net money flowing into or out of the US spot Bitcoin ETFs, as compiled by Farside Investors (farside.co.uk) from the ETF issuers' own published data. Farside is an aggregator, so it is a non-primary source. |
| Spot ETF | An exchange-traded fund that holds actual Bitcoin. Net inflows mean buyers are adding exposure through regulated funds; net outflows mean the reverse. |
| Perpetual funding rate | A periodic payment between traders holding perpetual futures (futures with no expiry). When positive, longs pay shorts, a sign of bullish leverage demand; when negative, shorts pay longs. |
| Perpetual futures (perp) | A futures contract with no expiry date whose price is kept near spot by the funding payments. |
| Futures basis | How much more (or less) a dated futures contract costs than the spot price, converted to a yearly percentage: `(future / index - 1) * 365 / days_to_expiry`. |
| Constant-90-day basis | A basis measured at a fixed 90-day maturity by interpolating between the two futures expiries that bracket 90 days, so the reading does not jump when one contract rolls. |
| SOFR | Secured Overnight Financing Rate: the New York Fed's main US-dollar overnight interest rate (4.18% for 2026-12-16). Used as the neutral futures basis. |
| Polymarket's international markets | The crypto-settled prediction markets run by Polymarket (separate from CFTC-designated QCX LLC d/b/a Polymarket US, designated 2025-07-09 under CFTC filing 49571). |
| Polymarket log-symmetric touch odds | The probability that Bitcoin touches `S * e^+k` vs `S * e^-k` before month end (with `k in {0.10, 0.20}`). |
| Driftless neutral | The up-vs-down touch share expected if Bitcoin has zero drift: `100 / (1 + e^k)`, which equals 47.50 at `k=0.10` and 45.02 at `k=0.20` (average 46.26). |
| Neutral correction | Shifting raw touch share so zero-drift reads 50: `score = clamp(100 * share - 100 * neutral + 50, 0, 100)`. |
| Kalshi | A CFTC-designated US prediction-market exchange (KalshiEX LLC, CFTC press release 8302-20). In rev3 shown only as a read-only 0%-weight cross-check. |
| Divergence (pp) | Gap between Kalshi and Polymarket downside probabilities in percentage points: `round((kalshi_mid - pm_mid) * 100, 1)`. Up to 5 pp is labelled aligned; above 5 pp is divergent. |
| BRTI proxy | CF Benchmarks Bitcoin Real-Time Index settles Kalshi contracts and has no free public API, so Coinbase BTC-USD is shown beside the cross-check badge. |
| Rolling 24h window | Count of X posts over the trailing 24 completed UTC hours, avoiding midnight UTC resets. |
| Z-score & tanh scaling | `z = (F5 - mean_60d) / stdev_60d`, mapped smoothly into 0–100 via `50 + 50 * tanh(x / s)`. |
| Stale / dropped | Stale = older than freshness limit; dropped = missing or below sample floor. Both are displayed visibly. |
Source: UrsaDeFi Sentiment Index specification rev3 (2026-12-17).

## 2. Executive Summary and Honest Thesis

> **Takeaway.** The UrsaDeFi index is structurally sharper than Alternative.me's Crypto Fear & Greed Index: it replaces lagging price-derived inputs with live, mostly real-money signals and shows each input separately. **It is not yet proven to predict better.** Predictive superiority can only be judged after 30–90+ days of live history are logged and graded in public.

In `rev3`, Pillar 4 is Polymarket's international monthly touch ladder only, with the driftless neutral correction applied in both the prototype and production specification. Kalshi serves solely as a read-only CFTC-regulated cross-check badge with 0% weight. The `rev3` prototype composite at 2:58 PM CT on December 17, 2026 is **36.0** against Alternative.me's **8**.

### 2.1 What Alternative.me's index is built from

Exhibit 2: Alternative.me Crypto Fear & Greed Index component weights
| Input | Weight | Nature |
| --- | --- | --- |
| Volatility (vs 30/90-day averages) | 25% | Backward-looking price math |
| Market momentum / volume (vs 30/90-day averages) | 25% | Backward-looking price and volume math |
| Social media | 15% | Sentiment |
| Surveys | 15% | Currently paused, per Alternative.me |
| Bitcoin dominance | 10% | Market-structure proxy |
| Google Trends | 10% | Search interest |
Source: Alternative.me methodology page (alternative.me/crypto/fear-and-greed-index, read 2026-12-17).

Half of Alternative.me's published index is backward-looking volatility and momentum, and 15% is a paused survey. That helps explain why it stayed pinned between 5 and 8 from 2026-12-09 to 2026-12-17: it largely reports selloffs that already happened.

### 2.2 What the UrsaDeFi index does differently

- **Real money, not just price history.** ETF flows (institutional fund money), perpetual funding and futures basis (leveraged traders' positioning), and prediction-market odds (Polymarket's international markets) reflect forward-looking positioning.
- **Live intent.** X BTC intent counts public posts with buy-type vs sell-type wording (including posts asking `@grok`) over a rolling 24-hour UTC window, updated hourly.
- **Transparent decomposition.** Every pillar publishes raw inputs, source, timestamp, and freshness status so readers can see *who* is fearful or greedy instead of staring at a single opaque score.
- **Independent cross-check.** A Kalshi CFTC-regulated downside contract is shown alongside the matching Polymarket international downside contract at 0% weight so readers can inspect venue agreement without importing thin-book noise into the index.
- **Real-time running trend.** Recomputed every 15 minutes server-side and logged hourly in UTC so the track record builds openly.

### 2.3 What is not claimed

- No claim that the index leads price turns better than Alternative.me; that requires 30–90+ days of logged data across real market turns.
- Weights (`30/25/25/20`) and scaling constants are judgment calls, not backtested or calibrated.
- Scores are not comparable one-for-one with Alternative.me: `36.0` (`rev3`) and `8` sit on separate, uncalibrated scales.
- No Fear/Greed word labels are shown until 30+ days of history are logged and cut-offs are calibrated from the empirical distribution.
- No claim that Kalshi's traders are an independent pool from Polymarket's; trader overlap between venues is unconfirmed.

**Confidence.** Structural advantage: about 75% (design reasoning, not a measured result). Predictive advantage: not assessable yet.

### 2.4 Red-team audit trail (rev1 to rev2 to rev3)

Exhibit 3: Audit progression from rev1 prototype to rev3 specification
| Revision | What changed | Independent review and outcome |
| --- | --- | --- |
| rev1 (2:01 PM CT) | Four pillars; Pillar 4 Polymarket scored without neutral correction in prototype (43.1). Composite 35.6. | SuperGrok review (2:00–2:15 PM CT): NOT CLEAR due to live-running flaws (partial-day X window, strike anchor, silent re-weighting, freshness flags). Issued M1–M9 and S1–S8. |
| rev2 (2:39 PM CT) | At VERT's request, tested 60/40 blend of Polymarket (42.5) + Kalshi race contract `KXBTC40VS50` (43.1). Composite 35.3. | SuperGrok review (2:45–3:00 PM CT): NOT CLEAR; 60/40 blend rejected due to thin Kalshi race book (~$620 asks vs $61k–$128k on Polymarket), high sensitivity (+4.5 pts per 1% BTC move), 4/5 rapid bracket resolutions with ~25h gaps, and a +24.2-pt fallback cliff. Issued K1–K5. |
| rev3 (2:58 PM CT) | Reverted Pillar 4 to Polymarket international touch ladder only (20%) with driftless neutral correction and Binance anchor (46.4); Kalshi demoted to 0% read-only badge. Composite 36.0. | Applies M1–M9, S1–S8, K1, and K5, plus codebase live-API alignment fixes (`open_interest_fp`/`close_time`, slug strike parsing, `k=0.20` 4dp/unrounded precision note, Cloudflare ETF fallback). |
Source: SuperGrok REVIEW.md and REVIEW_REV2.md (2026-12-17).

## 3. Review Status and Fix Checklist

Exhibit 4: Must-fix and Should-fix audit checklist mapping
| Item | Requirement | Where it sits in rev3 |
| --- | --- | --- |
| M1 | Rolling 24h X window; drop pillar if fewer than 200 classified posts | Methodology §5.1; `scoring.ts` |
| M2 | Server-side X pipeline with bounded hourly budget | Methodology §5.1; `/api/cron/btc-sentiment-x` & `/api/ingest/btc-sentiment-x` |
| M3 | Polymarket markets selected by slug/ID, bid/ask spread <= 30%, deterministic dedupe | Methodology §5.4; `scoring.ts` |
| M4 | Monthly rollover by UTC `endDate`, switch within 72h if next month brackets both k | Methodology §5.4; `scoring.ts` |
| M5 | Driftless neutral correction; strikes from Binance BTC/USDT | Applied in spec, prototype (46.4), and unit tests |
| M6 | No silent re-weighting; 3 live = `degraded` badge; under 3 live = `unavailable` | Methodology §5.5; `computeComposite` |
| M7 | Per-pillar freshness limits and visible stale badges | Methodology §5.5; `PillarReading` |
| M8 | UTC storage for all history; CT display formatting | Methodology §5.5; database schema + UI |
| M9 | Experimental / Not financial advice / Not calibrated disclosures | Cover, UI footer, and §8 |
| S1 | 7-day settled multi-venue funding | Methodology §5.3 |
| S2 | Constant-90-day interpolated futures basis minus NY Fed SOFR | Methodology §5.3 |
| S3 | ETF 60-day z-score scaling (provisional fallback < 60d), exclude dash rows, non-primary tag | Methodology §5.2 |
| S4 | Cleaned X keyword list v1 (removes `"how to buy"` / `"100k"` / `"80k"`, excludes two-sided posts) | `src/lib/sentiment/x-queries.v1.ts` |
| S5 | Chart: BTC axis from $0, labelled live point, Alternative.me reference line, 0–100 sentiment axis | `/btc-sentiment` SVG trend chart |
| S6 | No Fear/Greed word labels before 30+ logged days | `/btc-sentiment` composite card |
| S7 | Hourly UTC dedupe on series endpoints | `/api/btc-sentiment` |
| S8 | Show X sample count `N` and `±95%` binomial band | X pillar card + chart |
| K1 | All tests and seed fixtures use neutral-corrected Pillar 4 (46.4) and composite (36.0) | `0014_btc_sentiment.sql` + Vitest |
| K5 | Coinbase BTC-USD as BRTI proxy fetched back-to-back; "Polymarket's international markets" wording | Methodology §5.4.1 |
Source: UrsaDeFi rev3 implementation audit (2026-12-17).

## 4. Live Benchmark Snapshot, rev3 (2026-12-17, 2:58 PM CT)

At 2:58 PM CT (20:58 UTC) on December 17, 2026, Coinbase BTC-USD stood at **$46,052.10**, Binance BTC/USDT stood at **$46,095.36**, and Alternative.me's Crypto Fear & Greed Index read **8** ("Extreme Fear", separate scale).

Exhibit 5: rev3 prototype pillar breakdown vs Alternative.me reference (2:58 PM CT)
```chart
{
  "type": "bar",
  "x": ["X intent (30%)", "ETF flows (25%)", "Derivatives (25%)", "Polymarket (20%)", "Composite rev3"],
  "series": [
    { "name": "rev3 Score (0-100)", "values": [46.0, 10.6, 41.0, 46.4, 36.0] }
  ],
  "yMin": 0,
  "yMax": 100,
  "refLines": [
    { "value": 8, "label": "Alternative.me F&G = 8 (ref)" },
    { "value": 50, "label": "Midpoint (50)" }
  ]
}
```
Source: UrsaDeFi rev3 snapshot (2026-12-17, 2:58 PM CT). Note: Alternative.me = 8 sits on a separate, uncalibrated scale and is plotted as a reference line only.

Exhibit 6: Detailed rev3 pillar inputs and scoring table
| Pillar (weight) | Score | Raw input at snapshot | Source |
| --- | ---: | --- | --- |
| X BTC intent (30%) | 46.0 | 161 greed-intent vs 189 fear-intent posts, partial UTC day 12-17 (`N = 350`, 95% band `±5.2` pts) | X API v2 post counts |
| US spot ETF flows (25%) | 10.6 | 5-day net flow -$1,063.6M (`12-10` -40.8, `12-11` -197.2, `12-14` -293.2, `12-15` -250.8, `12-16` -281.6) | Farside (non-primary) |
| Derivatives (25%) | 41.0 | Funding score 44.8 (excess -1.04%/yr); basis score 37.2 (Deribit BTC-26MAR27 basis 2.37%/yr vs 5% neutral) | OKX, Deribit APIs |
| Polymarket intl (20%) | 46.4 | Log-symmetric December touch ladder (`S = $46,095.36` Binance); `k=0.10` score 48.98; `k=0.20` score 43.84 (from 4dp inputs; unrounded mids gave 43.85) | Polymarket Gamma API; Binance |
| Prototype composite | 36.0 | `(46.0*30 + 10.6*25 + 41.0*25 + 46.4*20) / 100 = 35.98` | Recomputed independently |
Source: `latest_snapshot.json` (2026-12-17, 2:58 PM CT).

### 4.1 Read-only CFTC cross-check (0% weight)

Exhibit 7: Like-for-like downside probability check between Kalshi and Polymarket international
| Item | Value at 2:58 PM CT |
| --- | --- |
| Kalshi `KXBTCMINY-27JAN01-40000.00` ("Below $40,000.00") | Bid $0.30 / ask $0.31 -> mid `0.305` (30.5%). Volume `3,272,386` contracts; open interest `573,129` (`open_interest_fp`). Ends `2027-01-01 05:00 UTC`. |
| Polymarket international ("Will Bitcoin dip to $40,000 in December?") | Bid $0.317 / ask $0.321 -> mid `0.319` (31.9%). Volume ~$790k; liquidity ~$90.7k. Ends `2027-01-01 05:00 UTC`. |
| Divergence | `round((0.305 - 0.319) * 100, 1) = -1.4 pp` -> **aligned** (`|divergence| <= 5 pp`). |
| Coinbase BTC-USD (BRTI proxy) | `$46,046.75` (Kalshi, Coinbase, and Polymarket fetched within 0.69s). |
| Same-strike Kalshi monthly `KXBTCMINMON-BTC-26DEC31-4000000` | Bid $0.31 / ask $0.32 -> mid `0.315` (recorded alongside, not the badge contract). |
Source: Kalshi public API v2, Polymarket Gamma API, Coinbase Exchange BTC-USD (2026-12-17, 2:58 PM CT).

### 4.2 The insight: institutions vs traders

The ETF pillar (`10.6`) sits far below X intent (`46.0`), derivatives (`41.0`), and Polymarket (`46.4`). US spot ETF outflows remained heavy through December 16, whereas leveraged traders, X intent, and Polymarket bettors were much closer to neutral once the driftless neutral correction is applied. A single blended number hides that divergence.

### 4.3 7-day daily context: X intent vs Alternative.me

Exhibit 8: 7-day daily X intent vs Alternative.me Fear & Greed (UTC days 12-11 to 12-17, rev3)
```chart
{
  "type": "line",
  "x": ["12/11", "12/12", "12/13", "12/14", "12/15", "12/16", "12/17*"],
  "series": [
    { "name": "X BTC intent (daily UTC)", "values": [55, 38, 44, 51, 41, 42, 46] },
    { "name": "Alternative.me F&G (ref)", "values": [5, 7, 7, 6, 5, 6, 8] }
  ],
  "yMin": 0,
  "yMax": 100,
  "refLines": [
    { "value": 36, "label": "Day-1 rev3 composite = 36.0" }
  ]
}
```
Source: Daily UTC X post counts, Alternative.me API, and rev3 Day-1 prototype composite (*12/17 partial UTC day; v1 production uses a rolling 24h window).

### 4.4 Sensitivity of v1 production refinements

- **SOFR baseline (S2):** Switching basis neutral from an assumed `5%` to NY Fed SOFR (`4.18%`) lifts the snapshot basis score from `37.2` to `41.0`, derivatives from `41.0` to `42.9`, and the rev3 composite from `36.0` to about `36.5`.
- **Rolling 24h X window (M1):** Using the trailing 24 completed hourly UTC buckets gives an approximate share of `45.1` (vs `46.0` partial day).
- **60-day ETF z-score & 7-day multi-venue funding (S1, S3):** Take effect progressively once 60 completed Farside trading days and 7 days of multi-venue settled funding accumulate.

## 5. Four-Pillar Quantitative Methodology (v1 Production Spec, rev3)

All pillars emit a uniform JSON contract `{ score | null, status, source_url, source_time_utc, fetched_utc, n_or_liquidity, note }`. All database timestamps are stored in UTC and formatted in US Central Time (`CT`) on the page.

```text
Composite = (30 * X + 25 * ETF + 25 * Derivatives + 20 * Polymarket) / 100
Shown only when >= 3 pillars are live (stale != live).
Exactly 3 live -> composite_status = 'degraded' with explicit weights_used & dropped_reasons.
Fewer than 3 live -> composite_status = 'unavailable', composite = null.
Kalshi cross-check weight = 0% (display badge only, never scored).
```

### 5.1 Pillar 1 — Social & search intent (X posts + Google Trends), 30%

```text
X_posts = 100 * G / (G + F)                      [trailing 24 completed UTC hours, N >= 200, <= 2h fresh]
ratio_s = (mean_24h(s) + 1) / (mean_prior_6d(s) + 1)   [bull & bear queries pulled separately on "now 7-d"]
GTrends = 50 + 50 * tanh(ln(ratio_bull / ratio_bear) / 0.5)   [self-normalised surge, <= 12h fresh]
Pillar 1 = (X_posts + GTrends) / 2               [50/50 when both live; explicit single-feed fallback if one offline]
```

In live operation after publication, Pillar 1 dropped the `@grok` query subset (`x-posts-v2`, 2 X queries per run covering `greed_core` and `fear_core`, ~48 calls/day hourly or ~24 calls/day at 2h intervals) and blended it 50/50 with self-normalised 7-day Google Trends search surges (`gtrends-v2`: bullish `"buy bitcoin", "bitcoin bull"` and bearish `"sell bitcoin", "bitcoin crash"` pulled in two separate `now 7-d` calls every 8h via SerpApi or `/api/ingest/btc-sentiment-trends`, so baseline volume asymmetry between `"buy bitcoin"` and `"sell bitcoin"` cancels out completely). Noisy prototype terms (`"how to buy"`, `"btc 100k"`, `"btc 80k"`, `"bitcoin 100k"`) remain excluded. When only one sub-feed is live, Pillar 1 scores from the live half and labels the offline sub-feed explicitly on the dashboard and in tick metadata.

### 5.2 Pillar 2 — US spot ETF flows, 25%

```text
F5 = sum of last 5 completed US spot ETF daily totals (USD M)
With >= 60 daily rows: z = (F5 - mean_60d(F5)) / stdev_60d(F5); ETF = 50 + 50 * tanh(z / 1.5)
With < 60 rows: provisional scale ETF = 50 + 50 * tanh(F5 / 1000)
```

Incomplete rows containing dash cells are excluded (S3). Data older than 1 completed US trading day is marked `stale`; if Farside blocks automated HTTP fetches (Cloudflare `403`), the prior good value is preserved as `stale` and operators may push completed rows via the authenticated ETF ingest route.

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

Markets are matched via `conditionId` and `slug` strike/direction parsing (`reach`/`above` vs `dip`/`below`) rather than `groupItemThreshold` (which is a sort index in Polymarket Gamma responses) or ambiguous question text. Only open, `acceptingOrders` contracts with both bid and ask and relative spread `<= 30%` qualify; duplicates keep the tightest spread then highest liquidity. Within 72h of monthly `endDate` (UTC), the selector rolls to next month's event if both `±20%` targets are bracketed; otherwise it drops visibly.

#### 5.4.1 Kalshi read-only CFTC-regulated cross-check badge (0% weight)

```text
kalshi_mid    = (yes_bid_dollars + yes_ask_dollars) / 2
pm_mid        = (bestBid + bestAsk) / 2
divergence_pp = round((kalshi_mid - pm_mid) * 100, 1)
xcheck_status = unavailable  if either quote missing, stale > 30m, spread > $0.05, or open_interest_fp <= 0
              = aligned      if |divergence_pp| <= 5.0
              = divergent    if |divergence_pp| > 5.0
```

Primary contract is Kalshi `KXBTCMINY-27JAN01-40000.00` ("Below $40,000.00") vs Polymarket international `"Will Bitcoin dip to $40,000 in December?"`, with Coinbase `BTC-USD` fetched back-to-back as the BRTI proxy. When inactive, dynamic fallback picks the nearest active downside strike below spot from `KXBTCMINMON` or `KXBTCMINY` (using live `open_interest_fp > 0`, `close_time`, and numeric `yes_bid_dollars` / `yes_ask_dollars`), never falling back to race contracts (`KXBTC*VS*`).

### 5.5 Composite safeguards and sources

Exhibit 9: Authoritative data sources and classification
| Data | Source | Type |
| --- | --- | --- |
| BTC price (display & BRTI proxy) | Coinbase Exchange BTC-USD | Exchange (USD price standard) |
| BTC price (Polymarket strikes) | Binance BTC/USDT via `data-api.binance.vision` | Exchange (resolution venue) |
| ETF flows | Farside Investors (`farside.co.uk/btc/`) | Non-primary aggregator |
| Funding & dated futures | OKX, Deribit (+ Kraken Futures 3rd venue) | Derivatives exchanges |
| Risk-free carry benchmark (SOFR) | Federal Reserve Bank of New York | Primary, official |
| Prediction odds (scored) | Polymarket Gamma API (international markets) | Prediction venue (crypto-settled) |
| Prediction odds (0% cross-check) | Kalshi public API v2 (`api.elections.kalshi.com`) | CFTC-designated US exchange |
| X intent | X API v2 post counts (`btc_sentiment_x_hourly`) | Social platform |
| Google search intent | Google Trends (`now 1-d` comparative series via SerpApi / push) | Search interest |
| Reference benchmark | Alternative.me Fear & Greed API | Non-primary, proprietary |
Source: UrsaDeFi rev3 specification §5.6 (2026-12-17).

## 6. Real-Time Architecture on ursadefi.com

The live indicator runs at [/btc-sentiment](/btc-sentiment) on top of Next.js 16 and Supabase (`0014_btc_sentiment.sql`):

1. **Scheduled computation only.** Scoring runs server-side every 15 minutes (`/api/cron/btc-sentiment`, or Supabase `pg_cron` fallback), writing idempotent 15-minute UTC rows into `btc_sentiment_ticks`. Page loads never hit third-party APIs directly.
2. **Cached public read endpoint.** `GET /api/btc-sentiment` queries Supabase only (`s-maxage=60, stale-while-revalidate=300`) and downsamples 7d/30d/all charts to one tick per UTC hour.
3. **Hard isolation.** X credentials, ingest secrets, and `SUPABASE_SECRET_KEY` stay strictly server-side; all four `btc_sentiment_*` tables allow public read (`SELECT`) of non-personal market data while revoking client writes.

## 7. Calibration, Public Grading and Limitations

Exhibit 10: Public grading checkpoints
| Checkpoint | What is published |
| --- | --- |
| Launch | Methodology, weights, v1 keyword list, raw inputs, hourly composite, and cross-check divergence log. |
| Day 30 | Composite distribution, calibrated band cut-offs, stale/dropped uptime share, and initial 7d/30d forward-return checks with sample size. |
| Day 90 | Extended forward-return comparison against Alternative.me with confidence intervals across market turns. |
Source: UrsaDeFi rev3 public grading schedule (2026-12-17).

Known limitations: one day of history at publication; judgment-based weights; noisy `@grok` / X sarcasm prior to 200-post hand-labelling; US business-day ETF latency and potential Cloudflare blocks on Farside; exchange dead zones on funding; constant-driftless neutral assumption ignores volatility/time-decay nuances; `rev3` live build awaits final SuperGrok check before public merge.

## 8. Disclaimer

Experimental prototype. Not financial advice. Not calibrated. Weights are judgment-based. Alternative.me is a third-party reference on a separate, uncalibrated scale. Kalshi cross-check data is informational only (0% weight). No Fear/Greed word labels are published until 30+ days of composite history are logged.
