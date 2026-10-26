import { inlineText, type Block, type Inline } from '@/lib/blog/markdown';

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text':
            return <span key={i}>{n.v}</span>;
          case 'code':
            return (
              <code
                key={i}
                className="break-words rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--surface)] px-1 py-px font-mono text-[0.875em] text-[var(--text)]"
              >
                {n.v}
              </code>
            );
          case 'strong':
            return (
              <strong key={i} className="font-semibold text-[var(--text)]">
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
                className="ui-link break-words"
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

/**
 * Renders parsed Markdown as React elements only (no dangerouslySetInnerHTML).
 * `headingId` (optional) gives level-2 headings an id, for an in-page table of contents.
 */
export default function Markdown({
  blocks,
  headingId,
  className = 'text-[var(--text-2)]',
}: {
  blocks: Block[];
  headingId?: (text: string) => string;
  className?: string;
}) {
  return (
    <div className={`prose-body ${className}`}>
      <Blocks blocks={blocks} headingId={headingId} />
    </div>
  );
}

function Blocks({ blocks, headingId }: { blocks: Block[]; headingId?: (text: string) => string }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'h': {
            if (b.level <= 2)
              return (
                <h2 key={i} id={headingId?.(inlineText(b.c))} className="ui-h2 mb-4 mt-12">
                  <Inlines nodes={b.c} />
                </h2>
              );
            return (
              <h3 key={i} id={headingId?.(inlineText(b.c))} className="ui-h3 mb-3 mt-8">
                <Inlines nodes={b.c} />
              </h3>
            );
          }
          case 'p':
            return (
              <p key={i} className="my-5">
                <Inlines nodes={b.c} />
              </p>
            );
          case 'quote':
            return (
              <blockquote key={i} className="my-6 border-l-2 border-[var(--accent)] pl-4 text-[var(--text)]">
                <Blocks blocks={b.c} />
              </blockquote>
            );
          case 'img':
            return (
              <figure key={i} className="my-8">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.src} alt={b.alt} loading="lazy" className="h-auto w-full rounded-[var(--r-md)] border border-[var(--border)] bg-white" />
              </figure>
            );
          case 'list': {
            const items = b.items.map((it, j) => (
              <li key={j} className="pl-1">
                <Inlines nodes={it} />
              </li>
            ));
            return b.ordered ? (
              <ol key={i} start={b.start} className="my-5 list-decimal space-y-2 break-words pl-6 tabular-nums">
                {items}
              </ol>
            ) : (
              <ul key={i} className="my-5 list-disc space-y-2 pl-6">
                {items}
              </ul>
            );
          }
          case 'table':
            return (
              <div key={i} className="ui-table-wrap my-6">
                <table className="ui-table">
                  <thead>
                    <tr>
                      {b.head.map((c, j) => (
                        <th key={j} scope="col">
                          <Inlines nodes={c} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j}>
                        {r.map((c, k) => (
                          <td key={k}>
                            <Inlines nodes={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </>
  );
}
