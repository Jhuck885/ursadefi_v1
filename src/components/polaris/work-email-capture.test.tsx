/** @vitest-environment jsdom */

import { readFileSync } from 'fs';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PilotRequestForm from './PilotRequestForm';
import PolarisWorkbench from './PolarisWorkbench';
import WorkEmailCapture from './WorkEmailCapture';
import { LEAD_CAPTURE_STORAGE_KEY, LEAD_COPY } from '@/lib/polaris/lead-capture';
import { scenarioRequest } from '@/lib/polaris/fixtures';

const roots: Root[] = [];

function setNativeValue(element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

function mount(node: ReactElement): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => {
    root.render(node);
  });
  return host;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  sessionStorage.clear();
  document.body.innerHTML = '';
  vi.stubGlobal('URL', {
    createObjectURL: () => 'blob:polaris-test',
    revokeObjectURL: () => undefined,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
  );
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  for (const root of roots) {
    act(() => root.unmount());
  }
  roots.length = 0;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WorkEmailCapture', () => {
  it('renders the post-verdict strip copy and secondary submit', async () => {
    const host = mount(<WorkEmailCapture variant="verdict" receiptJti="jti_abc" sessionId="session_alpha_1" />);
    await flush();
    expect(host.textContent).toContain(LEAD_COPY.verdictHeading);
    expect(host.textContent).toContain(LEAD_COPY.submit);
    expect(host.textContent).toContain(LEAD_COPY.dismiss);
    expect(host.querySelector('.po-lead-submit')?.className).toContain('po-secondary');
    expect(host.querySelector('.po-verify')).toBeNull();
    const honeypot = host.querySelector('input[name="website"]') as HTMLInputElement;
    expect(honeypot.tabIndex).toBe(-1);
    expect(honeypot.autocomplete).toBe('new-password');
    expect(honeypot.closest('[aria-hidden="true"]')).toBeTruthy();
    expect(host.querySelector('input[name="work_email"]')?.getAttribute('autofocus')).toBeNull();
  });

  it('renders the 429 limit panel copy', async () => {
    const host = mount(<WorkEmailCapture variant="pdf_limit" sessionId="session_alpha_1" />);
    await flush();
    expect(host.querySelector('.po-lead-limit')).toBeTruthy();
    expect(host.textContent).toContain(LEAD_COPY.limitHeading);
    expect(host.textContent).toContain(LEAD_COPY.limitHelper);
  });

  it('hides after Not now and stores only dismissed', async () => {
    const host = mount(<WorkEmailCapture variant="verdict" />);
    await flush();
    const dismiss = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Not now');
    await act(async () => {
      dismiss?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(sessionStorage.getItem(LEAD_CAPTURE_STORAGE_KEY)).toBe('dismissed');
    expect(sessionStorage.getItem(LEAD_CAPTURE_STORAGE_KEY)).not.toContain('@');
    expect(host.textContent).not.toContain(LEAD_COPY.verdictHeading);
  });

  it('saves the email, focuses the confirmation line, and never stores the address', async () => {
    const host = mount(<WorkEmailCapture variant="verdict" receiptJti="jti_abc" sessionId="session_alpha_1" />);
    await flush();
    const input = host.querySelector('input[name="work_email"]') as HTMLInputElement;
    await act(async () => {
      setNativeValue(input, 'ap@example.com');
    });
    const form = host.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flush();
    expect(sessionStorage.getItem(LEAD_CAPTURE_STORAGE_KEY)).toBe('saved');
    expect(JSON.stringify(sessionStorage)).not.toContain('ap@example.com');
    expect(host.textContent).toContain(LEAD_COPY.saved);
    const saved = host.querySelector('.po-lead-saved') as HTMLElement;
    expect(saved.getAttribute('role')).toBe('status');
    expect(document.activeElement).toBe(saved);
    const posted = vi.mocked(fetch).mock.calls[0];
    expect(String(posted[0])).toBe('/api/v1/polaris/leads');
    const payload = JSON.parse(String((posted[1] as RequestInit).body));
    expect(payload.work_email).toBe('ap@example.com');
    expect(payload).not.toHaveProperty('verdict');
    expect(payload).not.toHaveProperty('source_path');
  });

  it('keeps keyboard order input, Request follow-up, Not now, then the pilot link', async () => {
    const host = mount(<WorkEmailCapture variant="verdict" />);
    await flush();
    const focusable = [...host.querySelectorAll<HTMLElement>('input, button, a')].filter((el) => el.tabIndex >= 0);
    expect(focusable.map((el) => el.getAttribute('name') || el.textContent)).toEqual([
      'work_email',
      'Request follow-up',
      'Not now',
      LEAD_COPY.pilotLink,
    ]);
  });
});

describe('PilotRequestForm session flag', () => {
  it('writes dismissed after a successful pilot request and never stores the email', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: true, requestId: 'req_1' }), { status: 201 })),
    );
    const host = mount(<PilotRequestForm />);
    const set = (id: string, value: string) => {
      const el = host.querySelector(`#${id}`) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
      setNativeValue(el, value);
    };
    await act(async () => {
      set('pilot-company', 'Northwind Goods');
      set('pilot-email', 'ap@example.com');
      set('pilot-volume', '500-5,000');
    });
    await act(async () => {
      host.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flush();
    expect(sessionStorage.getItem(LEAD_CAPTURE_STORAGE_KEY)).toBe('dismissed');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('ap@example.com');
  });
});

