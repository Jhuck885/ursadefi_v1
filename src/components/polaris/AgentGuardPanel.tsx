'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AGENT_SCENARIOS,
  type AgentEscalationView,
  type AgentScenarioId,
  type EnforcementMode,
} from '@/lib/polaris/agent-scenarios';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY } from '@/lib/polaris/demo-public';
import { bytesToBase64 } from '@/lib/polaris/fixtures';
import { formatMoney } from '@/lib/polaris/money';
import type { Receipt, Verdict } from '@/lib/polaris/types';

type ScanResponse = {
  receipt: Receipt;
  vlm: {
    model_id: string;
    source?: string;
    license?: string;
    confidence: number;
    visual_claim_mismatch?: boolean;
    human_review_summary?: string;
    latency_ms?: number;
  };
  mode: EnforcementMode;
  allowed_to_execute: boolean;
  escalation_case: AgentEscalationView | null;
};

type VlmHealthResponse = {
  configured: boolean;
  healthy: boolean;
  model_id: string;
  license: string;
  mode: string;
  gateway_vision_model?: string;
  detail: string;
};

function formatSourceLabel(source?: string, modelId?: string): string {
  if (source === 'polaris_vlm_service') return `Self-Hosted Gemma 4 (${modelId ?? 'gemma-4'})`;
  if (source === 'gateway_vision_model') return `LIVE Vision AI · ${modelId ?? 'google/gemini-3-flash'}`;
  if (source === 'fail_closed_fallback') return `Fail-Closed Escalation (${modelId ?? 'VLM'})`;
  return 'Deterministic Preset Fixture (no AI credits used)';
}

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `vlm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function verdictBannerClass(verdict: Verdict): string {
  if (verdict === 'PASS') return 'po-banner-pass';
  if (verdict === 'FAIL') return 'po-banner-fail';
  return 'po-banner-escalate';
}

function verdictBadgeClass(verdict: Verdict): string {
  if (verdict === 'PASS') return 'po-badge-pass';
  if (verdict === 'FAIL') return 'po-badge-fail';
  return 'po-badge-escalate';
}

function verdictWordClass(verdict: Verdict): string {
  if (verdict === 'PASS') return 'po-pass-word';
  if (verdict === 'FAIL') return 'po-fail-word';
  return 'po-escalate-word';
}

export default function AgentGuardPanel() {
  const [selected, setSelected] = useState<AgentScenarioId>('sf_refund_escalate');
  const [mode, setMode] = useState<EnforcementMode>('enforce');
  const [upload, setUpload] = useState<{ name: string; mediaType: string; base64: string; previewUrl?: string } | null>(null);
  const [counterparty, setCounterparty] = useState<string>(AGENT_SCENARIOS[2]?.counterparty ?? 'Acme Enterprise Corp');
  const [destination, setDestination] = useState<string>(AGENT_SCENARIOS[2]?.destination ?? 'STRIPE-CUST-88412');
  const [amountInput, setAmountInput] = useState<string>('1450.00');
  const [claimSummary, setClaimSummary] = useState<string>(AGENT_SCENARIOS[2]?.claim_summary ?? '');
  const [claimEdited, setClaimEdited] = useState<boolean>(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cases, setCases] = useState<AgentEscalationView[]>([]);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [flywheelNotice, setFlywheelNotice] = useState<string | null>(null);
  const [vlmHealth, setVlmHealth] = useState<VlmHealthResponse | null>(null);
  const [vlmWarming, setVlmWarming] = useState<boolean>(true);
  const sessionRef = useRef<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectScenario = (item: (typeof AGENT_SCENARIOS)[number]) => {
    setSelected(item.id);
    setCounterparty(item.counterparty);
    setDestination(item.destination);
    setAmountInput((item.amount_minor / 100).toFixed(2));
    setClaimSummary(item.claim_summary);
    setClaimEdited(false);
    setUpload(null);
    setResult(null);
    setErrorMsg(null);
  };

  const loadEscalations = useCallback(async (sid: string) => {
    try {
      const res = await fetch('/api/v1/polaris/escalations', {
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'X-Polaris-Demo-Session': sid,
        },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { cases?: AgentEscalationView[] };
      if (Array.isArray(data.cases)) setCases(data.cases);
    } catch {
      // Ignore transient poll errors in demo sandbox
    }
  }, []);

  useEffect(() => {
    const sid = createSessionId();
    sessionRef.current = sid;
    void loadEscalations(sid);
    void fetch('/api/v1/polaris/vlm-health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: VlmHealthResponse | null) => {
        if (data) setVlmHealth(data);
      })
      .catch(() => null)
      .finally(() => setVlmWarming(false));
  }, [loadEscalations]);

  const scenario = AGENT_SCENARIOS.find((s) => s.id === selected) ?? AGENT_SCENARIOS[0];

  const onFileSelected = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Upload a PNG, JPG, or WebP screenshot of an ERP, CRM, or payment screen.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErrorMsg('Screenshot must be under 3 MB for the public demo.');
      return;
    }
    void file.arrayBuffer().then((buf) => {
      const base64 = bytesToBase64(new Uint8Array(buf));
      setUpload({
        name: file.name,
        mediaType: file.type,
        base64,
        previewUrl: `data:${file.type};base64,${base64}`,
      });
      setErrorMsg(null);
      setResult(null);
    });
  };

  const generateSampleScreenshot = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 680;
    canvas.height = 380;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0e1015';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#fb8b1e';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
    ctx.fillStyle = '#fb8b1e';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(`${scenario.source_system} · TRANSACTION DOCUMENT`, 30, 52);
    ctx.fillStyle = '#9ca3af';
    ctx.font = '14px monospace';
    ctx.fillText(`ACTION: ${scenario.action_type} (${scenario.domain})`, 30, 86);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`Counterparty: ${scenario.counterparty}`, 30, 140);
    ctx.fillText(`Payout Destination: ${scenario.destination}`, 30, 182);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(`Authorized Total: ${formatMoney(scenario.amount_minor, scenario.currency)}`, 30, 234);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '14px sans-serif';
    ctx.fillText(`Summary: ${scenario.claim_summary.slice(0, 74)}`, 30, 286);
    ctx.fillStyle = '#9ca3af';
    ctx.font = '12px monospace';
    ctx.fillText('ERP LEDGER SNAPSHOT · DOC STATUS: ISSUED · AUDIT LOG ENABLED', 30, 336);
    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    setUpload({
      name: `${scenario.id}-screen.png`,
      mediaType: 'image/png',
      base64,
      previewUrl: dataUrl,
    });
    setErrorMsg(null);
    setResult(null);
  };

  const runScan = async () => {
    if (running) return;
    const parsedDollars = Number.parseFloat(amountInput);
    if (!Number.isFinite(parsedDollars) || parsedDollars <= 0) {
      setErrorMsg('Enter a valid transaction amount in USD.');
      return;
    }
    const parsedAmountMinor = Math.round(parsedDollars * 100);
    setRunning(true);
    setErrorMsg(null);
    setFlywheelNotice(null);
    const sid = sessionRef.current || createSessionId();
    sessionRef.current = sid;

    try {
      const payload = {
        policy_id: DEMO_POLICY_ID,
        idempotency_key: `demo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        domain: scenario.domain,
        source_system: scenario.source_system,
        agent_id: scenario.agent_id,
        action_type: scenario.action_type,
        counterparty: counterparty.trim() || scenario.counterparty,
        destination: destination.trim() || scenario.destination,
        amount_minor: parsedAmountMinor,
        currency: scenario.currency,
        claim_summary: claimSummary.trim() || scenario.claim_summary,
        mode,
        scenario_id: upload || claimEdited ? undefined : scenario.id,
        visual_artifacts: upload
          ? [{ artifact_id: 'upload_1', media_type: upload.mediaType, content_base64: upload.base64, source_label: upload.name }]
          : claimEdited
            ? []
            : [{ artifact_id: 'fixture_screen', media_type: 'image/png', content_base64: 'iVBORw0KGgo=', source_label: scenario.source_system }],
      };

      const res = await fetch('/api/v1/polaris/scan', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'X-Polaris-Demo-Session': sid,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as ScanResponse & { message?: string };
      if (!res.ok || !data.receipt) {
        setErrorMsg(data.message ?? `Scan failed (${res.status}).`);
      } else {
        setResult(data);
        await loadEscalations(sid);
      }
    } catch {
      setErrorMsg('Unable to reach /api/v1/polaris/scan.');
    } finally {
      setRunning(false);
    }
  };

  const resolveCase = async (caseId: string, decision: 'APPROVED' | 'REJECTED') => {
    setResolvingId(caseId);
    setFlywheelNotice(null);
    const sid = sessionRef.current;
    try {
      const res = await fetch(`/api/v1/polaris/escalations/${encodeURIComponent(caseId)}/resolve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'X-Polaris-Demo-Session': sid,
        },
        body: JSON.stringify({
          decision,
          reviewer_id: 'demo_human_approver',
          reviewer_notes: decision === 'APPROVED' ? 'Verified visually by human reviewer.' : 'Rejected after visual audit.',
        }),
      });
      if (res.ok) {
        setFlywheelNotice(
          `Case ${caseId} marked ${decision} and logged to the Gemma 4 retraining flywheel.`,
        );
        await loadEscalations(sid);
      }
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="po-work">
      <div className="po-col">
        <section className="po-card">
          <div className="po-card-head">
            <h2 className="po-title">Agentic Vision Guard · Live Multimodal Gemma 4</h2>
            <span className="po-tag">
              {vlmWarming
                ? 'Warming Gemma 4 GPU…'
                : vlmHealth?.configured
                  ? `${vlmHealth.model_id} · ${vlmHealth.healthy ? 'GPU Online' : 'Fail-Closed'}`
                  : 'google/gemini-3-flash Live Vision'}
            </span>
          </div>
          <p className="po-help">
            {vlmHealth?.configured
              ? vlmHealth.healthy
                ? 'Self-hosted Apache 2.0 Gemma 4 E4B QLoRA is online. Preset clicks run deterministic L1 checks; attaching or generating a screenshot runs live Gemma 4 VLM verification against your editable claim.'
                : 'Self-hosted Gemma 4 endpoint is unreachable right now; live screenshot scans fail closed to ESCALATE for human review.'
              : 'Preset buttons run deterministic L1 checks; attaching or generating a real screenshot runs live Vision AI verification against your editable agent claim below.'}
          </p>
        </section>

        <div>
          <p className="po-micro">Enterprise Agentic Scenario</p>
          <div className="po-agent-scenarios" role="radiogroup" aria-label="Enterprise Agentic Scenarios">
            {AGENT_SCENARIOS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected === item.id}
                className="po-scenario"
                onClick={() => selectScenario(item)}
              >
                <span className="po-scenario-title">{item.title}</span>
                <span className="po-scenario-sub">{item.subtitle}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="po-drop">
          {upload ? (
            <div className="po-file">
              <span className="po-mono">{upload.name} · live Vision AI enabled</span>
              <button type="button" className="po-text-btn" onClick={() => setUpload(null)}>
                Remove
              </button>
            </div>
          ) : (
            <>
              <span>
                Attach an ERP/CRM/payment screenshot for live Vision AI{' '}
                <span className="po-help">(PNG/JPG/WebP up to 3 MB, or generate a real sample screen to test tampering/mismatch).</span>
              </span>
              <div className="po-drop-actions">
                <button type="button" className="po-text-btn" onClick={generateSampleScreenshot}>
                  Sample Screen
                </button>
                <button type="button" className="po-text-btn" onClick={() => fileInputRef.current?.click()}>
                  Choose Image
                </button>
              </div>
            </>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const next = e.target.files?.[0];
              if (next) onFileSelected(next);
              e.target.value = '';
            }}
          />
        </div>

        {upload?.previewUrl ? (
          <section className="po-card" aria-label="Uploaded visual evidence preview">
            <p className="po-micro po-amber">ATTACHED VISUAL EVIDENCE (SCANNED BY VISION AI)</p>
            <img
              src={upload.previewUrl}
              alt={upload.name}
              style={{ width: '100%', maxHeight: 220, objectFit: 'contain', marginTop: 8, background: '#07080a', border: '1px solid #252935' }}
            />
          </section>
        ) : null}

        <section className="po-card">
          <div className="po-card-head">
            <h2 className="po-title">Agent Transaction Claim (Editable)</h2>
            <span className="po-mono">{scenario.source_system} · {scenario.action_type}</span>
          </div>
          <div className="po-form" style={{ marginTop: 8 }}>
            <div className="po-form-row">
              <div className="po-field">
                <label htmlFor="ag-counterparty">Counterparty</label>
                <input
                  id="ag-counterparty"
                  type="text"
                  value={counterparty}
                  onChange={(e) => {
                    setCounterparty(e.target.value);
                    setClaimEdited(true);
                    setResult(null);
                  }}
                />
              </div>
              <div className="po-field">
                <label htmlFor="ag-destination">Payout Destination / IBAN</label>
                <input
                  id="ag-destination"
                  type="text"
                  value={destination}
                  onChange={(e) => {
                    setDestination(e.target.value);
                    setClaimEdited(true);
                    setResult(null);
                  }}
                />
              </div>
            </div>
            <div className="po-form-row">
              <div className="po-field">
                <label htmlFor="ag-amount">Amount ({scenario.currency})</label>
                <input
                  id="ag-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setClaimEdited(true);
                    setResult(null);
                  }}
                />
              </div>
              <div className="po-field">
                <label htmlFor="ag-summary">Claim Summary</label>
                <input
                  id="ag-summary"
                  type="text"
                  value={claimSummary}
                  onChange={(e) => {
                    setClaimSummary(e.target.value);
                    setClaimEdited(true);
                    setResult(null);
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="po-card">
          <div className="po-card-head">
            <h2 className="po-title">Guardrail Mode</h2>
            <div className="po-tabs">
              <button type="button" className="po-tab" aria-selected={mode === 'enforce'} onClick={() => setMode('enforce')}>
                Enforce Gate
              </button>
              <button type="button" className="po-tab" aria-selected={mode === 'shadow'} onClick={() => setMode('shadow')}>
                Shadow Monitor
              </button>
            </div>
          </div>
          <p className="po-help">
            {mode === 'enforce'
              ? 'Blocks FAIL and pauses ESCALATE transactions until a human reviewer approves.'
              : 'Monitors and logs verdicts + escalations alongside your existing SAP/Salesforce workflow without blocking.'}
          </p>
        </section>

        <div className="po-action">
          <button type="button" className="po-verify" disabled={running} onClick={() => void runScan()}>
            {running ? <span className="po-spin" aria-hidden="true" /> : null}
            {running ? 'Scanning with Polaris-VLM…' : 'Scan Agentic Transaction'}
          </button>
        </div>
      </div>

      <div className="po-col">
        <section
          className={`po-banner ${result ? verdictBannerClass(result.receipt.verdict) : errorMsg ? 'po-banner-error' : 'po-banner-ready'}`}
          aria-live="assertive"
        >
          {result ? (
            <>
              <span className={`po-badge ${verdictBadgeClass(result.receipt.verdict)}`}>
                {result.receipt.verdict === 'PASS' ? '✓ PASS' : result.receipt.verdict === 'FAIL' ? '✕ FAIL' : '⚑ ESCALATE'}
              </span>
              <div>
                <p className={`po-verdict-word ${verdictWordClass(result.receipt.verdict)}`}>{result.receipt.verdict}</p>
                <p className="po-action-line">
                  {result.allowed_to_execute
                    ? result.mode === 'shadow' && result.receipt.verdict !== 'PASS'
                      ? 'Shadow Monitor: logged violation/escalation (execution unblocked)'
                      : 'Execution cleared by Polaris-VLM + Policy Gate'
                    : result.receipt.verdict === 'FAIL'
                      ? 'Blocked immediately before execution'
                      : 'Paused & routed to Human Escalation Queue'}
                </p>
                <p className="po-reason">{result.receipt.reasons[0]}</p>
                <p className="po-meta po-mono">
                  {formatSourceLabel(result.vlm.source, result.vlm.model_id)} · confidence {(result.vlm.confidence * 100).toFixed(0)}% · {result.receipt.latency_ms} ms
                </p>
                <p className="po-meta po-mono">
                  Receipt {result.receipt.verdict_id} · Ed25519 verified
                </p>
              </div>
            </>
          ) : errorMsg ? (
            <div>
              <p className="po-micro">Scan error</p>
              <p className="po-action-line">{errorMsg}</p>
            </div>
          ) : (
            <div>
              <p className="po-micro">Ready</p>
              <p className="po-action-line">Select an SAP, Salesforce, or browser-agent scenario and click Scan.</p>
            </div>
          )}
        </section>

        {result ? (
          <section className="po-card">
            <h2 className="po-title">Verification Checks</h2>
            <table className="po-table">
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Status</th>
                  <th>Evidence</th>
                  <th>Layer</th>
                </tr>
              </thead>
              <tbody>
                {result.receipt.checks.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td>
                      <span className={`po-status-pill ${row.status === 'PASS' ? 'po-st-pass' : row.status === 'FAIL' ? 'po-st-fail' : 'po-st-flag'}`}>
                        {row.status}
                      </span>
                    </td>
                    <td>
                      {row.evidence.map((line) => (
                        <div key={line} className="po-mono">{line}</div>
                      ))}
                    </td>
                    <td className="po-micro">{row.layer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        <section className="po-card" aria-label="Human Escalation Queue">
          <div className="po-card-head">
            <h2 className="po-title">Human Escalation Queue</h2>
            <span className="po-tag">{cases.filter((c) => c.status === 'PENDING').length} pending</span>
          </div>
          <p className="po-help">
            Escalated AI agent transactions pause here for human sign-off. Every decision feeds the Gemma 4 LoRA training flywheel.
          </p>
          {flywheelNotice ? <p className="po-form-ok" style={{ marginTop: 8, fontSize: 13 }}>{flywheelNotice}</p> : null}
          {cases.length === 0 ? (
            <p className="po-help" style={{ marginTop: 8 }}>
              No escalated cases in this session yet. Run &ldquo;Salesforce High Refund&rdquo; or upload a screenshot to trigger an escalation.
            </p>
          ) : (
            <div className="po-esc-list">
              {cases.map((item) => (
                <div key={item.case_id} className="po-esc-item">
                  <div className="po-card-head">
                    <span className="po-mono">
                      {item.domain} · {item.counterparty} · {formatMoney(item.amount_minor, item.currency)}
                    </span>
                    <span className={`po-status-pill ${item.status === 'APPROVED' ? 'po-st-pass' : item.status === 'REJECTED' ? 'po-st-fail' : 'po-st-flag'}`}>
                      {item.status}
                    </span>
                  </div>
                  <p className="po-reason">{item.summary}</p>
                  {item.status === 'PENDING' ? (
                    <div className="po-copyrow" style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="po-secondary"
                        disabled={resolvingId === item.case_id}
                        onClick={() => void resolveCase(item.case_id, 'APPROVED')}
                      >
                        Approve &amp; Log to Flywheel
                      </button>
                      <button
                        type="button"
                        className="po-secondary"
                        disabled={resolvingId === item.case_id}
                        onClick={() => void resolveCase(item.case_id, 'REJECTED')}
                      >
                        Reject &amp; Log to Flywheel
                      </button>
                    </div>
                  ) : (
                    <p className="po-meta po-mono">
                      Resolved by {item.reviewer_id ?? 'reviewer'} · {item.reviewer_notes ?? ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
