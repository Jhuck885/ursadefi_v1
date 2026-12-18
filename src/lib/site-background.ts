/**
 * Per-page variants of the UrsaDeFi "ledger network" background.
 * Everything here is pure and deterministic: the same variant always draws the same art,
 * so server and client renders match and there is nothing to download.
 */
export type BgVariant =
  | 'home' | 'blog' | 'post' | 'faq' | 'help' | 'pay' | 'login'
  | 'products' | 'polaris'
  | 'dashboard' | 'invoices' | 'clients' | 'reports' | 'expenses' | 'profile' | 'settings' | 'banner';

export type Motif = 'blocks' | 'rings' | 'lines' | 'none';
export type Strength = 'hero' | 'page' | 'app';

export interface VariantSpec {
  seed: number;
  strength: Strength;
  /** Glow centre as % of the viewport. */
  glow: { x: number; y: number };
  /** Glow hue mix: teal, cyan or navy-teal. */
  hue: 'teal' | 'cyan' | 'deep';
  grid: number; // px; 0 = no grid
  motif: Motif;
  nodes: number;
  /** Which side the network sits on (text stays on the other side). */
  side: 'right' | 'left' | 'top';
}

export const VARIANTS: Record<BgVariant, VariantSpec> = {
  home:      { seed: 101, strength: 'hero', glow: { x: 85, y: 15 }, hue: 'teal', grid: 40, motif: 'blocks', nodes: 38, side: 'right' },
  blog:      { seed: 211, strength: 'page', glow: { x: 15, y: 10 }, hue: 'cyan', grid: 32, motif: 'lines',  nodes: 30, side: 'left' },
  post:      { seed: 223, strength: 'page', glow: { x: 90, y: 5 },  hue: 'deep', grid: 48, motif: 'none',   nodes: 22, side: 'right' },
  faq:       { seed: 307, strength: 'page', glow: { x: 80, y: 85 }, hue: 'teal', grid: 40, motif: 'rings',  nodes: 26, side: 'right' },
  help:      { seed: 401, strength: 'page', glow: { x: 50, y: 0 },  hue: 'cyan', grid: 56, motif: 'blocks', nodes: 28, side: 'top' },
  products:  { seed: 907, strength: 'page', glow: { x: 12, y: 18 }, hue: 'teal', grid: 40, motif: 'blocks', nodes: 28, side: 'right' },
  polaris:   { seed: 919, strength: 'page', glow: { x: 88, y: 12 }, hue: 'deep', grid: 48, motif: 'rings',  nodes: 24, side: 'right' },
  pay:       { seed: 503, strength: 'page', glow: { x: 50, y: 30 }, hue: 'teal', grid: 40, motif: 'rings',  nodes: 20, side: 'right' },
  login:     { seed: 601, strength: 'hero', glow: { x: 20, y: 80 }, hue: 'cyan', grid: 40, motif: 'blocks', nodes: 30, side: 'left' },
  dashboard: { seed: 701, strength: 'app',  glow: { x: 100, y: 0 }, hue: 'teal', grid: 0,  motif: 'none',   nodes: 14, side: 'right' },
  invoices:  { seed: 709, strength: 'app',  glow: { x: 0, y: 0 },   hue: 'cyan', grid: 0,  motif: 'blocks', nodes: 12, side: 'right' },
  clients:   { seed: 719, strength: 'app',  glow: { x: 100, y: 100 }, hue: 'deep', grid: 0, motif: 'rings', nodes: 12, side: 'left' },
  reports:   { seed: 727, strength: 'app',  glow: { x: 50, y: 0 },  hue: 'teal', grid: 64, motif: 'lines',  nodes: 10, side: 'top' },
  expenses:  { seed: 733, strength: 'app',  glow: { x: 0, y: 100 }, hue: 'deep', grid: 0,  motif: 'lines',  nodes: 12, side: 'right' },
  profile:   { seed: 739, strength: 'app',  glow: { x: 80, y: 0 },  hue: 'cyan', grid: 0,  motif: 'rings',  nodes: 14, side: 'right' },
  settings:  { seed: 743, strength: 'app',  glow: { x: 20, y: 0 },  hue: 'deep', grid: 0,  motif: 'none',   nodes: 10, side: 'left' },
  banner:    { seed: 811, strength: 'hero', glow: { x: 80, y: 20 }, hue: 'teal', grid: 32, motif: 'blocks', nodes: 30, side: 'right' },
};

/** Route → variant. Unknown routes fall back to a calm app variant or the post variant. */
export function variantForPath(path: string | null | undefined): BgVariant {
  const p = (path || '/').split('?')[0];
  if (p === '/') return 'home';
  if (p === '/blog') return 'blog';
  if (p.startsWith('/blog/')) return 'post';
  if (p === '/products') return 'products';
  if (p.startsWith('/products/')) return 'polaris';
  const first = p.split('/')[1];
  const map: Record<string, BgVariant> = {
    faq: 'faq', help: 'help', about: 'help', pay: 'pay', login: 'login', dashboard: 'dashboard',
    invoices: 'invoices', clients: 'clients', reports: 'reports', expenses: 'expenses',
    profile: 'profile', settings: 'settings',
  };
  return map[first] ?? 'post';
}

/** mulberry32: small deterministic PRNG. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Art { nodes: { x: number; y: number; r: number }[]; edges: [number, number][] }

/** Node network in a 1440x900 box, confined to the variant's side. */
export function buildArt(spec: VariantSpec): Art {
  const r = rng(spec.seed);
  const box = spec.side === 'right' ? [600, 1440, 0, 900] : spec.side === 'left' ? [0, 840, 0, 900] : [0, 1440, 0, 420];
  const nodes = Array.from({ length: spec.nodes }, () => ({
    x: Math.round(box[0] + r() * (box[1] - box[0])),
    y: Math.round(box[2] + r() * (box[3] - box[2])),
    r: [1.5, 2, 2.5, 3.5][Math.floor(r() * 4)],
  }));
  const seen = new Set<string>();
  const edges: [number, number][] = [];
  nodes.forEach((a, i) => {
    nodes
      .map((b, j) => [j, (a.x - b.x) ** 2 + (a.y - b.y) ** 2] as const)
      .filter(([j]) => j !== i)
      .sort((u, v) => u[1] - v[1])
      .slice(0, 2)
      .forEach(([j]) => {
        const k = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (!seen.has(k)) { seen.add(k); edges.push(i < j ? [i, j] : [j, i]); }
      });
  });
  return { nodes, edges };
}
