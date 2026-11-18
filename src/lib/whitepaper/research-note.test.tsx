import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ResearchNote from '@/components/whitepaper/ResearchNote';
import { parseMarkdown, type Block } from '@/lib/blog/markdown';
import { PDF_FILE, PDF_HREF, getFixturePaper, getPaper } from './bitcoin-treasury';
import {
  assembleNote,
  isNumericCell,
  parseChart,
  type ExhibitBlock,
} from './research-note';

function md(src: string): Block[] {
  return parseMarkdown(src);
}

function renderFixture() {
  const paper = getFixturePaper();
  return renderToStaticMarkup(
    <ResearchNote
      title={paper.title}
      dek={paper.summary}
      metaLine={paper.metaLine}
      pdfHref={PDF_HREF}
      pdfFile={PDF_FILE}
      body={paper.body}
      toc={paper.toc}
    />,
  );
}

describe('research-note conventions', () => {
  it('lifts Key takeaways before Contents into a boxed list of lead + sentence', () => {
    const paper = getFixturePaper();
    const note = assembleNote(paper.body);
    expect(note.takeaways?.items).toHaveLength(3);
    expect(note.takeaways?.intro).toBeNull();
    expect(note.takeaways?.items[0]).toEqual({
      lead: 'A 37% fall liquidates.',
      rest: 'At a typical 50% starting LTV, a price fall of about 37% brings a loan to the 80% liquidation threshold, before interest.',
    });
    expect(note.blocks.some((b) => b.t === 'h' && 'c' in b && JSON.stringify(b).toLowerCase().includes('key takeaways'))).toBe(
      false,
    );
    const html = renderFixture();
    expect(html).toContain('wp-takeaways');
    expect(html).toContain('A 37% fall liquidates.');
    expect(html.indexOf('wp-takeaways')).toBeGreaterThan(html.indexOf('Download PDF'));
    expect(html.indexOf('wp-takeaways')).toBeLessThan(html.indexOf('href="#1-summary"'));
  });

  it('lifts Key takeaways from the live paper when the heading is present', () => {
    const note = assembleNote(getPaper().body);
    expect(note.takeaways).not.toBeNull();
    expect(note.takeaways?.items.length).toBeGreaterThanOrEqual(3);
  });

  it('does not lift a Key takeaways heading that appears after Contents', () => {
    const note = assembleNote(
      md(`## Contents

[TOC]

## Key takeaways

- **Too late.** This should stay in the body.
`),
    );
    expect(note.takeaways).toBeNull();
    expect(note.blocks.some((b) => b.t === 'h')).toBe(true);
  });

  it('assembles exhibit tables and charts with a following Source line', () => {
    const note = assembleNote(getFixturePaper().body);
    const exhibits = note.blocks.filter((b): b is ExhibitBlock => b.t === 'exhibit');
    expect(exhibits).toHaveLength(3);
    expect(exhibits[0]).toMatchObject({ n: 1, title: 'Ledn loan terms', kind: 'table' });
    expect(exhibits[0].source).toMatch(/^Source:/);
    expect(exhibits[1]).toMatchObject({ n: 2, title: 'Peak-to-trough falls, four episodes', kind: 'table' });
    expect(exhibits[2]).toMatchObject({ n: 3, title: 'Peak-to-trough falls', kind: 'chart' });
    expect(exhibits[2].chart).toMatchObject({
      type: 'bar',
      units: '%',
      x: ['2018', '2021', '2022', '2026'],
      series: [{ name: 'Peak-to-trough fall', values: [83.8, 53.1, 76.7, 53.1] }],
    });
    const html = renderFixture();
    expect(html).toContain('Exhibit 1');
    expect(html).toContain('Ledn loan terms');
    expect(html).toContain('data-exhibit="2"');
    expect(html).toContain('role="img"');
    expect(html).toContain('83.8%');
    expect(html).toContain('Source: Ledn product page');
    expect(html).toContain('wp-pullquote');
    expect(html).toContain('wp-disclaimer');
    expect(html).toContain('White paper · Rev 6 · Nov 18, 2026 · VERT');
    expect(getFixturePaper().author).toBe('VERT');
  });

  it('renders a table exhibit without a Source line and leaves a heading without a body as a paragraph', () => {
    const note = assembleNote(
      md(`**Exhibit 4: Terms only**
| Term | Value |
| --- | --- |
| LTV | 50% |

**Exhibit 5: Missing body**

A following paragraph that is not a table, chart, or Source line.
`),
    );
    const exhibits = note.blocks.filter((b): b is ExhibitBlock => b.t === 'exhibit');
    expect(exhibits).toHaveLength(1);
    expect(exhibits[0]).toMatchObject({ n: 4, title: 'Terms only', kind: 'table' });
    expect(exhibits[0].source).toBeUndefined();
    const leftover = note.blocks.find((b) => b.t === 'p');
    expect(leftover && leftover.t === 'p').toBe(true);
    expect(JSON.stringify(leftover)).toContain('Exhibit 5: Missing body');
  });

  it('fails safe on invalid chart JSON and never throws', () => {
    const cases = [
      '```chart\nnot json\n```',
      '```chart\n{"type":"pie","x":["a"],"series":[{"name":"s","values":[1]}]}\n```',
      '```chart\n{"type":"bar","x":["a"],"series":[{"name":"s","values":[1,2]}]}\n```',
      '```chart\n{"type":"bar","x":[],"series":[]}\n```',
      '```chart\n{"type":"bar","x":["a"],"series":[{"name":"s","values":["x"]}]}\n```',
    ];
    for (const src of cases) {
      expect(() => assembleNote(md(src))).not.toThrow();
      const note = assembleNote(md(src));
      expect(note.blocks.some((b) => b.t === 'exhibit' || b.t === 'chart')).toBe(false);
      expect(note.blocks.some((b) => b.t === 'plain')).toBe(true);
    }

    expect(() =>
      assembleNote(
        md(`**Exhibit 9: Broken chart**
\`\`\`chart
{"type":"line","x":["a"],"series":[{"name":"s","values":[1],"oops":true}}
\`\`\`
Source: None.
`),
      ),
    ).not.toThrow();
    const broken = assembleNote(
      md(`**Exhibit 9: Broken chart**
\`\`\`chart
not-json
\`\`\`
Source: None.
`),
    );
    expect(broken.blocks.some((b) => b.t === 'exhibit')).toBe(false);
    expect(broken.blocks.some((b) => b.t === 'plain')).toBe(true);
    expect(broken.blocks.some((b) => b.t === 'p' && JSON.stringify(b).includes('Source:'))).toBe(true);
  });

  it('parses valid charts and renders a standalone fence as an accessible SVG without exhibit chrome', () => {
    expect(parseChart('{"type":"line","x":["Q1","Q2"],"series":[{"name":"A","values":[1,2]}]}')).toMatchObject({
      type: 'line',
      x: ['Q1', 'Q2'],
      series: [{ name: 'A', values: [1, 2] }],
    });
    const html = renderToStaticMarkup(
      <ResearchNote
        title="T"
        dek="D"
        metaLine="M"
        pdfHref={PDF_HREF}
        pdfFile={PDF_FILE}
        body={md('```chart\n{"type":"line","x":["Q1","Q2"],"series":[{"name":"A","values":[10,20]}],"units":"%"}\n```')}
        toc={[]}
      />,
    );
    expect(html).toContain('role="img"');
    expect(html).not.toContain('Exhibit 0');
    expect(html).toContain('10%');
  });

  it('classifies numeric cells for tabular alignment', () => {
    expect(isNumericCell('$19,650.01')).toBe(true);
    expect(isNumericCell('83.8%')).toBe(true);
    expect(isNumericCell('50%')).toBe(true);
    expect(isNumericCell('$500')).toBe(true);
    expect(isNumericCell('364')).toBe(true);
    expect(isNumericCell('Typical starting LTV')).toBe(false);
    expect(isNumericCell('Accrues daily')).toBe(false);
  });

  it('lifts an intro paragraph ahead of the Key takeaways list', () => {
    const note = assembleNote(
      md(`## Key takeaways

Figures use a worked example. All are illustrative.

- **Lead one.** First sentence.
- **Lead two.** Second sentence.

## Contents

[TOC]
`),
    );
    expect(note.takeaways?.intro).toBe('Figures use a worked example. All are illustrative.');
    expect(note.takeaways?.items).toHaveLength(2);
    expect(note.takeaways?.items[0].lead).toBe('Lead one.');
  });

  it('parses rev8-style chart JSON: y-axis floor from the title, and a dashed reference line', () => {
    const ex5 = parseChart(
      '{"type": "line", "x": ["65%", "70%", "75%", "80%"], "series": [{"name": "Principal only", "values": [77309.63, 71787.51, 67001.68, 62814.07]}, {"name": "With one year of interest", "values": [85805.95, 79676.96, 74365.16, 69717.34]}], "units": "USD"}',
      'BTC price at each LTV threshold, with and without one year of interest (axis starts at $60,000)',
    );
    expect(ex5).toMatchObject({
      type: 'line',
      units: 'USD',
      yMin: 60000,
      series: [
        { name: 'Principal only', values: [77309.63, 71787.51, 67001.68, 62814.07] },
        { name: 'With one year of interest', values: [85805.95, 79676.96, 74365.16, 69717.34] },
      ],
    });
    const ex9json =
      '{"type": "bar", "x": ["Dec 2017 peak", "Apr 2021 peak", "Nov 2021 peak", "Oct 2025 peak"], "series": [{"name": "Fall from record close to later low", "values": [83.8, 53.1, 76.7, 53.1]}], "units": "%", "refLines": [{"value": 37.19, "label": "37.19%: fall that takes the principal-only example to 80% LTV"}]}';
    const ex9 = parseChart(ex9json);
    expect(ex9).toMatchObject({
      type: 'bar',
      units: '%',
      series: [{ name: 'Fall from record close to later low', values: [83.8, 53.1, 76.7, 53.1] }],
      refLines: [{ value: 37.19, label: '37.19%: fall that takes the principal-only example to 80% LTV' }],
    });
    const lineHtml = renderToStaticMarkup(
      <ResearchNote
        title="T"
        dek="D"
        metaLine="M"
        pdfHref={PDF_HREF}
        pdfFile={PDF_FILE}
        body={md(
          '**Exhibit 5: BTC price at each LTV threshold, with and without one year of interest (axis starts at $60,000)**\n```chart\n' +
            '{"type": "line", "x": ["65%", "70%", "75%", "80%"], "series": [{"name": "Principal only", "values": [77309.63, 71787.51, 67001.68, 62814.07]}, {"name": "With one year of interest", "values": [85805.95, 79676.96, 74365.16, 69717.34]}], "units": "USD"}\n```\nSource: Exhibits 3 and 4.\n',
        )}
        toc={[]}
      />,
    );
    expect(lineHtml).toContain('<svg');
    expect(lineHtml).toContain('$60,000');
    expect(lineHtml).toContain('$90,000');
    expect(lineHtml).toContain('$62,814.07');
    expect(lineHtml).toContain('$69,717.34');
    expect(lineHtml).toContain('Principal only');
    expect(lineHtml).toContain('With one year of interest');
    expect(lineHtml).toMatch(/<polyline\b[^>]*class="[^"]*\bwp-chart-line\b/);
    expect(lineHtml).not.toMatch(/<polyline\b[^>]*class="[^"]*\bwp-chart-accent\b/);
    expect(lineHtml).not.toMatch(/<polyline\b[^>]*class="[^"]*\bwp-chart-muted\b/);
    expect(lineHtml).toMatch(/<circle\b[^>]*class="[^"]*\bwp-chart-accent\b/);
    expect(lineHtml).toMatch(/<circle\b[^>]*class="[^"]*\bwp-chart-muted\b/);
    expect(lineHtml).not.toContain('```');
    expect(lineHtml).not.toContain('"type": "line"');
    const barHtml = renderToStaticMarkup(
      <ResearchNote
        title="T"
        dek="D"
        metaLine="M"
        pdfHref={PDF_HREF}
        pdfFile={PDF_FILE}
        body={md('**Exhibit 9: Historical falls compared with the fall that reaches 80% LTV**\n```chart\n' + ex9json + '\n```\nSource: Coinbase.\n')}
        toc={[]}
      />,
    );
    expect(barHtml).toContain('<svg');
    expect(barHtml).toContain('stroke-dasharray');
    expect(barHtml).toContain('37.19%');
    expect(barHtml).toContain('83.8%');
    expect(barHtml).toContain('0%');
    expect(barHtml).toContain('100%');
    expect(barHtml).toContain('Fall from record close to later low');
    expect(barHtml).not.toContain('```chart');
    expect(barHtml).not.toContain('"refLines"');
  });
});
