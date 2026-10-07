# Maintainer notes – 2026-10-07

Non-security maintenance notes from a code review of `main` at `9434b69`, tagged
by file. They are suggestions for future PRs; nothing here changes behavior.
Items marked *(comment added)* also have a short `TODO`/`NOTE` in the code.

A separate private security review was delivered to the owner.

## Payments, rates and amounts

- **`src/components/invoice/InvoiceForm.tsx`, `src/app/api/xaman/pay-fee/route.ts`** *(comment added)*:
  the XRP/USD rate is a fixed placeholder ($2.45 in the form; 0.4 XRP per USD
  as the fee route's last-resort fallback). XRP-denominated invoices should use
  a live, time-stamped rate from a named price source, shown with its time and
  expiry, or XRP invoicing should stay off until that exists. RLUSD/USDC
  invoices are unaffected.
- **`src/components/invoice/InvoiceForm.tsx`** *(comment added)*: there is no
  payout-address (`receiver`) field. It defaults to
  `NEXT_PUBLIC_XRPL_RECEIVER_ADDRESS`, which is empty when unset. Default it to
  the creator's connected wallet, make it editable and validated, and block
  saving without one.
- **`src/app/invoices/page.tsx`** ("Detect pay"): detection always looks for
  XRP, so RLUSD/USDC invoices (the default) are never detected. Pass the
  invoice's settlement asset and amount to `/api/payments/detect`.
- **`src/components/invoice/InvoiceCard.tsx`** (burn): the NFT is shown as
  burned after a fixed delay whether or not the user signed. Poll the payload
  and check the ledger result first.
- **Network selection** (`src/app/profile/page.tsx` and a few modules): payments
  and issuers use Mainnet, but the Profile page says "XRPL Testnet" and links
  to the test explorer, and some modules hard-code a Testnet node.
  CONTRIBUTING says to test on Testnet, but there is no switch. Add one
  `XRPL_NETWORK` setting that drives the node, issuers, explorer links and
  labels, and document it.
- **`src/lib/stablecoins.ts`** *(comment added)*: amounts are rounded through
  floating point at 6 decimals and XRP has a 1-drop floor. Fine today;
  consider string/decimal math. Issuer addresses match Ripple's and Circle's
  docs. The "NYDFS-regulated" note on RLUSD was not verified.

## UI feedback

- **`src/components/ui/Toast.tsx`** *(comment added)*: all toasts are no-ops by
  design, but many call sites still report errors and warnings only through
  them (minimum amount, missing trustline, Xaman failures and similar), so
  users see nothing. Add inline status at those call sites.

## Fees, tax and wording

- **Fee wording** (`src/app/help/page.tsx`, `src/components/seo/JsonLd.tsx`,
  `src/components/invoice/InvoiceForm.tsx`, `BrowserInvoicePDF.tsx`,
  `src/app/api/mcp/route.ts`): the Help page and JSON-LD say the creator pays
  the fee and clients "simply pay the total", but the invoice adds the fee to
  the client's total and the form says "paid by you on activate". Pick one
  model (creator-paid or passed through) and make all copy match.
- **`src/app/reports/page.tsx`** ("United States — IRIS 1099-NEC") *(comment
  added)*: the export lists the user as payer and their clients as recipients
  of money the user received. A 1099-NEC is filed by a payer about payments
  made to a contractor. Remove it or relabel it "Income summary (not an IRS
  form)", and confirm any IRIS file with a tax professional.
- **`src/components/invoice/BrowserInvoicePDF.tsx`** (footer): every invoice
  prints fixed terms ("Make all checks payable…", "Total due in 15 days" while
  the form defaults to 14, "service charge of 1% per month"). Late-fee rules
  vary by jurisdiction. Make terms a user setting, defaulting to none.
- **Absolute claims** (`src/app/help/page.tsx`, `src/app/login/page.tsx`,
  `src/app/reports/page.tsx`): "100% non-custodial", "guarantee", "Secure",
  "dramatically cheaper", "Tax-ready". Soften to descriptive wording (see
  suggested disclaimers below).
- **`src/components/layout/RightSidebar.tsx`, `src/app/api/quotes/mstr/route.ts`**:
  XRP/BTC/MSTR price cards and the Convert tool can read as investment content.
  MSTR uses an unofficial endpoint. Label as third-party data, or drop the MSTR card.
