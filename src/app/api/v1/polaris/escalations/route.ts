import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { listEscalationsForScope } from '@/lib/polaris/escalations';
import { polarisJson } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return polarisJson({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }

  const cases = await listEscalationsForScope(auth.storeScope);
  return polarisJson({ cases });
}
