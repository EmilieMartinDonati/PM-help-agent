"use client";

import { useEffect, useRef } from "react";
import { SOURCE_META } from "@/app/issues/_components/source-meta";
import type { EvolutionSource } from "../_lib/types";
import { formatDateTime } from "./ui";

/*
 * The requests behind an evolution, shown like a shared channel: one message
 * per customer, oldest first, scrolled to the latest. The excerpt the agent
 * kept is highlighted inside the full message.
 */

const AVATAR = {
  email: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  trustpilot: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  gorgias: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
} as const;

function initials(name: string | null): string {
  if (!name) return "?";
  return name
    .split(/[\s.'-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** The message with the excerpt highlighted (case and spaces ignored). */
function Highlighted({ body, quote }: { body: string; quote: string }) {
  const needle = quote.trim().toLowerCase().replace(/\s+/g, " ");
  if (needle.length < 8) return <>{body}</>;
  // Map positions of the space-collapsed text back to the original.
  const map: number[] = [];
  let flat = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (/\s/.test(ch)) {
      if (flat.endsWith(" ")) continue;
      flat += " ";
    } else flat += ch.toLowerCase();
    map.push(i);
  }
  const at = flat.indexOf(needle);
  if (at < 0) return <>{body}</>;
  const start = map[at]!;
  const end = (map[at + needle.length - 1] ?? body.length - 1) + 1;
  return (
    <>
      {body.slice(0, start)}
      <mark className="rounded bg-amber-100 px-0.5 text-inherit dark:bg-amber-900/60">{body.slice(start, end)}</mark>
      {body.slice(end)}
    </>
  );
}

export default function SourcesChat({ sources }: { sources: EvolutionSource[] }) {
  const listRef = useRef<HTMLOListElement>(null);
  const messages = [...sources].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, []);

  return (
    <section aria-labelledby="chat-title" className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
        <h2 id="chat-title" className="font-semibold">
          <span className="text-zinc-400">#</span> demandes-clients
        </h2>
        <span className="text-xs text-zinc-500">
          {messages.length} message{messages.length > 1 ? "s" : ""}
        </span>
      </header>
      <ol ref={listRef} className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {messages.map((s) => (
          <li key={s.feedbackId} className="flex gap-3">
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${AVATAR[s.source]}`} aria-hidden="true">
              {initials(s.authorName)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-semibold">{s.authorName ?? "Anonyme"}</span>
                <span className="text-[11px] text-zinc-400">
                  {SOURCE_META[s.source].label} · {formatDateTime(s.receivedAt)}
                </span>
                {s.rating !== null && <span className="text-[11px] text-amber-500">{"★".repeat(s.rating)}</span>}
              </div>
              {s.subject && <div className="mt-0.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">{s.subject}</div>}
              <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                <Highlighted body={s.body} quote={s.quote} />
              </p>
              {s.sourceUrl && (
                <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[11px] font-medium text-zinc-400 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
                  Voir l&apos;original ↗
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
