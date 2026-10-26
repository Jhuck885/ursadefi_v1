'use client';

import { useEffect, useState } from 'react';
import type { TocItem } from '@/lib/whitepaper';

/** Sticky "Contents" rail with scroll-spy: the section nearest the top of the viewport is active. */
export default function WhitepaperToc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id);

  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((el): el is HTMLElement => !!el);
    if (!els.length || typeof IntersectionObserver === 'undefined') return;
    const visible = new Set<string>();
    const pick = () => {
      // First heading currently in the band; otherwise the last heading above the viewport.
      const inBand = els.find((el) => visible.has(el.id));
      if (inBand) return setActive(inBand.id);
      const above = els.filter((el) => el.getBoundingClientRect().top < 96);
      if (above.length) setActive(above[above.length - 1].id);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        pick();
      },
      { rootMargin: '-72px 0px -60% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items]);

  return (
    <nav aria-label="Contents" className="sticky top-[80px] -m-1 max-h-[calc(100dvh-108px)] self-start overflow-y-auto p-1">
      <h2 className="mb-3 text-xs font-semibold uppercase leading-4 tracking-[.06em] text-[var(--text-3)]">Contents</h2>
      <ol className="border-l border-[var(--border)]">
        {items.map((i) => {
          const on = i.id === active;
          return (
            <li key={i.id}>
              <a
                href={`#${i.id}`}
                aria-current={on ? 'location' : undefined}
                className={`-ml-px block border-l-2 py-[5px] pr-2 text-sm leading-5 transition-colors ${
                  i.level === 3 ? 'pl-6' : 'pl-3'
                } ${
                  on
                    ? 'border-[var(--accent)] font-medium text-[var(--accent)]'
                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                {i.text}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
