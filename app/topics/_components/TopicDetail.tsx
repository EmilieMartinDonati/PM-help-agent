"use client";

import Link from "next/link";
import RequestTimeline from "@/app/evolutions/_components/RequestTimeline";
import SourcesChat from "@/app/evolutions/_components/SourcesChat";
import Sheet, { SECONDARY } from "@/app/evolutions/_components/regroup/Sheet";
import { GROUPING_META, formatDateTime } from "@/app/evolutions/_components/ui";
import { NATURE_LABELS, type Topic, type TopicNature } from "../_lib/types";
import { TopicBadges, toneLine } from "./TopicBadges";

const TIMELINE_LABEL: Record<TopicNature, string> = { usage: "Questions par jour", opinion: "Avis par jour", bug: "Signalements par jour", request: "Demandes par jour" };
const CHANNEL: Record<TopicNature, string> = { usage: "questions-usage", opinion: "avis", bug: "bugs", request: "demandes-clients" };

/** One topic: what customers say, how often, and every message behind it. */
export default function TopicDetail({ topic, names, now, onClose }: { topic: Topic; names: Record<string, string>; now: number; onClose: () => void }) {
  const where = [topic.moduleId && names[topic.moduleId], topic.featureId && names[topic.featureId]].filter(Boolean).join(" › ");
  const churn = topic.sources.filter((s) => s.churnRisk && s.churnSignal);
  const facts = [
    `${topic.stats.requests} ${topic.nature === "bug" ? "signalement" : "feedback"}${topic.stats.requests > 1 ? "s" : ""}`,
    `${topic.companies} client${topic.companies > 1 ? "s" : ""}`,
    `${topic.stats.last7Days} sur 7 jours`,
    topic.nature === "opinion" ? toneLine(topic) : null,
    topic.stats.averageRating !== null ? `note moyenne ★ ${topic.stats.averageRating}` : null,
  ].filter(Boolean);

  return (
    <Sheet
      label={topic.title}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          {topic.nature === "request" && (
            <Link href="/evolutions" className={SECONDARY}>
              Voir dans Évolutions
            </Link>
          )}
          <button type="button" onClick={onClose} className={SECONDARY}>
            Fermer
          </button>
        </div>
      }
    >
      {/* Same layout as EvolutionDetail (variant "sheet"): sources glued to the right, full height. */}
      <div className="grid min-h-full grid-cols-1 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-6 py-8">
          <header>
            <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {NATURE_LABELS[topic.nature]}
              {where && ` · ${where}`}
            </div>
            <h2 className="mt-1 text-2xl font-semibold">{topic.title}</h2>
            {topic.problem && topic.problem !== topic.title && <p className="mt-1 text-zinc-600 dark:text-zinc-400">{topic.problem}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <TopicBadges topic={topic} />
            </div>
          </header>

          <p className="text-sm text-zinc-600 dark:text-zinc-400">{facts.join(" · ")}</p>

          {topic.summary && (
            <section>
              <h3 className="mb-1 text-sm font-semibold">Ce que disent les clients</h3>
              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{topic.summary}</p>
            </section>
          )}
          {topic.groupingDifferences && (
            <section>
              <h3 className="mb-1 text-sm font-semibold">Ce qui diffère</h3>
              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{topic.groupingDifferences}</p>
            </section>
          )}
          {topic.groupingConfidence && topic.stats.requests > 1 && (
            <p className="flex items-center gap-2 text-xs text-zinc-500">
              <span className={`h-2 w-2 rounded-full ${GROUPING_META[topic.groupingConfidence].dot}`} aria-hidden="true" />
              {GROUPING_META[topic.groupingConfidence].label}
            </p>
          )}
          {topic.alertedAt && <p className="text-xs text-zinc-500">Alerte envoyée sur #dev le {formatDateTime(topic.alertedAt)}.</p>}

          {churn.length > 0 && (
            <section className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/40">
              <h3 className="mb-2 text-sm font-semibold text-red-800 dark:text-red-300">Risque de churn</h3>
              <ul className="space-y-1.5 text-sm text-red-900 dark:text-red-200">
                {churn.map((s) => (
                  <li key={s.feedbackId}>
                    « {s.churnSignal} » <span className="text-xs text-red-700/70 dark:text-red-300/70">— {s.authorName ?? s.authorEmail ?? "Anonyme"}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold">Dans le temps</h3>
            <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <RequestTimeline dates={topic.sources.map((s) => s.receivedAt)} now={now} label={TIMELINE_LABEL[topic.nature]} />
            </div>
          </section>
        </div>
        <aside className="h-[70vh] border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 lg:sticky lg:top-0 lg:h-[calc(100dvh-3rem-4rem)] lg:border-l lg:border-t-0">
          <SourcesChat sources={topic.sources} channel={CHANNEL[topic.nature]} />
        </aside>
      </div>
    </Sheet>
  );
}
