import { sha256Hex } from './hash';

export type VendorMasterfileRecord = {
  tenantId: string;
  vendorId: string;
  vendorName: string;
  approvedDestinations: string[];
  approvedCurrencies: string[];
  approvedSenderDomains?: string[];
};

export type VendorLockCandidate = {
  tenantId: string;
  vendorId: string;
  vendorName: string;
  payoutDestination: string;
  currency: string;
  senderEmail?: string | null;
};

export type VendorLockFindingCode =
  | 'UNREGISTERED_BANK_COORDINATE'
  | 'CURRENCY_MISMATCH'
  | 'LOOKALIKE_SENDER_DOMAIN'
  | 'UNAPPROVED_SENDER_DOMAIN'
  | 'LOOKALIKE_VENDOR_NAME';

export type VendorLockResult = {
  verdict: 'PASS' | 'FAIL' | 'ESCALATE';
  lockedFingerprint: string;
  approvedFingerprints: string[];
  findings: Array<{ code: VendorLockFindingCode; detail: string }>;
};

const CONFUSABLES: Record<string, string> = {
  '0': 'o',
  '1': 'l',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
};

export function normalizeBankCoordinate(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s\-_]+/g, '');
}

export function normalizeSkeleton(raw: string): string {
  const lower = raw.trim().toLowerCase().replace(/rn/g, 'm');
  let out = '';
  for (const ch of lower) {
    const mapped = CONFUSABLES[ch] ?? ch;
    if (/[a-z0-9]/.test(mapped)) {
      out += mapped;
    }
  }
  return out;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function computeVendorBankFingerprint(params: {
  tenantId: string;
  vendorId: string;
  payoutDestination: string;
  currency: string;
}): string {
  const canonical = [
    params.tenantId.trim().toLowerCase(),
    params.vendorId.trim().toLowerCase(),
    normalizeBankCoordinate(params.payoutDestination),
    params.currency.trim().toUpperCase(),
  ].join('|');
  return sha256Hex(`polaris-vendor-lock-v1:${canonical}`);
}

export function extractEmailDomain(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return null;
  const domain = trimmed.slice(at + 1).replace(/[>\s]+$/g, '');
  return domain.includes('.') ? domain : null;
}

/**
 * Evaluates a payout proposal against a tenant's cryptographically locked vendor masterfile.
 * Detects bank-change BEC fraud, unregistered ACH/IBAN coordinates, and lookalike/homoglyph sender domains.
 */
export function evaluateVendorBankLock(
  masterfile: VendorMasterfileRecord,
  candidate: VendorLockCandidate,
): VendorLockResult {
  const findings: Array<{ code: VendorLockFindingCode; detail: string }> = [];

  const lockedFingerprint = computeVendorBankFingerprint({
    tenantId: candidate.tenantId,
    vendorId: candidate.vendorId,
    payoutDestination: candidate.payoutDestination,
    currency: candidate.currency,
  });

  const approvedFingerprints = masterfile.approvedDestinations.flatMap((dest) =>
    masterfile.approvedCurrencies.map((curr) =>
      computeVendorBankFingerprint({
        tenantId: masterfile.tenantId,
        vendorId: masterfile.vendorId,
        payoutDestination: dest,
        currency: curr,
      }),
    ),
  );

  const normalizedCurrency = candidate.currency.trim().toUpperCase();
  const allowedCurrencies = new Set(masterfile.approvedCurrencies.map((c) => c.trim().toUpperCase()));
  if (!allowedCurrencies.has(normalizedCurrency)) {
    findings.push({
      code: 'CURRENCY_MISMATCH',
      detail: `Currency ${normalizedCurrency} is not approved for vendor ${masterfile.vendorName}.`,
    });
  }

  if (!approvedFingerprints.includes(lockedFingerprint)) {
    findings.push({
      code: 'UNREGISTERED_BANK_COORDINATE',
      detail: `Payout destination fingerprint ${lockedFingerprint.slice(0, 12)}... does not match any verified masterfile bank coordinate for ${masterfile.vendorName}.`,
    });
  }

  const candidateNameSkel = normalizeSkeleton(candidate.vendorName);
  const masterNameSkel = normalizeSkeleton(masterfile.vendorName);
  if (
    candidate.vendorName.trim().toLowerCase() !== masterfile.vendorName.trim().toLowerCase() &&
    candidateNameSkel &&
    masterNameSkel
  ) {
    const dist = levenshtein(candidateNameSkel, masterNameSkel);
    if (dist <= 2) {
      findings.push({
        code: 'LOOKALIKE_VENDOR_NAME',
        detail: `Candidate vendor name "${candidate.vendorName}" is a close homoglyph/lookalike of "${masterfile.vendorName}" (skeleton edit distance ${dist}).`,
      });
    }
  }

  const senderDomain = extractEmailDomain(candidate.senderEmail);
  const approvedDomains = (masterfile.approvedSenderDomains ?? []).map((d) => d.trim().toLowerCase()).filter(Boolean);
  if (senderDomain && approvedDomains.length > 0 && !approvedDomains.includes(senderDomain)) {
    const senderSkel = normalizeSkeleton(senderDomain);
    const closestApproved = approvedDomains.find((d) => levenshtein(senderSkel, normalizeSkeleton(d)) <= 2);
    if (closestApproved) {
      findings.push({
        code: 'LOOKALIKE_SENDER_DOMAIN',
        detail: `Sender domain "${senderDomain}" mimics approved vendor domain "${closestApproved}" (possible BEC spoofing).`,
      });
    } else {
      findings.push({
        code: 'UNAPPROVED_SENDER_DOMAIN',
        detail: `Sender domain "${senderDomain}" is not on the verified vendor sender allowlist.`,
      });
    }
  }

  const hasHardFail = findings.some(
    (f) =>
      f.code === 'UNREGISTERED_BANK_COORDINATE' ||
      f.code === 'CURRENCY_MISMATCH' ||
      f.code === 'LOOKALIKE_SENDER_DOMAIN',
  );

  const verdict: 'PASS' | 'FAIL' | 'ESCALATE' = hasHardFail ? 'FAIL' : findings.length > 0 ? 'ESCALATE' : 'PASS';
  return {
    verdict,
    lockedFingerprint,
    approvedFingerprints,
    findings,
  };
}
