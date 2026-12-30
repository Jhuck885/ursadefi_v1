import { describe, expect, it } from 'vitest';
import { computeVendorBankFingerprint, evaluateVendorBankLock } from './vendor-lock';

const MASTERFILE = {
  tenantId: 'ten_meridian',
  vendorId: 'ven_helios',
  vendorName: 'Helios Components Inc',
  approvedDestinations: ['DE89 3704 0044 0532 0130 00'],
  approvedCurrencies: ['USD', 'EUR'],
  approvedSenderDomains: ['helios-components.com'],
};

describe('Vendor Bank-Change Lock (Masterfile Firewall)', () => {
  it('passes verified bank coordinates with spacing normalization', () => {
    const res = evaluateVendorBankLock(MASTERFILE, {
      tenantId: 'ten_meridian',
      vendorId: 'ven_helios',
      vendorName: 'Helios Components Inc',
      payoutDestination: 'de89370400440532013000',
      currency: 'USD',
      senderEmail: 'billing@helios-components.com',
    });
    expect(res.verdict).toBe('PASS');
    expect(res.findings).toHaveLength(0);
    expect(res.lockedFingerprint).toBe(
      computeVendorBankFingerprint({
        tenantId: 'ten_meridian',
        vendorId: 'ven_helios',
        payoutDestination: 'DE89 3704 0044 0532 0130 00',
        currency: 'USD',
      }),
    );
  });

  it('fails closed on unregistered bank-change IBAN', () => {
    const res = evaluateVendorBankLock(MASTERFILE, {
      tenantId: 'ten_meridian',
      vendorId: 'ven_helios',
      vendorName: 'Helios Components Inc',
      payoutDestination: 'DE89370400440532013099',
      currency: 'USD',
      senderEmail: 'billing@helios-components.com',
    });
    expect(res.verdict).toBe('FAIL');
    expect(res.findings.some((f) => f.code === 'UNREGISTERED_BANK_COORDINATE')).toBe(true);
  });

  it('fails closed on lookalike homoglyph BEC sender domain (he1ios-components.com)', () => {
    const res = evaluateVendorBankLock(MASTERFILE, {
      tenantId: 'ten_meridian',
      vendorId: 'ven_helios',
      vendorName: 'Helios Components Inc',
      payoutDestination: 'DE89370400440532013000',
      currency: 'USD',
      senderEmail: 'ar@he1ios-components.com',
    });
    expect(res.verdict).toBe('FAIL');
    expect(res.findings.some((f) => f.code === 'LOOKALIKE_SENDER_DOMAIN')).toBe(true);
  });

  it('escalates unapproved third-party sender domain when bank coordinates match', () => {
    const res = evaluateVendorBankLock(MASTERFILE, {
      tenantId: 'ten_meridian',
      vendorId: 'ven_helios',
      vendorName: 'Helios Components Inc',
      payoutDestination: 'DE89370400440532013000',
      currency: 'USD',
      senderEmail: 'finance@random-factoring-co.org',
    });
    expect(res.verdict).toBe('ESCALATE');
    expect(res.findings.some((f) => f.code === 'UNAPPROVED_SENDER_DOMAIN')).toBe(true);
  });
});
