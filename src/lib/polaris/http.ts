import { polarisSchemaHeaders } from './changelog';

export function polarisResponseHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    ...polarisSchemaHeaders(),
    ...extra,
  };
}

export function polarisJson(body: unknown, status = 200, extra?: Record<string, string>): Response {
  return Response.json(body, {
    status,
    headers: polarisResponseHeaders(extra),
  });
}

export function polarisEmpty(status: number, extra?: Record<string, string>): Response {
  return new Response(null, {
    status,
    headers: polarisResponseHeaders(extra),
  });
}
