import { createHash, createHmac } from 'node:crypto';

/**
 * Pure-TypeScript watch-only BIP84 (P2WPKH bc1q... / tb1q...) derivation from xpub/zpub/tpub/vpub.
 * Zero external dependencies and independent of OpenSSL legacy RIPEMD-160 providers.
 */

const B58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const B58_MAP = new Map(Array.from(B58_ALPHABET).map((c, i) => [c, i]));

const XPUB_VERSIONS: Record<number, { network: 'mainnet' | 'testnet' }> = {
  0x0488b21e: { network: 'mainnet' }, // xpub
  0x04b24746: { network: 'mainnet' }, // zpub (BIP84)
  0x043587cf: { network: 'testnet' }, // tpub
  0x045f1cf6: { network: 'testnet' }, // vpub (BIP84 testnet)
};

// secp256k1 curve parameters (BigInt(...) for TS target ES2017 compatibility)
const B0 = BigInt(0);
const B1 = BigInt(1);
const B2 = BigInt(2);
const B3 = BigInt(3);
const B4 = BigInt(4);
const B7 = BigInt(7);
const B8 = BigInt(8);
const B32 = BigInt(32);
const B58 = BigInt(58);
const BFF = BigInt(0xff);
const B32MASK = BigInt('0xffffffff');

const P = BigInt('0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f');
const N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');
const GX = BigInt('0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798');
const GY = BigInt('0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8');

type Point = { x: bigint; y: bigint } | null;

function mod(a: bigint, m: bigint): bigint {
  const r = a % m;
  return r >= B0 ? r : r + m;
}

function modPow(base: bigint, exp: bigint, m: bigint): bigint {
  let result = B1;
  let b = mod(base, m);
  let e = exp;
  while (e > B0) {
    if (e & B1) result = (result * b) % m;
    b = (b * b) % m;
    e >>= B1;
  }
  return result;
}

function modInv(a: bigint, m: bigint): bigint {
  return modPow(a, m - B2, m);
}

function pointAdd(p1: Point, p2: Point): Point {
  if (!p1) return p2;
  if (!p2) return p1;
  if (p1.x === p2.x) {
    if (p1.y !== p2.y || p1.y === B0) return null;
    const s = mod(B3 * p1.x * p1.x * modInv(B2 * p1.y, P), P);
    const x3 = mod(s * s - B2 * p1.x, P);
    const y3 = mod(s * (p1.x - x3) - p1.y, P);
    return { x: x3, y: y3 };
  }
  const s = mod((p2.y - p1.y) * modInv(p2.x - p1.x, P), P);
  const x3 = mod(s * s - p1.x - p2.x, P);
  const y3 = mod(s * (p1.x - x3) - p1.y, P);
  return { x: x3, y: y3 };
}

function pointMul(k: bigint, pt: Point = { x: GX, y: GY }): Point {
  let n = mod(k, N);
  let acc: Point = null;
  let cur = pt;
  while (n > B0) {
    if (n & B1) acc = pointAdd(acc, cur);
    cur = pointAdd(cur, cur);
    n >>= B1;
  }
  return acc;
}

function bytesToBigInt(bytes: Uint8Array): bigint {
  let n = B0;
  for (const b of bytes) n = (n << B8) | BigInt(b);
  return n;
}

function bigIntToBytes32(n: bigint): Uint8Array {
  const hex = n.toString(16).padStart(64, '0');
  return Uint8Array.from(Buffer.from(hex, 'hex'));
}

function decompressPubKey(pub33: Uint8Array): { x: bigint; y: bigint } {
  if (pub33.length !== 33 || (pub33[0] !== 0x02 && pub33[0] !== 0x03)) {
    throw new Error('Invalid compressed public key');
  }
  const x = bytesToBigInt(pub33.subarray(1));
  if (x >= P) throw new Error('Public key x out of field range');
  const ySq = mod(x * x * x + B7, P);
  let y = modPow(ySq, (P + B1) / B4, P);
  if (mod(y * y, P) !== ySq) throw new Error('Point is not on secp256k1');
  const wantOdd = pub33[0] === 0x03;
  if ((y & B1) !== (wantOdd ? B1 : B0)) y = P - y;
  return { x, y };
}

function compressPoint(pt: { x: bigint; y: bigint }): Uint8Array {
  const out = new Uint8Array(33);
  out[0] = (pt.y & B1) === B1 ? 0x03 : 0x02;
  out.set(bigIntToBytes32(pt.x), 1);
  return out;
}

function sha256(data: Uint8Array): Uint8Array {
  return new Uint8Array(createHash('sha256').update(data).digest());
}

