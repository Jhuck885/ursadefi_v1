# XRP price (operational)

UrsaDeFi prices XRP from the **XRP Ledger itself**. No third-party price feed is used.

Source (`src/lib/xrp-price.ts`, rules in `src/lib/xrpl-price-core.ts`):
- The XRP/RLUSD **AMM pool** (`amm_info`) and the XRP/RLUSD **order book** (`book_offers`, both sides),
  with RLUSD's mainnet issuer `rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De`. RLUSD is treated as 1 USD.
- **Validated ledgers only.** Every response must be `validated: true` and for the requested ledger.
- Mainnet only. On testnet, XRP pricing is unavailable.

Sampling: each price reads 5 validated ledgers, L, L-3, L-6, L-9 and L-12 (about 40–50 s of ledger
history), in parallel within one request. There's no background job and no storage, so it works within
serverless time limits. The price is the median of the 5 readings. Each reading's price is the mean of
the AMM price and the order-book mid. An accepted price is cached for 30 s per server instance and
kept as the baseline for the move check.

Safeguards (fail closed; constants in `PRICE_LIMITS`):

| Check | Limit |
| --- | --- |
| AMM price vs book mid, per reading | ≤ 2% |
| Spread (ask − bid) / mid, per reading | ≤ 1% |
| Depth within ±2% of mid, each side, book + AMM | ≥ $10,000 |
| Newest reading vs the 5-reading median | ≤ 1.5% |
| Median vs last accepted price (if < 10 min old) | ≤ 3% |
| Reading window (ledger close times) | 20–90 s |
| Any RPC error, unvalidated or mismatched ledger, missing pool or book | refuse |

Where it is used:
- `/api/xaman/pay-invoice`: the XRP quote for an invoice (exact drops, rounded up, locked 5 minutes).
- `/api/xaman/pay-fee`: converts the 0.5% platform fee to XRP when the fee is paid in XRP (quote locked 5 minutes).
- `/api/quotes/crypto`: the dashboard's "XRPL on-ledger price" card (display only).
- `/api/xaman/verify-payment`, `/api/xaman/resolve-fee`: honor the locked XRP quote drops when present.

If the price is refused, XRP quotes return 409 with a message to pay in RLUSD. RLUSD never depends on it.
Exchange (destination-tag) payments are RLUSD only. It isn't an oracle and isn't used for accounting or tax records.
