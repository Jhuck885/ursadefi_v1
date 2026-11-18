import { headingId, type Block, type Inline } from '@/lib/blog/markdown';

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
              <strong key={i} className="text-[var(--text-primary)]">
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
                className="underline break-words text-[var(--brand-primary)]"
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

/** Renders parsed Markdown as React elements only (no dangerouslySetInnerHTML). */
export default function Markdown({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'h': {
            const cls = 'font-semibold text-[var(--text-primary)] mt-10 mb-3';
            const id = headingId(b.c);
            if (b.level <= 2) return <h2 key={i} id={id} className={`text-2xl ${cls}`}><Inlines nodes={b.c} /></h2>;
            return <h3 key={i} id={id} className={`text-xl ${cls}`}><Inlines nodes={b.c} /></h3>;
          }
          case 'p':
            return <p key={i} className="leading-relaxed my-4"><Inlines nodes={b.c} /></p>;
          case 'quote':
            return (
              <blockquote key={i} className="border-l-4 border-[var(--brand-primary)] pl-4 my-6">
                <Markdown blocks={b.c} />
              </blockquote>
            );
          case 'img':
            return (
              <figure key={i} className="my-6">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.src} alt={b.alt} loading="lazy" className="w-full h-auto rounded-xl border border-[var(--border-color)] bg-white" />
              </figure>
            );
          case 'list': {
            const items = b.items.map((it, j) => <li key={j}><Inlines nodes={it} /></li>);
            return b.ordered ? (
              <ol key={i} start={b.start} className="list-decimal pl-6 space-y-2 my-4 break-words">{items}</ol>
            ) : (
              <ul key={i} className="list-disc pl-6 space-y-2 my-4">{items}</ul>
            );
          }
          case 'table':
            return (
              <div key={i} className="overflow-x-auto my-6">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr>
                      {b.head.map((c, j) => (
                        <th key={j} className="text-left font-semibold text-[var(--text-primary)] border-b border-[var(--border-color)] px-3 py-2 align-top"><Inlines nodes={c} /></th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j}>
                        {r.map((c, k) => (
                          <td key={k} className="border-b border-[var(--border-color)] px-3 py-2 align-top"><Inlines nodes={c} /></td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'code':
            return (
              <pre key={i} className="overflow-x-auto my-6 p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] text-sm leading-relaxed text-[var(--text-primary)] whitespace-pre">
                <code>{b.v}</code>
              </pre>
            );
          case 'hr':
            return <hr key={i} className="my-10 border-[var(--border-color)]" />;
        }
      })}
    </>
  );
}
