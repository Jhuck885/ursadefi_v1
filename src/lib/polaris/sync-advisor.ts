import 'server-only';
import * as z from 'zod';
import {
  GEMINI_DECISION_MODEL,
  GEMINI_FAST_MODEL,
  isGeminiConfigured,
  runGeminiDecision,
  runGeminiJsonInteraction,
} from '@/lib/gemini';
import { diffOpenApiSpecs, type OpenApiStructuralDiff } from './openapi-diff';
import { classifyDrift, sanitizeChangelogText, type SyncCheckResult } from './sync-drift';

const GeminiAdviceSchema = z.object({
  summary: z.string(),
  migration_steps: z.array(z.string()).max(8),
  breaking_risk_notes: z.array(z.string()).max(6),
});

export type SyncAdvisoryResult = {
  classification: SyncCheckResult;
  structural_diff: OpenApiStructuralDiff | null;
  gemini_advisory: {
    configured: boolean;
    model: string;
    decision_model: string;
    breaking_risk_probability: number | null;
    summary: string | null;
    migration_steps: string[];
    breaking_risk_notes: string[];
    error?: string;
  };
};

export type AdvisorRunners = {
  jsonRunner?: typeof runGeminiJsonInteraction;
  decisionRunner?: typeof runGeminiDecision;
};

/**
 * Combines deterministic drift classification, optional structural OpenAPI diffing,
 * and free-tier Gemini (`gemini-3.5-flash-lite` + `gemini-decision-2`) migration advice.
 * AI output is strictly advisory and can never downgrade a `breaking` classification.
 */
export async function advisePolarisSyncDrift(args: {
  schemaVersion: string;
  openapiSha256?: string;
  previousOpenApi?: unknown;
  currentOpenApi?: unknown;
  runners?: AdvisorRunners;
}): Promise<SyncAdvisoryResult> {
  const baseClassification = classifyDrift({
    schema_version: args.schemaVersion,
    openapi_sha256: args.openapiSha256,
  });

  const structuralDiff =
    args.previousOpenApi !== undefined && args.currentOpenApi !== undefined
      ? diffOpenApiSpecs(args.previousOpenApi, args.currentOpenApi)
      : null;

  const classification: SyncCheckResult =
    structuralDiff?.breaking && baseClassification.drift !== 'breaking'
      ? {
          ...baseClassification,
          drift: 'breaking',
          reasons: [
            ...baseClassification.reasons,
            ...structuralDiff.reasons.map((r) => sanitizeChangelogText(r)),
          ].slice(0, 50),
          directives: [
            {
              action: 'halt_and_review' as const,
              detail: 'Structural OpenAPI diff detected breaking changes.',
            },
            ...baseClassification.directives,
          ].slice(0, 50),
        }
      : baseClassification;

  const hasInjectedRunners = Boolean(args.runners?.jsonRunner || args.runners?.decisionRunner);
  if (!hasInjectedRunners && !isGeminiConfigured()) {
    return {
      classification,
      structural_diff: structuralDiff,
      gemini_advisory: {
        configured: false,
        model: GEMINI_FAST_MODEL,
        decision_model: GEMINI_DECISION_MODEL,
        breaking_risk_probability: null,
        summary: null,
        migration_steps: [],
        breaking_risk_notes: [],
      },
    };
  }

  const contextPayload = JSON.stringify({
    drift: classification.drift,
    pinned: classification.pinned,
    live: classification.live,
    releases: classification.releases,
    diff: classification.diff,
    structural_diff: structuralDiff,
  });

  try {
    const runJson = args.runners?.jsonRunner ?? runGeminiJsonInteraction;
    const runDecision = args.runners?.decisionRunner ?? runGeminiDecision;

    const [advice, decision] = await Promise.all([
      runJson({
        model: GEMINI_FAST_MODEL,
        schema: GeminiAdviceSchema,
        systemInstruction:
          'You are a concise API migration advisor for Polaris One. Output concrete, safe TypeScript/HTTP migration steps without shell commands or markdown HTML.',
        input: `Summarize the Polaris One schema drift and safe developer migration steps for this verified contract diff:\n${contextPayload}`,
      }),
      runDecision({
        model: GEMINI_DECISION_MODEL,
        input: contextPayload,
        questions: {
          requires_code_changes: {
            type: 'noul',
            instructions: 'Does this schema diff likely require customer integration code changes beyond regenerating types?',
          },
        },
      }),
    ]);

    const answer = decision.answers?.requires_code_changes;
    const prob = answer?.type === 'noul' ? Number(answer.noul ?? 0) : null;

    return {
      classification,
      structural_diff: structuralDiff,
      gemini_advisory: {
        configured: true,
        model: GEMINI_FAST_MODEL,
        decision_model: GEMINI_DECISION_MODEL,
        breaking_risk_probability: prob,
        summary: sanitizeChangelogText(advice.summary, 600),
        migration_steps: advice.migration_steps.map((s) => sanitizeChangelogText(s, 300)),
        breaking_risk_notes: advice.breaking_risk_notes.map((s) => sanitizeChangelogText(s, 300)),
      },
    };
  } catch (error) {
    return {
      classification,
      structural_diff: structuralDiff,
      gemini_advisory: {
        configured: true,
        model: GEMINI_FAST_MODEL,
        decision_model: GEMINI_DECISION_MODEL,
        breaking_risk_probability: null,
        summary: null,
        migration_steps: [],
        breaking_risk_notes: [],
        error: error instanceof Error ? error.message : 'Gemini advisor unavailable.',
      },
    };
  }
}
