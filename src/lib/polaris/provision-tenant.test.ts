import { describe, expect, it } from 'vitest';
import { sha256Hex } from './hash';
import {
  buildTenantProvisionPlan,
  generateTenantApiKey,
  renderProvisionSql,
  renderWelcomeKit,
} from './provision-tenant';

describe('Polaris One tenant provisioning', () => {
  it('generates high-entropy polaris_live keys matching migration 0016 constraints', () => {
    const first = generateTenantApiKey();
    const second = generateTenantApiKey();

    expect(first.rawKey).toMatch(/^polaris_live_[0-9a-f]{48}$/);
    expect(first.rawKey).not.toBe(second.rawKey);
    expect(first.keyPrefix.length).toBeGreaterThanOrEqual(4);
    expect(first.keyPrefix.length).toBeLessThanOrEqual(24);
    expect(first.keyHash).toBe(sha256Hex(first.rawKey));
    expect(first.keyHash).toHaveLength(64);
  });

  it('builds a valid plan and escapes SQL single quotes without storing raw keys', () => {
    const plan = buildTenantProvisionPlan({
      tenantId: 'ten_motorcontrols',
      companyName: "MotorControls' Industrial Supply",
      vendorName: "O'Reilly Controls LLC",
      payoutDestination: 'ACH ****4821',
      autoPayCapMinor: 1_000_000,
    });

    expect(plan.policy.policy_id).toBe('pol_motorcontrols_v1');
    expect(plan.policy.currency).toBe('USD');
    expect(plan.policy.velocity_cap_minor_24h).toBe(5_000_000);

    const sql = renderProvisionSql(plan);
    expect(sql).toContain("'MotorControls'' Industrial Supply'");
    expect(sql).toContain("'O''Reilly Controls LLC'");
    expect(sql).toContain(plan.apiKey.key_hash);
    expect(sql).not.toContain(plan.apiKey.raw_key);

    const kit = renderWelcomeKit(plan);
    expect(kit).toContain(plan.apiKey.raw_key);
    expect(kit).toContain('pol_motorcontrols_v1');
    expect(kit).toContain('pip install polaris-guard');
  });

  it('rejects invalid slugs, missing PO numbers when required, and control chars', () => {
    expect(() =>
      buildTenantProvisionPlan({
        tenantId: 'BAD SLUG!',
        companyName: 'Acme',
        vendorName: 'Vendor',
        payoutDestination: 'ACH 1234',
        autoPayCapMinor: 50_000,
      }),
    ).toThrow(/tenantId/);

    expect(() =>
      buildTenantProvisionPlan({
        tenantId: 'ten_acme',
        companyName: 'Acme',
        vendorName: 'Vendor',
        payoutDestination: 'ACH 1234',
        autoPayCapMinor: 50_000,
        requirePo: true,
      }),
    ).toThrow(/poNumber/);

    expect(() =>
      buildTenantProvisionPlan({
        tenantId: 'ten_acme',
        companyName: 'Acme\nDROP TABLE polaris_tenants;',
        vendorName: 'Vendor',
        payoutDestination: 'ACH 1234',
        autoPayCapMinor: 50_000,
      }),
    ).toThrow(/line breaks/);
  });
});
