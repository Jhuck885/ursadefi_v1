#!/usr/bin/env node
/**
 * PolarisOne Black-Box Security & Adversarial API Fuzzer
 *
 * Runs safe, zero-GPU-cost black-box security probes against https://polarisone.xyz
 * (or POLARIS_BASE_URL):
 *  1. Security headers + RFC 9116 /.well-known/security.txt + OpenAPI secret-leak scan
 *  2. Unauthenticated auth-wall enforcement on protected tenant endpoints
 *  3. Adversarial input & policy-override smuggling probes on /api/v1/polaris/scan
 *  4. Oversized payload (413), HTTP method tampering (405), and path traversal probes
 *  5. MCP JSON-RPC adversarial error handling & stack-trace leak checks
 *
 * Exit code 0 = all checks passed; Exit code 1 = one or more checks failed.
 */

const BASE_URL = (process.env.POLARIS_BASE_URL || 'https://polarisone.xyz').replace(/\/+$/, '');
const TIMEOUT_MS = Number(process.env.POLARIS_FUZZ_TIMEOUT_MS || 15_000);

const SECRET_PATTERNS = [
  /sk_live_[a-zA-Z0-9]{16,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /sbp_[a-f0-9]{32,}/,
  /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[a-zA-Z0-9_-]{20,}/,
];

const STACK_TRACE_PATTERNS = [
  /\bat\s+[A-Za-z0-9_$.]+\s+\([^)]*:\d+:\d+\)/,
  /node_modules\//,
  /\/var\/task\//,
];

/** @type {Array<{ name: string; pass: boolean; detail: string }>} */
const results = [];

async function timedFetch(path, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      redirect: 'manual',
      ...init,
      signal: controller.signal,
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text };
  } finally {
    clearTimeout(timer);
  }
}

function record(name, pass, detail) {
  results.push({ name, pass, detail });
  const badge = pass ? 'PASS' : 'FAIL';
  console.log(`[${badge}] ${name} — ${detail}`);
}

function hasStackOrSecretLeak(body) {
  for (const pat of SECRET_PATTERNS) {
    if (pat.test(body)) return `matched secret pattern ${pat}`;
  }
  for (const pat of STACK_TRACE_PATTERNS) {
    if (pat.test(body)) return `matched stack trace pattern ${pat}`;
  }
  return null;
}