// Pure-TS RIPEMD-160 (RFC 1320 / Bitcoin HASH160)
const R160_RL = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  7, 4, 13, 1, 10, 6, 15, 3, 12, 0, 9, 5, 2, 14, 11, 8,
  3, 10, 14, 4, 9, 15, 8, 1, 2, 7, 0, 6, 13, 11, 5, 12,
  1, 9, 11, 10, 0, 8, 12, 4, 13, 3, 7, 15, 14, 5, 6, 2,
  4, 0, 5, 9, 7, 12, 2, 10, 14, 1, 3, 8, 11, 6, 15, 13,
];
const R160_RR = [
  5, 14, 7, 0, 9, 2, 11, 4, 13, 6, 15, 8, 1, 10, 3, 12,
  6, 11, 3, 7, 0, 13, 5, 10, 14, 15, 8, 12, 4, 9, 1, 2,
  15, 5, 1, 3, 7, 14, 6, 9, 11, 8, 12, 2, 10, 0, 4, 13,
  8, 6, 4, 1, 3, 11, 15, 0, 5, 12, 2, 13, 9, 7, 10, 14,
  12, 15, 10, 4, 1, 5, 8, 7, 6, 2, 13, 14, 0, 3, 9, 11,
];
const R160_SL = [
  11, 14, 15, 12, 5, 8, 7, 9, 11, 13, 14, 15, 6, 7, 9, 8,
  7, 6, 8, 13, 11, 9, 7, 15, 7, 12, 15, 9, 11, 7, 13, 12,
  11, 13, 6, 7, 14, 9, 13, 15, 14, 8, 13, 6, 5, 12, 7, 5,
  11, 12, 14, 15, 14, 15, 9, 8, 9, 14, 5, 6, 8, 6, 5, 12,
  9, 15, 5, 11, 6, 8, 13, 12, 5, 12, 13, 14, 11, 8, 5, 6,
];
const R160_SR = [
  8, 9, 9, 11, 13, 15, 15, 5, 7, 7, 8, 11, 14, 14, 12, 6,
  9, 13, 15, 7, 12, 8, 9, 11, 7, 7, 12, 7, 6, 15, 13, 11,
  9, 7, 15, 11, 8, 6, 6, 14, 12, 13, 5, 14, 13, 13, 7, 5,
  15, 5, 8, 11, 14, 14, 6, 14, 6, 9, 12, 9, 12, 5, 15, 8,
  8, 5, 12, 9, 12, 5, 14, 6, 8, 13, 6, 5, 15, 13, 11, 11,
];
const R160_KL = [0x00000000, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xa953fd4e];
const R160_KR = [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0x7a6d76e9, 0x00000000];
const rotl32 = (x: number, n: number) => ((x << n) | (x >>> (32 - n))) | 0;

function r160F(j: number, x: number, y: number, z: number): number {
  if (j < 16) return x ^ y ^ z;
  if (j < 32) return (x & y) | (~x & z);
  if (j < 48) return (x | ~y) ^ z;
  if (j < 64) return (x & z) | (y & ~z);
  return x ^ (y | ~z);
}

export function ripemd160(msg: Uint8Array): Uint8Array {
  const len = msg.length;
  const padLen = ((len + 8) >> 6) * 64 + 64;
  const buf = new Uint8Array(padLen);
  buf.set(msg);
  buf[len] = 0x80;
  const bitLen = BigInt(len) * B8;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, Number(bitLen & B32MASK), true);
  dv.setUint32(padLen - 4, Number((bitLen >> B32) & B32MASK), true);

  let h0 = 0x67452301 | 0;
  let h1 = 0xefcdab89 | 0;
  let h2 = 0x98badcfe | 0;
  let h3 = 0x10325476 | 0;
  let h4 = 0xc3d2e1f0 | 0;
  const X = new Int32Array(16);

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) X[i] = dv.getInt32(off + i * 4, true);
    let al = h0, bl = h1, cl = h2, dl = h3, el = h4;
    let ar = h0, br = h1, cr = h2, dr = h3, er = h4;
    for (let j = 0; j < 80; j++) {
      const r = (j / 16) | 0;
      const tl = (rotl32((al + r160F(j, bl, cl, dl) + X[R160_RL[j]] + R160_KL[r]) | 0, R160_SL[j]) + el) | 0;
      al = el; el = dl; dl = rotl32(cl, 10); cl = bl; bl = tl;
      const tr = (rotl32((ar + r160F(79 - j, br, cr, dr) + X[R160_RR[j]] + R160_KR[r]) | 0, R160_SR[j]) + er) | 0;
      ar = er; er = dr; dr = rotl32(cr, 10); cr = br; br = tr;
    }
    const t = (h1 + cl + dr) | 0;
    h1 = (h2 + dl + er) | 0;
    h2 = (h3 + el + ar) | 0;
    h3 = (h4 + al + br) | 0;
    h4 = (h0 + bl + cr) | 0;
    h0 = t;
  }
  const out = new Uint8Array(20);
  const ov = new DataView(out.buffer);
  ov.setInt32(0, h0, true);
  ov.setInt32(4, h1, true);
  ov.setInt32(8, h2, true);
  ov.setInt32(12, h3, true);
  ov.setInt32(16, h4, true);
  return out;
}