describe('PolarisWorkbench capture placement', () => {
  const policy = {
    policy_id: 'pol_demo_7f3a9c2e',
    rules_version: 'polaris-rules-v1.0.0',
    approved_vendor_name: 'Northwind',
    payout_destination: 'rDest',
    currency: 'USD',
    po_number: 'PO-1',
    po_amount_minor: 1000,
    auto_pay_cap_minor: 1000,
    velocity_cap_minor_24h: 1000,
    velocity_used_minor_24h: 0,
    server_bound: true,
  };

  const receipt = {
    verdict: 'PASS',
    verdict_id: 'vd_1',
    policy_id: policy.policy_id,
    policy_hash: 'sha256:abc',
    invoice_hash: 'sha256:def',
    tenant_id: 'ten_demo',
    payout_destination: 'rDest',
    amount_minor: 1000,
    currency: 'USD',
    jti: 'jti_workbench01',
    ttl_seconds: 600,
    expires_at: new Date(Date.now() + 600_000).toISOString(),
    signed_at: new Date().toISOString(),
    latency_ms: 12,
    rules_version: policy.rules_version,
    model_pins_hash: 'sha256:pins',
    layers: { l1_ms: 4, l2_ms: null },
    consensus: null,
    checks: [
      { id: 'vendor_payout', name: 'Vendor & Payout Match', layer: 'L1', status: 'PASS', evidence: ['ok'] },
      { id: 'po_math', name: 'PO & Line-Item Math', layer: 'L1', status: 'PASS', evidence: ['ok'] },
      { id: 'duplicate', name: 'Duplicate Check', layer: 'L1', status: 'PASS', evidence: ['ok'] },
      { id: 'spend_cap', name: 'Spend Cap', layer: 'L1', status: 'PASS', evidence: ['ok'] },
      { id: 'document_integrity', name: 'Document Integrity Consensus', layer: 'L2', status: 'PASS', evidence: ['ok'] },
    ],
    reasons: ['Invoice matches the buyer policy.'],
    document_invoice: null,
  };

  it('shows the post-verdict strip only after a verdict, below the receipt bar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/policies/')) return new Response(JSON.stringify(policy), { status: 200 });
        return new Response(JSON.stringify(receipt), { status: 200 });
      }),
    );
    const host = mount(<PolarisWorkbench />);
    await flush();
    await flush();
    expect(host.textContent).not.toContain(LEAD_COPY.verdictHeading);
    const verify = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Verify Invoice'));
    await act(async () => {
      verify?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await flush();
    await flush();
    expect(host.textContent).toContain('PASS');
    expect(host.textContent).toContain(LEAD_COPY.verdictHeading);
    const receiptBar = host.querySelector('.po-receipt');
    const strip = host.querySelector('.po-lead');
    expect(receiptBar && strip && receiptBar.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.textContent).toContain('Proof');
  });

  it('shows the limit panel for an uploaded-PDF 429 and never for a scenario 429', async () => {
    const source = readFileSync('src/components/polaris/PolarisWorkbench.tsx', 'utf8');
    expect(source).toContain("phase === 'error' && source === 'upload' && panelError?.title === LEAD_COPY.limitBannerTitle");
    expect(source).toContain('variant="pdf_limit"');
    expect(source).toContain('LEAD_COPY.limitBannerBody');
    expect(source).not.toContain('wait a few minutes before uploading another PDF');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/policies/')) return new Response(JSON.stringify(policy), { status: 200 });
        return new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 });
      }),
    );

    const scenarioHost = mount(<PolarisWorkbench />);
    await flush();
    await flush();
    const scenarioVerify = [...scenarioHost.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Verify Invoice'),
    );
    await act(async () => {
      scenarioVerify?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await flush();
    await flush();
    expect(scenarioHost.textContent).toContain(LEAD_COPY.limitBannerTitle);
    expect(scenarioHost.textContent).toContain(LEAD_COPY.limitBannerBody);
    expect(scenarioHost.textContent).not.toContain(LEAD_COPY.limitHeading);
    expect(scenarioHost.querySelector('.po-lead-limit')).toBeNull();

    const uploadHost = mount(<PolarisWorkbench />);
    await flush();
    await flush();
    const fileInput = uploadHost.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['%PDF-1.4 uploaded'], 'invoice.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', {
      configurable: true,
      value: async () => new TextEncoder().encode('%PDF-1.4 uploaded').buffer,
    });
    await act(async () => {
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flush();
    await flush();
    const uploadVerify = [...uploadHost.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Verify Invoice'),
    );
    expect(uploadVerify?.hasAttribute('disabled')).toBe(false);
    await act(async () => {
      uploadVerify?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await flush();
    await flush();
    expect(uploadHost.textContent).toContain(LEAD_COPY.limitBannerTitle);
    expect(uploadHost.textContent).toContain(LEAD_COPY.limitHeading);
    const banner = uploadHost.querySelector('.po-banner-error');
    const panel = uploadHost.querySelector('.po-lead-limit');
    const proof = uploadHost.querySelector('[aria-label="Proof"]');
    expect(banner && panel && banner.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel && proof && panel.compareDocumentPosition(proof) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(uploadVerify?.hasAttribute('disabled')).toBe(false);
    expect(scenarioRequest('clean')).toBeTruthy();
  });
});
