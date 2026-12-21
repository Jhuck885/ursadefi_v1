import { polarisChangelog, polarisSchemaHeaders } from '@/lib/polaris/changelog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(polarisChangelog(), {
    status: 200,
    headers: {
      'Cache-Control': 'public, max-age=60',
      ...polarisSchemaHeaders(),
    },
  });
}
