import { describe, it, expect } from 'vitest';
import QRCode from 'qrcode';
import { buildRlusdPayUri } from '../rlusd-pay-uri';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from '../stablecoins';

const R = 'rUM1DNfQdRbNHR7oS5tm7VTpgt5vLc8oJW';

describe('printed-invoice RLUSD payment request', () => {
  it('receiver, tag, exact total, official RLUSD issuer + currency, XRPL network; no token', () => {
    const u = buildRlusdPayUri(R, 3141592653, 25.25)!;
    expect(u.startsWith(`https://xaman.app/detect/request:${R}?`)).toBe(true);
    const q = new URL(u.replace('request:', 'request/')).searchParams;
    expect(Object.fromEntries(q)).toEqual({ amount: '25.25', network: 'XRPL', dt: '3141592653', issuer: RLUSD_ISSUER, currency: RLUSD_CURRENCY_HEX });
    expect(u).not.toMatch(/#t=|token/);
  });
  it('null without a valid address, tag or amount', () => {
    expect(buildRlusdPayUri('nope', 1, 25)).toBeNull();
    expect(buildRlusdPayUri(R, null, 25)).toBeNull();
    expect(buildRlusdPayUri(R, 0, 25)).toBeNull();
    expect(buildRlusdPayUri(R, 4294967296, 25)).toBeNull();
    expect(buildRlusdPayUri(R, 5, 0)).toBeNull();
  });
  it('encodes locally to a PNG data URL', async () => {
    const d = await QRCode.toDataURL(buildRlusdPayUri(R, 42, 101)!, { errorCorrectionLevel: 'M', margin: 2, width: 240 });
    expect(d.startsWith('data:image/png;base64,')).toBe(true);
  });
});
