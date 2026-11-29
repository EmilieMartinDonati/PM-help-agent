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

type ChatSource = Pick<EvolutionSource, "feedbackId" | "quote" | "source" | "authorName" | "subject" | "body" | "rating" | "receivedAt" | "sourceUrl"> & {
  churnRisk?: boolean;
};

/**
 * `newIds`: the requests that came after the estimate. They come first, apart
 * and highlighted, so a customer at risk of leaving is seen at once.
 */
export default function SourcesChat({ sources, channel = "demandes-clients", newIds }: { sources: ChatSource[]; channel?: string; newIds?: Set<string> }) {
  const listRef = useRef<HTMLOListElement>(null);
  const byDate = [...sources].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const fresh = newIds?.size ? byDate.filter((s) => newIds.has(s.feedbackId)) : [];
  const messages = fresh.length ? byDate.filter((s) => !newIds!.has(s.feedbackId)) : byDate;

  useEffect(() => {
    // With new requests on top, stay at the top; otherwise show the latest message.
    if (!fresh.length) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [fresh.length]);

  return (
    <section aria-labelledby="chat-title" className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
        <h2 id="chat-title" className="font-semibold">
          <span className="text-zinc-400">#</span> {channel}
        </h2>
        <span className="text-xs text-zinc-500">
          {sources.length} message{sources.length > 1 ? "s" : ""}
          {fresh.length > 0 && ` · ${fresh.length} depuis l'estimation`}
        </span>
      </header>
      <ol ref={listRef} className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {fresh.length > 0 && (
          <>
            <li className="-mx-5 -mt-4 mb-2 bg-amber-50 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              Depuis l&apos;estimation · {fresh.length}
            </li>
            {fresh.map((s) => (
              <Message key={s.feedbackId} s={s} fresh />
            ))}
            <li className="-mx-5 border-t border-zinc-200 px-5 pt-3 text-xs font-semibold uppercase tracking-wide text-zinc-400 dark:border-zinc-800">Avant l&apos;estimation</li>
          </>
        )}
        {messages.map((s) => (
          <Message key={s.feedbackId} s={s} />
        ))}
      </ol>
    </section>
  );
}

function Message({ s, fresh = false }: { s: ChatSource; fresh?: boolean }) {
  return (
          <li className={`flex gap-3 ${fresh ? "-mx-2 rounded-lg bg-amber-50 p-2 dark:bg-amber-950/30" : ""}`}>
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
                {s.churnRisk && <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">Risque de churn</span>}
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
  );
}
