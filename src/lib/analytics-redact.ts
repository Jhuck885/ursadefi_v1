// Redacts URLs before they are sent to Vercel Web Analytics / Speed Insights.
// - /pay/<anything> becomes /pay/[id]
// - query strings and hashes are always dropped (pay tokens live in the hash)
// - any XRPL classic address that slips into the path is replaced
const R_ADDRESS = /r[1-9A-HJ-NP-Za-km-z]{24,34}/g;

export function redactUrl(url: string): string {
  let origin = '';
  let path = url;
  try {
    const u = new URL(url);
    origin = u.origin;
    path = u.pathname;
  } catch {
    path = url.split(/[?#]/)[0];
  }
  path = path.split(/[?#]/)[0];
  path = path.replace(/^\/pay\/.*$/, '/pay/[id]');
  path = path.replace(R_ADDRESS, '[redacted]');
  return origin + path;
}

export function redactEvent<T extends { url: string }>(event: T): T {
  return { ...event, url: redactUrl(event.url) };
}
