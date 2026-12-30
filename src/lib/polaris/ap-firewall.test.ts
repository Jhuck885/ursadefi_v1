import { describe, expect, it } from 'vitest';
import {
  buildSlackFirewallAlert,
  buildTeamsFirewallAlert,
  buildTenantForwardingAddress,
} from './ap-firewall';

describe('Zero-Code AP Firewall Alerts & Forwarding', () => {
  it('builds a clean tenant forwarding address and rejects invalid slugs', () => {
    expect(buildTenantForwardingAddress('ten_meridian')).toBe('ap+ten_meridian@inbound.polarisone.xyz');
    expect(() => buildTenantForwardingAddress('bad email!')).toThrow();
  });

  it('builds Slack Block Kit alert with verify URL and Block/Approve actions', () => {
    const payload = buildSlackFirewallAlert({
      tenantId: 'ten_meridian',
      caseId: 'esc_1234',
      verdict: 'FAIL',
      vendorName: 'Atlas Intermodal LLC',
      payoutDestination: 'ACH ****9910',
      amountMinor: 4680000,
      currency: 'USD',
      reasons: ['Bank coordinate mismatch against locked vendor masterfile'],
      receiptJti: 'jti_test_9910',
      mode: 'shadow',
    });

    expect(payload.text).toContain('BLOCKED (FAIL)');
    expect(payload.text).toContain('USD 46,800.00');
    const actionsBlock = payload.blocks[3] as { elements: Array<{ url?: string; action_id?: string }> };
    expect(actionsBlock.elements[0]?.url).toBe('https://polarisone.xyz/verify?jti=jti_test_9910');
    expect(actionsBlock.elements[1]?.action_id).toBe('polaris_firewall_block');
    expect(actionsBlock.elements[2]?.action_id).toBe('polaris_firewall_approve');
  });

  it('builds Microsoft Teams Adaptive Card alert with Ed25519 receipt link', () => {
    const card = buildTeamsFirewallAlert({
      tenantId: 'ten_meridian',
      caseId: 'esc_5678',
      verdict: 'ESCALATE',
      vendorName: 'Helios Industrial Supply',
      payoutDestination: 'DE89370400440532013000',
      amountMinor: 6200000,
      currency: 'EUR',
      reasons: ['Exceeds $25,000 autonomous spend cap'],
      receiptJti: 'jti_test_5678',
      mode: 'enforce',
    });

    expect(card.attachments[0]?.content.body[0]?.text).toContain('ESCALATE');
    expect(card.attachments[0]?.content.actions[0]?.url).toBe('https://polarisone.xyz/verify?jti=jti_test_5678');
  });
});
