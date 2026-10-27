# Third-party price quotes (operational)

UrsaDeFi uses **CoinGecko** (`https://api.coingecko.com/api/v3/simple/price?ids=ripple&vs_currencies=usd`)
as an operational, third-party XRP/USD quote. It is read server-side only (`src/lib/xrp-price.ts`),
cached for 60 seconds, with a 4 second timeout.

Where it is used:
- `/api/xaman/pay-fee`: converts the 0.5% platform fee to XRP when the fee is paid in XRP.
- `/api/xaman/pay-invoice`: checks the invoice's stored `xrp_amount` is within 10% of the live conversion.
- `/api/xaman/verify-payment`, `/api/xaman/resolve-fee`: check an XRP payment amount is within 10%.

Failure behaviour: there is **no fixed fallback rate**. If CoinGecko is unavailable or returns an invalid
price, XRP payments are refused with a message to pay in RLUSD or USDC. Stablecoin payments never depend on it.

It is not an oracle and is not a guarantee of execution price. It is not used for accounting or tax
records. If CoinGecko changes terms, rate-limits the server, or is replaced, update `src/lib/xrp-price.ts`.
