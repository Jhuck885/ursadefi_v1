# Platform fee memo (`urn:ursadefi:fee`)

Every platform fee Payment that UrsaDeFi builds for Xaman
(`src/app/api/xaman/pay-fee/route.ts`) carries an XRPL memo describing the fee.
It is the on-chain record for the future crypto credit tracker: a public,
verifiable payment history per wallet. **No enforcement — it is proof of what
happened.** Nothing in the app reads it back today.

Builder: `src/lib/fee-memo.ts` (pure, unit-tested in `src/lib/fee-memo.test.ts`).

## Format

Standard XRPL memo. All three fields are uppercase hex of UTF-8 text:

| Field        | Decoded value                          |
|--------------|----------------------------------------|
| `MemoType`   | `urn:ursadefi:fee`                     |
| `MemoFormat` | `application/json`                     |
| `MemoData`   | JSON object below                      |

```json
{
  "invoice_id": "INV-1759876200000",
  "wallet": "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
  "fee_amount": "0.250000",
  "fee_currency": "RLUSD",
  "timestamp": "2026-10-07T22:30:00.000Z",
  "type": "platform_fee"
}
```

| Key            | Meaning |
|----------------|---------|
| `invoice_id`   | UrsaDeFi invoice ID (`INV-…`) |
| `wallet`       | Creator's XRPL address as known to the app (`invoice.user_id`). Informational and unauthenticated; the tx `Account` (the signer) is the authoritative payer. See [Trust model](#trust-model). |
| `fee_amount`   | Fee exactly as sent in the Payment `Amount`, decimal string, in `fee_currency` units. XRP amounts are converted from drops (e.g. `1234567` drops → `"1.234567"`). |
| `fee_currency` | Asset the fee settled in: `RLUSD` (default), `USDC`, or `XRP` — same as the invoice settlement asset. |
| `timestamp`    | ISO 8601 UTC time the fee payload was built (not the ledger close time; use the ledger's `close_time` for that). |
| `type`         | Always `platform_fee`. |

The fee math (1% of the subtotal, no minimum fee; invoices must be at least $25), amount, destination and currency are unchanged
by the memo. The Payment also still carries the older `platform-fee` memo
(`{ invoiceId, feeUsd, asset }`) for backward compatibility.

Size: about 220 bytes, well under XRPL's 1 KB limit for the whole `Memos` field.

## Decoding

From a validated transaction (e.g. `tx` or `account_tx` results):

```ts
import { decodeFeeMemo } from '@/lib/fee-memo';

const fee = tx.Memos?.map((m) => decodeFeeMemo(m.Memo)).find(Boolean);
```

Without the helper (Node):

```js
const hex = (h) => Buffer.from(h, 'hex').toString('utf8');
for (const { Memo } of tx.Memos ?? []) {
  if (hex(Memo.MemoType) === 'urn:ursadefi:fee') console.log(JSON.parse(hex(Memo.MemoData)));
}
```

To build a per-wallet history, query `account_tx` for the fee receiver (or a
creator's account), keep Payments whose memo decodes with `type: "platform_fee"`,
and attribute each one to its signing `Account` (see [Trust model](#trust-model)).

## Trust model

The memo is written by the app and is not verified by the ledger. For the
credit tracker:

- **The signing `Account` is authoritative.** Attribute each fee to the
  transaction's `Account` (the account that signed the Payment).
- **The memo `wallet` is informational.** It comes from app-side invoice data
  (`invoice.user_id`), not from the signature. Never use it to attribute a fee.
- **Flag mismatches.** If the memo's `wallet` is set and differs from
  `Account`, record the fee under `Account` and flag the record for review.
- **Amounts and times come from the ledger.** Take the amount from the
  validated transaction metadata's `delivered_amount` (with
  `TransactionResult` = `tesSUCCESS` and `Destination` = the fee receiver),
  not from the memo's `fee_amount`, and the time from the ledger's
  `close_time`. Use the memo to link the payment to an `invoice_id`.

`resolveFeePayer(tx)` in `src/lib/fee-memo.ts` applies the first three rules:

```ts
import { resolveFeePayer } from '@/lib/fee-memo';

const { payer, memoWallet, mismatch, memo } = resolveFeePayer(tx);
// payer === tx.Account, always.
// memo: decoded urn:ursadefi:fee memo, or null (none, not ours, or malformed).
// mismatch: true if memo.wallet is non-empty and !== tx.Account.
```
