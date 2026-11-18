import { inlineText, type Block, type Inline } from '@/lib/blog/markdown';

export const PAPER_KICKER = 'WHITE PAPER';

export type ChartSeries = { name: string; values: number[] };
export type ChartRefLine = { value: number; label?: string };
export type ChartSpec = {
  type: 'line' | 'bar';
  x: string[];
  series: ChartSeries[];
  units?: string;
  refLines?: ChartRefLine[];
  yMin?: number;
  yMax?: number;
};

export type Takeaway = { lead: string; rest: string };
export type Takeaways = { intro: string | null; items: Takeaway[] };

export type ExhibitBlock = {
  t: 'exhibit';
  n: number;
  title: string;
  kind: 'table' | 'chart';
  table?: Extract<Block, { t: 'table' }>;
  chart?: ChartSpec;
  source?: string;
};

export type PullQuoteBlock = { t: 'pullquote'; c: Inline[] };
export type PlainBlock = { t: 'plain'; v: string };
export type StandaloneChart = { t: 'chart'; spec: ChartSpec };
export type NoteBlock = Block | ExhibitBlock | PullQuoteBlock | PlainBlock | StandaloneChart;

export type NoteDoc = {
  takeaways: Takeaways | null;
  blocks: NoteBlock[];
};

const EXHIBIT_RE = /^Exhibit\s+(\d+):\s+(.+)$/;

export function paragraphText(b: Block): string {
  return b.t === 'p' ? inlineText(b.c).trim() : '';
}

export function isExhibitHeading(b: Block): { n: number; title: string } | null {
  if (b.t !== 'p') return null;
  const t = paragraphText(b);
  const m = t.match(EXHIBIT_RE);
  if (!m) return null;
  return { n: Number(m[1]), title: m[2].trim() };
}

export function isSourceLine(b: Block): string | null {
  if (b.t !== 'p') return null;
  const t = paragraphText(b);
  if (!/^Source:\s*/i.test(t)) return null;
  return t;
}

export function isKeyTakeawaysHeading(b: Block): boolean {
  return b.t === 'h' && b.level === 2 && inlineText(b.c).trim().toLowerCase() === 'key takeaways';
}

/** On this route every `> ` blockquote is a pull quote (rev6 convention). No marker. */
export function isPullQuote(b: Block): Inline[] | null {
  if (b.t !== 'quote' || !b.c.length) return null;
  const paras = b.c.filter((x): x is Extract<Block, { t: 'p' }> => x.t === 'p');
  if (paras.length !== b.c.length) return null;
  const out: Inline[] = [];
  paras.forEach((x, i) => {
    if (i) out.push({ t: 'text', v: ' ' });
    out.push(...x.c);
  });
  return out;
}

export function isChartFence(b: Block): b is Extract<Block, { t: 'code' }> & { lang: string } {
  return b.t === 'code' && b.lang.trim().toLowerCase() === 'chart';
}

export function parseChart(json: string, title?: string): ChartSpec | null {
  try {
    const data = JSON.parse(json) as unknown;
    if (!data || typeof data !== 'object') return null;
    const rec = data as Record<string, unknown>;
    if (rec.type !== 'line' && rec.type !== 'bar') return null;
    if (!Array.isArray(rec.x) || rec.x.length === 0) return null;
    if (!Array.isArray(rec.series) || rec.series.length === 0) return null;
    const x = rec.x.map((v) => String(v));
    const series: ChartSeries[] = [];
    for (const s of rec.series) {
      if (!s || typeof s !== 'object') return null;
      const row = s as Record<string, unknown>;
      if (typeof row.name !== 'string' || !Array.isArray(row.values)) return null;
      if (row.values.length !== x.length) return null;
      const values = row.values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN));
      if (values.some((v) => Number.isNaN(v))) return null;
      series.push({ name: row.name, values });
    }
    const units = typeof rec.units === 'string' ? rec.units : undefined;
    let refLines: ChartRefLine[] | undefined;
    if (rec.refLines !== undefined) {
      if (!Array.isArray(rec.refLines)) return null;
      refLines = [];
      for (const line of rec.refLines) {
        if (!line || typeof line !== 'object') return null;
        const row = line as Record<string, unknown>;
        if (typeof row.value !== 'number' || !Number.isFinite(row.value)) return null;
        refLines.push({ value: row.value, label: typeof row.label === 'string' ? row.label : undefined });
      }
    }
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    let yMin = num(rec.yMin) ?? num(rec.min);
    const yMax = num(rec.yMax) ?? num(rec.max);
    if (yMin == null && title) yMin = axisStartFromTitle(title);
    return { type: rec.type, x, series, units, refLines, yMin, yMax };
  } catch {
    return null;
  }
}

