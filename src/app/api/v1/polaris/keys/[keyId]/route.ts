import { polarisJson } from '@/lib/polaris/http';
import { SIGNED_FIELDS } from '@/lib/polaris/receipt';
import { publicKeyForId } from '@/lib/polaris/signing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ keyId: string }> };

export async function GET(_request: Request, context: Ctx) {
  const { keyId } = await context.params;
  const signer = publicKeyForId(keyId);
  if (!signer || signer.keyId !== keyId) {
    return polarisJson({ error: 'unknown_key' }, 404);
  }
  return polarisJson({
    key_id: signer.keyId,
    alg: 'Ed25519',
    public_key_base64: signer.publicKeyRaw.toString('base64'),
    signed_fields: SIGNED_FIELDS,
  });
}
