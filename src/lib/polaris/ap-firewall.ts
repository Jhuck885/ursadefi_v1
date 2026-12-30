import type { Verdict } from './types';

export type ApFirewallAlertInput = {
  tenantId: string;
  caseId: string;
  verdict: Verdict;
  vendorName: string;
  payoutDestination: string;
  amountMinor: number;
  currency: string;
  reasons: string[];
  receiptJti: string;
  mode: 'shadow' | 'enforce';
  verifyBaseUrl?: string;
};

const TENANT_SLUG_RE = /^[a-z0-9][a-z0-9_-]{2,63}$/;

export function buildTenantForwardingAddress(tenantId: string, domain = 'inbound.polarisone.xyz'): string {
  const clean = tenantId.trim().toLowerCase();
  if (!TENANT_SLUG_RE.test(clean)) {
    throw new Error(`Invalid tenant ID for AP Firewall forwarding address: ${tenantId}`);
  }
  return `ap+${clean}@${domain}`;
}

function formatMoney(amountMinor: number, currency: string): string {
  const major = (amountMinor / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency.toUpperCase()} ${major}`;
}

/**
 * Builds a Slack Block Kit payload for FAIL/ESCALATE AP Firewall catches with 1-click verify link
 * and Approve/Block review metadata.
 */
export function buildSlackFirewallAlert(input: ApFirewallAlertInput) {
  const baseUrl = (input.verifyBaseUrl ?? 'https://polarisone.xyz').replace(/\/+$/, '');
  const verifyUrl = `${baseUrl}/verify?jti=${encodeURIComponent(input.receiptJti)}`;
  const badge = input.verdict === 'FAIL' ? 'BLOCKED (FAIL)' : input.verdict === 'ESCALATE' ? 'REVIEW REQUIRED (ESCALATE)' : 'APPROVED (PASS)';
  const amountText = formatMoney(input.amountMinor, input.currency);
  const reasonText = input.reasons.length > 0 ? input.reasons.map((r) => `• ${r}`).join('\n') : '• Policy threshold triggered';

  return {
    text: `[PolarisOne AP Firewall · ${badge}] ${input.vendorName} (${amountText})`,
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `PolarisOne AP Firewall · ${badge}`,
          emoji: false,
        },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Vendor:*\n${input.vendorName}` },
          { type: 'mrkdwn', text: `*Amount:*\n${amountText}` },
          { type: 'mrkdwn', text: `*Destination:*\n\`${input.payoutDestination}\`` },
          { type: 'mrkdwn', text: `*Mode / Case:*\n\`${input.mode}\` · \`${input.caseId}\`` },
        ],
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Findings:*\n${reasonText}`,
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Verify Ed25519 Receipt' },
            url: verifyUrl,
          },
          {
            type: 'button',
            style: 'danger',
            text: { type: 'plain_text', text: 'Confirm Block' },
            action_id: 'polaris_firewall_block',
            value: JSON.stringify({ tenant_id: input.tenantId, case_id: input.caseId, decision: 'block' }),
          },
          {
            type: 'button',
            style: 'primary',
            text: { type: 'plain_text', text: 'Approve Escalation' },
            action_id: 'polaris_firewall_approve',
            value: JSON.stringify({ tenant_id: input.tenantId, case_id: input.caseId, decision: 'approve' }),
          },
        ],
      },
    ],
  };
}

/**
 * Builds a Microsoft Teams Adaptive Card payload for FAIL/ESCALATE AP Firewall alerts.
 */
export function buildTeamsFirewallAlert(input: ApFirewallAlertInput) {
  const baseUrl = (input.verifyBaseUrl ?? 'https://polarisone.xyz').replace(/\/+$/, '');
  const verifyUrl = `${baseUrl}/verify?jti=${encodeURIComponent(input.receiptJti)}`;
  const amountText = formatMoney(input.amountMinor, input.currency);

  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            {
              type: 'TextBlock',
              size: 'Medium',
              weight: 'Bolder',
              text: `PolarisOne AP Firewall · ${input.verdict}`,
            },
            {
              type: 'FactSet',
              facts: [
                { title: 'Vendor', value: input.vendorName },
                { title: 'Amount', value: amountText },
                { title: 'Destination', value: input.payoutDestination },
                { title: 'Mode / Case', value: `${input.mode} · ${input.caseId}` },
                { title: 'Receipt jti', value: input.receiptJti },
              ],
            },
            {
              type: 'TextBlock',
              wrap: true,
              text: input.reasons.join(' | ') || 'Flagged by PolarisOne fail-closed policy gate.',
            },
          ],
          actions: [
            {
              type: 'Action.OpenUrl',
              title: 'Verify Ed25519 Receipt',
              url: verifyUrl,
            },
          ],
        },
      },
    ],
  };
}
