import { HOW_IT_WORKS } from '@/lib/site-copy';

/** Numbered "How it works" list: 28px outlined badges, h3 lead-ins, 1px dividers. */
export default function HowItWorksSteps() {
  return (
    <ol className="border-t border-[var(--border)]">
      {HOW_IT_WORKS.map((s, i) => (
        <li key={s.title} className="grid grid-cols-[32px_1fr] gap-4 border-b border-[var(--border)] py-5">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] text-[13px] font-semibold tabular-nums text-[var(--text-2)]"
            aria-hidden="true"
          >
            {i + 1}
          </span>
          <div>
            <h3 className="ui-h3 mb-1">{s.title}</h3>
            <p className="text-[15px] leading-6 text-[var(--text-2)]">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
