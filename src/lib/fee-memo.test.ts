import { describe, expect, it } from 'vitest';
import {
  FEE_MEMO_FORMAT,
  FEE_MEMO_TYPE,
  XRPL_MEMOS_MAX_BYTES,
  buildFeeMemo,
  buildFeeMemoData,
  decodeFeeMemo,
  fromMemoHex,
  memoByteSize,
  resolveFeePayer,
  toMemoHex,
  xrplAmountToDecimal,
} from './fee-memo';
import { toXrplAmount } from './stablecoins';

const WALLET = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const AT = new Date('2026-10-07T22:30:00.000Z');

const rlusdInput = {
  invoiceId: 'INV-1759876200000',
  wallet: WALLET,
  amount: toXrplAmount('RLUSD', 0.25) as { value: string },
  currency: 'RLUSD',
  at: AT,
};

const xrpInput = {
  invoiceId: 'INV-1759876200001',
  wallet: WALLET,
  amount: toXrplAmount('XRP', 1.234567) as string,
  currency: 'XRP',
  at: AT,
};

describe('fee memo hex encoding', () => {
  it('round-trips UTF-8 and is uppercase hex', () => {
    const s = 'urn:ursadefi:fee — ünïcode ✓';
    const hex = toMemoHex(s);
    expect(hex).toMatch(/^[0-9A-F]+$/);
    expect(fromMemoHex(hex)).toBe(s);
  });

  it('matches Buffer hex for the fixed MemoType / MemoFormat', () => {
    expect(toMemoHex(FEE_MEMO_TYPE)).toBe(Buffer.from(FEE_MEMO_TYPE, 'utf8').toString('hex').toUpperCase());
    expect(toMemoHex(FEE_MEMO_FORMAT)).toBe('6170706C69636174696F6E2F6A736F6E');
  });

  it('rejects malformed hex', () => {
    expect(() => fromMemoHex('ABC')).toThrow();
    expect(() => fromMemoHex('ZZ')).toThrow();
  });
});

describe('buildFeeMemo — RLUSD (default fee currency)', () => {
  const memo = buildFeeMemo(rlusdInput);

  it('MemoType and MemoFormat decode to the standard identifiers', () => {
    expect(fromMemoHex(memo.Memo.MemoType)).toBe('urn:ursadefi:fee');
    expect(fromMemoHex(memo.Memo.MemoFormat)).toBe('application/json');
  });

  it('MemoData decodes back to the exact JSON', () => {
    const json = fromMemoHex(memo.Memo.MemoData);
    expect(json).toBe(JSON.stringify(buildFeeMemoData(rlusdInput)));
    expect(JSON.parse(json)).toEqual({
      invoice_id: 'INV-1759876200000',
      wallet: WALLET,
      fee_amount: '0.250000',
      fee_currency: 'RLUSD',
      timestamp: '2026-10-07T22:30:00.000Z',
      type: 'platform_fee',
    });
  });

  it('fee_amount equals the on-ledger Amount.value exactly', () => {
    expect(decodeFeeMemo(memo.Memo)?.fee_amount).toBe(rlusdInput.amount.value);
  });

  it('has only the expected keys', () => {
    expect(Object.keys(decodeFeeMemo(memo.Memo)!).sort()).toEqual(
      ['fee_amount', 'fee_currency', 'invoice_id', 'timestamp', 'type', 'wallet']
    );
  });
});

describe('buildFeeMemo — XRP', () => {
  const memo = buildFeeMemo(xrpInput);

  it('converts drops to exact decimal XRP', () => {
    expect(xrpInput.amount).toBe('1234567');
    const data = decodeFeeMemo(memo.Memo)!;
    expect(data.fee_amount).toBe('1.234567');
    expect(data.fee_currency).toBe('XRP');
    expect(data.type).toBe('platform_fee');
  });

  it('handles small and whole drop amounts without float error', () => {
    expect(xrplAmountToDecimal('1')).toBe('0.000001');
    expect(xrplAmountToDecimal('1000000')).toBe('1');
    expect(xrplAmountToDecimal('625000')).toBe('0.625');
    expect(() => xrplAmountToDecimal('1.5')).toThrow();
  });
});

describe('timestamp', () => {
  it('defaults to now as ISO 8601 UTC', () => {
    const { timestamp } = buildFeeMemoData({ ...rlusdInput, at: undefined });
    expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(new Date(timestamp).toISOString()).toBe(timestamp);
  });
});

describe('size limits', () => {
  it('memo is well under the 1 KB XRPL Memos limit, even with a long invoice id', () => {
    const memo = buildFeeMemo({ ...rlusdInput, invoiceId: 'INV-' + '9'.repeat(60) });
    expect(memoByteSize(memo)).toBeLessThan(XRPL_MEMOS_MAX_BYTES / 2);
  });

  it('fits alongside the existing legacy platform-fee memo', () => {
    const legacyBytes =
      Buffer.byteLength('platform-fee') +
      Buffer.byteLength(JSON.stringify({ invoiceId: rlusdInput.invoiceId, feeUsd: 0.25, asset: 'RLUSD' }));
    expect(legacyBytes + memoByteSize(buildFeeMemo(rlusdInput))).toBeLessThan(XRPL_MEMOS_MAX_BYTES / 2);
  });
});

