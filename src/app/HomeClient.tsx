'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useWallet } from '@/context/WalletContext';
import BrandMark from '@/components/layout/BrandMark';
import { PLATFORM_FEE_PERCENT_LABEL } from '@/lib/constants';

const FEE = PLATFORM_FEE_PERCENT_LABEL;

export default function Landing() {
  const router = useRouter();
  const { wallet, isReady } = useWallet();

  useEffect(() => {
    if (isReady && wallet?.address) {
      router.replace('/dashboard');
    }
  }, [isReady, wallet, router]);

  if (!isReady || wallet?.address) {
    return (
      <div className="relative min-h-[50vh] flex items-center justify-center text-[var(--text-secondary)]">
        <div className="relative z-10 text-sm">{wallet?.address ? 'Opening your workspace...' : 'Loading...'}</div>
      </div>
    );
  }

  return (
    <div className="relative text-[var(--text-primary)]">
      {/* 1. Hero */}
      <section className="home-hero" id="top">
        <div className="home-wrap home-hero-grid">
          <div>
            <p className="home-eyebrow">Ursa Invoice</p>
            <h1 className="home-h1">XRPL invoicing: bill in USD, settle in RLUSD.</h1>
            <p className="home-lede">
              For small businesses and freelancers. Create an invoice in dollars.
              Clients pay on the XRP Ledger. You sign in Xaman.
            </p>
            <div className="hero-cta-row mt-8">
              <Link href="/login" className="btn-primary px-6 py-3 text-base inline-flex items-center justify-center">
                Login
              </Link>
              <Link href="/signup" className="btn-outline px-6 py-3 text-base inline-flex items-center justify-center">
                Sign up
              </Link>
            </div>
            <p className="mt-4 text-sm text-[var(--text-muted)]">
              No password. Wallet to wallet. Your keys stay in Xaman.
            </p>
          </div>

          <aside className="home-sample" aria-label="Sample pay page">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold"
                  style={{ background: 'var(--sent-bg)', color: 'var(--sent-fg)' }}
                  aria-hidden
                >
                  DC
                </div>
                <div>
                  <div className="font-semibold">Demo Co</div>
                  <div className="text-xs text-[var(--text-muted)]">Invoice · INV-1042</div>
                </div>
              </div>
              <span className="status-pill status-pill--sent">Due</span>
            </div>
            <div className="line-row"><span>From</span><strong>Demo Co</strong></div>
            <div className="line-row"><span>Design services</span><strong>1 × 1,500.00</strong></div>
            <div className="line-row"><span>Subtotal</span><strong>1,500.00</strong></div>
            <div className="line-row"><span>Platform fee ({FEE})</span><strong>7.50</strong></div>
            <div className="mt-3 pt-3 border-t border-[var(--border-color)]">
              <div className="text-xs text-[var(--text-muted)] mb-1">Total (USD)</div>
              <div className="amount-value">1,507.50</div>
              <div className="text-xs text-[var(--text-muted)] mt-1">Client pays this total on XRPL</div>
            </div>
            <Link href="/login" className="btn-primary w-full mt-4 py-2.5 text-sm inline-flex items-center justify-center">
              Pay with Xaman
            </Link>
            <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[var(--text-3)]">
              <BrandMark className="powered-by-mark" style={{ width: 16, height: 16 }} />
              <span>Powered By Ursa</span>
            </div>
          </aside>
        </div>
      </section>

      {/* 2. How it works */}
      <section className="home-section" id="how">
        <div className="home-wrap">
          <p className="home-eyebrow">How it works</p>
          <h2 className="home-h2">Three steps from invoice to paid.</h2>
          <p className="home-lede">Bill in US dollars. Get paid on the XRP Ledger. Settle the fee in Xaman.</p>
          <ol className="home-grid-3 mt-10 list-none p-0 m-0">
            <li className="home-card">
              <span className="home-step-num" aria-hidden>1</span>
              <h3 className="font-semibold text-lg mb-2">Sign in and create an invoice.</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                You sign in with Xaman, the XRPL wallet app, so there&apos;s no password. Bill in US dollars, with line items for the work. Invoices start at $25 of service amount.
              </p>
            </li>
            <li className="home-card">
              <span className="home-step-num" aria-hidden>2</span>
              <h3 className="font-semibold text-lg mb-2">Clients pay on the XRP Ledger.</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                Your client pays the invoice total, which is the service amount plus the {FEE} fee, by approving an XRPL payment in Xaman. RLUSD is the default settlement asset. XRP is offered when a live quote is available. Ursa marks the invoice paid once the payment appears in a validated XRPL transaction.
              </p>
            </li>
            <li className="home-card">
              <span className="home-step-num" aria-hidden>3</span>
              <h3 className="font-semibold text-lg mb-2">Settle the {FEE} fee.</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                After your client pays, you send the {FEE} fee to Ursa Invoice as a separate XRPL payment, signed in Xaman, in RLUSD (default) or XRP. The platform fee is {FEE} of the service amount, rounded to the cent, with no minimum fee.
              </p>
            </li>
          </ol>
        </div>
      </section>

      {/* 3. Why XRPL / RLUSD */}
      <section className="home-section" id="why" style={{ background: 'var(--bg-secondary)' }}>
        <div className="home-wrap">
          <p className="home-eyebrow">Why XRPL and RLUSD</p>
          <h2 className="home-h2">Dollar invoices. Ledger settlement.</h2>
          <p className="home-lede">
            Price the work in USD. Settle in RLUSD by default. XRP when a live quote is available.
          </p>
          <div className="home-grid-3 mt-10">
            <article className="home-card">
              <h3 className="font-semibold text-lg mb-2">Bill in USD</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                Write the invoice the way your client already thinks about the work — in dollars, with clear line items.
              </p>
            </article>
            <article className="home-card">
              <h3 className="font-semibold text-lg mb-2">Settle in RLUSD</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                RLUSD is the default settlement asset on the XRP Ledger. XRP is also supported when a live quote is available.
              </p>
            </article>
            <article className="home-card">
              <h3 className="font-semibold text-lg mb-2">Built for the ledger</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                Ursa Invoice is an invoicing app on the XRP Ledger. Payments move as XRPL transactions, not bank transfers.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 4. Fee */}
      <section className="home-section" id="fee">
        <div className="home-wrap">
          <p className="home-eyebrow">Pricing</p>
          <h2 className="home-h2">One fee. Easy to explain.</h2>
          <div className="mt-10 grid gap-8 md:grid-cols-[0.8fr_1.2fr] items-start">
            <div className="home-fee-big">
              {FEE}
              <span>flat platform fee</span>
            </div>
            <div className="space-y-4">
              <div className="home-card">
                <strong className="block mb-1">$25 minimum invoice</strong>
                <span className="text-sm text-[var(--text-secondary)]">Checked on the service amount, before the fee. There is no minimum fee.</span>
              </div>
              <div className="home-card">
                <strong className="block mb-1">Client pays the invoice total</strong>
                <span className="text-sm text-[var(--text-secondary)]">
                  Your client pays the invoice total, which is the service amount plus the {FEE} fee. Example: on a $1,500 service amount the fee is $7.50 and the client pays $1,507.50.
                </span>
              </div>
              <div className="home-card">
                <strong className="block mb-1">You remit the fee in RLUSD or XRP</strong>
                <span className="text-sm text-[var(--text-secondary)]">
                  After your client pays, you send the {FEE} fee to Ursa Invoice as a separate XRPL payment, signed in Xaman, in RLUSD (default) or XRP.
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Keys */}
      <section className="home-section" id="keys">
        <div className="home-wrap">
          <div className="home-trust-panel">
            <p className="home-eyebrow">Keys</p>
            <p className="text-2xl font-semibold tracking-tight mt-2">Wallet to wallet. Your keys stay in Xaman.</p>
            <p className="home-lede mt-3">
              Client payments go wallet to wallet on the XRP Ledger. You sign in Xaman.
              Ursa Invoice never receives your keys.
            </p>
            <div className="home-grid-3 mt-8">
              <div>
                <strong className="block mb-1">Sign in with Xaman</strong>
                <span className="text-sm text-[var(--text-secondary)]">Every sign request shows up in Xaman, where you approve or decline it.</span>
              </div>
              <div>
                <strong className="block mb-1">No password</strong>
                <span className="text-sm text-[var(--text-secondary)]">You sign in with Xaman, the XRPL wallet app, so there&apos;s no password to store with Ursa.</span>
              </div>
              <div>
                <strong className="block mb-1">Your wallet receives</strong>
                <span className="text-sm text-[var(--text-secondary)]">Your client&apos;s payment is sent to the wallet address on your invoice.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Verified on-chain */}
      <section className="home-section" id="trust" style={{ background: 'var(--bg-secondary)' }}>
        <div className="home-wrap grid gap-10 md:grid-cols-2 items-start">
          <div>
            <p className="home-eyebrow">Verified on-chain</p>
            <h2 className="home-h2">Every payment is verified on the XRP Ledger.</h2>
            <p className="home-lede">
              Ursa checks the ledger and marks the invoice paid once the payment appears in a validated XRPL transaction.
            </p>
          </div>
          <ul className="space-y-4 list-none p-0 m-0">
            <li className="home-card flex gap-3">
              <span className="text-[var(--brand-primary)] font-bold" aria-hidden>✓</span>
              <div>
                <strong className="block">Validated ledger only</strong>
                <span className="text-sm text-[var(--text-secondary)]">A payment is counted only once it appears in a validated ledger transaction.</span>
              </div>
            </li>
            <li className="home-card flex gap-3">
              <span className="text-[var(--brand-primary)] font-bold" aria-hidden>✓</span>
              <div>
                <strong className="block">Checked against the invoice</strong>
                <span className="text-sm text-[var(--text-secondary)]">Verification uses the invoice&apos;s stored amount and destination (and memo or destination tag). The payer does not type those values.</span>
              </div>
            </li>
            <li className="home-card flex gap-3">
              <span className="text-[var(--brand-primary)] font-bold" aria-hidden>✓</span>
              <div>
                <strong className="block">Manual mark still available</strong>
                <span className="text-sm text-[var(--text-secondary)]">You can also mark an invoice paid by hand; the {FEE} fee is still due either way.</span>
              </div>
            </li>
          </ul>
        </div>
      </section>

      {/* 7. Final CTA */}
      <section className="home-section" id="start">
        <div className="home-wrap text-center">
          <h2 className="home-h2">Start invoicing on XRPL.</h2>
          <p className="home-lede mx-auto">
            Sign up, connect Xaman, and create your first invoice in dollars.
          </p>
          <div className="hero-cta-row mt-8 justify-center">
            <Link href="/signup" className="btn-primary px-8 py-3.5 text-base inline-flex items-center justify-center">
              Sign up
            </Link>
            <Link href="/login" className="btn-outline px-8 py-3.5 text-base inline-flex items-center justify-center">
              Login
            </Link>
          </div>
          <p className="mt-4 text-sm text-[var(--text-muted)]">
            For small businesses and freelancers. Invoices start at $25.
          </p>
        </div>
      </section>
    </div>
  );
}
