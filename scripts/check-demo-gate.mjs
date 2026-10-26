#!/usr/bin/env node
/**
 * Proves the /demo preview is locked outside Vercel preview deployments.
 * Run after `next build`:  node scripts/check-demo-gate.mjs
 *
 * Starts `next start` three times (VERCEL_ENV=production, no VERCEL_ENV, VERCEL_ENV=preview) and
 * checks every /demo route: 404 with no sample data in the body for the first two, 200 for preview.
 */
import { spawn } from 'node:child_process';

const ROUTES = ['/demo', '/demo/dashboard', '/demo/invoices/new', '/demo/pay', '/demo/payment'];
const LEAK = /Demo Co|DEMO-000|Demo preview/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(label, vercelEnv, port, expectOpen) {
  const env = { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' };
  delete env.VERCEL_ENV;
  if (vercelEnv) env.VERCEL_ENV = vercelEnv;
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], {
    env,
    stdio: 'ignore',
  });
  let failures = 0;
  try {
    for (let i = 0; i < 60; i++) {
      try {
        await fetch(`http://127.0.0.1:${port}/`);
        break;
      } catch {
        await sleep(500);
      }
    }
    for (const route of ROUTES) {
      const res = await fetch(`http://127.0.0.1:${port}${route}`);
      const body = await res.text();
      const leaked = LEAK.test(body);
      const ok = expectOpen ? res.status === 200 : res.status === 404 && !leaked;
      if (!ok) failures++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} [${label}] ${route} -> ${res.status}${!expectOpen && leaked ? ' (sample data in body)' : ''}`);
    }
  } finally {
    child.kill('SIGTERM');
    await sleep(500);
  }
  return failures;
}

const failures =
  (await run('VERCEL_ENV=production', 'production', 3931, false)) +
  (await run('no VERCEL_ENV', undefined, 3932, false)) +
  (await run('VERCEL_ENV=preview', 'preview', 3933, true));
console.log(failures ? `${failures} check(s) failed` : 'demo gate OK');
process.exit(failures ? 1 : 0);
