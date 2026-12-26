'use client';

import { useState } from 'react';
import { DEMO_SANDBOX_KEY } from '@/lib/polaris/demo-public';
import { scenarioRequest } from '@/lib/polaris/fixtures';

type VerifyResult = {
  valid_signature: boolean;
  expired: boolean;
  usable?: boolean;
  key_id: string;
  alg: string;
  public_key_base64?: string;
  signed_fields?: readonly string[];
  verdict: string;
  verdict_id?: string;
  jti?: string;
  policy_id?: string;
  policy_hash?: string;
  invoice_hash?: string;
  amount_minor?: number;
  currency?: string;
  payout_destination?: string;
  expires_at?: string;
  detail: string;
  error?: string;
  message?: string;
};

export default function ReceiptVerifierClient() {
  const [rawJson, setRawJson] = useState<string>('');
  const [loadingSample, setLoadingSample] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const verifyPayload = async (jsonText: string) => {
    setVerifying(true);
    setErrorMsg(null);
    setResult(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      setErrorMsg('Receipt input must be valid JSON.');
      setVerifying(false);
      return;
    }

    try {
      const res = await fetch('/api/v1/polaris/receipts/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = (await res.json()) as VerifyResult;
      if (!res.ok && data.error) {
        setErrorMsg(data.message ?? data.detail ?? `Verification failed (${res.status}).`);
      } else {
        setResult(data);
      }
    } catch {
      setErrorMsg('Unable to reach /api/v1/polaris/receipts/verify.');
    } finally {
      setVerifying(false);
    }
  };

  const loadSampleReceipt = async () => {
    setLoadingSample(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/polaris/verify', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(scenarioRequest('clean')),
      });
      const receipt = await res.json();
      const formatted = JSON.stringify(receipt, null, 2);
      setRawJson(formatted);
      await verifyPayload(formatted);
    } catch {
      setErrorMsg('Failed to fetch a live sample receipt.');
    } finally {
      setLoadingSample(false);
    }
  };

  const tamperAmount = () => {
    setErrorMsg(null);
    try {
      const obj = JSON.parse(rawJson) as Record<string, unknown>;
      const prev = typeof obj.amount_minor === 'number' ? obj.amount_minor : 0;
      obj.amount_minor = prev + 10_000;
      const tampered = JSON.stringify(obj, null, 2);
      setRawJson(tampered);
      void verifyPayload(tampered);
    } catch {
      setErrorMsg('Load or paste a valid receipt JSON before testing tamper detection.');
    }
  };

  return (
    <div className="po-sub-grid">
      <section className="po-card">
        <div className="po-card-head">
          <h2 className="po-title">Signed Receipt JSON</h2>
          <span className="po-tag">Zero-Auth Public Endpoint</span>
        </div>
        <p className="po-help" style={{ marginBottom: 10 }}>
          Paste any Polaris One receipt JSON from <span className="po-mono">/api/v1/polaris/verify</span> or{' '}
          <span className="po-mono">/api/v1/polaris/scan</span>, or mint a fresh Ed25519 receipt right now.
        </p>

        <div className="po-hero-ctas" style={{ marginTop: 0, marginBottom: 10 }}>
          <button type="button" className="po-cta-primary" disabled={loadingSample} onClick={() => void loadSampleReceipt()}>
            {loadingSample ? 'Minting Signed Receipt…' : 'Load Live Signed Receipt'}
          </button>
          <button type="button" className="po-cta-secondary" disabled={!rawJson.trim() || verifying} onClick={tamperAmount}>
            Tamper Amount (+$100)
          </button>
        </div>

        <label htmlFor="po-receipt-json" className="po-micro">
          Receipt Payload (JSON)
        </label>
        <textarea
          id="po-receipt-json"
          className="po-verify-textarea po-mono"
          rows={15}
          placeholder='{"verdict":"PASS","verdict_id":"...","key_id":"ed25519_polaris_demo_v1","ed25519_signature":"..."}'
          value={rawJson}
          onChange={(e) => setRawJson(e.target.value)}
        />

        <div className="po-action" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="po-verify"
            disabled={!rawJson.trim() || verifying}
            onClick={() => void verifyPayload(rawJson)}
          >
            {verifying ? <span className="po-spin" aria-hidden="true" /> : null}
            Verify Ed25519 Receipt
          </button>
        </div>
      </section>

      <section className="po-card" aria-live="polite">
        <div className="po-card-head">
          <h2 className="po-title">Cryptographic Proof Inspection</h2>
          <span className="po-tag">Ed25519 · 22 Canonical Fields</span>
        </div>

        {errorMsg ? (
          <div className="po-banner-fail" style={{ marginTop: 12 }}>
            <div className="po-banner-head">
              <span className="po-badge-fail">INVALID INPUT</span>
              <span className="po-fail-word">Cannot Verify</span>
            </div>
            <p className="po-help" style={{ color: '#fecaca', marginTop: 6 }}>{errorMsg}</p>
          </div>
        ) : null}

        {result ? (
          <div style={{ marginTop: 12 }}>
            <div className={result.valid_signature ? (result.expired ? 'po-banner-escalate' : 'po-banner-pass') : 'po-banner-fail'}>
              <div className="po-banner-head">
                <span className={result.valid_signature ? (result.expired ? 'po-badge-escalate' : 'po-badge-pass') : 'po-badge-fail'}>
                  {result.valid_signature ? (result.expired ? 'VALID · EXPIRED' : 'SIGNATURE VALID') : 'TAMPERED / INVALID'}
                </span>
                <span className={result.valid_signature ? (result.expired ? 'po-escalate-word' : 'po-pass-word') : 'po-fail-word'}>
                  {result.valid_signature ? 'Authentic Polaris One Receipt' : 'Ed25519 Verification Failed'}
                </span>
              </div>
              <p className="po-help" style={{ marginTop: 6 }}>{result.detail}</p>
            </div>

            <dl className="po-kv-list" style={{ marginTop: 14 }}>
              <div><dt>Key ID</dt><dd className="po-mono">{result.key_id}</dd></div>
              <div><dt>Algorithm</dt><dd className="po-mono">{result.alg}</dd></div>
              <div><dt>Verdict</dt><dd className="po-mono">{result.verdict}</dd></div>
              <div><dt>Verdict ID</dt><dd className="po-mono">{result.verdict_id ?? '—'}</dd></div>
              <div><dt>Single-Use JTI</dt><dd className="po-mono">{result.jti ?? '—'}</dd></div>
              <div><dt>Expires At</dt><dd className="po-mono">{result.expires_at ?? '—'}</dd></div>
              <div><dt>Destination</dt><dd className="po-mono">{result.payout_destination ?? '—'}</dd></div>
              <div><dt>Policy Hash</dt><dd className="po-mono">{result.policy_hash ?? '—'}</dd></div>
              <div><dt>Invoice Hash</dt><dd className="po-mono">{result.invoice_hash ?? '—'}</dd></div>
              <div><dt>Public Key (Base64)</dt><dd className="po-mono">{result.public_key_base64 ?? '—'}</dd></div>
            </dl>
          </div>
        ) : (
          <div style={{ marginTop: 14 }}>
            <p className="po-help">
              Every Polaris One verdict returns a canonical JSON payload signed over 22 immutable fields (
              <span className="po-mono">verdict</span>, <span className="po-mono">amount_minor</span>,{' '}
              <span className="po-mono">currency</span>, <span className="po-mono">payout_destination</span>,{' '}
              <span className="po-mono">policy_hash</span>, <span className="po-mono">invoice_hash</span>,{' '}
              <span className="po-mono">jti</span>, <span className="po-mono">expires_at</span>). Click{' '}
              <strong>Load Live Signed Receipt</strong> to verify one live, then click{' '}
              <strong>Tamper Amount</strong> to confirm any mutation fails immediately.
            </p>
            <p className="po-micro po-amber" style={{ marginTop: 14 }}>CLI / API VERIFICATION</p>
            <pre className="po-code po-mono">
{`curl -s -X POST https://polarisone.xyz/api/v1/polaris/receipts/verify \\
  -H 'Content-Type: application/json' \\
  -d @receipt.json`}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
