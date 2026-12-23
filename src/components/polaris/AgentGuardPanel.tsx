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
    confidence: number;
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
  detail: string;
};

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
  const [upload, setUpload] = useState<{ name: string; mediaType: string; base64: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cases, setCases] = useState<AgentEscalationView[]>([]);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [flywheelNotice, setFlywheelNotice] = useState<string | null>(null);
  const [vlmHealth, setVlmHealth] = useState<VlmHealthResponse | null>(null);
  const sessionRef = useRef<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      .catch(() => null);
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
      setUpload({
        name: file.name,
        mediaType: file.type,
        base64: bytesToBase64(new Uint8Array(buf)),
      });
      setErrorMsg(null);
      setResult(null);
    });
  };

  const runScan = async () => {
    if (running) return;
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
        counterparty: scenario.counterparty,
        destination: scenario.destination,
        amount_minor: scenario.amount_minor,
        currency: scenario.currency,
        claim_summary: scenario.claim_summary,
        mode,
        scenario_id: upload ? undefined : scenario.id,
        visual_artifacts: upload
          ? [{ artifact_id: 'upload_1', media_type: upload.mediaType, content_base64: upload.base64, source_label: upload.name }]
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
            <h2 className="po-title">Planned Roadmap Preview · Custom VLM</h2>
            <span className="po-tag">{vlmHealth?.model_id ?? 'google/gemma-4-E4B-it'} · Apache 2.0 (Planned)</span>
          </div>
          <p className="po-help">
            Roadmap preview (unsealed; not yet active in live v1 L2). Demonstrates planned visual screenshot &amp; payload
            verification across SAP, Salesforce, AP, and browser agents with human escalation.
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
                onClick={() => {
                  setSelected(item.id);
                  setUpload(null);
                  setResult(null);
                  setErrorMsg(null);
                }}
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
              <span className="po-mono">{upload.name}</span>
              <button type="button" className="po-text-btn" onClick={() => setUpload(null)}>
                Remove
              </button>
            </div>
          ) : (
            <>
              <span>
                Optional: attach an ERP/CRM/checkout screenshot{' '}
                <span className="po-help">(PNG/JPG/WebP up to 3 MB; custom uploads escalate to human review in demo mode).</span>
              </span>
              <button type="button" className="po-text-btn" onClick={() => fileInputRef.current?.click()}>
                Choose Screenshot
              </button>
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

        <section className="po-card">
          <div className="po-card-head">
            <h2 className="po-title">Agent Transaction Claim</h2>
            <span className="po-mono">{scenario.source_system}</span>
          </div>
          <div className="po-row">
            <span className="po-micro">Domain / Action</span>
            <span className="po-data">{scenario.domain} · {scenario.action_type}</span>
          </div>
          <div className="po-row">
            <span className="po-micro">Agent ID</span>
            <span className="po-data">{scenario.agent_id}</span>
          </div>
          <div className="po-row">
            <span className="po-micro">Counterparty</span>
            <span className="po-data">{scenario.counterparty}</span>
          </div>
          <div className="po-row">
            <span className="po-micro">Destination</span>
            <span className="po-data">{scenario.destination}</span>
          </div>
          <div className="po-row">
            <span className="po-micro">Amount</span>
            <span className="po-data">{formatMoney(scenario.amount_minor, scenario.currency)}</span>
          </div>
          <p className="po-help" style={{ marginTop: 6 }}>{scenario.claim_summary}</p>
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
                  {result.receipt.verdict_id} · VLM confidence {(result.vlm.confidence * 100).toFixed(0)}% · {result.receipt.latency_ms} ms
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
