'use client';
/**
 * Issuer logo for the invoice render (VERT 10:17 CT):
 *  1. the company logo uploaded on the Profile page (profiles.logo_data_url, mirrored in the
 *     local profile), if it is a safe raster data: URL;
 *  2. otherwise the issuer's chosen avatar preset (bear mark in its colour; theme bear = black on paper).
 * The bear is ursa-mark.png (transparent) tinted on a canvas, so it prints without a background.
 */
import { api } from '@/lib/data-client';
import { avatarColor, avatarOrDefault } from '@/lib/avatars';

import { isSafeLogo, isRenderableIssuerLogo } from '@/lib/invoice-html';
export { isSafeLogo, isRenderableIssuerLogo };

/** Tint the transparent bear mark to `color` and return a PNG data URL ('' on failure). */
export async function tintMark(color: string, px = 256): Promise<string> {
  try {
    const img = new Image();
    img.src = '/ursa-mark.png';
    await img.decode();
    const c = document.createElement('canvas');
    const r = img.naturalWidth / img.naturalHeight;
    c.width = r >= 1 ? px : Math.round(px * r);
    c.height = r >= 1 ? Math.round(px / r) : px;
    const g = c.getContext('2d');
    if (!g) return '';
    g.drawImage(img, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } catch {
    return '';
  }
}

/** Uploaded logo if present (local profile first, then server profile), else '' (name-only header; no bear fallback). */
export async function resolveIssuerLogo(localLogo?: string, skipServer = false): Promise<string> {
  if (isRenderableIssuerLogo(localLogo)) return localLogo;
  if (!skipServer) {
    try {
      const r = await api.getProfile();
      if (isRenderableIssuerLogo(r?.data?.logo_data_url)) return r.data.logo_data_url;
    } catch {}
  }
  return '';
}
