import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { scanExpenseDocument, scanInvoiceDocument } from '@/lib/ai/document-scanner';
import { evaluateInvoiceWithGeminiDecision } from '@/lib/polaris/gemini-decision';
import { diffOpenApiSpecs } from '@/lib/polaris/openapi-diff';
import { advisePolarisSyncDrift } from '@/lib/polaris/sync-advisor';
import { getOrGenerateSentimentBrief, resetSentimentBriefCache } from '@/lib/sentiment/gemini-brief';
import type { SentimentTickRow } from '@/lib/sentiment/types';

function fakeTick(): SentimentTickRow {
  return {
    tick_utc: '2026-12-23T12:00:00.000Z',
    method_version: 'rev4',
    btc_coinbase: 95000,
    btc_binance: 94990,
    composite: 62.4,
    composite_status: 'live',
    live_pillars: 4,
    weights_used: { x: 30, etf: 25, deriv: 25, pm: 20 },
    altme_fng: 58,
    altme_fng_day: '2026-12-23',
    x_pillar: { status: 'live', score: 65, reason: null },
    etf_pillar: { status: 'live', score: 70, reason: null },
    deriv_pillar: { status: 'live', score: 55, reason: null },
    pm_pillar: { status: 'live', score: 60, reason: null },
    kalshi_xcheck: null,
    xcheck_status: 'aligned',
    divergence_pp: 1.2,
  } as unknown as SentimentTickRow;
}

beforeEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  resetSentimentBriefCache();
});

describe('free-tier Gemini integrations', () => {
  it('scans expenses and invoices with structured outputs', async () => {
    const expense = await scanExpenseDocument({
      mediaType: 'image/png',
      contentBase64: 'ZmFrZQ==',
      runner: (async () => ({
        date: '2026-12-23',
        category: 'food',
        description: 'Client lunch',
        amount: 48.5,
        distance: null,
        distanceUnit: null,
      })) as never,
    });
    expect(expense.category).toBe('food');
    expect(expense.amount).toBe(48.5);

    const invoice = await scanInvoiceDocument({
      mediaType: 'application/pdf',
      contentBase64: 'JVBERi0xLjQK',
      runner: (async () => ({
        invoiceName: 'Q4 Audit',
        to: 'Acme Corp',
        description: 'Security audit retainer',
        amount: 2500,
        dueDate: '2027-01-15',
      })) as never,
    });
    expect(invoice.to).toBe('Acme Corp');
    expect(invoice.amount).toBe(2500);
  });

  it('caches BTC sentiment briefs per 15-minute tick and degrades gracefully when unconfigured', async () => {
    const unconfigured = await getOrGenerateSentimentBrief({ latestTick: fakeTick() });
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.brief).toBeNull();

    let calls = 0;
    const runner = (async () => {
      calls += 1;
      return {
        headline: 'ETF inflows lead balanced sentiment',
        summary: 'Composite sits at 62.4 with all four pillars live.',
        drivers: ['ETF inflows score 70', 'Kalshi and Polymarket aligned within 1.2 pp'],
        watch_item: 'Watch derivatives funding into daily close.',
      };
    }) as never;

    const first = await getOrGenerateSentimentBrief({ latestTick: fakeTick(), runner, now: 1_000 });
    expect(first.cached).toBe(false);
    expect(first.brief?.headline).toContain('ETF');

    const second = await getOrGenerateSentimentBrief({ latestTick: fakeTick(), runner, now: 60_000 });
    expect(second.cached).toBe(true);
    expect(calls).toBe(1);
  });

  it('evaluates Polaris One PDFs with Gemini Decision 2', async () => {
    const unconfigured = await evaluateInvoiceWithGeminiDecision({
      bytes: new Uint8Array([1, 2, 3]),
    });
    expect(unconfigured.configured).toBe(false);

    const audited = await evaluateInvoiceWithGeminiDecision({
      bytes: new Uint8Array([1, 2, 3]),
      runner: async () =>
        ({
          answers: {
            is_complete_invoice: { type: 'noul', noul: 0.94, confidence: 0.94 },
            has_tamper_signals: { type: 'noul', noul: 0.03, confidence: 0.97 },
            risk_tier: { type: 'score', score: 0.12, confidence: 0.91, probabilities: {} },
          },
        }) as never,
    });
    expect(audited.configured).toBe(true);
    expect(audited.is_complete_invoice?.probability).toBe(0.94);
    expect(audited.risk_tier?.label).toBe('low');
  });

  it('detects structural OpenAPI breaking changes even if changelog was additive', async () => {
    const diff = diffOpenApiSpecs(
      {
        paths: { '/api/v1/polaris/verify': { post: {} } },
        components: {
          schemas: {
            VerifyRequest: {
              type: 'object',
              required: ['policy_id'],
              properties: { policy_id: { type: 'string' }, total: { type: 'integer' } },
            },
          },
        },
      },
      {
        paths: { '/api/v1/polaris/verify': { post: {} } },
        components: {
          schemas: {
            VerifyRequest: {
              type: 'object',
              required: ['policy_id', 'total'],
              properties: { policy_id: { type: 'string' }, total: { type: 'string' } },
            },
          },
        },
      },
    );
    expect(diff.breaking).toBe(true);
    expect(diff.reasons.join(' ')).toMatch(/became required/);
    expect(diff.reasons.join(' ')).toMatch(/type/);

    const advised = await advisePolarisSyncDrift({
      schemaVersion: '2026-12-21.1',
      previousOpenApi: { paths: { '/api/v1/polaris/old': { get: {} } } },
      currentOpenApi: { paths: {} },
      runners: {
        jsonRunner: (async () => ({
          summary: 'Endpoint removed.',
          migration_steps: ['Remove /api/v1/polaris/old calls'],
          breaking_risk_notes: ['Removed GET endpoint'],
        })) as never,
        decisionRunner: async () =>
          ({
            answers: {
              requires_code_changes: { type: 'noul', noul: 0.95, confidence: 0.95 },
            },
          }) as never,
      },
    });
    expect(advised.classification.drift).toBe('breaking');
    expect(advised.gemini_advisory.breaking_risk_probability).toBe(0.95);
  });
});
