"use client";

import { SOURCE_META } from "@/app/issues/_components/source-meta";
import type { EvolutionSource } from "../../_lib/types";
import { formatDate } from "../ui";

/** One request, compact: who, when, and the excerpt the agent kept. Draggable in the split window. */
export default function SourceCard({
  source,
  draggable = false,
  action,
}: {
  source: EvolutionSource;
  draggable?: boolean;
  /** A button to move it without dragging (keyboard, touch). */
  action?: { label: string; symbol: string; onClick: () => void };
}) {
  return (
    <div
      draggable={draggable}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", source.feedbackId);
        event.dataTransfer.effectAllowed = "move";
      }}
      className={`group flex gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950 ${draggable ? "cursor-grab active:cursor-grabbing" : ""}`}
    >
      {draggable && (
        <span aria-hidden="true" className="mt-0.5 select-none text-zinc-300 group-hover:text-zinc-500 dark:text-zinc-700">
          ⋮⋮
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">{source.authorName ?? "Anonyme"}</span>
          <span className="text-zinc-400">
            {SOURCE_META[source.source].label} · {formatDate(source.receivedAt)}
          </span>
        </div>
        <p className="mt-1 line-clamp-3 text-sm text-zinc-700 dark:text-zinc-300">{source.quote || source.body}</p>
      </div>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          aria-label={action.label}
          title={action.label}
          className="h-8 w-8 shrink-0 self-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {action.symbol}
        </button>
      )}
    </div>
  );
}
