/** Exchange-payer copy (0008), shared by the pay page, the owner card and the PDF. */
export const EXCHANGE_TAG_LABEL = 'Destination tag';
export const EXCHANGE_TAG_HINT = 'Paying from an exchange (e.g. Kraken)? Enter this number in the Destination Tag field.';
export const EXCHANGE_RLUSD_NOTE =
  "RLUSD is recommended: send at least the amount shown in RLUSD to this address with the destination tag. XRP with the destination tag is also accepted: it's valued automatically at the XRP Ledger's on-ledger XRP/USD price at the moment your payment is validated, and must be worth at least the amount due. Payments are matched automatically. Less than the amount due isn't counted as paid; paying more is accepted.";

/** Step-by-step for exchange payers (VERT 1:21 PM CT). */
export const EXCHANGE_STEPS_TITLE = 'Paying from an exchange (Kraken, etc.)';
export const EXCHANGE_STEPS = [
  'Choose Withdraw / Send RLUSD (recommended) or XRP, on the XRP Ledger (XRPL) network.',
  'Paste the receiving address exactly.',
  'Enter the Destination Tag exactly as shown.',
  'Send at least the amount shown in RLUSD, or XRP worth at least that much (exchange fees come on top; the amount received must cover the amount due).',
] as const;
export const EXCHANGE_NO_TAG_NOTE =
  "Always include the destination tag: it's how your payment is matched to this invoice automatically. A payment without it can't be linked to this invoice.";

/** VERT 1:22 PM: Xaman needs no tag. */
export const XAMAN_NO_TAG_NOTE =
  'Paying with Xaman (scan the QR code or tap Pay)? You don\'t need the tag: the app adds it automatically. The tag and these steps are only for exchanges or other wallets.';

/** Pay-page safety tips (address poisoning; exchange saved addresses keep their old tag). */
export const STAY_SAFE_TITLE = 'Stay safe';
export const STAY_SAFE_TIPS = [
  "Copy the address and tag only from this invoice, never from your transaction history. Scammers send tiny look-alike payments hoping you'll copy their address.",
  'If your exchange saves withdrawal addresses, check that the destination tag matches this invoice before you send. A saved address may keep an older tag.',
] as const;
