import { polarisJson } from '@/lib/polaris/http';
import { fetchPolarisVlmHealth } from '@/lib/polaris/vlm-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  const health = await fetchPolarisVlmHealth();
  return polarisJson(health);
}
