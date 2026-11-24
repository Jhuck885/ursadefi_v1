import type { ReactNode } from 'react';
import type { Block, Inline } from '@/lib/blog/markdown';
import { headingId, inlineText } from '@/lib/blog/markdown';
import { isTocBlock, type TocItem } from '@/lib/whitepaper/bitcoin-treasury';
import {
  PAPER_KICKER,
  assembleNote,
  isDisclaimerHeading,
  numericColumns,
  type ChartSpec,
  type ExhibitBlock,
  type NoteBlock,
  type Takeaway,
  type Takeaways,
} from '@/lib/whitepaper/research-note';

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text':
            return <span key={i}>{n.v}</span>;
          case 'code':
            return <code key={i}>{n.v}</code>;
          case 'strong':
            return (
              <strong key={i}>
                <Inlines nodes={n.c} />
              </strong>
            );
          case 'em':
            return (
              <em key={i}>
                <Inlines nodes={n.c} />
              </em>
            );
          case 'link': {
            const external = /^https?:\/\//.test(n.href);
            return (
              <a
                key={i}
                href={n.href}
                className="underline break-words"
                {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                <Inlines nodes={n.c} />
              </a>
            );
          }
        }
      })}
    </>
  );
}

function cellText(c: Inline[]): string {
  return inlineText(c).trim();
}

