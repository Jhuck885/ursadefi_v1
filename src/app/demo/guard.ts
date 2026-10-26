import { notFound } from 'next/navigation';
import { isDemoPreviewEnabled } from '@/lib/demo-preview-gate';

/**
 * Call at the top of the /demo layout AND every /demo page. Next renders layouts and pages in
 * parallel, so a layout-only notFound() still streams the page's payload in the 404 body.
 */
export function requireDemoPreview(): void {
  if (!isDemoPreviewEnabled()) notFound();
}
