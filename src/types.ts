// src/types.ts — UNIFIED for MVP (matches InvoiceForm + XRPL NFT proof)
export type SettlementRail = 'xrpl_xrp' | 'xrpl_rlusd' | 'xrpl_usdc' | 'btc' | 'fiat_card' | 'fiat_ach' | 'x_money' | 'external';

export interface Invoice {
  id: string;
  from: string;
  to: string;
  items: Array<{ desc: string; qty: number; price: number }>;
  /** Amount due (subtotal + platform fee) in USD */
  total: number;
  /** Service amount before platform fee */
  subtotal?: number;
  /** Ursa Invoice platform fee (USD) — subtotal × PLATFORM_FEE_RATE, rounded to cents (no minimum fee) */
  platformFee?: number;
  /** Fee rate applied (e.g. 0.005) */
  feeRate?: number;
  xrpAmount: number;
  receiver: string;
  amount?: string;
  /** Settlement asset: XRP | RLUSD (legacy unpaid may still be USDC) */
  currency?: string;
  recipient?: string;
  description?: string;
  dueDate?: string;
  clientName?: string;
  companyTagline?: string;
  companyAddress?: string;
  companyPhone?: string;
  companyFax?: string;
  clientAddress?: string;
  clientCityState?: string;
  nftoken_id?: string | null;
  /** Unguessable per-invoice token required by payer-facing pay routes (0005). Owner-only. */
  pay_token?: string | null;
  /** 0008: XRPL DestinationTag for exchange payers */
  destination_tag?: number | null;
  /** Client-only: exists in this browser but not on the server (cloud save failed). */
  local_only?: boolean;
  nft_uri?: string | null;
  xrpl_tx_hash?: string | null;
  /** Client payment tx (if detected) */
  payment_tx_hash?: string | null;
  /** Platform fee tx */
  fee_tx_hash?: string | null;
  fee_paid_at?: string | null;
  fee_waived_at?: string | null;
  /** How the client settled */
  settlement_rail?: SettlementRail;
  /** 0012: 'agent' | 'human' when server-verified */
  payer?: 'agent' | 'human' | null;
  created_at?: string;
  user_id?: string;
  status?: string;
  paymentUri?: string;
}

export interface XRPLWalletState {
  address: string | null;
  publicKey: string | null;
  isConnected: boolean;
  balance?: string;
}
