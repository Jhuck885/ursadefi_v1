import { polarisJson } from '@/lib/polaris/http';
import { fetchPolarisVlmHealth } from '@/lib/polaris/vlm-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const health = await fetchPolarisVlmHealth();
  return polarisJson(health);
}
