import 'server-only';
import * as z from 'zod';
import { GEMINI_FAST_MODEL, isGeminiConfigured, runGeminiJsonInteraction } from '@/lib/gemini';
import type { SentimentTickRow } from './types';

export const SentimentBriefSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  drivers: z.array(z.string()).min(1).max(4),
  watch_item: z.string(),
});

export type SentimentBrief = z.infer<typeof SentimentBriefSchema>;

export type SentimentBriefResponse = {
  configured: boolean;
  model: string;
  tick_utc: string | null;
  cached: boolean;
  brief: SentimentBrief | null;
  error?: string;
};

const BRIEF_TTL_MS = 15 * 60 * 1000;
let cachedBrief: { tickUtc: string; storedAt: number; brief: SentimentBrief } | null = null;

export function resetSentimentBriefCache(): void {
  cachedBrief = null;
}

/**
 * Generates and caches a concise market driver brief per 15-minute sentiment tick
 * using the free-tier `gemini-3.5-flash-lite` model. Not financial advice.
 */
export async function getOrGenerateSentimentBrief(args: {
  latestTick: SentimentTickRow | null;
  runner?: typeof runGeminiJsonInteraction;
  now?: number;
}): Promise<SentimentBriefResponse> {
  const now = args.now ?? Date.now();
  const tick = args.latestTick;
  if (!tick) {
    return {
      configured: isGeminiConfigured(),
      model: GEMINI_FAST_MODEL,
      tick_utc: null,
      cached: false,
      brief: null,
    };
  }

  if (
    cachedBrief &&
    cachedBrief.tickUtc === tick.tick_utc &&
    now - cachedBrief.storedAt < BRIEF_TTL_MS
  ) {
    return {
      configured: true,
      model: GEMINI_FAST_MODEL,
      tick_utc: tick.tick_utc,
      cached: true,
      brief: cachedBrief.brief,
    };
  }

  if (!args.runner && !isGeminiConfigured()) {
    return {
      configured: false,
      model: GEMINI_FAST_MODEL,
      tick_utc: tick.tick_utc,
      cached: false,
      brief: null,
    };
  }

  const snapshot = {
    tick_utc: tick.tick_utc,
    btc_usd: tick.btc_coinbase,
    composite: tick.composite,
    composite_status: tick.composite_status,
    altme_fng: tick.altme_fng,
    pillars: {
      x_social_trends: tick.x_pillar?.score ?? null,
      etf_flows: tick.etf_pillar?.score ?? null,
      derivatives: tick.deriv_pillar?.score ?? null,
      polymarket: tick.pm_pillar?.score ?? null,
    },
    kalshi_vs_pm_pp: tick.divergence_pp,
  };

  try {
    const run = args.runner ?? runGeminiJsonInteraction;
    const brief = await run({
      model: GEMINI_FAST_MODEL,
      schema: SentimentBriefSchema,
      systemInstruction:
        'You summarize quantitative BTC sentiment telemetry neutrally in plain English. Never give investment or trading advice.',
      input: `Summarize the latest 4-pillar Bitcoin Fear & Greed tick objectively:\n${JSON.stringify(snapshot)}`,
    });
    cachedBrief = { tickUtc: tick.tick_utc, storedAt: now, brief };
    return {
      configured: true,
      model: GEMINI_FAST_MODEL,
      tick_utc: tick.tick_utc,
      cached: false,
      brief,
    };
  } catch (error) {
    return {
      configured: true,
      model: GEMINI_FAST_MODEL,
      tick_utc: tick.tick_utc,
      cached: false,
      brief: null,
      error: error instanceof Error ? error.message : 'Unable to generate brief.',
    };
  }
}