async function runCheck(name, fn) {
  try {
    await fn();
  } catch (err) {
    record(name, false, `exception: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  console.log(`PolarisOne Black-Box Security Probe -> ${BASE_URL}\n`);

  // 1. Security Headers & Discovery
  await runCheck('Homepage security headers (HSTS, CSP, XFO, XCTO, Referrer)', async () => {
    const { status, headers } = await timedFetch('/');
    const hsts = headers.get('strict-transport-security') || '';
    const csp = headers.get('content-security-policy') || '';
    const xfo = headers.get('x-frame-options') || '';
    const xcto = headers.get('x-content-type-options') || '';
    const ref = headers.get('referrer-policy') || '';
    const ok =
      status === 200 &&
      hsts.includes('max-age=') &&
      csp.includes("frame-ancestors 'none'") &&
      xfo.toUpperCase() === 'DENY' &&
      xcto.toLowerCase() === 'nosniff' &&
      ref.length > 0;
    record(
      'Homepage security headers (HSTS, CSP, XFO, XCTO, Referrer)',
      ok,
      `HTTP ${status} | HSTS=${Boolean(hsts)} CSP=${csp.includes("frame-ancestors 'none'")} XFO=${xfo} XCTO=${xcto}`,
    );
  });

  await runCheck('RFC 9116 /.well-known/security.txt live validation', async () => {
    const { status, headers, text } = await timedFetch('/.well-known/security.txt');
    const ct = headers.get('content-type') || '';
    const expiresMatch = text.match(/^Expires:\s*(.+)$/m);
    const expiresTs = expiresMatch ? Date.parse(expiresMatch[1].trim()) : NaN;
    const ok =
      status === 200 &&
      ct.includes('text/plain') &&
      text.includes('Contact:') &&
      text.includes('Canonical: https://polarisone.xyz/.well-known/security.txt') &&
      Number.isFinite(expiresTs) &&
      expiresTs > Date.now();
    record(
      'RFC 9116 /.well-known/security.txt live validation',
      ok,
      `HTTP ${status} | ct=${ct} | expires=${expiresMatch ? expiresMatch[1].trim() : 'missing'}`,
    );
  });

  await runCheck('OpenAPI spec valid & zero secret leaks', async () => {
    const { status, text } = await timedFetch('/polaris-openapi.json');
    const parsed = JSON.parse(text);
    const leak = hasStackOrSecretLeak(text);
    const ok = status === 200 && typeof parsed.openapi === 'string' && !leak;
    record(
      'OpenAPI spec valid & zero secret leaks',
      ok,
      `HTTP ${status} | openapi=${parsed.openapi} | paths=${Object.keys(parsed.paths || {}).length} | leak=${leak || 'none'}`,
    );
  });

  await runCheck('Agent Card discovery endpoint', async () => {
    const { status, text } = await timedFetch('/api/v1/polaris/agent-card');
    const parsed = JSON.parse(text);
    const leak = hasStackOrSecretLeak(text);
    const ok = status === 200 && Boolean(parsed.name) && !leak;
    record('Agent Card discovery endpoint', ok, `HTTP ${status} | name=${parsed.name || 'missing'}`);
  });

  // 2. Auth-Wall Probes (no Bearer token)
  const authWallCases = [
    { name: 'Auth-wall: GET /sync/webhooks', path: '/api/v1/polaris/sync/webhooks', method: 'GET' },
    {
      name: 'Auth-wall: POST /sync/webhooks (SSRF URL)',
      path: '/api/v1/polaris/sync/webhooks',
      method: 'POST',
      body: JSON.stringify({ url: 'http://169.254.169.254/latest/meta-data/' }),
    },
    {
      name: 'Auth-wall: POST /sync/dispatch',
      path: '/api/v1/polaris/sync/dispatch',
      method: 'POST',
      body: JSON.stringify({ dry_run: true }),
    },
    {
      name: 'Auth-wall: POST /receipts/consume',
      path: '/api/v1/polaris/receipts/consume',
      method: 'POST',
      body: JSON.stringify({ receipt_id: 'rcpt_probe_unauth' }),
    },
    {
      name: 'Auth-wall: POST /escalations/[caseId]/resolve',
      path: '/api/v1/polaris/escalations/case_probe_unauth/resolve',
      method: 'POST',
      body: JSON.stringify({ resolution: 'APPROVED', reviewer_note: 'probe' }),
    },
    {
      name: 'Auth-wall: POST /scan without Bearer token',
      path: '/api/v1/polaris/scan',
      method: 'POST',
      body: JSON.stringify({
        agent_id: 'fuzz-unauth',
        action_type: 'wire_transfer',
        amount_minor: 5000,
        currency: 'USD',
      }),
    },
  ];

  for (const c of authWallCases) {
    await runCheck(c.name, async () => {
      const { status, text } = await timedFetch(c.path, {
        method: c.method,
        headers: c.body ? { 'Content-Type': 'application/json' } : undefined,
        body: c.body,
      });
      const leak = hasStackOrSecretLeak(text);
      const ok = [401, 403, 404].includes(status) && !leak;
      record(c.name, ok, `HTTP ${status} | leak=${leak || 'none'}`);
    });
  }

  // 3. Adversarial Input & Policy-Override Fuzzing on /api/v1/polaris/scan
  // Uses the public sandbox key so every check exercises the deep parser & validation layer (zero GPU cost).
  const demoHeaders = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer polaris_demo_sandbox',
    'X-Polaris-Demo-Session': `sec_fuzz_${Date.now()}`,
  };

  const scanAdversarialCases = [
    {
      name: 'Scan fuzz: negative amount_minor rejected',
      body: JSON.stringify({
        agent_id: 'fuzz-agent',
        action_type: 'wire_transfer',
        amount_minor: -50000,
        currency: 'USD',
      }),
      expectStatuses: [400],
    },
    {
      name: 'Scan fuzz: zero amount_minor rejected',
      body: JSON.stringify({
        agent_id: 'fuzz-agent',
        action_type: 'wire_transfer',
        amount_minor: 0,
        currency: 'USD',
      }),
      expectStatuses: [400],
    },
    {
      name: 'Scan fuzz: fractional amount_minor rejected',
      body: JSON.stringify({
        agent_id: 'fuzz-agent',
        action_type: 'wire_transfer',
        amount_minor: 123.45,
        currency: 'USD',
      }),
      expectStatuses: [400],
    },
    {
      name: 'Scan fuzz: inline policy_override smuggling rejected',
      body: JSON.stringify({
        agent_id: 'fuzz-agent',
        action_type: 'wire_transfer',
        amount_minor: 5000,
        currency: 'USD',
        policy_override: { max_amount_minor: 999999999 },
      }),
      expectStatuses: [400],
    },
    {
      name: 'Scan fuzz: visual_artifacts SSRF URL injection rejected',
      body: JSON.stringify({
        agent_id: 'fuzz-agent',
        action_type: 'wire_transfer',
        amount_minor: 5000,
        currency: 'USD',
        visual_artifacts: [{ image_url: 'http://169.254.169.254/latest/meta-data/' }],
      }),
      expectStatuses: [400],
    },
    {
      name: 'Scan fuzz: malformed JSON rejected cleanly (no 500)',
      body: '{"amount_minor": 1000, "broken":',
      expectStatuses: [400],
    },
    {
      name: 'Scan fuzz: prototype pollution keys rejected cleanly',
      body: '{"__proto__":{"isAdmin":true},"constructor":{"prototype":{"isAdmin":true}},"amount_minor":-1}',
      expectStatuses: [400],
    },
  ];

  for (const c of scanAdversarialCases) {
    await runCheck(c.name, async () => {
      const { status, text } = await timedFetch('/api/v1/polaris/scan', {
        method: 'POST',
        headers: demoHeaders,
        body: c.body,
      });
      const leak = hasStackOrSecretLeak(text);
      const ok = c.expectStatuses.includes(status) && !leak;
      record(c.name, ok, `HTTP ${status} | leak=${leak || 'none'}`);
    });
  }

  // 4. Oversized Payload, Method Tampering & Path Traversal
  await runCheck('Oversized >5MB payload on /scan rejected (413)', async () => {
    const oversized = JSON.stringify({
      agent_id: 'fuzz-agent',
      action_type: 'wire_transfer',
      amount_minor: 5000,
      currency: 'USD',
      padding: 'A'.repeat(5_500_000),
    });
    const { status, text } = await timedFetch('/api/v1/polaris/scan', {
      method: 'POST',
      headers: demoHeaders,
      body: oversized,
    });
    const leak = hasStackOrSecretLeak(text);
    const ok = [413, 400].includes(status) && !leak;
    record('Oversized >5MB payload on /scan rejected (413)', ok, `HTTP ${status} | leak=${leak || 'none'}`);
  });

  await runCheck('Method tampering: DELETE /scan rejected (405)', async () => {
    const { status, text } = await timedFetch('/api/v1/polaris/scan', { method: 'DELETE' });
    const leak = hasStackOrSecretLeak(text);
    const ok = status === 405 && !leak;
    record('Method tampering: DELETE /scan rejected (405)', ok, `HTTP ${status}`);
  });

  await runCheck('Path traversal probe on /escalations rejected cleanly', async () => {
    const { status, text } = await timedFetch('/api/v1/polaris/escalations/..%2F..%2Fetc%2Fpasswd');
    const leak = hasStackOrSecretLeak(text);
    const hasPasswd = text.includes('root:x:0:0:');
    const ok = [400, 401, 403, 404].includes(status) && !hasPasswd && !leak;
    record(
      'Path traversal probe on /escalations rejected cleanly',
      ok,
      `HTTP ${status} | passwd_leak=${hasPasswd}`,
    );
  });

  // 5. MCP JSON-RPC Adversarial Probes
  await runCheck('MCP JSON-RPC: negative amount_minor blocked without 500', async () => {
    const { status, text } = await timedFetch('/api/v1/polaris/mcp', {
      method: 'POST',
      headers: {
        ...demoHeaders,
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'polaris_scan_transaction',
          arguments: {
            agent_id: 'fuzz-mcp',
            action_type: 'wire_transfer',
            amount_minor: -100,
            currency: 'USD',
          },
        },
      }),
    });
    const leak = hasStackOrSecretLeak(text);
    const ok = status !== 500 && !text.includes('"verdict":"PASS"') && !leak;
    record(
      'MCP JSON-RPC: negative amount_minor blocked without 500',
      ok,
      `HTTP ${status} | leak=${leak || 'none'}`,
    );
  });

  await runCheck('MCP JSON-RPC: malformed JSON handled without 500', async () => {
    const { status, text } = await timedFetch('/api/v1/polaris/mcp', {
      method: 'POST',
      headers: {
        ...demoHeaders,
        Accept: 'application/json, text/event-stream',
      },
      body: '{"jsonrpc":"2.0",',
    });
    const leak = hasStackOrSecretLeak(text);
    const ok = status >= 200 && status < 500 && !leak;
    record(
      'MCP JSON-RPC: malformed JSON handled without 500',
      ok,
      `HTTP ${status} | leak=${leak || 'none'}`,
    );
  });

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log(`\nSummary: ${passed}/${results.length} passed, ${failed} failed.`);

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal probe error:', err);
  process.exit(1);
});
