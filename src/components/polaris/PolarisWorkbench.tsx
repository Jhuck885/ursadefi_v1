'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import AgentGuardPanel from '@/components/polaris/AgentGuardPanel';
import WorkEmailCapture from '@/components/polaris/WorkEmailCapture';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY, VERIFY_PATH } from '@/lib/polaris/demo-public';
import { bytesToBase64, scenarioById, scenarioPdf, scenarioRequest, SCENARIOS, type ScenarioId } from '@/lib/polaris/fixtures';
import { LEAD_COPY } from '@/lib/polaris/lead-capture';
import { formatMinor, formatMoney } from '@/lib/polaris/money';
import type { CheckStatus, HighlightField, InvoiceBody, ModelVoteName, ProofCheck, Receipt, Verdict } from '@/lib/polaris/types';

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

type PublicPolicy = {
  policy_id: string;
  rules_version: string;
  approved_vendor_name: string;
  payout_destination: string;
  currency: string;
  po_number: string;
  po_amount_minor: number;
  auto_pay_cap_minor: number;
  velocity_cap_minor_24h: number;
  velocity_used_minor_24h: number;
  server_bound: boolean;
};

type PanelError = { title: string; body: string };
type Source = 'scenario' | 'upload';

const READY_CHECKS: { id: ProofCheck['id']; name: string; layer: 'L1' | 'L2' }[] = [
  { id: 'vendor_payout', name: 'Vendor & Payout Match', layer: 'L1' },
  { id: 'po_math', name: 'PO & Line-Item Math', layer: 'L1' },
  { id: 'duplicate', name: 'Duplicate Check', layer: 'L1' },
  { id: 'spend_cap', name: 'Spend Cap', layer: 'L1' },
  { id: 'document_integrity', name: 'Document Integrity Consensus', layer: 'L2' },
];

function shortHash(value: string): string {
  const raw = value.replace(/^sha256:/, '');
  if (raw.length <= 18) return value;
  return `${raw.slice(0, 10)}…${raw.slice(-6)}`;
}

