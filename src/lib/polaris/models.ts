import { REQUIRED_AFFIRMATIONS } from './demo-public';
import { sha256Hex } from './hash';
import { sumLineAmounts } from './money';
import { parseInvoiceJson, type ExtractedInvoice } from './document';
import type { Consensus, ModelVote, ModelVoteName } from './types';

export type ModelPin = {
  readonly label: string;
  readonly pin: string;
};

export const MODEL_PINS: readonly ModelPin[] = [
  { label: 'Model A', pin: 'family-a-structure@1.0.0' },
  { label: 'Model B', pin: 'family-b-bytes@1.0.0' },
  { label: 'Model C', pin: 'family-c-crossfoot@1.0.0' },
] as const;

export function modelPinsHash(pins: readonly ModelPin[] = MODEL_PINS): string {
  return `sha256:${sha256Hex(pins.map((pin) => pin.pin).join('\n'))}`;
}

export const MODEL_PINS_HASH = modelPinsHash(MODEL_PINS);

const AFFIRMATIVE = new Set<ModelVoteName>(['CLEAN', 'MATCH']);
const BLOCKED_FLAGS = new Set(['DRAFT', 'VOID', 'CREDIT_MEMO', 'PACKING_SLIP', 'PURCHASE_ORDER']);

export type ModelInput = {
  extracted: ExtractedInvoice;
  canonical: string;
};

export type ModelRunner = (input: ModelInput) => ModelVote[];

/** Three deterministic fixture checkers. A PASS needs every one to affirm. */
export function defaultModels(input: ModelInput): ModelVote[] {
  const blocked = input.extracted.flags.some((flag) => BLOCKED_FLAGS.has(flag));
  const structure: ModelVoteName = blocked ? 'FAIL' : 'CLEAN';

  let bytesVote: ModelVoteName = 'FAIL';
  const reread = parseInvoiceJson(input.canonical);
  if (reread && reread.payout_destination === input.extracted.payout_destination && reread.total_minor === input.extracted.total_minor) {
    bytesVote = 'MATCH';
  }

  let crossfoot: ModelVoteName = 'CLEAN';
  if (input.extracted.truncated) crossfoot = 'TRUNCATED';
  else {
    const summed = sumLineAmounts(input.extracted.line_items);
    if (!summed.ok || summed.total !== input.extracted.total_minor) crossfoot = 'FAIL';
  }

  const votes: ModelVoteName[] = [structure, bytesVote, crossfoot];
  return MODEL_PINS.map((pin, index) => ({ label: pin.label, pin: pin.pin, vote: votes[index] }));
}

export function consensusFrom(votes: ModelVote[], expectedPins: readonly ModelPin[] = MODEL_PINS): Consensus {
  const affirmations = votes.filter((vote) => AFFIRMATIVE.has(vote.vote)).length;
  const pinned = expectedPins.every((pin, index) => votes[index]?.pin === pin.pin && votes[index]?.label === pin.label);
  const passed = pinned && votes.length === REQUIRED_AFFIRMATIONS && affirmations === REQUIRED_AFFIRMATIONS;
  return { affirmations, required: REQUIRED_AFFIRMATIONS, passed, votes };
}

export function consensusLine(consensus: Consensus): string {
  const head = `${consensus.affirmations}/3 agree · 3/3 required`;
  return consensus.passed ? `${head} to pass` : `${head} · not passed`;
}
