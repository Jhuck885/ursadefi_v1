'use client';

import { useEffect, useState } from 'react';

const CLIPS = [
  {
    id: 'invoice',
    tab: 'AP Invoice Fraud (16s)',
    title: 'Altered Payout Caught (FAIL) → Clean Invoice Cleared (PASS)',
    src: '/demos/polarisone-16s-demo.mp4',
    summary:
      'Live capture from polarisone.xyz: altered ACH destination fails closed immediately before money moves, while a matching invoice passes 3-of-3 consensus with a signed 22-field Ed25519 receipt.',
  },
  {
    id: 'agentic',
    tab: 'Agentic Guard + Escalation (20s)',
    title: 'SAP IBAN Swap Blocked (FAIL) → Salesforce Refund Human Sign-Off',
    src: '/demos/polarisone-agentic-guard-demo.mp4',
    summary:
      'Live capture of Agentic Guard: blocks an SAP IBAN swap immediately, pauses an over-cap Salesforce refund in the non-blocking Human Escalation Queue, and approves it live into the retraining flywheel.',
  },
] as const;

type ClipId = (typeof CLIPS)[number]['id'];

export default function HeroDemoModal() {
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<ClipId>('invoice');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const clip = CLIPS.find((c) => c.id === activeId) ?? CLIPS[0];

  return (
    <>
      <button
        type="button"
        className="po-cta-demo"
        onClick={() => {
          setActiveId('invoice');
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
          <path d="M2.5 1.8L10.2 6L2.5 10.2V1.8Z" />
        </svg>
        <span>Modal Preview - 16s Demo</span>
      </button>

      {open ? (
        <div
          className="po-demo-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="po-demo-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="po-demo-dialog">
            <div className="po-demo-head">
              <div>
                <p className="po-kicker" style={{ marginBottom: 4 }}>
                  <span className="po-kicker-idx">LIVE CAPTURE</span>
                  <span>POLARISONE · ZERO-SIGNUP SANDBOX</span>
                </p>
                <h2 id="po-demo-modal-title" className="po-demo-title">
                  {clip.title}
                </h2>
              </div>
              <button
                type="button"
                className="po-demo-close"
                onClick={() => setOpen(false)}
                aria-label="Close demo preview"
              >
                ✕
              </button>
            </div>

            <div className="po-demo-tabs" role="tablist" aria-label="Demo recordings">
              {CLIPS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={activeId === item.id}
                  className={`po-demo-tab po-mono${activeId === item.id ? ' is-active' : ''}`}
                  onClick={() => setActiveId(item.id)}
                >
                  {item.tab}
                </button>
              ))}
            </div>

            <div className="po-demo-player-wrap">
              <video
                key={clip.src}
                className="po-demo-video"
                src={clip.src}
                controls
                autoPlay
                muted
                playsInline
                preload="metadata"
              />
            </div>

            <div className="po-demo-foot">
              <p className="po-demo-summary">{clip.summary}</p>
              <div className="po-demo-actions">
                <a className="po-cta-primary" href="#workbench" onClick={() => setOpen(false)}>
                  Try It Live in Sandbox
                </a>
                <a className="po-cta-secondary" href="#pilot-request" onClick={() => setOpen(false)}>
                  Request 14-Day Pilot
                </a>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
