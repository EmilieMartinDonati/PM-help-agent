"use client";

import { useState } from "react";
import type { Feedback } from "../_lib/types";
import { formatDate, SOURCE_META } from "./source-meta";

const LONG_BODY = 280;

function TriageBadges({ feedback, catalog }: { feedback: Feedback; catalog: Record<string, string> }) {
  if (!feedback.triagedAt) {
    return <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-500 dark:bg-zinc-800">Tri en cours…</span>;
  }
  const badges: { label: string; className: string }[] = [];
  if (feedback.isBug) {
    badges.push(
      feedback.isCritical
        ? { label: "Bug critique", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" }
        : { label: "Bug", className: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300" },
    );
  }
  if (feedback.isFeatureRequest) {
    badges.push({ label: "Demande", className: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300" });
  }
  if (feedback.isUsageQuestion) {
    badges.push({ label: "Question d'usage", className: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300" });
  }
  if (feedback.isOpinion) {
    badges.push({ label: "Avis", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" });
  }
  if (badges.length === 0) {
    badges.push({ label: "Autre", className: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" });
  }
  const where = [feedback.moduleId && catalog[feedback.moduleId], feedback.featureId && catalog[feedback.featureId]]
    .filter(Boolean)
    .join(" › ");
  return (
    <>
      {feedback.churnRisk && (
        <span
          title={feedback.churnSignal ?? undefined}
          className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white"
        >
          Risque de churn
        </span>
      )}
      {badges.map((b) => (
        <span key={b.label} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${b.className}`}>
          {b.label}
        </span>
      ))}
      {where && <span className="text-xs text-zinc-500">{where}</span>}
    </>
  );
}

export default function FeedbackCard({ feedback, catalog }: { feedback: Feedback; catalog: Record<string, string> }) {
  const [expanded, setExpanded] = useState(false);
  const meta = SOURCE_META[feedback.source];
  const isLong = feedback.body.length > LONG_BODY;

  return (
    <article className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <header className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${meta.badge}`}>{meta.label}</span>
        <span className="font-medium">{feedback.authorName ?? feedback.authorEmail ?? "Anonyme"}</span>
        {feedback.authorName && feedback.authorEmail && <span className="text-zinc-500">{feedback.authorEmail}</span>}
        {feedback.rating !== null && (
          <span className="text-emerald-600" aria-label={`${feedback.rating} étoiles sur 5`}>
            {"★".repeat(feedback.rating)}
            <span className="text-zinc-300 dark:text-zinc-700">{"★".repeat(5 - feedback.rating)}</span>
          </span>
        )}
        <time dateTime={feedback.receivedAt} className="ml-auto text-xs text-zinc-500">
          {formatDate(feedback.receivedAt)}
        </time>
      </header>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <TriageBadges feedback={feedback} catalog={catalog} />
      </div>
      {feedback.bugSummary && (
        <p className="mb-1 text-sm font-medium text-red-700 dark:text-red-400">
          {feedback.bugSummary}
          {feedback.alertedAt && <span className="ml-2 text-xs font-normal text-zinc-500">· alerte envoyée sur #dev</span>}
          {feedback.alertGroupedWith && (
            <span className="ml-2 text-xs font-normal text-zinc-500">· regroupé avec une alerte déjà envoyée</span>
          )}
        </p>
      )}
      {feedback.churnRisk && feedback.churnSignal && (
        <p className="mb-1 text-sm text-red-700 dark:text-red-400">
          <span className="font-medium">Risque de churn :</span> « {feedback.churnSignal} »
        </p>
      )}
      {feedback.subject && <h3 className="mb-1 font-semibold">{feedback.subject}</h3>}
      <p className={`whitespace-pre-line text-sm text-zinc-700 dark:text-zinc-300 ${!expanded && isLong ? "line-clamp-3" : ""}`}>
        {feedback.body}
      </p>
      <div className="mt-1 flex items-center gap-3">
        {isLong && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            {expanded ? "Réduire" : "Voir tout"}
          </button>
        )}
        {feedback.sourceUrl && (
          <a
            href={feedback.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100"
          >
            Voir l&apos;original ↗
          </a>
        )}
      </div>
    </article>
  );
}
