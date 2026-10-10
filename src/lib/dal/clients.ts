import 'server-only';
import { DalError, db, requireWallet } from './core';

const s = (v: unknown, max = 300) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim().slice(0, max));

function fields(input: Record<string, unknown>) {
  const name = s(input?.name, 200);
  if (!name) throw new DalError(400, 'Client name is required');
  return { name, email: s(input?.email), address: s(input?.address), city_state: s(input?.city_state) };
}
function fail(): never {
  throw new DalError(503, 'Client store unavailable');
}
function cleanId(id: unknown): string {
  const v = String(id ?? '').trim();
  if (!v || v.length > 128) throw new DalError(400, 'Missing client id');
  return v;
}

export async function listMyClients() {
  const wallet = await requireWallet();
  const { data, error } = await db().from('clients').select('*').eq('wallet_address', wallet).order('created_at', { ascending: false });
  if (error) fail();
  return data ?? [];
}

export async function createMyClient(input: Record<string, unknown>) {
  const wallet = await requireWallet();
  const { data, error } = await db().from('clients').insert([{ ...fields(input), wallet_address: wallet }]).select().single();
  if (error) fail();
  return data;
}

/** Partial update: only fields present in the body change; name can't be blanked. */
function partialFields(input: Record<string, unknown>) {
  const out: Record<string, string | null> = {};
  if (input && 'name' in input) {
    const name = s(input.name, 200);
    if (!name) throw new DalError(400, 'Client name is required');
    out.name = name;
  }
  for (const f of ['email', 'address', 'city_state'] as const) if (input && f in input) out[f] = s(input[f]);
  if (Object.keys(out).length === 0) throw new DalError(400, 'Nothing to update');
  return out;
}

export async function updateMyClient(id: unknown, input: Record<string, unknown>) {
  const wallet = await requireWallet();
  const { data, error } = await db().from('clients').update(partialFields(input)).eq('id', cleanId(id)).eq('wallet_address', wallet).select('id');
  if (error) fail();
  if (!Array.isArray(data) || data.length === 0) throw new DalError(404, 'Client not found');
}

export async function deleteMyClient(id: unknown) {
  const wallet = await requireWallet();
  const { data, error } = await db().from('clients').delete().eq('id', cleanId(id)).eq('wallet_address', wallet).select('id');
  if (error) fail();
  if (!Array.isArray(data) || data.length === 0) throw new DalError(404, 'Client not found');
}
