/** Exchange-payer copy (0008), shared by the pay page, the owner card and the PDF. */
export const EXCHANGE_TAG_LABEL = 'Destination tag';
export const EXCHANGE_TAG_HINT = 'Paying from an exchange (e.g. Kraken)? Enter this number in the Destination Tag field.';
export const EXCHANGE_XRP_NOTE =
  "Many exchanges typically send only XRP. Send XRP to this address with the destination tag, for at least the XRP amount shown. Less than the amount due isn't counted as paid; paying more is accepted.";

/** Step-by-step for exchange payers (VERT 1:21 PM CT). */
export const EXCHANGE_STEPS_TITLE = 'Paying from an exchange (Kraken, etc.)';
export const EXCHANGE_STEPS = [
  'Choose Withdraw / Send XRP, on the XRP Ledger (XRP / XRPL) network.',
  'Paste the receiving address exactly.',
  'Enter the Destination Tag exactly as shown.',
  'Send at least the XRP amount shown (exchange fees come on top; the amount received must be at least that amount).',
] as const;
export const EXCHANGE_NO_TAG_NOTE =
  "Without the destination tag, the payment won't be matched to this invoice automatically. The invoice owner would have to mark it as paid by hand.";

/** VERT 1:22 PM: Xaman needs no tag. */
export const XAMAN_NO_TAG_NOTE =
  'Paying with Xaman (scan the QR code or tap Pay)? You don\'t need the tag: the app adds it automatically. The tag and these steps are only for exchanges or other wallets.';
/** On-screen variant (pay page / Invoices): no QR is shown there, so only "tap Pay" applies. The printable invoice keeps the QR wording above. */
export const XAMAN_NO_TAG_NOTE_SCREEN =
  'Paying with Xaman (tap Pay)? You don\'t need the tag: the app adds it automatically. The tag and these steps are only for exchanges or other wallets.';

/** Pay-page safety tips (address poisoning; exchange saved addresses keep their old tag). */
export const STAY_SAFE_TITLE = 'Stay safe';
export const STAY_SAFE_TIPS = [
  "Copy the address and tag only from this invoice, never from your transaction history. Scammers send tiny look-alike payments hoping you'll copy their address.",
  'If your exchange saves withdrawal addresses, check that the destination tag matches this invoice before you send. A saved address may keep an older tag.',
] as const;