- **`src/app/api/mcp/route.ts`**: lists XRP as the primary rail and has no RLUSD
  rail, although RLUSD is now the default. The X Money `custodial: false`
  label is unverified.
- **`src/lib/mileage-rates.ts`**: 2026 IRS rates are correct, but dates outside
  2026 fall back to 76¢/mi. Show "rate unknown for this year" instead.

Suggested disclaimer wording (have counsel review before use):

- *General:* "UrsaDeFi is invoicing software. It is not a bank, broker, money transmitter or tax adviser, and nothing on this site is financial, legal or tax advice."
- *Custody:* "UrsaDeFi is designed so that your keys stay in your Xaman wallet and payments go directly between wallets. Blockchain payments are final and can't be reversed by UrsaDeFi."
- *Rates:* "Crypto conversion amounts are estimates based on third-party prices at the time shown and may change before payment."
- *Tax exports:* "Exports are bookkeeping summaries, not completed tax forms. Review them with a qualified tax professional before filing anything."
- *Market data:* "Prices are third-party data, may be delayed, and are shown for information only."

## Data model

- **`src/app/clients/page.tsx`, `InvoiceForm.tsx`** (new client): the phone
  number is saved into the `city_state` column. Add a `phone` column and map it.

## Build, tooling and repo hygiene

- **Lint** (`package.json`, `eslint.config.mjs`): lint config is broken on
  `main`. Next 16 removed `next lint`, and ESLint 8 with
  `eslint-config-next@14` can't load this flat config. Move to ESLint 9 +
  `eslint-config-next@16` and use `"lint": "eslint ."`.
- **Build needs Xaman keys** (`src/app/api/xaman/*`): `new XummSdk(...)` runs at
  module load, so `next build` fails at "Collecting page data" without
  `XUMM_API_KEY` / `XUMM_API_SECRET` (it passes on Vercel, where they're set).
  Create the SDK inside the handler and return a clear 503 when keys are
  missing; document the requirement in the README.
- **Stale files**: `package.json.bak`, `src/app/layout.tsx.bak`, duplicate
  `postcss.config.js/.mjs` and `tailwind.config.js/.ts`, status notes
  (`*_COMPLETE.md`, `FORCE_FRESH_BUILD.md`, `DEPLOY_TIMESTAMP.md`, etc.) and
  duplicate images in `public/`. Delete them and keep one config of each kind.
- **Version** (`package.json`): `1.0.0` while the README says pre-1.0. Align (e.g. `0.x`).
- **Tests**: `main` had none; this branch adds vitest (`npm test`). Next
  candidates: fee math (`calcPlatformFee`) and amount conversion
  (`toXrplAmount` / `parseXrplAmount`). Wide use of `any` despite `strict`.

## SEO, accessibility, performance

- **`src/app/layout.tsx`**: the root layout is `'use client'`, so server HTML
  has no `<title>`, description or Open Graph tags and the landing page renders
  "Loading...". `robots.txt` and `sitemap.xml` 404. Move metadata to a server
  layout (`export const metadata`), add `app/robots.ts` and `app/sitemap.ts`,
  and point JSON-LD at the canonical `www` host.
- **Accessibility** (`src/app/invoices/page.tsx`, `PayInvoiceButton.tsx`,
  `RightSidebar.tsx`, forms): icon-only buttons lack `aria-label`s, several
  inputs rely on placeholders, status is color-only, and `alert`/`confirm` are used.
- **Performance** (`InvoiceCard.tsx`, `src/app/invoices/page.tsx`,
  `RightSidebar.tsx`, `src/app/profile/page.tsx`): payload polling every 2–2.5 s
  (up to 90 times) with no backoff; each visitor polls CoinGecko for three
  prices every 60 s; logos up to 2 MB stored as data URLs in the database and
  localStorage. Back off polling, fetch prices once server-side with caching,
  and move logos to Supabase Storage.

## Docs

- **`README.md`**: add Supabase SQL for the `invoices`/`clients` tables, the
  remaining env vars (`NEXT_PUBLIC_XRPL_RECEIVER_ADDRESS`, `XRPL_SERVER`),
  network choice and deploy steps. (The fee memo is now documented in
  [`fee-memo.md`](./fee-memo.md); the README tagline now says RLUSD/USDC/XRP.)
- **`src/app/help/page.tsx`**: still says "settle in XRP"; the default is RLUSD.
- **`SECURITY.md`**: add a contact route, target response time, and enable
  GitHub private vulnerability reporting.
