#!/usr/bin/env node
/**
 * Batch 2: agent pays an invoice on XRPL testnet with RLUSD + DestinationTag.
 *
 * Usage:
 *   node scripts/agent-pay.mjs --invoice INV-... --tag N --receiver r... --amount 25.13 \
 *     --seed-file /path/outside/repo/agent.seed [--issuer r...] [--check-url http://127.0.0.1:3000/api/pay/check] \
 *     [--pay-token HEX] [--ws wss://...]
 *
 * Seed file: mode 600, outside the repo. Never printed. Never committed.
 * Issuer: defaults to Ripple testnet RLUSD; pass --issuer for a labeled test issuer.
 */
import { readFileSync, accessSync, constants } from 'node:fs';
import { resolve } from 'node:path';
import { Client, Wallet } from 'xrpl';

const RLUSD_CURRENCY_HEX = '524C555344000000000000000000000000000000';
const RLUSD_TESTNET_ISSUER = 'rQhWct2fv4Vc4KRjRgMrxa8xPN9Zx9iLKV';
const WS_DEFAULT = ['wss://testnet.xrpl-labs.com', 'wss://s.altnet.rippletest.net:51233'];

function arg(name, fallback = undefined) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  return fallback;
}
function need(name) {
  const v = arg(name);
  if (!v) {
    console.error(`missing --${name}`);
    process.exit(2);
  }
  return v;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function connect() {
  const ws = arg('ws');
  const urls = ws ? [ws] : WS_DEFAULT;
  let last;
  for (const url of urls) {
    const c = new Client(url, { connectionTimeout: 20_000 });
    try {
      await c.connect();
      return c;
    } catch (e) {
      last = e;
    }
  }
  throw last ?? new Error('no testnet websocket');
}

async function submitAndWait(client, wallet, tx) {
  const prepared = await client.autofill(tx);
  const baseLls = Number(prepared.LastLedgerSequence) || 0;
  prepared.LastLedgerSequence = baseLls + 40;
  const signed = wallet.sign(prepared);
  const hash = String(signed.hash || '').toUpperCase();
  try {
    const result = await client.submitAndWait(signed.tx_blob);
    const meta = result.result.meta;
    if (meta?.TransactionResult === 'tesSUCCESS') return { hash: String(result.result.hash).toUpperCase(), result };
    throw new Error(`tx failed: ${meta?.TransactionResult || 'unknown'} hash=${result.result.hash}`);
  } catch (err) {
    for (let i = 0; i < 12; i++) {
      try {
        const r = await client.request({ command: 'tx', transaction: hash, binary: false });
        const meta = r.result?.meta;
        if (r.result?.validated === true && meta?.TransactionResult === 'tesSUCCESS') {
          return { hash, result: r };
        }
      } catch {
        /* retry */
      }
      await sleep(1000);
    }
    throw err;
  }
}

async function main() {
  const invoiceId = need('invoice');
  const tag = Number(need('tag'));
  const receiver = need('receiver');
  const amount = need('amount');
  const seedFile = resolve(need('seed-file'));
  const issuer = arg('issuer', RLUSD_TESTNET_ISSUER);
  const checkUrl = arg('check-url');
  const payToken = arg('pay-token');

  if (!Number.isInteger(tag) || tag < 1 || tag > 4294967295) {
    console.error('tag must be 1..4294967295');
    process.exit(2);
  }
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(receiver)) {
    console.error('receiver is not a classic address');
    process.exit(2);
  }
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) {
    console.error('issuer is not a classic address');
    process.exit(2);
  }

  accessSync(seedFile, constants.R_OK);
  const seed = readFileSync(seedFile, 'utf8').trim();
  if (!/^s[a-zA-Z0-9]{20,}$/.test(seed)) {
    console.error('seed-file contents are not a valid family seed shape');
    process.exit(2);
  }

  const wallet = Wallet.fromSeed(seed);
  const agentAddress = wallet.classicAddress;
  // Never print the seed. Address is fine.
  console.log(JSON.stringify({ step: 'wallet', address: agentAddress, issuer, invoiceId, tag, amount }, null, 0));

  const client = await connect();
  try {
    const { hash } = await submitAndWait(client, wallet, {
      TransactionType: 'Payment',
      Account: agentAddress,
      Destination: receiver,
      DestinationTag: tag,
      Amount: {
        currency: RLUSD_CURRENCY_HEX,
        issuer,
        value: String(amount),
      },
      Memos: [
        {
          Memo: {
            MemoType: Buffer.from('ursadefi-invoice', 'utf8').toString('hex').toUpperCase(),
            MemoData: Buffer.from(JSON.stringify({ invoiceId }), 'utf8').toString('hex').toUpperCase(),
          },
        },
      ],
    });
    const explorer = `https://testnet.xrpl.org/transactions/${hash}`;
    console.log(JSON.stringify({ step: 'paid', txHash: hash, explorer }, null, 0));

    if (checkUrl && payToken) {
      await sleep(2000);
      const res = await fetch(checkUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: arg('origin', 'http://127.0.0.1:3000'),
          Referer: arg('origin', 'http://127.0.0.1:3000') + '/',
        },
        body: JSON.stringify({ invoiceId, token: payToken }),
      });
      const body = await res.json().catch(() => ({}));
      console.log(JSON.stringify({ step: 'check', status: res.status, body }, null, 0));
    }
  } finally {
    await client.disconnect().catch(() => {});
  }
}

main().catch((e) => {
  console.error(String(e?.message || e));
  process.exit(1);
});
