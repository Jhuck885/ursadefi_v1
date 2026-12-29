import 'server-only';
import { GoogleGenAI } from '@google/genai';
import * as z from 'zod';

/**
 * Free-tier-eligible Gemini models (Google AI Studio Free Tier, $0 to develop).
 * Never use paid-tier-only models (e.g., gemini-nano-banana-3, lyria-4, genie-4) here.
 */
export const GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_REASONING_MODEL = 'gemini-helium';
export const GEMINI_DECISION_MODEL = 'gemini-decision-2';

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || '';
  return key.length > 0 ? key : null;
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey() !== null;
}

export function createGeminiClient(options?: {
  apiVersion?: 'v1' | 'v1beta';
  timeoutMs?: number;
}): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  const httpOptions: { apiVersion?: string; timeout?: number } = {};
  if (options?.apiVersion) httpOptions.apiVersion = options.apiVersion;
  if (options?.timeoutMs) httpOptions.timeout = options.timeoutMs;
  return new GoogleGenAI({
    apiKey,
    ...(Object.keys(httpOptions).length > 0 ? { httpOptions } : {}),
  });
}

export type GeminiInputPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string; resolution?: 'low' | 'medium' | 'high' };

export async function runGeminiJsonInteraction<T extends z.ZodTypeAny>(args: {
  schema: T;
  input: string | GeminiInputPart[];
  model?: string;
  systemInstruction?: string;
  timeoutMs?: number;
  client?: GoogleGenAI | null;
}): Promise<z.infer<T>> {
  const client = args.client ?? createGeminiClient({ timeoutMs: args.timeoutMs ?? 20_000 });
  if (!client) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }
  const jsonSchema = z.toJSONSchema(args.schema) as Record<string, unknown>;
  const interaction = await client.interactions.create({
    model: args.model ?? GEMINI_FAST_MODEL,
    input: args.input as never,
    ...(args.systemInstruction ? { system_instruction: args.systemInstruction } : {}),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: jsonSchema,
    } as never,
  });
  const text = interaction.output_text ?? '';
  if (!text.trim()) {
    throw new Error('Gemini returned an empty structured response.');
  }
  return args.schema.parse(JSON.parse(text));
}

export type DecisionQuestionSpec =
  | { type: 'noul'; instructions: string }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'score'; instructions: string; criteria: string[] };

export async function runGeminiDecision(args: {
  input: string | GeminiInputPart[];
  questions: Record<string, DecisionQuestionSpec>;
  model?: string;
  timeoutMs?: number;
  client?: GoogleGenAI | null;
}) {
  const client = args.client ?? createGeminiClient({ apiVersion: 'v1beta', timeoutMs: args.timeoutMs ?? 20_000 });
  if (!client) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }
  return client.decisions.create({
    model: args.model ?? GEMINI_DECISION_MODEL,
    input: args.input as never,
    questions: args.questions as never,
  });
}
