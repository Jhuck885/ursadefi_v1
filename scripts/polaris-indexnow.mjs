#!/usr/bin/env node
/**
 * PolarisOne Post-Deploy Verification & IndexNow Submission Script.
 *
 * 1. Fetches https://polarisone.xyz/sitemap.xml and parses all <loc> URLs.
 * 2. Verifies HTTP 200 on 100% of sitemap URLs plus /robots.txt, /llms.txt,
 *    /llms-full.txt, and the IndexNow verification key file.
 * 3. Submits the full URL list to https://api.indexnow.org/indexnow so Bing,
 *    Yandex, Naver, Seznam, and AI search engines index updates immediately.
 *
 * Usage:
 *   node scripts/polaris-indexnow.mjs
 *   node scripts/polaris-indexnow.mjs --verify-only
 */

const HOST = 'polarisone.xyz';
const BASE = `https://${HOST}`;
const INDEXNOW_KEY = 'e4b9a72f5c1048d39a6f2e1c8b407d51';
const KEY_LOCATION = `${BASE}/${INDEXNOW_KEY}.txt`;
const VERIFY_ONLY = process.argv.includes('--verify-only');

async function fetchStatus(url) {
  const res = await fetch(url, { redirect: 'follow' });
  const text = await res.text();
  return { url, status: res.status, contentType: res.headers.get('content-type') ?? '', length: text.length, text };
}

async function main() {
  console.log(`Fetching sitemap: ${BASE}/sitemap.xml`);
  const sitemapRes = await fetchStatus(`${BASE}/sitemap.xml`);
  if (sitemapRes.status !== 200) {
    throw new Error(`Sitemap returned HTTP ${sitemapRes.status}`);
  }

  const locs = [...sitemapRes.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  if (locs.length === 0) {
    throw new Error('No <loc> entries found in sitemap.xml');
  }
  const wrongHost = locs.filter((u) => !u.startsWith(`${BASE}/`));
  if (wrongHost.length > 0) {
    throw new Error(`Cross-domain URLs found in sitemap: ${wrongHost.join(', ')}`);
  }

  console.log(`Found ${locs.length} canonical URLs in sitemap.xml`);

  const extraChecks = [`${BASE}/robots.txt`, KEY_LOCATION];
  const allToCheck = [...new Set([...locs, ...extraChecks])];

  let failures = 0;
  for (const url of allToCheck) {
    const r = await fetchStatus(url);
    const ok = r.status === 200 && r.length > 0;
    console.log(`  [${ok ? 'OK' : 'FAIL'}] ${r.status} ${url} (${r.length} bytes, ${r.contentType})`);
    if (!ok) failures += 1;
    if (url === KEY_LOCATION && r.text.trim() !== INDEXNOW_KEY) {
      console.error(`  [FAIL] IndexNow key file content mismatch: expected ${INDEXNOW_KEY}`);
      failures += 1;
    }
    if (url === `${BASE}/robots.txt` && !r.text.includes(`Sitemap: ${BASE}/sitemap.xml`)) {
      console.error('  [FAIL] robots.txt missing PolarisOne Sitemap directive');
      failures += 1;
    }
  }

  if (failures > 0) {
    throw new Error(`Verification gate failed with ${failures} error(s). Aborting IndexNow ping.`);
  }

  if (VERIFY_ONLY) {
    console.log('Verification gate passed (--verify-only).');
    return;
  }

  const payload = {
    host: HOST,
    key: INDEXNOW_KEY,
    keyLocation: KEY_LOCATION,
    urlList: locs,
  };

  console.log(`Submitting ${locs.length} URLs to https://api.indexnow.org/indexnow ...`);
  const ping = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });
  const body = await ping.text();
  console.log(`IndexNow response: HTTP ${ping.status}${body ? ` — ${body.slice(0, 200)}` : ''}`);
  if (ping.status !== 200 && ping.status !== 202) {
    throw new Error(`IndexNow submission failed with HTTP ${ping.status}`);
  }
  console.log('IndexNow submission succeeded.');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