/** Reads "axis starts at $60,000" from an exhibit title when the JSON omits yMin. */
export function axisStartFromTitle(title: string): number | undefined {
  const m = title.match(/axis starts at\s+\$?([0-9][0-9,]*)/i);
  if (!m) return undefined;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
}

function takeawaysFromList(b: Block): Takeaway[] | null {
  if (b.t !== 'list') return null;
  return b.items.map((item) => {
    const first = item[0];
    if (first && first.t === 'strong') {
      return { lead: inlineText(first.c).trim(), rest: inlineText(item.slice(1)).trim() };
    }
    return { lead: '', rest: inlineText(item).trim() };
  });
}

export function isNumericCell(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return /^-?\$?\d[\d,]*(?:\.\d+)?(?:\s*%|\s*[A-Za-z]{1,6})?$/.test(t);
}

/**
 * Walk parsed markdown and lift Key Takeaways, exhibits, and pull quotes.
 * Malformed exhibit or chart blocks are left as ordinary text/plain and never throw.
 */
function isContentsMarker(b: Block): boolean {
  if (b.t === 'h' && inlineText(b.c).trim().toLowerCase() === 'contents') return true;
  return b.t === 'p' && b.c.length === 1 && b.c[0].t === 'text' && b.c[0].v.trim() === '[TOC]';
}

export function assembleNote(blocks: Block[]): NoteDoc {
  const out: NoteBlock[] = [];
  let takeaways: Takeaways | null = null;
  let i = 0;
  let seenContents = false;
  while (i < blocks.length) {
    const b = blocks[i];
    if (isContentsMarker(b)) seenContents = true;

    if (isKeyTakeawaysHeading(b) && !seenContents) {
      let j = i + 1;
      const intros: string[] = [];
      while (j < blocks.length && blocks[j].t === 'p') {
        intros.push(paragraphText(blocks[j]));
        j += 1;
      }
      const items = blocks[j] ? takeawaysFromList(blocks[j]) : null;
      if (items && items.length) {
        takeaways = { intro: intros.length ? intros.join(' ') : null, items };
        i = j + 1;
        continue;
      }
      out.push(b);
      i += 1;
      continue;
    }

    const exhibit = isExhibitHeading(b);
    if (exhibit) {
      const next = blocks[i + 1];
      if (next && next.t === 'table') {
        const source = blocks[i + 2] ? isSourceLine(blocks[i + 2]) : null;
        out.push({
          t: 'exhibit',
          n: exhibit.n,
          title: exhibit.title,
          kind: 'table',
          table: next,
          source: source ?? undefined,
        });
        i += source ? 3 : 2;
        continue;
      }
      if (next && isChartFence(next)) {
        const spec = parseChart(next.v, exhibit.title);
        if (spec) {
          const source = blocks[i + 2] ? isSourceLine(blocks[i + 2]) : null;
          out.push({
            t: 'exhibit',
            n: exhibit.n,
            title: exhibit.title,
            kind: 'chart',
            chart: spec,
            source: source ?? undefined,
          });
          i += source ? 3 : 2;
          continue;
        }
        const source = blocks[i + 2] ? isSourceLine(blocks[i + 2]) : null;
        out.push(b);
        out.push({ t: 'plain', v: next.v });
        if (source) {
          out.push(blocks[i + 2]);
          i += 3;
        } else {
          i += 2;
        }
        continue;
      }
      out.push(b);
      i += 1;
      continue;
    }

    const pull = isPullQuote(b);
    if (pull) {
      out.push({ t: 'pullquote', c: pull });
      i += 1;
      continue;
    }

    if (isChartFence(b)) {
      const spec = parseChart(b.v);
      if (spec) out.push({ t: 'chart', spec });
      else out.push({ t: 'plain', v: b.v });
      i += 1;
      continue;
    }

    out.push(b);
    i += 1;
  }
  return { takeaways, blocks: out };
}

export function isDisclaimerHeading(b: NoteBlock): boolean {
  return b.t === 'h' && /disclaimer/i.test(inlineText(b.c));
}

/** A column is numeric when every non-empty body cell is numeric (covers `---:` columns in rev6). */
export function numericColumns(table: Extract<Block, { t: 'table' }>): boolean[] {
  return table.head.map((_, k) => {
    const cells = table.rows.map((r) => (r[k] ? inlineText(r[k]).trim() : '')).filter(Boolean);
    return cells.length > 0 && cells.every(isNumericCell);
  });
}
