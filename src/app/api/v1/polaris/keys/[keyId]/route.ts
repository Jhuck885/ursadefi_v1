import { SIGNED_FIELDS } from '@/lib/polaris/receipt';
import { getPolarisRuntime } from '@/lib/polaris/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ keyId: string }> };

export async function GET(_request: Request, context: Ctx) {
  const { keyId } = await context.params;
  const signer = getPolarisRuntime().signer;
  if (!signer || signer.keyId !== keyId) {
    return Response.json({ error: 'unknown_key' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return Response.json(
    {
      key_id: signer.keyId,
      alg: 'Ed25519',
      public_key_base64: signer.publicKeyRaw.toString('base64'),
      signed_fields: SIGNED_FIELDS,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