describe('decodeFeeMemo', () => {
  it('returns null for other memo types', () => {
    expect(
      decodeFeeMemo({ MemoType: toMemoHex('platform-fee'), MemoData: toMemoHex('{}'), MemoFormat: '' })
    ).toBeNull();
    expect(decodeFeeMemo(null)).toBeNull();
  });
});

describe('XRPL binary codec compatibility', () => {
  it('encodes/decodes in a real Payment and passes xrpl.validate', async () => {
    const { encode, decode, validate } = await import('xrpl');
    const memo = buildFeeMemo(rlusdInput);
    const tx = {
      TransactionType: 'Payment',
      Account: WALLET,
      Destination: 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',
      Amount: { currency: '524C555344000000000000000000000000000000', issuer: 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De', value: '0.250000' },
      Fee: '12',
      Sequence: 1,
      Memos: [memo],
    };
    expect(() => validate(tx as any)).not.toThrow();
    const decoded = decode(encode(tx as any)) as any;
    expect(decodeFeeMemo(decoded.Memos[0].Memo)).toEqual(decodeFeeMemo(memo.Memo));
  });
});

describe('resolveFeePayer — signer Account is authoritative', () => {
  const OTHER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
  const legacyMemo = {
    Memo: {
      MemoType: toMemoHex('platform-fee'),
      MemoData: toMemoHex(JSON.stringify({ invoiceId: 'INV-1', feeUsd: 0.25, asset: 'RLUSD' })),
      MemoFormat: toMemoHex('application/json'),
    },
  };

  it('match: memo wallet equals Account, no mismatch', () => {
    const memo = buildFeeMemo(rlusdInput);
    const r = resolveFeePayer({ Account: WALLET, Memos: [legacyMemo, memo] });
    expect(r.payer).toBe(WALLET);
    expect(r.memoWallet).toBe(WALLET);
    expect(r.mismatch).toBe(false);
    expect(r.memo).toEqual(buildFeeMemoData(rlusdInput));
    expect(r.memo?.fee_currency).toBe('RLUSD');
  });

  it('mismatch: memo wallet differs from Account, flagged and payer = Account', () => {
    const memo = buildFeeMemo({ ...rlusdInput, wallet: OTHER });
    const r = resolveFeePayer({ Account: WALLET, Memos: [memo] });
    expect(r.payer).toBe(WALLET);
    expect(r.memoWallet).toBe(OTHER);
    expect(r.mismatch).toBe(true);
    expect(r.memo?.invoice_id).toBe(rlusdInput.invoiceId);
  });

  it('empty memo wallet: payer = Account, not flagged as mismatch', () => {
    const memo = buildFeeMemo({ ...rlusdInput, wallet: '' });
    const r = resolveFeePayer({ Account: WALLET, Memos: [memo] });
    expect(r.payer).toBe(WALLET);
    expect(r.memoWallet).toBe('');
    expect(r.mismatch).toBe(false);
  });

  it('no memos: payer = Account, memo null', () => {
    for (const tx of [{ Account: WALLET }, { Account: WALLET, Memos: [] }, { Account: WALLET, Memos: null }]) {
      expect(resolveFeePayer(tx)).toEqual({ payer: WALLET, memoWallet: null, mismatch: false, memo: null });
    }
  });

  it('only a non-fee memo: memo null, no mismatch', () => {
    const r = resolveFeePayer({ Account: WALLET, Memos: [legacyMemo, { Memo: undefined }] });
    expect(r).toEqual({ payer: WALLET, memoWallet: null, mismatch: false, memo: null });
  });

  it('fee MemoType with a different JSON type is not treated as a fee memo', () => {
    const wrongKind = {
      Memo: {
        MemoType: toMemoHex(FEE_MEMO_TYPE),
        MemoData: toMemoHex(JSON.stringify({ ...buildFeeMemoData(rlusdInput), type: 'other' })),
        MemoFormat: toMemoHex(FEE_MEMO_FORMAT),
      },
    };
    expect(resolveFeePayer({ Account: WALLET, Memos: [wrongKind] }).memo).toBeNull();
  });

  it('malformed hex or JSON: skipped without throwing, payer = Account', () => {
    const badHex = { Memo: { MemoType: 'ZZ', MemoData: 'ABC', MemoFormat: toMemoHex(FEE_MEMO_FORMAT) } };
    const badJson = {
      Memo: { MemoType: toMemoHex(FEE_MEMO_TYPE), MemoData: toMemoHex('{not json'), MemoFormat: toMemoHex(FEE_MEMO_FORMAT) },
    };
    expect(() => decodeFeeMemo(badJson.Memo)).toThrow();
    const r = resolveFeePayer({ Account: WALLET, Memos: [badHex, badJson] });
    expect(r).toEqual({ payer: WALLET, memoWallet: null, mismatch: false, memo: null });
  });

  it('malformed memo before a valid fee memo: valid one is used', () => {
    const badJson = {
      Memo: { MemoType: toMemoHex(FEE_MEMO_TYPE), MemoData: toMemoHex('{not json'), MemoFormat: toMemoHex(FEE_MEMO_FORMAT) },
    };
    const memo = buildFeeMemo({ ...xrpInput, wallet: OTHER });
    const r = resolveFeePayer({ Account: WALLET, Memos: [badJson, memo] });
    expect(r.payer).toBe(WALLET);
    expect(r.mismatch).toBe(true);
    expect(r.memo?.fee_currency).toBe('XRP');
  });
});
