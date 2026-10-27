/**
 * Opt-in XRPL testnet fee-leg regression.
 *
 * Gate: URSA_TESTNET_E2E=1
 * Funds faucet wallets (seller, client, fee receiver, test RLUSD issuer),
 * client pays a MIN_INVOICE_AMOUNT_USD invoice, seller pays the platform fee
 * derived from calcPlatformFee via buildPayFeeTxJson, then assert
 * resolve-fee's verifyLedgerTx accepts the validated tx (would mark fee paid)
 * and both memo types are on ledger. Expected fee is rate-agnostic.
 *
 * Never prints or uses the production fee receiver. Fee destination is a
 * faucet address for this run only. Test issuer via URSA_TESTNET_RLUSD_ISSUER.
 * No Supabase. Ledger read uses the connected xrpl Client (same `tx` shape
 * resolve-fee's fetchLedgerTx returns) so we do not pull server-only modules.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { Client, Wallet } from 'xrpl';
import { buildPayFeeTxJson } from '../pay-fee-txjson';
import { calcPlatformFee, MIN_INVOICE_AMOUNT_USD, PLATFORM_FEE_RATE } from '../constants';
import { RLUSD_CURRENCY_HEX } from '../stablecoins';
import { verifyLedgerTx, hex, memoJson } from '../dal/verify-payload';
import { FEE_MEMO_TYPE, decodeFeeMemo, fromMemoHex } from '../fee-memo';

const ENABLED = process.env.URSA_TESTNET_E2E === '1';
/** Ripple's altnet WS is often blocked from this host; xrpl-labs testnet works. */
const WS_CANDIDATES = ['wss://testnet.xrpl-labs.com', 'wss://s.altnet.rippletest.net:51233', 'wss://clio.altnet.rippletest.net:51233'];
const FAUCET = 'https://faucet.altnet.rippletest.net/accounts';
const INVOICE_ID = `INV-fee-leg-${Date.now()}`;
const SERVICE_USD = MIN_INVOICE_AMOUNT_USD;
const FEE_USD = calcPlatformFee(SERVICE_USD);

async function fundFaucet(): Promise<{ address: string; seed: string }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(FAUCET, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`faucet HTTP ${res.status}`);
      const j = (await res.json()) as { account?: { address?: string; secret?: string }; seed?: string; address?: string };
      const address = j.account?.address || j.address;
      const seed = j.account?.secret || j.seed;
      if (!address || !seed) throw new Error('faucet response missing address/seed');
      return { address, seed };
    } catch (e) {
      lastErr = e;
      await sleep(2000 * (attempt + 1));
    }
  }
  throw lastErr ?? new Error('faucet failed');
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

/** Autofill plus a wider LastLedgerSequence; validated tesSUCCESS wins over expiry races. */
async function submitAndWait(client: Client, wallet: Wallet, tx: Record<string, unknown>) {
  const prepared = await client.autofill(tx as any);
  const baseLls = Number((prepared as { LastLedgerSequence?: number }).LastLedgerSequence) || 0;
  (prepared as { LastLedgerSequence: number }).LastLedgerSequence = baseLls + 40;
  const signed = wallet.sign(prepared);
  const hash = String(signed.hash || '').toUpperCase();
  try {
    const result = await client.submitAndWait(signed.tx_blob);
    const meta = result.result.meta as { TransactionResult?: string } | undefined;
    if (meta?.TransactionResult === 'tesSUCCESS') return result;
    throw new Error(`tx failed: ${meta?.TransactionResult || 'unknown'} hash=${result.result.hash}`);
  } catch (err) {
    if (!hash) throw err;
    for (let i = 0; i < 12; i++) {
      const ledger = await requestLedgerTx(client, hash);
      const meta = ledger?.meta as { TransactionResult?: string } | undefined;
      if (ledger?.validated === true && meta?.TransactionResult === 'tesSUCCESS') {
        return { result: { hash, meta, ...ledger } } as Awaited<ReturnType<Client['submitAndWait']>>;
      }
      await sleep(1000);
    }
    throw err;
  }
}