function base58CheckDecode(str: string): Uint8Array {
  let num = B0;
  for (const ch of str) {
    const d = B58_MAP.get(ch);
    if (d === undefined) throw new Error('Invalid Base58 character in XPUB');
    num = num * B58 + BigInt(d);
  }
  const bytes: number[] = [];
  while (num > B0) {
    bytes.push(Number(num & BFF));
    num >>= B8;
  }
  bytes.reverse();
  let leadingZeros = 0;
  for (const ch of str) {
    if (ch === '1') leadingZeros++;
    else break;
  }
  const raw = new Uint8Array(leadingZeros + bytes.length);
  raw.set(bytes, leadingZeros);
  if (raw.length < 5) throw new Error('XPUB too short');
  const payload = raw.subarray(0, raw.length - 4);
  const chk = raw.subarray(raw.length - 4);
  const calc = sha256(sha256(payload)).subarray(0, 4);
  for (let i = 0; i < 4; i++) {
    if (chk[i] !== calc[i]) throw new Error('Invalid XPUB checksum');
  }
  return payload;
}

const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32_GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function bech32Polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) {
      if ((top >> i) & 1) chk ^= BECH32_GEN[i];
    }
  }
  return chk;
}

function bech32HrpExpand(hrp: string): number[] {
  const ret: number[] = [];
  for (let i = 0; i < hrp.length; i++) ret.push(hrp.charCodeAt(i) >> 5);
  ret.push(0);
  for (let i = 0; i < hrp.length; i++) ret.push(hrp.charCodeAt(i) & 31);
  return ret;
}

function convertBits(data: Uint8Array, fromBits: number, toBits: number): number[] {
  let acc = 0;
  let bits = 0;
  const ret: number[] = [];
  const maxv = (1 << toBits) - 1;
  for (const value of data) {
    acc = (acc << fromBits) | value;
    bits += fromBits;
    while (bits >= toBits) {
      bits -= toBits;
      ret.push((acc >> bits) & maxv);
    }
  }
  if (bits > 0) ret.push((acc << (toBits - bits)) & maxv);
  return ret;
}

function encodeSegwitV0(hrp: string, program20: Uint8Array): string {
  const words = [0, ...convertBits(program20, 8, 5)];
  const values = [...bech32HrpExpand(hrp), ...words, 0, 0, 0, 0, 0, 0];
  const polymod = bech32Polymod(values) ^ 1;
  const checksum: number[] = [];
  for (let i = 0; i < 6; i++) checksum.push((polymod >> (5 * (5 - i))) & 31);
  return `${hrp}1${[...words, ...checksum].map((d) => BECH32_CHARSET[d]).join('')}`;
}

export interface ParsedXpub {
  network: 'mainnet' | 'testnet';
  chainCode: Uint8Array;
  publicKey: Uint8Array;
}

/** Parse and validate a watch-only xpub/zpub/tpub/vpub (rejects private keys like xprv/zprv). */
export function parseWatchOnlyXpub(raw: string): ParsedXpub {
  const s = String(raw || '').trim();
  const payload = base58CheckDecode(s);
  if (payload.length !== 78) throw new Error('Invalid XPUB payload length');
  const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const version = dv.getUint32(0, false);
  const info = XPUB_VERSIONS[version];
  if (!info) throw new Error('Unsupported extended key (use xpub, zpub, tpub, or vpub)');
  const chainCode = payload.subarray(13, 45);
  const publicKey = payload.subarray(45, 78);
  decompressPubKey(publicKey);
  return { network: info.network, chainCode, publicKey };
}

function deriveChildPub(parentPub: Uint8Array, parentChain: Uint8Array, index: number): { publicKey: Uint8Array; chainCode: Uint8Array } {
  if (!Number.isInteger(index) || index < 0 || index >= 0x80000000) {
    throw new Error('Invalid non-hardened derivation index');
  }
  const data = new Uint8Array(37);
  data.set(parentPub, 0);
  new DataView(data.buffer).setUint32(33, index, false);
  const I = new Uint8Array(createHmac('sha512', parentChain).update(data).digest());
  const il = bytesToBigInt(I.subarray(0, 32));
  if (il === B0 || il >= N) throw new Error('Derived scalar out of range');
  const pt = pointAdd(pointMul(il), decompressPubKey(parentPub));
  if (!pt) throw new Error('Derived point at infinity');
  return { publicKey: compressPoint(pt), chainCode: I.subarray(32, 64) };
}

/** Derive BIP84 external receiving address (`m/.../0/<index>`) from an account-level xpub/zpub/tpub/vpub. */
export function deriveBip84Address(
  xpub: string,
  index: number,
  change = 0,
): { address: string; network: 'mainnet' | 'testnet' } {
  const parsed = parseWatchOnlyXpub(xpub);
  const branch = deriveChildPub(parsed.publicKey, parsed.chainCode, change);
  const leaf = deriveChildPub(branch.publicKey, branch.chainCode, index);
  const hash160 = ripemd160(sha256(leaf.publicKey));
  const hrp = parsed.network === 'mainnet' ? 'bc' : 'tb';
  return {
    address: encodeSegwitV0(hrp, hash160),
    network: parsed.network,
  };
}
