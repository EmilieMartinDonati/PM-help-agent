"use client";

/*
 * A card of the Évolutions and Sujets lists: badges and where, the title,
 * one line of facts, a big number on the right, and a footer under a rule.
 * The whole card opens the detail.
 */

export interface ListCardProps {
  label: string;
  onSelect: () => void;
  selected?: boolean;
  badges: React.ReactNode;
  title: React.ReactNode;
  facts: React.ReactNode;
  aside: { label: string; value: React.ReactNode; hint?: string };
  footer?: React.ReactNode;
}

export default function ListCard({ label, onSelect, selected = false, badges, title, facts, aside, footer }: ListCardProps) {
  return (
    <article
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      aria-label={label}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      className={`cursor-pointer rounded-xl border bg-white p-4 transition-colors dark:bg-zinc-950 ${
        selected ? "border-zinc-900 ring-1 ring-zinc-900 dark:border-zinc-100 dark:ring-zinc-100" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-600"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">{badges}</div>
          <h3 className="font-semibold">{title}</h3>
          <p className="mt-0.5 text-sm text-zinc-500">{facts}</p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xs text-zinc-500" title={aside.hint}>
            {aside.label}
          </div>
          <div className="text-2xl font-semibold tabular-nums">{aside.value}</div>
        </div>
      </div>
      {footer && <div className="mt-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">{footer}</div>}
    </article>
  );
}