/** Shape-compatible with fetchLedgerTx / resolve-fee's verifyLedgerTx input. */
async function requestLedgerTx(client: Client, txid: string): Promise<Record<string, any> | null> {
  try {
    const r = await client.request({ command: 'tx', transaction: txid, binary: false });
    return r.result as Record<string, any>;
  } catch {
    return null;
  }
}

const suite = ENABLED ? describe : describe.skip;

suite('testnet fee-leg (URSA_TESTNET_E2E=1)', () => {
  it(
    'client pays min invoice; seller fee (calcPlatformFee) verifies and would mark fee paid',
    async () => {
      process.env.XRPL_NETWORK = 'testnet';
      process.env.NEXT_PUBLIC_XRPL_NETWORK = 'testnet';

      const sellerFund = await fundFaucet();
      await sleep(2000);
      const clientFund = await fundFaucet();
      await sleep(2000);
      const feeRecvFund = await fundFaucet();
      await sleep(2000);
      const issuerFund = await fundFaucet();
      await sleep(2500);

      process.env.URSA_TESTNET_RLUSD_ISSUER = issuerFund.address;
      delete process.env.VERCEL_ENV;
      const feeDestination = feeRecvFund.address;

      const seller = Wallet.fromSeed(sellerFund.seed);
      const clientW = Wallet.fromSeed(clientFund.seed);
      const feeRecv = Wallet.fromSeed(feeRecvFund.seed);
      const issuer = Wallet.fromSeed(issuerFund.seed);

      expect(FEE_USD).toBe(calcPlatformFee(SERVICE_USD));
      expect(FEE_USD).toBeGreaterThan(0);
      expect(FEE_USD).toBeCloseTo(SERVICE_USD * PLATFORM_FEE_RATE, 1);

      let client: Client | null = null;
      let lastErr: unknown;
      for (const url of WS_CANDIDATES) {
        const c = new Client(url, { connectionTimeout: 20_000 });
        try {
          await c.connect();
          client = c;
          break;
        } catch (e) {
          lastErr = e;
        }
      }
      if (!client) throw lastErr ?? new Error('no testnet websocket reachable');
      try {
        await submitAndWait(client, issuer, {
          TransactionType: 'AccountSet',
          Account: issuer.classicAddress,
          SetFlag: 8, // asfDefaultRipple
        });

        const trust = (account: string) => ({
          TransactionType: 'TrustSet' as const,
          Account: account,
          LimitAmount: {
            currency: RLUSD_CURRENCY_HEX,
            issuer: issuer.classicAddress,
            value: '1000000',
          },
        });

        await submitAndWait(client, seller, trust(seller.classicAddress));
        await submitAndWait(client, clientW, trust(clientW.classicAddress));
        await submitAndWait(client, feeRecv, trust(feeRecv.classicAddress));

        const issue = (dest: string, value: string) => ({
          TransactionType: 'Payment' as const,
          Account: issuer.classicAddress,
          Destination: dest,
          Amount: {
            currency: RLUSD_CURRENCY_HEX,
            issuer: issuer.classicAddress,
            value,
          },
        });

        await submitAndWait(client, issuer, issue(clientW.classicAddress, '50'));
        await submitAndWait(client, issuer, issue(seller.classicAddress, '1'));

        const invoiceTx = await submitAndWait(client, clientW, {
          TransactionType: 'Payment',
          Account: clientW.classicAddress,
          Destination: seller.classicAddress,
          Amount: {
            currency: RLUSD_CURRENCY_HEX,
            issuer: issuer.classicAddress,
            value: SERVICE_USD.toFixed(6),
          },
          Memos: [
            {
              Memo: {
                MemoType: Buffer.from('ursadefi-invoice', 'utf8').toString('hex').toUpperCase(),
                MemoData: Buffer.from(JSON.stringify({ invoiceId: INVOICE_ID }), 'utf8')
                  .toString('hex')
                  .toUpperCase(),
              },
            },
          ],
        });
        expect(invoiceTx.result.hash).toMatch(/^[A-F0-9]{64}$/i);

        const feeAmount = {
          currency: RLUSD_CURRENCY_HEX,
          issuer: issuer.classicAddress,
          value: FEE_USD.toFixed(6),
        };
        const txjson = buildPayFeeTxJson({
          destination: feeDestination,
          amount: feeAmount,
          invoiceId: INVOICE_ID,
          feeUsd: FEE_USD,
          assetSymbol: 'RLUSD',
          wallet: seller.classicAddress,
          account: seller.classicAddress,
        });

        const memoTypes = txjson.Memos.map((m) => fromMemoHex(m.Memo.MemoType));
        expect(memoTypes).toEqual(['platform-fee', FEE_MEMO_TYPE]);

        const feeResult = await submitAndWait(client, seller, txjson as any);
        const feeTxid = String(feeResult.result.hash).toUpperCase();
        expect(feeTxid).toMatch(/^[A-F0-9]{64}$/);

        await sleep(1500);
        let ledger: Record<string, any> | null = null;
        for (let i = 0; i < 10; i++) {
          ledger = await requestLedgerTx(client, feeTxid);
          if (ledger?.validated === true) break;
          await sleep(1000);
        }
        expect(ledger?.validated).toBe(true);

        const verdict = verifyLedgerTx(ledger, {
          txid: feeTxid,
          invoiceId: INVOICE_ID,
          destination: feeDestination,
          usd: FEE_USD,
          xrpUsd: null,
          memoType: 'platform-fee',
          asset: 'RLUSD',
        });

        expect(verdict).toEqual({ ok: true, txid: feeTxid, asset: 'RLUSD' });
        const wouldMarkFeePaid = verdict.ok === true;
        expect(wouldMarkFeePaid).toBe(true);

        const tx = (ledger!.tx_json && typeof ledger!.tx_json === 'object'
          ? { ...ledger, ...ledger!.tx_json }
          : ledger!) as Record<string, any>;
        const onLedgerTypes = (Array.isArray(tx.Memos) ? tx.Memos : []).map((m: any) =>
          fromMemoHex(String(m?.Memo?.MemoType || ''))
        );
        expect(onLedgerTypes).toContain('platform-fee');
        expect(onLedgerTypes).toContain(FEE_MEMO_TYPE);

        const platformMemo = memoJson(tx, hex('platform-fee'));
        expect(platformMemo?.invoiceId).toBe(INVOICE_ID);
        expect(platformMemo?.feeUsd).toBe(FEE_USD);

        const feeMemoEntry = (tx.Memos as any[]).find(
          (m) => fromMemoHex(String(m?.Memo?.MemoType || '')) === FEE_MEMO_TYPE
        );
        const decoded = decodeFeeMemo(feeMemoEntry?.Memo);
        expect(decoded?.invoice_id).toBe(INVOICE_ID);
        expect(decoded?.fee_amount).toBe(FEE_USD.toFixed(6));
        expect(decoded?.fee_currency).toBe('RLUSD');

        // eslint-disable-next-line no-console
        console.log(
          JSON.stringify({
            ok: true,
            wouldMarkFeePaid: true,
            feeTxid,
            invoiceTxid: String(invoiceTx.result.hash).toUpperCase(),
            invoiceId: INVOICE_ID,
            feeUsd: FEE_USD,
            serviceUsd: SERVICE_USD,
            addresses: {
              seller: seller.classicAddress,
              client: clientW.classicAddress,
              feeReceiver: feeDestination,
              testIssuer: issuer.classicAddress,
            },
            memosOnLedger: onLedgerTypes,
          })
        );
      } finally {
        await client.disconnect();
      }
    },
    300_000
  );
});
