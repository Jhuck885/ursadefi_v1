import type {
  AgentScanInput,
  AgentScanResponse,
  EscalationStatusResponse,
  PolarisReceipt,
  SandboxSessionResponse,
  VerifyInvoiceInput,
  VerifyReceiptResponse,
} from './types.ts';

const DEFAULT_BASE_URL = 'https://polarisone.xyz';
const FORBIDDEN_URL_FIELD_RE = /(^|_)(url|uri|href|link)$/i;

export class PolarisGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PolarisGuardError';
  }
}

export class PolarisApiError extends PolarisGuardError {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'PolarisApiError';
    this.status = status;
    this.code = code;
  }
}

export class PolarisBlockedError extends PolarisGuardError {
  readonly result: AgentScanResponse;

  constructor(result: AgentScanResponse) {
    const reason = result.receipt.reasons[0] ?? 'Transaction blocked by Polaris One policy or VLM check.';
    super(`Polaris One FAIL (${result.receipt.jti}): ${reason}`);
    this.name = 'PolarisBlockedError';
    this.result = result;
  }
}

export class PolarisEscalatedError extends PolarisGuardError {
  readonly result: AgentScanResponse;
  readonly caseId: string | null;

  constructor(result: AgentScanResponse) {
    const caseId = result.escalation_case?.case_id ?? null;
    const reason = result.receipt.reasons[0] ?? 'Human approval required before execution.';
    super(`Polaris One ESCALATE${caseId ? ` [${caseId}]` : ''}: ${reason}`);
    this.name = 'PolarisEscalatedError';
    this.result = result;
    this.caseId = caseId;
  }
}

export interface PolarisGuardConfig {
  apiKey: string;
  baseUrl?: string;
  policyId?: string;
  demoSessionId?: string;
  timeoutMs?: number;
}

function assertNoUrlFetchFields(payload: unknown): void {
  if (!payload || typeof payload !== 'object') return;
  const record = payload as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (FORBIDDEN_URL_FIELD_RE.test(key) || key === 'document_url' || key === 'pdf_url') {
      throw new PolarisGuardError(
        `Field '${key}' is not accepted by Polaris One. Supply inline base64 document/screenshot bytes instead.`,
      );
    }
  }
  if (Array.isArray(record.visual_artifacts)) {
    for (const item of record.visual_artifacts) {
      if (item && typeof item === 'object') {
        assertNoUrlFetchFields(item);
      }
    }
  }
}

function defaultIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `pol_${globalThis.crypto.randomUUID()}`;
  }
  return `pol_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export class PolarisGuard {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly policyId?: string;
  readonly demoSessionId?: string;
  readonly timeoutMs: number;

  constructor(config: PolarisGuardConfig) {
    if (!config.apiKey || !config.apiKey.trim()) {
      throw new PolarisGuardError('apiKey is required (use PolarisGuard.sandbox() for zero-signup testing).');
    }
    this.baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.apiKey = config.apiKey.trim();
    this.policyId = config.policyId;
    this.demoSessionId = config.demoSessionId;
    this.timeoutMs = config.timeoutMs ?? 60_000;
  }

  /**
   * Provisions an isolated public sandbox session on polarisone.xyz without signup.
   */
  static async sandbox(baseUrl = DEFAULT_BASE_URL): Promise<PolarisGuard> {
    const origin = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${origin}/api/v1/polaris/sandbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = (await res.json()) as SandboxSessionResponse & { error?: string; message?: string };
    if (!res.ok) {
      throw new PolarisApiError(res.status, data.error ?? 'sandbox_error', data.message ?? 'Failed to start sandbox.');
    }
    return new PolarisGuard({
      apiKey: data.bearer_token,
      baseUrl: origin,
      policyId: data.policy_id,
      demoSessionId: data.session_id,
    });
  }

  private headers(withAuth = true): Record<string, string> {
    const out: Record<string, string> = { 'Content-Type': 'application/json' };
    if (withAuth) {
      out.Authorization = `Bearer ${this.apiKey}`;
      if (this.demoSessionId) {
        out['X-Polaris-Demo-Session'] = this.demoSessionId;
      }
    }
    return out;
  }

  private async requestJson<T>(path: string, init: { method: 'GET' | 'POST'; body?: unknown; auth?: boolean }): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: init.method,
        headers: this.headers(init.auth !== false),
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: controller.signal,
      });
      const text = await res.text();
      let parsed: unknown = {};
      try {
        parsed = text ? (JSON.parse(text) as unknown) : {};
      } catch {
        throw new PolarisApiError(res.status, 'invalid_json', `Non-JSON response from ${path} (${res.status}).`);
      }
      if (!res.ok) {
        const err = (parsed ?? {}) as { error?: string; message?: string };
        throw new PolarisApiError(
          res.status,
          err.error ?? `http_${res.status}`,
          err.message ?? `Polaris One request failed (${res.status}).`,
        );
      }
      return parsed as T;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Scans any enterprise AI agent transaction (SAP, Salesforce, AP, payment, browser) before execution.
   */
  async scanTransaction(input: AgentScanInput): Promise<AgentScanResponse> {
    assertNoUrlFetchFields(input);
    const policyId = input.policy_id ?? this.policyId;
    if (!policyId) {
      throw new PolarisGuardError('policy_id is required on scanTransaction() or PolarisGuardConfig.');
    }
    return this.requestJson<AgentScanResponse>('/api/v1/polaris/scan', {
      method: 'POST',
      body: {
        ...input,
        policy_id: policyId,
        idempotency_key: input.idempotency_key ?? defaultIdempotencyKey(),
      },
    });
  }

  /**
   * Verifies an invoice claim + document via Polaris One's 3-of-3 document consensus gate.
   */
  async verifyInvoice(input: VerifyInvoiceInput): Promise<PolarisReceipt> {
    assertNoUrlFetchFields(input);
    assertNoUrlFetchFields(input.document);
    const policyId = input.policy_id ?? this.policyId;
    if (!policyId) {
      throw new PolarisGuardError('policy_id is required on verifyInvoice() or PolarisGuardConfig.');
    }
    return this.requestJson<PolarisReceipt>('/api/v1/polaris/verify', {
      method: 'POST',
      body: { ...input, policy_id: policyId },
    });
  }

  /**
   * Public, zero-auth cryptographic verification of an Ed25519 Polaris receipt.
   */
  async verifyReceipt(receipt: PolarisReceipt): Promise<VerifyReceiptResponse> {
    return this.requestJson<VerifyReceiptResponse>('/api/v1/polaris/receipts/verify', {
      method: 'POST',
      auth: false,
      body: { receipt },
    });
  }

  /**
   * Marks a single-use PASS receipt jti as consumed immediately prior to funds transfer.
   */
  async consumeReceipt(jti: string): Promise<{ jti: string; consumed: boolean }> {
    return this.requestJson<{ jti: string; consumed: boolean }>('/api/v1/polaris/receipts/consume', {
      method: 'POST',
      body: { jti },
    });
  }

  async getEscalationStatus(caseId: string): Promise<EscalationStatusResponse> {
    return this.requestJson<EscalationStatusResponse>(
      `/api/v1/polaris/escalations/${encodeURIComponent(caseId)}`,
      { method: 'GET' },
    );
  }

  /**
   * Polls a human escalation case until a reviewer clicks APPROVE or REJECT, or throws on timeout.
   */
  async waitForEscalation(
    caseId: string,
    options?: { pollIntervalMs?: number; timeoutMs?: number },
  ): Promise<EscalationStatusResponse> {
    const interval = options?.pollIntervalMs ?? 2_000;
    const deadline = Date.now() + (options?.timeoutMs ?? 300_000);

    while (true) {
      const status = await this.getEscalationStatus(caseId);
      if (status.execution_decision !== 'WAIT') {
        return status;
      }
      if (Date.now() >= deadline) {
        throw new PolarisGuardError(`Timed out waiting for human decision on escalation case ${caseId}.`);
      }
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
  }

  /**
   * Fail-closed execution gate: scans transaction, pauses/throws on FAIL or ESCALATE,
   * optionally polls human approval, and runs `executeFn` only when authorized.
   */
  async guardAction<TResult>(
    input: AgentScanInput,
    executeFn: (scan: AgentScanResponse) => Promise<TResult> | TResult,
    options?: { waitForHuman?: boolean; humanTimeoutMs?: number },
  ): Promise<{ scan: AgentScanResponse; output: TResult }> {
    const scan = await this.scanTransaction(input);
    if (scan.allowed_to_execute) {
      const output = await executeFn(scan);
      return { scan, output };
    }

    if (scan.receipt.verdict === 'ESCALATE' && options?.waitForHuman && scan.escalation_case?.case_id) {
      const resolved = await this.waitForEscalation(scan.escalation_case.case_id, {
        timeoutMs: options.humanTimeoutMs,
      });
      if (resolved.allowed_to_execute) {
        const output = await executeFn(scan);
        return { scan, output };
      }
      throw new PolarisBlockedError(scan);
    }

    if (scan.receipt.verdict === 'ESCALATE') {
      throw new PolarisEscalatedError(scan);
    }
    throw new PolarisBlockedError(scan);
  }
}