function formatUtc(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`;
}

function statusClass(status: CheckStatus): string {
  switch (status) {
    case 'PASS':
      return 'po-st-pass';
    case 'FAIL':
      return 'po-st-fail';
    case 'FLAG':
      return 'po-st-flag';
    case 'SKIPPED':
      return 'po-st-skip';
    default: {
      const neverStatus: never = status;
      return neverStatus;
    }
  }
}

function statusLabel(status: CheckStatus): string {
  switch (status) {
    case 'PASS':
      return '✓ PASS';
    case 'FAIL':
      return '✕ FAIL';
    case 'FLAG':
      return '⚑ FLAG';
    case 'SKIPPED':
      return '– SKIPPED';
    default: {
      const neverStatus: never = status;
      return neverStatus;
    }
  }
}

function voteMark(vote: ModelVoteName): string {
  switch (vote) {
    case 'CLEAN':
    case 'MATCH':
      return '✓';
    case 'FAIL':
    case 'ESCALATE':
      return '✕';
    case 'NOVOTE':
    case 'TIMEOUT':
    case 'TRUNCATED':
      return '–';
    default: {
      const neverVote: never = vote;
      return neverVote;
    }
  }
}

function presentation(verdict: Verdict): { headline: string; action: string; wordClass: string; banner: string; badge: string } {
  switch (verdict) {
    case 'PASS':
      return {
        headline: 'Invoice matches the buyer policy.',
        action: 'Agent action: Policy checks passed — signed receipt ready for payment rail',
        wordClass: 'po-pass-word',
        banner: 'po-banner-pass',
        badge: 'po-badge-pass',
      };
    case 'FAIL':
      return {
        headline: 'Invoice does not match the buyer policy.',
        action: 'Agent action: Block payment immediately',
        wordClass: 'po-fail-word',
        banner: 'po-banner-fail',
        badge: 'po-badge-fail',
      };
    case 'ESCALATE':
      return {
        headline: 'Invoice needs a person to decide.',
        action: 'Agent action: Hold payout & route to human approver',
        wordClass: 'po-escalate-word',
        banner: 'po-banner-escalate',
        badge: 'po-badge-escalate',
      };
    default: {
      const neverVerdict: never = verdict;
      return neverVerdict;
    }
  }
}

function highlights(receipt: Receipt | null): Partial<Record<HighlightField, 'fail' | 'flag'>> {
  const map: Partial<Record<HighlightField, 'fail' | 'flag'>> = {};
  if (!receipt) return map;
  for (const row of receipt.checks) {
    if (!row.highlight) continue;
    if (row.status === 'FAIL') map[row.highlight] = 'fail';
    else if (row.status === 'FLAG' && !map[row.highlight]) map[row.highlight] = 'flag';
  }
  return map;
}

function errorFromResponse(status: number, code: string | undefined): PanelError {
  if (status === 429 || code === 'rate_limited') {
    return {
      title: LEAD_COPY.limitBannerTitle,
      body: LEAD_COPY.limitBannerBody,
    };
  }
  if (code === 'file_too_large') {
    return { title: 'This PDF is too large.', body: 'Upload a PDF under 3 MB, or choose a scenario.' };
  }
  if (code === 'unsupported_media_type' || code === 'invalid_document') {
    return { title: "This file isn't a PDF.", body: 'Upload a PDF invoice, or choose a scenario.' };
  }
  return {
    title: `Verification failed (${status}).`,
    body: 'No verdict was issued. Treat this invoice as unverified.',
  };
}

function InvoiceRows({ invoice, marks, fixtureId }: { invoice: InvoiceBody; marks: Partial<Record<HighlightField, 'fail' | 'flag'>>; fixtureId: string }) {
  const [open, setOpen] = useState(false);
  const shown = open ? invoice.line_items : invoice.line_items.slice(0, 3);
  const extra = invoice.line_items.length - shown.length;
  const tag = (field: HighlightField) => {
    const mark = marks[field];
    if (mark === 'fail') return '✕ Differs from policy';
    if (mark === 'flag') return '⚑ Needs a person';
    return undefined;
  };
  return (
    <section className="po-card" aria-label="Invoice">
      <div className="po-card-head">
        <h2 className="po-title">Invoice</h2>
        <span className="po-mono">{fixtureId}</span>
      </div>
      <Field label="Vendor" value={invoice.vendor_name} mark={marks.vendor_name} tag={tag('vendor_name')} />
      <Field label="Invoice #" value={invoice.invoice_number} />
      <Field label="Invoice date" value={invoice.invoice_date} />
      <Field label="PO #" value={invoice.po_number ?? 'None'} mark={marks.po_number} tag={tag('po_number')} />
      <Field label="Currency" value={invoice.currency} mark={marks.currency} tag={tag('currency')} />
      <Field label="Payout destination" value={invoice.payout_destination} mark={marks.payout_destination} tag={tag('payout_destination')} />
      <table className="po-lines">
        <thead>
          <tr>
            <th>Description</th>
            <th className="num">Qty</th>
            <th className="num">Unit price</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((line) => (
            <tr key={`${line.description}-${line.amount_minor}`}>
              <td>{line.description}</td>
              <td className="num">{line.qty}</td>
              <td className="num">{formatMinor(line.unit_price_minor)}</td>
              <td className="num">{formatMinor(line.amount_minor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {extra > 0 ? (
        <button type="button" className="po-more" onClick={() => setOpen(true)}>
          +{extra} more
        </button>
      ) : null}
      {open && invoice.line_items.length > 3 ? (
        <button type="button" className="po-more" onClick={() => setOpen(false)}>
          Show less
        </button>
      ) : null}
      <Field label="Total" value={formatMoney(invoice.total_minor, invoice.currency)} mark={marks.total_minor} tag={tag('total_minor')} />
    </section>
  );
}

function Field({ label, value, mark, tag }: { label: string; value: string; mark?: 'fail' | 'flag'; tag?: string }) {
  return (
    <div className={`po-row${mark ? ` po-row-${mark}` : ''}`}>
      <span className="po-micro">{label}</span>
      <span className="po-data">
        {value}
        {tag ? <span className="po-diff-tag">{tag}</span> : null}
      </span>
    </div>
  );
}

export default function PolarisWorkbench() {
  const [workbenchMode, setWorkbenchMode] = useState<'invoice' | 'agentic'>('invoice');
  const [policy, setPolicy] = useState<PublicPolicy | null>(null);
  const [policyError, setPolicyError] = useState(false);
  const [selected, setSelected] = useState<ScenarioId | null>('clean');
  const [file, setFile] = useState<{ name: string; size: number; base64: string; url: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const [pdfView, setPdfView] = useState(false);
  const [phase, setPhase] = useState<'ready' | 'running' | 'result' | 'error'>('ready');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [requestBody, setRequestBody] = useState<unknown>(null);
  const [source, setSource] = useState<Source>('scenario');
  const [panelError, setPanelError] = useState<PanelError | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [tab, setTab] = useState<'json' | 'curl'>('json');
  const [copied, setCopied] = useState<'json' | 'curl' | null>(null);
  const [geminiAudit, setGeminiAudit] = useState<{
    loading: boolean;
    error: string | null;
    result: {
      model: string;
      is_complete_invoice: { probability: number; confidence: number } | null;
      has_tamper_signals: { probability: number; confidence: number } | null;
      risk_tier: { score: number; confidence: number; label: string } | null;
    } | null;
  }>({ loading: false, error: null, result: null });
  const verdictRef = useRef<HTMLElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const sessionRef = useRef<string>('');
  const [demoSession, setDemoSession] = useState('');

  const loadPolicy = useCallback(async (sessionOverride?: string) => {
    const sid = sessionOverride ?? sessionRef.current;
    try {
      const response = await fetch(`/api/v1/polaris/policies/${DEMO_POLICY_ID}`, {
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          ...(sid ? { 'X-Polaris-Demo-Session': sid } : {}),
        },
      });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as PublicPolicy;
      setPolicy(body);
      setPolicyError(false);
    } catch {
      setPolicyError(true);
    }
  }, []);

  useEffect(() => {
    const sid = createSessionId();
    sessionRef.current = sid;
    setDemoSession(sid);
    void loadPolicy(sid);
  }, [loadPolicy]);

  useEffect(() => {
    if (phase !== 'running') return;
    const start = performance.now();
    const id = window.setInterval(() => setElapsed(Math.round(performance.now() - start)), 200);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (!receipt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [receipt]);

  useEffect(() => {
    if (phase !== 'result' && phase !== 'error') return;
    if (!window.matchMedia('(max-width: 767px)').matches) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    verdictRef.current?.focus();
    verdictRef.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }, [phase, receipt]);

  const resetResult = () => {
    setPhase('ready');
    setReceipt(null);
    setPanelError(null);
    setRequestBody(null);
  };

  const rotateSession = useCallback(() => {
    const sid = createSessionId();
    sessionRef.current = sid;
    setDemoSession(sid);
    void loadPolicy(sid);
    return sid;
  }, [loadPolicy]);

  const choose = (id: ScenarioId) => {
    if (file) URL.revokeObjectURL(file.url);
    setFile(null);
    setPdfView(false);
    setSelected(id);
    setSource('scenario');
    resetResult();
    rotateSession();
  };

  const downloadSamplePdf = () => {
    const targetId = selected ?? 'clean';
    const scenario = scenarioById(targetId);
    const bytes = scenarioPdf(targetId);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${scenario.fixtureId}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const takeFile = (next: File) => {
    const pdf = next.type === 'application/pdf' || next.name.toLowerCase().endsWith('.pdf');
    if (!pdf) {
      setPhase('error');
      setPanelError({ title: "This file isn't a PDF.", body: 'Upload a PDF invoice, or choose a scenario.' });
      return;
    }
    if (next.size > 3 * 1024 * 1024) {
      setPhase('error');
      setPanelError({ title: 'This PDF is over 3 MB.', body: 'Upload a PDF under 3 MB for the web demo, or choose a scenario.' });
      return;
    }
    void next.arrayBuffer().then((buffer) => {
      if (file) URL.revokeObjectURL(file.url);
      const bytes = new Uint8Array(buffer);
      const url = URL.createObjectURL(next);
      setFile({ name: next.name, size: next.size, base64: bytesToBase64(bytes), url });
      setSelected(null);
      setPdfView(false);
      setSource('upload');
      resetResult();
    });
  };

  const run = useCallback(async (mode: 'clean' | 'replay' = 'clean') => {
    if (phase === 'running') return;
    const scenario = selected ? scenarioById(selected) : null;
    if (!scenario && !file) return;
    const sid = mode === 'clean' && phase === 'result' ? createSessionId() : sessionRef.current || createSessionId();
    sessionRef.current = sid;
    setDemoSession(sid);
    const body = file
      ? {
          policy_id: DEMO_POLICY_ID,
          document: { filename: file.name, media_type: 'application/pdf', content_base64: file.base64 },
        }
      : scenarioRequest(selected as ScenarioId);
    setRequestBody(body);
    setSource(file ? 'upload' : 'scenario');
    setPhase('running');
    setPanelError(null);
    setElapsed(0);
    try {
      const response = await fetch(VERIFY_PATH, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          ...(sid ? { 'X-Polaris-Demo-Session': sid } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      const payload = (await response.json()) as Receipt & { error?: string; message?: string };
      if (!response.ok || !payload.verdict) {
        setReceipt(null);
        setPanelError(errorFromResponse(response.status, payload.error));
        setPhase('error');
        return;
      }
      setReceipt(payload);
      setPhase('result');
      void loadPolicy(sid);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      setReceipt(null);
      setPanelError(
        name === 'TimeoutError' || name === 'AbortError'
          ? { title: 'Verification timed out.', body: 'No verdict was issued. Treat this invoice as unverified and hold payment.' }
          : { title: "Couldn't reach the verification API.", body: 'No verdict was issued. Check the connection and try again.' },
      );
      setPhase('error');
    }
  }, [file, loadPolicy, phase, selected]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        void run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run]);

  const onScenarioKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const ids = SCENARIOS.map((item) => item.id);
    const index = Math.max(0, ids.indexOf(selected ?? 'clean'));
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (index + 1) % ids.length : (index - 1 + ids.length) % ids.length;
    choose(ids[next]);
  };

  const invoice = file ? receipt?.document_invoice ?? null : selected ? scenarioById(selected).claim : null;
  const fixtureId = file ? file.name : selected ? scenarioById(selected).fixtureId : '—';
  const marks = highlights(phase === 'result' ? receipt : null);
  const view = presentation(receipt?.verdict ?? 'ESCALATE');
  const disabled = phase === 'running' || (!selected && !file) || !policy;
  const buttonLabel = phase === 'running' ? 'Verifying…' : phase === 'result' || phase === 'error' ? 'Verify again' : 'Verify Invoice';

  async function copy(kind: 'json' | 'curl') {
    const text = kind === 'json' ? JSON.stringify(receipt, null, 2) : curlText();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 2000);
    } catch {
      setCopied(null);
    }
  }

  function curlText(): string {
    const origin = typeof window === 'undefined' ? '' : window.location.origin;
    return [
      `curl -s -X POST '${origin}${VERIFY_PATH}' \\`,
      `  -H 'Authorization: Bearer $POLARIS_API_KEY' \\`,
      `  -H 'Content-Type: application/json' \\`,
      `  -d '${JSON.stringify(requestBody)}'`,
    ].join('\n');
  }

  const ttl = receipt ? Date.parse(receipt.expires_at) - now : 0;
  const ttlLabel = !receipt
    ? ''
    : ttl > 0
      ? `Valid until ${formatUtc(receipt.expires_at)}`
      : 'Expired · re-verify before paying';
  const remain = Math.max(0, Math.floor(ttl / 1000));

  return (
    <>
      <div className="po-mode-bar" role="tablist" aria-label="Polaris One Verification Mode">
        <button
          type="button"
          role="tab"
          aria-selected={workbenchMode === 'invoice'}
          className="po-mode-tab"
          onClick={() => setWorkbenchMode('invoice')}
        >
          AP Invoice Gate · Live v1 (L1 + L2)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={workbenchMode === 'agentic'}
          className="po-mode-tab"
          onClick={() => setWorkbenchMode('agentic')}
        >
          Agentic Guard · Live Gemma 4 VLM
        </button>
      </div>
      {workbenchMode === 'agentic' ? (
        <AgentGuardPanel />
      ) : (
        <div className="po-work">
      <div className="po-col">
        <div>
          <p className="po-micro" id="scenario-label">Scenario</p>
          <div className="po-scenarios" role="radiogroup" aria-labelledby="scenario-label" onKeyDown={onScenarioKey}>
            {SCENARIOS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected === item.id}
                className="po-scenario"
                onClick={() => choose(item.id)}
              >
                <span className="po-scenario-title">{item.title}</span>
                <span className="po-scenario-sub">{item.subtitle}</span>
              </button>
            ))}
          </div>
        </div>

        <div
          className={`po-drop${drag ? ' po-drop-hot' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDrag(false);
            const dropped = event.dataTransfer.files[0];
            if (dropped) takeFile(dropped);
          }}
        >
          {file ? (
            <div className="po-file">
              <span className="po-mono">
                {file.name} · {Math.max(1, Math.round(file.size / 1024))} KB
              </span>
              <button
                type="button"
                className="po-text-btn"
                onClick={() => {
                  URL.revokeObjectURL(file.url);
                  setFile(null);
                  setSelected('clean');
                  resetResult();
                  rotateSession();
                }}
              >
                Remove
              </button>
            </div>
          ) : (
            <>
              <span>
                Drop a sample fixture PDF, or upload any real invoice PDF{' '}
                <span className="po-help">Real PDFs run live 3-model extraction &amp; consensus (up to 3 MB, 10 pages max).</span>
              </span>
              <div className="po-drop-actions">
                <button type="button" className="po-text-btn" onClick={downloadSamplePdf}>
                  Sample PDF
                </button>
                <button type="button" className="po-text-btn" onClick={() => fileRef.current?.click()}>
                  Choose PDF
                </button>
              </div>
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(event) => {
              const next = event.target.files?.[0];
              if (next) takeFile(next);
              event.target.value = '';
            }}
          />
        </div>
        <p className="po-help">
          {file
            ? 'Raw PDF bytes are hashed with SHA-256 and screened across 3 model families via Vercel AI Gateway. Raw PDF bytes are not stored in our database.'
            : 'Sample fixtures run deterministic zero-cost checks. Uploaded demo PDFs are hashed with SHA-256 and screened across 3 model families (Claude, GPT, Gemini) via Vercel AI Gateway—raw PDF bytes are not stored in our database. For confidential production invoices, request a Shadow-Mode Pilot below.'}
        </p>

        {invoice ? (
          <InvoiceRows invoice={invoice} marks={marks} fixtureId={fixtureId} />
        ) : (
          <section className="po-card">
            <h2 className="po-title">Invoice</h2>
            <p className="po-help">Drop a PDF here, or choose a scenario above.</p>
          </section>
        )}
        {file && invoice ? (
          <div className="po-tabs">
            <button type="button" className="po-tab" aria-selected={!pdfView} onClick={() => setPdfView(false)}>
              Structured view
            </button>
            <button type="button" className="po-tab" aria-selected={pdfView} onClick={() => setPdfView(true)}>
              PDF
            </button>
          </div>
        ) : null}
        {file && pdfView ? <iframe className="po-pdf-frame" title={file.name} src={file.url} /> : null}

        <section className="po-card" aria-label="Buyer policy">
          <h2 className="po-title">Buyer policy</h2>
          {policy ? (
            <>
              <div className="po-policy-id">
                <Field label="Policy ID" value={policy.policy_id} />
                <div className="po-tag">
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                    <rect x="2" y="5" width="8" height="6" fill="none" stroke="currentColor" strokeWidth="1.2" />
                    <path d="M4 5 V3.5 a2 2 0 0 1 4 0 V5" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  </svg>
                  Server-bound · Read-only to agent
                </div>
                <p className="po-help">The policy is stored on the server. The agent sends only the Policy ID and cannot change the approved vendor or payout destination.</p>
              </div>
              <Field label="Approved vendor" value={policy.approved_vendor_name} mark={marks.vendor_name} />
              <Field label="Verified payout destination" value={policy.payout_destination} mark={marks.payout_destination} />
              <Field label="PO & amount" value={`${policy.po_number} · ${formatMoney(policy.po_amount_minor, policy.currency)}`} mark={marks.po_number} />
              <Field label="Allowed currency" value={policy.currency} mark={marks.currency} />
              <Field label="Auto-pay spend cap" value={formatMoney(policy.auto_pay_cap_minor, policy.currency)} mark={marks.total_minor} />
              <Field
                label="24h rolling velocity cap"
                value={`${formatMinor(policy.velocity_used_minor_24h)} / ${formatMinor(policy.velocity_cap_minor_24h)} ${policy.currency} used`}
              />
              <p className="po-help">Rules set by the buyer. The agent cannot change them.</p>
            </>
          ) : (
            <p className="po-help">{policyError ? "Policy couldn't be loaded. Verification needs the server policy." : 'Loading the server policy.'}</p>
          )}
        </section>

        <div className="po-action">
          <button type="button" className="po-verify" disabled={disabled} aria-busy={phase === 'running'} onClick={() => void run('clean')}>
            {phase === 'running' ? <span className="po-spin" aria-hidden="true" /> : null}
            {buttonLabel}
          </button>
          {phase === 'result' && receipt?.verdict === 'PASS' ? (
            <button type="button" className="po-secondary" onClick={() => void run('replay')}>
              Test replay
            </button>
          ) : null}
          {file ? (
            <button
              type="button"
              className="po-secondary"
              disabled={geminiAudit.loading}
              onClick={async () => {
                setGeminiAudit({ loading: true, error: null, result: null });
                try {
                  const res = await fetch('/api/v1/polaris/gemini-audit', {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
                      'Content-Type': 'application/json',
                      ...(demoSession ? { 'X-Polaris-Demo-Session': demoSession } : {}),
                    },
                    body: JSON.stringify({
                      document: { media_type: 'application/pdf', content_base64: file.base64 },
                    }),
                  });
                  const json = (await res.json()) as { audit?: NonNullable<typeof geminiAudit.result>; message?: string; error?: string };
                  if (!res.ok || !json.audit) {
                    setGeminiAudit({ loading: false, error: json.message || json.error || 'Gemini audit unavailable.', result: null });
                    return;
                  }
                  setGeminiAudit({ loading: false, error: null, result: json.audit });
                } catch {
                  setGeminiAudit({ loading: false, error: 'Failed to run Gemini Decision 2 audit.', result: null });
                }
              }}
            >
              {geminiAudit.loading ? 'Auditing…' : 'Gemini Decision 2 audit'}
            </button>
          ) : null}
          <span className="po-kbd po-mono">⌘/Ctrl + Enter</span>
        </div>
        {geminiAudit.error ? <p className="po-help">{geminiAudit.error}</p> : null}
        {geminiAudit.result ? (
          <section className="po-card" aria-label="Gemini Decision 2 Audit">
            <h2 className="po-title">Gemini Decision 2 Audit ({geminiAudit.result.model})</h2>
            <Field
              label="Complete invoice"
              value={
                geminiAudit.result.is_complete_invoice
                  ? `P=${(geminiAudit.result.is_complete_invoice.probability * 100).toFixed(1)}% (conf ${(geminiAudit.result.is_complete_invoice.confidence * 100).toFixed(0)}%)`
                  : '—'
              }
            />
            <Field
              label="Tamper / injection"
              value={
                geminiAudit.result.has_tamper_signals
                  ? `P=${(geminiAudit.result.has_tamper_signals.probability * 100).toFixed(1)}% (conf ${(geminiAudit.result.has_tamper_signals.confidence * 100).toFixed(0)}%)`
                  : '—'
              }
            />
            <Field
              label="Calibrated risk tier"
              value={
                geminiAudit.result.risk_tier
                  ? `${geminiAudit.result.risk_tier.label.toUpperCase()} (score ${geminiAudit.result.risk_tier.score.toFixed(2)})`
                  : '—'
              }
            />
          </section>
        ) : null}
        {disabled && phase !== 'running' && !policy ? <p className="po-help">Loading the server policy.</p> : null}
        {disabled && phase !== 'running' && policy && !selected && !file ? <p className="po-help">Choose a scenario or upload a PDF.</p> : null}
      </div>

      <div className="po-col">
        <section className="po-card po-progress" aria-live="polite">
          {phase === 'running' ? (
            <p className="po-mono">Verifying · waiting for signed verdict · {elapsed} ms</p>
          ) : phase === 'result' && receipt ? (
            <>
              <div className="po-step">
                <span>■ Layer 1 · Deterministic policy and 3-way match</span>
                <span className="po-mono">Complete · {receipt.layers.l1_ms} ms</span>
              </div>
              <div className="po-step">
                <span>
                  {receipt.layers.l2_ms === null ? '–' : '■'}{' '}
                  {receipt.consensus?.votes.some((v) => v.pin.includes('/'))
                    ? 'Layer 2 · 3-model native PDF consensus (AI Gateway)'
                    : 'Layer 2 · Deterministic fixture check (zero-cost sample)'}
                </span>
                <span className="po-mono">{receipt.layers.l2_ms === null ? 'Not run' : `Complete · ${receipt.layers.l2_ms} ms`}</span>
              </div>
            </>
          ) : (
            <p className="po-help">Layers run when you verify.</p>
          )}
        </section>

        <section
          ref={verdictRef}
          tabIndex={-1}
          className={`po-banner ${phase === 'result' && receipt ? view.banner : phase === 'error' ? 'po-banner-error' : 'po-banner-ready'}`}
          aria-live="assertive"
        >
          {phase === 'result' && receipt ? (
            <>
              <span className={`po-badge ${view.badge}`}>
                {receipt.verdict === 'PASS' ? '✓ PASS' : receipt.verdict === 'FAIL' ? '✕ FAIL' : '⚑ ESCALATE'}
              </span>
              <div>
                <p className={`po-verdict-word ${view.wordClass}`}>{receipt.verdict}</p>
                <p className="po-action-line">{view.action}</p>
                <p className="po-reason">{receipt.reasons[0]}</p>
                {receipt.verdict === 'PASS' && source === 'scenario' ? <span className="po-fixture po-mono">Demo fixture</span> : null}
              </div>
            </>
          ) : phase === 'error' && panelError ? (
            <div>
              <p className="po-micro">No verdict</p>
              <p className="po-action-line">{panelError.title}</p>
              <p className="po-reason">{panelError.body}</p>
            </div>
          ) : (
            <div>
              <p className="po-micro">Verdict</p>
              <p className="po-action-line">Not run yet</p>
              <p className="po-reason">Choose a scenario, then select Verify Invoice.</p>
            </div>
          )}
        </section>
        {phase === 'result' && receipt ? (
          <p className="po-meta po-mono">
            {receipt.verdict_id} · {formatUtc(receipt.signed_at)} · Latency {receipt.latency_ms} ms · {receipt.rules_version}
          </p>
        ) : null}

        {phase === 'error' && source === 'upload' && panelError?.title === LEAD_COPY.limitBannerTitle ? (
          <WorkEmailCapture variant="pdf_limit" sessionId={demoSession} />
        ) : null}

        <section className="po-card" aria-label="Proof">
          <h2 className="po-title">Proof</h2>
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
              {(phase === 'result' && receipt ? receipt.checks : READY_CHECKS.map((row) => ({ ...row, status: null as null, evidence: ['—'] }))).map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td>
                    {row.status ? (
                      <span className={`po-status-pill ${statusClass(row.status as CheckStatus)}`}>{statusLabel(row.status as CheckStatus)}</span>
                    ) : (
                      <span className="po-status-pill po-st-skip">—</span>
                    )}
                  </td>
                  <td>
                    {row.evidence.map((line) => (
                      <div key={line} className="po-mono">
                        {line}
                      </div>
                    ))}
                    {row.id === 'document_integrity' && receipt?.consensus && phase === 'result' ? (
                      <>
                        <div className="po-models">
                          {receipt.consensus.votes.map((vote) => (
                            <span key={vote.pin} className="po-model po-mono" title={vote.pin}>
                              {vote.label} {vote.pin.includes('/') ? `(${vote.pin}) ` : ''}
                              {voteMark(vote.vote)}
                            </span>
                          ))}
                        </div>
                        <p className="po-help">
                          {receipt.consensus.votes.some((v) => v.pin.includes('/'))
                            ? 'Live 3-of-3 native PDF consensus across 3 distinct model families via AI Gateway.'
                            : 'Built-in sample scenario uses deterministic zero-cost checks. Upload any PDF above to run live 3-model AI verification.'}
                        </p>
                      </>
                    ) : null}
                  </td>
                  <td className="po-micro">{row.layer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <details className="po-receipt">
          <summary>
            <span className="po-receipt-main">
              <span className="po-cue-closed" aria-hidden="true">▸</span>
              <span className="po-cue-open" aria-hidden="true">▾</span>
              <span>Signed audit receipt</span>
            </span>
            <span className="po-receipt-side">
              <span className="po-when-closed">Show JSON & cURL</span>
              <span className="po-when-open">Hide JSON & cURL</span>
              {receipt?.ed25519_signature ? <span className="po-tag">Ed25519-signed</span> : <span className="po-help">Available after verification</span>}
            </span>
          </summary>
          {receipt ? (
            <div className="po-receipt-body">
              <div className="po-tabs">
                <button type="button" className="po-tab" aria-selected={tab === 'json'} onClick={() => setTab('json')}>
                  Receipt JSON
                </button>
                <button type="button" className="po-tab" aria-selected={tab === 'curl'} onClick={() => setTab('curl')}>
                  cURL · POST /api/v1/polaris/verify
                </button>
              </div>
              {tab === 'json' ? (
                <>
                  <div className="po-chips">
                    <Chip label="verdict" value={receipt.verdict} />
                    <Chip label="policy_hash" value={shortHash(receipt.policy_hash)} title={receipt.policy_hash} />
                    <Chip label="invoice_hash" value={shortHash(receipt.invoice_hash)} title={receipt.invoice_hash} />
                    <Chip label="jti" value={receipt.jti} />
                    <Chip label="ttl_seconds" value={`${receipt.ttl_seconds} s`} />
                    <Chip label="expires_at" value={formatUtc(receipt.expires_at)} />
                    <Chip label="latency_ms" value={`${receipt.latency_ms} ms`} />
                    {receipt.key_id ? <Chip label="key_id" value={receipt.key_id} /> : null}
                    {receipt.ed25519_signature ? (
                      <Chip label="ed25519_signature" value={shortHash(receipt.ed25519_signature)} title={receipt.ed25519_signature} />
                    ) : null}
                  </div>
                  <p className="po-ttl po-mono" aria-live="off">
                    {ttlLabel}
                    {ttl > 0 ? ` · ${String(Math.floor(remain / 60)).padStart(2, '0')}:${String(remain % 60).padStart(2, '0')}` : ''}
                  </p>
                  <pre className="po-json">{JSON.stringify(receipt, null, 2)}</pre>
                </>
              ) : (
                <pre className="po-json">{curlText()}</pre>
              )}
              <div className="po-copyrow">
                <button type="button" className="po-secondary" onClick={() => void copy('json')}>
                  {copied === 'json' ? 'Copied' : 'Copy JSON'}
                </button>
                <button type="button" className="po-secondary" onClick={() => void copy('curl')}>
                  {copied === 'curl' ? 'Copied' : 'Copy cURL'}
                </button>
                {receipt.key_id ? (
                  <a className="po-link" href={`/api/v1/polaris/keys/${receipt.key_id}`}>
                    Verify this signature
                  </a>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="po-help" style={{ padding: '0 12px 12px' }}>
              Signed audit receipt · available after verification
            </p>
          )}
        </details>
        {phase === 'result' && receipt ? (
          <WorkEmailCapture variant="verdict" receiptJti={receipt.jti} sessionId={demoSession} />
        ) : null}
        <p className="po-live" aria-live="polite">
          {copied ? 'Copied to clipboard' : ''}
        </p>
      </div>
    </div>
      )}
    </>
  );
}

function Chip({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <span className="po-chip po-mono" title={title ?? value}>
      {label} {value}
    </span>
  );
}
