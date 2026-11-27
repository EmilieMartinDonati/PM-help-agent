"use client";

import type { AnalysisResult } from "../_lib/analysis";
import type { AnalysisRun } from "../_lib/types";
import { formatDate, formatDateTime, formatTime, formatTokens } from "./ui";

interface AnalysisBannerProps {
  pending: { count: number; oldestAt: string | null };
  lastRun: AnalysisRun | null;
  nextRunAt: string;
  llmConfigured: boolean;
  running: boolean;
  result: AnalysisResult | null;
  onRun: () => void;
}

function describeResult(result: AnalysisResult): { text: string; error: boolean } {
  if (result.status === "already_running") return { text: "Une analyse est déjà en cours.", error: false };
  if (result.status === "failed") return { text: result.error ?? "L'analyse a échoué.", error: true };
  if (result.feedbacksProcessed === 0) return { text: "Rien de nouveau à analyser.", error: false };
  const tokens = result.inputTokens + result.outputTokens;
  return {
    text: `Analyse terminée : ${result.feedbacksProcessed} demande${result.feedbacksProcessed > 1 ? "s" : ""} traitée${result.feedbacksProcessed > 1 ? "s" : ""}, ${result.evolutionsCreated} nouvelle${result.evolutionsCreated > 1 ? "s" : ""} évolution${result.evolutionsCreated > 1 ? "s" : ""}, ${result.evolutionsUpdated} complétée${result.evolutionsUpdated > 1 ? "s" : ""}${tokens ? ` · ${formatTokens(tokens)} tokens` : ""}.`,
    error: false,
  };
}

export default function AnalysisBanner({ pending, lastRun, nextRunAt, llmConfigured, running, result, onRun }: AnalysisBannerProps) {
  const feedback = result ? describeResult(result) : null;
  const lastTokens = lastRun ? lastRun.inputTokens + lastRun.outputTokens : 0;

  return (
    <section
      aria-label="Analyse des demandes"
      className={`flex flex-wrap items-center gap-4 rounded-xl border px-5 py-4 ${
        pending.count > 0
          ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40"
          : "border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/40"
      }`}
    >
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg ${
          pending.count > 0 ? "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200" : "bg-sky-100 text-sky-700 dark:bg-sky-900 dark:text-sky-200"
        }`}
        aria-hidden="true"
      >
        ✦
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {pending.count > 0
            ? `${pending.count} demande${pending.count > 1 ? "s" : ""} en attente d'analyse`
            : "Toutes les demandes sont analysées"}
          {pending.count > 0 && pending.oldestAt && (
            <span className="font-normal text-zinc-500"> · la plus ancienne date du {formatDate(pending.oldestAt)}</span>
          )}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {lastRun
            ? `Dernière analyse le ${formatDateTime(lastRun.startedAt)} (${lastRun.trigger === "cron" ? "automatique" : "manuelle"}) · ${lastRun.model === "rules" ? "regroupement par règles" : lastRun.model}${lastTokens ? ` · ${formatTokens(lastTokens)} tokens` : ""}`
            : "Aucune analyse pour l'instant"}
          {" · "}prochaine analyse automatique à {formatTime(nextRunAt)}
          {!llmConfigured && " · sans clé LLM : regroupement par mots-clés"}
        </p>
        {feedback && (
          <p role="status" className={`mt-1 text-sm ${feedback.error ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>
            {feedback.text}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onRun}
        disabled={running}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        {running ? "Analyse en cours…" : "Lancer l'analyse"}
      </button>
    </section>
  );
}
