'use client';
/**
 * Browser helpers for the server-side data routes (/api/data/*). The server resolves the
 * wallet from the session cookie; nothing here sends or trusts a wallet address.
 * Callers must skip these in demo mode (demo is local-only).
 */
type Res<T> = { data: T | null; error: string | null; code?: string; status?: number };

async function call<T>(method: string, url: string, body?: unknown): Promise<Res<T>> {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { data: null, error: j?.error || `HTTP ${res.status}`, code: j?.code, status: res.status };
    return { data: (j?.data ?? null) as T, error: null };
  } catch (e: any) {
    return { data: null, error: e?.message || 'Network error' };
  }
}

const enc = encodeURIComponent;
export const api = {
  listInvoices: () => call<any[]>('GET', '/api/data/invoices'),
  createInvoice: (row: Record<string, unknown>) => call<{ id: string }>('POST', '/api/data/invoices', row),
  setInvoiceStatus: (id: string, status: string, extra: Record<string, unknown> = {}) =>
    call<{ status: string }>('PATCH', `/api/data/invoices/${enc(id)}`, { ...extra, status }),
  deleteInvoice: (id: string) => call<null>('DELETE', `/api/data/invoices/${enc(id)}`),
  listClients: () => call<any[]>('GET', '/api/data/clients'),
  createClient: (c: Record<string, unknown>) => call<any>('POST', '/api/data/clients', c),
  updateClient: (id: string, c: Record<string, unknown>) => call<null>('PATCH', `/api/data/clients/${enc(id)}`, c),
  deleteClient: (id: string) => call<null>('DELETE', `/api/data/clients/${enc(id)}`),
  getProfile: () => call<any>('GET', '/api/data/profile'),
  saveProfile: (p: Record<string, unknown>) => call<any>('PUT', '/api/data/profile', p),
};
