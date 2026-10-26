/**
 * Minimal Markdown parser for the blog. It returns a plain node tree that is rendered as React
 * elements, so text is always escaped by React and no raw HTML from the source is ever injected.
 * Supported: headings, paragraphs, blockquotes, tables, ordered/unordered lists, images,
 * **bold**, *italic*, `code`, [links](https://...) and bare https:// URLs.
 */
export type Inline =
  | { t: 'text'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'link'; href: string; c: Inline[] };

export type Block =
  | { t: 'h'; level: number; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'quote'; c: Block[] }
  | { t: 'img'; src: string; alt: string }
  | { t: 'list'; ordered: boolean; start: number; items: Inline[][] }
  | { t: 'table'; head: Inline[][]; rows: Inline[][][] };

/** Plain text of an inline run (for heading anchors and page titles). */
export function inlineText(nodes: Inline[]): string {
  return nodes.map((n) => (n.t === 'text' || n.t === 'code' ? n.v : inlineText(n.c))).join('');
}

/** Only http(s), site-relative and in-page links are allowed; anything else becomes text. */
export function safeHref(href: string): string | null {
  const h = href.trim();
  // Protocol-relative ('//host') and backslash forms ('/\\host', '\\host') leave the site; reject them.
  if (h.includes('\\') || h.startsWith('//')) return null;
  if (/^https?:\/\//i.test(h) || h.startsWith('/') || h.startsWith('#')) return h;
  return null;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ t: 'text', v: buf });
    buf = '';
  };
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    let m: RegExpMatchArray | null;
    if ((m = rest.match(/^`([^`]+)`/))) {
      flush();
      out.push({ t: 'code', v: m[1] });
      i += m[0].length;
    } else if ((m = rest.match(/^\*\*(.+?)\*\*/))) {
      flush();
      out.push({ t: 'strong', c: parseInline(m[1]) });
      i += m[0].length;
    } else if ((m = rest.match(/^\*([^*\s][^*]*?)\*/))) {
      flush();
      out.push({ t: 'em', c: parseInline(m[1]) });
      i += m[0].length;
    } else if ((m = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/)) && safeHref(m[2])) {
      flush();
      out.push({ t: 'link', href: safeHref(m[2])!, c: parseInline(m[1]) });
      i += m[0].length;
    } else if ((m = rest.match(/^https?:\/\/[^\s,;)]+[^\s,;).']/)) && /(^|[\s(])$/.test(src.slice(0, i))) {
      flush();
      out.push({ t: 'link', href: m[0], c: [{ t: 'text', v: m[0] }] });
      i += m[0].length;
    } else {
      buf += src[i];
      i += 1;
    }
  }
  flush();
  return out;
}

const cells = (line: string) =>
  line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => parseInline(c.trim()));

export function parseMarkdown(md: string): Block[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    let m: RegExpMatchArray | null;
    if (!line.trim()) {
      i++;
    } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      blocks.push({ t: 'h', level: m[1].length, c: parseInline(m[2].trim()) });
      i++;
    } else if ((m = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/))) {
      blocks.push({ t: 'img', alt: m[1], src: m[2] });
      i++;
    } else if (line.startsWith('>')) {
      const q: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) q.push(lines[i++].replace(/^>\s?/, ''));
      blocks.push({ t: 'quote', c: parseMarkdown(q.join('\n')) });
    } else if (line.trim().startsWith('|') && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? '')) {
      const head = cells(line);
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]));
      blocks.push({ t: 'table', head, rows });
    } else if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const start = ordered ? parseInt(line, 10) : 1;
      const items: Inline[][] = [];
      const re = ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/;
      while (i < lines.length && re.test(lines[i])) items.push(parseInline(lines[i++].replace(re, '')));
      blocks.push({ t: 'list', ordered, start, items });
    } else {
      const p: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,6}\s|!\[|>|\s*\||\s*([-*]|\d+\.)\s)/.test(lines[i])
      )
        p.push(lines[i++].trim());
      if (!p.length) p.push(lines[i++].trim());
      blocks.push({ t: 'p', c: parseInline(p.join(' ')) });
    }
  }
  return blocks;
}