function ResearchTable({ table }: { table: Extract<Block, { t: 'table' }> }) {
  const num = numericColumns(table);
  return (
    <div className="wp-exhibit-scroll">
      <table className="wp-table">
        <thead>
          <tr>
            {table.head.map((c, j) => (
              <th key={j} scope="col" className={num[j] ? 'wp-num' : undefined}>
                <Inlines nodes={c} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, j) => (
            <tr key={j}>
              {r.map((c, k) => {
                const Tag = k === 0 ? 'th' : 'td';
                return (
                  <Tag key={k} scope={k === 0 ? 'row' : undefined} className={num[k] ? 'wp-num' : undefined}>
                    <Inlines nodes={c} />
                  </Tag>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatValue(v: number, units?: string): string {
  const integer = Number.isInteger(v);
  if (units === '%') {
    const n = v.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return `${n}%`;
  }
  if (units && units.toUpperCase() === 'USD') {
    return `$${v.toLocaleString('en-US', { minimumFractionDigits: integer ? 0 : 2, maximumFractionDigits: 2 })}`;
  }
  const n = v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return units ? `${n} ${units}` : n;
}

function niceCeil(max: number, min: number): number {
  if (max <= min) return min + 1;
  const span = max - min;
  const mag = Math.pow(10, Math.floor(Math.log10(span)));
  return Math.ceil(max / mag) * mag;
}

function axisRange(spec: ChartSpec): { min: number; max: number; ticks: number[] } {
  const vals = spec.series.flatMap((s) => s.values);
  const ref = (spec.refLines ?? []).map((l) => l.value);
  const dataMax = Math.max(...vals, ...ref);
  const dataMin = Math.min(...vals, ...ref);
  const min = spec.yMin ?? (spec.units === '%' ? 0 : Math.min(0, dataMin));
  let max = spec.yMax;
  if (max == null) {
    if (spec.units === '%' && dataMax <= 100) max = 100;
    else max = niceCeil(dataMax, min);
  }
  if (max <= min) max = min + 1;
  const ticks = axisTicks(min, max, spec.units);
  return { min, max, ticks };
}

function axisTicks(min: number, max: number, units?: string): number[] {
  if (units === '%' && min === 0 && max === 100) return [0, 20, 40, 60, 80, 100];
  const span = max - min;
  const rough = span / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(rough || 1)));
  const step = ([1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= 5) ?? rough) || 1;
  const ticks: number[] = [];
  const start = Math.round(min / step) * step;
  for (let v = start; v <= max + step * 1e-6; v += step) {
    const n = Number(v.toPrecision(12));
    if (n >= min - step * 1e-6 && n <= max + step * 1e-6) ticks.push(n);
  }
  if (!ticks.length || ticks[0] !== min) ticks.unshift(min);
  if (ticks[ticks.length - 1] !== max) ticks.push(max);
  return ticks;
}

function ChartSvg({ spec, title }: { spec: ChartSpec; title: string }) {
  const width = 880;
  const height = 320;
  const pad = { l: 72, r: 220, t: 20, b: 48 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const { min, max, ticks } = axisRange(spec);
  const span = max - min || 1;
  const y = (v: number) => pad.t + innerH - ((v - min) / span) * innerH;
  const n = spec.x.length;
  const desc = [
    ...spec.series.map((s) => `${s.name}: ${s.values.map((v, i) => `${spec.x[i]} ${formatValue(v, spec.units)}`).join(', ')}`),
    ...(spec.refLines ?? []).map((l) => l.label ?? formatValue(l.value, spec.units)),
  ].join('. ');
  const titleId = `chart-title-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  const descId = `${titleId}-desc`;
  const xTitle = spec.x.every((label) => /%$/.test(label)) ? 'LTV' : undefined;

  return (
    <figure className="wp-chart-wrap">
      <svg
        className="wp-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={`${titleId} ${descId}`}
      >
        <title id={titleId}>{title}</title>
        <desc id={descId}>{desc}</desc>
        {ticks.map((tick) => (
          <g key={tick}>
            <line className="wp-chart-grid" x1={pad.l} x2={pad.l + innerW} y1={y(tick)} y2={y(tick)} />
            <text className="wp-chart-axis" x={pad.l - 8} y={y(tick) + 4} textAnchor="end">
              {formatValue(tick, spec.units)}
            </text>
          </g>
        ))}
        <line className="wp-chart-axis-line" x1={pad.l} x2={pad.l + innerW} y1={y(min)} y2={y(min)} />
        {spec.type === 'bar'
          ? spec.x.map((label, i) => {
              const groupW = innerW / n;
              const gap = groupW * 0.22;
              const barW = (groupW - gap) / spec.series.length;
              const x0 = pad.l + i * groupW + gap / 2;
              return (
                <g key={label}>
                  {spec.series.map((s, si) => {
                    const v = s.values[i];
                    const y1 = y(v);
                    const y0 = y(Math.max(0, min));
                    const top = Math.min(y0, y1);
                    const h = Math.abs(y0 - y1) || 1;
                    const cls = si === 0 ? 'wp-chart-accent' : 'wp-chart-muted';
                    return (
                      <g key={s.name}>
                        <rect className={cls} x={x0 + si * barW} y={top} width={Math.max(barW - 2, 2)} height={h} />
                        <text className="wp-chart-label" x={x0 + si * barW + barW / 2} y={top - 6} textAnchor="middle">
                          {formatValue(v, spec.units)}
                        </text>
                      </g>
                    );
                  })}
                  <text className="wp-chart-axis" x={x0 + (groupW - gap) / 2} y={height - (xTitle ? 22 : 12)} textAnchor="middle">
                    {label}
                  </text>
                </g>
              );
            })
          : spec.series.map((s, si) => {
              const pts = s.values
                .map((v, i) => {
                  const x = pad.l + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
                  return `${x},${y(v)}`;
                })
                .join(' ');
              const fillCls = si === 0 ? 'wp-chart-accent' : 'wp-chart-muted';
              const lineCls = si === 0 ? 'wp-chart-line wp-chart-stroke-accent' : 'wp-chart-line wp-chart-stroke-muted';
              const lastX = pad.l + (n === 1 ? innerW / 2 : innerW);
              const lastY = y(s.values[n - 1]);
              return (
                <g key={s.name}>
                  <polyline className={lineCls} strokeWidth={si === 0 ? 2.5 : 2} points={pts} />
                  {s.values.map((v, i) => {
                    const x = pad.l + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
                    return <circle key={i} className={fillCls} cx={x} cy={y(v)} r={3} />;
                  })}
                  <text className="wp-chart-label" x={lastX} y={lastY + (si === 0 ? 16 : -10)} textAnchor="end">
                    {formatValue(s.values[n - 1], spec.units)}
                  </text>
                  <text className="wp-chart-label wp-chart-series" x={pad.l + innerW + 12} y={lastY + 4}>
                    {s.name}
                  </text>
                </g>
              );
            })}
        {(spec.refLines ?? []).map((line) => (
          <g key={`ref-${line.value}`}>
            <line className="wp-chart-ref" x1={pad.l} x2={pad.l + innerW} y1={y(line.value)} y2={y(line.value)} strokeDasharray="6 4" />
            {line.label ? (
              <text className="wp-chart-label wp-chart-series" x={pad.l + innerW + 12} y={y(line.value) + 4}>
                {line.label}
              </text>
            ) : null}
          </g>
        ))}
        {spec.type === 'bar'
          ? spec.series.map((s, si) => (
              <text key={`name-${s.name}`} className="wp-chart-label wp-chart-series" x={pad.l + innerW + 12} y={pad.t + 14 + si * 36}>
                {s.name}
              </text>
            ))
          : null}
        {spec.type === 'line'
          ? spec.x.map((label, i) => {
              const x = pad.l + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
              return (
                <text key={label} className="wp-chart-axis" x={x} y={height - (xTitle ? 22 : 12)} textAnchor="middle">
                  {label}
                </text>
              );
            })
          : null}
        {xTitle ? (
          <text className="wp-chart-axis" x={pad.l + innerW / 2} y={height - 6} textAnchor="middle">
            {xTitle}
          </text>
        ) : null}
      </svg>
      <table className="wp-sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {spec.series.map((s) => (
              <th key={s.name} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spec.x.map((label, i) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {spec.series.map((s) => (
                <td key={s.name}>{formatValue(s.values[i], spec.units)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Exhibit({ ex }: { ex: ExhibitBlock }) {
  return (
    <figure className="wp-exhibit wp-exhibit-breakout" id={`exhibit-${ex.n}`} data-exhibit={ex.n}>
      <figcaption>
        <p className="wp-exhibit-label">Exhibit {ex.n}</p>
        <p className="wp-exhibit-title">{ex.title}</p>
      </figcaption>
      {ex.kind === 'table' && ex.table ? <ResearchTable table={ex.table} /> : null}
      {ex.kind === 'chart' && ex.chart ? <ChartSvg spec={ex.chart} title={ex.title} /> : null}
      {ex.source ? <p className="wp-source">{ex.source}</p> : null}
    </figure>
  );
}

function BodyBlocks({ blocks, toc }: { blocks: NoteBlock[]; toc: TocItem[] }) {
  let inDisclaimer = false;
  return (
    <>
      {blocks.map((b, i) => {
        if (isDisclaimerHeading(b)) inDisclaimer = true;
        else if (b.t === 'h' && b.level <= 2) inDisclaimer = false;
        if (b.t === 'h' && inlineText(b.c).trim().toLowerCase() === 'contents') return null;
        if (b.t === 'p' && isTocBlock(b)) {
          return (
            <div key={i} className="wp-prose">
              <Contents items={toc} />
            </div>
          );
        }
        const wrap = inDisclaimer && b.t !== 'h' ? 'wp-disclaimer' : undefined;
        let node: ReactNode = null;
        switch (b.t) {
          case 'h': {
            const id = headingId(b.c);
            const Tag = b.level <= 2 ? 'h2' : 'h3';
            node = (
              <Tag id={id} className={b.level <= 2 ? 'wp-h2' : 'wp-h3'}>
                <Inlines nodes={b.c} />
              </Tag>
            );
            break;
          }
          case 'p':
            node = (
              <p className="wp-p">
                <Inlines nodes={b.c} />
              </p>
            );
            break;
          case 'quote':
            node = (
              <blockquote className="wp-quote">
                <BodyBlocks blocks={b.c} toc={toc} />
              </blockquote>
            );
            break;
          case 'pullquote':
            node = (
              <blockquote className="wp-pullquote">
                <p>
                  <Inlines nodes={b.c} />
                </p>
              </blockquote>
            );
            break;
          case 'list': {
            const items = b.items.map((it, j) => (
              <li key={j} className="wp-li">
                <Inlines nodes={it} />
              </li>
            ));
            node = b.ordered ? (
              <ol start={b.start}>{items}</ol>
            ) : (
              <ul>{items}</ul>
            );
            break;
          }
          case 'table':
            node = (
              <div className="wp-exhibit wp-exhibit-breakout">
                <ResearchTable table={b} />
              </div>
            );
            break;
          case 'exhibit':
            node = <Exhibit ex={b} />;
            break;
          case 'chart':
            node = (
              <div className="wp-exhibit wp-exhibit-breakout">
                <ChartSvg spec={b.spec} title={b.spec.series[0]?.name ?? 'Chart'} />
              </div>
            );
            break;
          case 'plain':
            node = <pre className="wp-pre">{b.v}</pre>;
            break;
          case 'code':
            node = (
              <pre className="wp-pre">
                <code>{b.v}</code>
              </pre>
            );
            break;
          case 'hr':
            node = <hr className="wp-hr" />;
            break;
          case 'img':
            node = (
              <figure className="wp-exhibit">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.src} alt={b.alt} loading="lazy" />
              </figure>
            );
            break;
        }
        if (!node) return null;
        const breakout = b.t === 'exhibit' || b.t === 'chart' || b.t === 'table';
        const cls = [wrap, breakout ? undefined : 'wp-prose'].filter(Boolean).join(' ');
        return (
          <div key={i} className={cls || undefined}>
            {node}
          </div>
        );
      })}
    </>
  );
}

function Takeaways({ takeaways }: { takeaways: Takeaways }) {
  return (
    <section className="wp-takeaways" aria-label="Key takeaways">
      <p className="wp-takeaways-label">Key takeaways</p>
      {takeaways.intro ? <p className="wp-takeaways-intro">{takeaways.intro}</p> : null}
      <ul>
        {takeaways.items.map((it, i) => (
          <li key={i}>
            {it.lead ? <strong>{it.lead} </strong> : null}
            {it.rest}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Contents({ items }: { items: TocItem[] }) {
  if (!items.length) return null;
  return (
    <nav className="wp-contents" aria-label="Contents">
      <ol>
        {items.map((item) => (
          <li key={item.id} className={item.level >= 3 ? 'wp-toc-h3' : undefined}>
            <a href={`#${item.id}`}>{item.text}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export default function ResearchNote({
  title,
  dek,
  metaLine,
  pdfHref,
  pdfFile,
  body,
  toc,
}: {
  title: string;
  dek: string;
  metaLine: string;
  pdfHref?: string;
  pdfFile?: string;
  body: Block[];
  toc: TocItem[];
}) {
  const note = assembleNote(body);
  const tocItems = toc.filter((item) => {
    const t = item.text.toLowerCase();
    return t !== 'key takeaways' && t !== 'contents';
  });
  return (
    <article className="wp-note">
      <div className="wp-masthead">
        <p className="wp-kicker">{PAPER_KICKER}</p>
      </div>
      <div className="wp-inner">
        <div className="wp-prose">
          <h1 className="wp-title">{title}</h1>
          {dek ? <p className="wp-dek">{dek}</p> : null}
          <div className="wp-meta-row">
            {metaLine ? <p className="wp-meta">{metaLine}</p> : <span />}
            {pdfHref && pdfFile ? (
              <a className="wp-download" href={pdfHref} download={pdfFile}>
                Download PDF
              </a>
            ) : null}
          </div>
        </div>
        <hr className="wp-header-rule" />
        {note.takeaways ? (
          <div className="wp-prose">
            <Takeaways takeaways={note.takeaways} />
          </div>
        ) : null}
        <div className="wp-body">
          <BodyBlocks blocks={note.blocks} toc={tocItems} />
        </div>
      </div>
    </article>
  );
}
