"use client";

import ActionBanner from "@/app/components/ActionBanner";
import type { RecomputeResult } from "../_lib/regroup";
import type { AnalysisRun } from "../_lib/types";
import { formatDateTime, formatTime, formatTokens } from "./ui";

/*
 * The Évolutions banner: the evolutions waiting for an estimate (not
 * estimated yet, or "À ré-estimer"), and "Estimer". The grouping of new
 * requests happens in Sujets (cron or "Regrouper").
 */

interface EstimateBannerProps {
  /** Evolutions to study not estimated yet, and those worth estimating again. */
  toEstimate: { notEstimated: number; stale: number };
  /** Requests waiting for the grouping. */
  pending: { count: number; oldestAt: string | null };
  lastEstimate: AnalysisRun | null;
  nextRunAt: string;
  llmConfigured: boolean;
  running: boolean;
  result: RecomputeResult | null;
  onRun: () => void;
}

function describeResult(result: RecomputeResult): { text: string; error: boolean } {
  if (result.status === "failed") return { text: result.error, error: true };
  if (result.estimated === 0) return { text: "Rien à estimer.", error: false };
  const n = result.estimated;
  return result.status === "no_llm"
    ? { text: `${n} évolution${n > 1 ? "s" : ""} datée${n > 1 ? "s" : ""} : sans clé LLM, le RICE vient des mots-clés.`, error: false }
    : { text: `Estimation terminée : ${n} évolution${n > 1 ? "s" : ""} estimée${n > 1 ? "s" : ""}.`, error: false };
}

export default function AnalysisBanner({ toEstimate, pending, lastEstimate, nextRunAt, llmConfigured, running, result, onRun }: EstimateBannerProps) {
  const waiting = toEstimate.notEstimated + toEstimate.stale;
  const tokens = lastEstimate ? lastEstimate.inputTokens + lastEstimate.outputTokens : 0;
  const parts = [
    toEstimate.notEstimated && `${toEstimate.notEstimated} non estimée${toEstimate.notEstimated > 1 ? "s" : ""}`,
    toEstimate.stale && `${toEstimate.stale} à ré-estimer`,
  ].filter(Boolean);
  return (
    <ActionBanner
      label="Estimation des évolutions"
      attention={waiting > 0}
      title={
        <>
          {waiting > 0 ? `${waiting} évolution${waiting > 1 ? "s" : ""} à estimer` : "Toutes les évolutions sont estimées"}
          {parts.length > 0 && <span className="font-normal text-zinc-500"> · {parts.join(", ")}</span>}
        </>
      }
      details={
        <>
          {lastEstimate
            ? `Dernière estimation le ${formatDateTime(lastEstimate.startedAt)} · ${lastEstimate.model === "rules" ? "par règles" : lastEstimate.model}${tokens ? ` · ${formatTokens(tokens)} tokens` : ""}`
            : "Aucune estimation pour l'instant"}
          {" · "}
          {pending.count > 0
            ? `${pending.count} demande${pending.count > 1 ? "s" : ""} en attente de regroupement (prochain regroupement automatique à ${formatTime(nextRunAt)}, ou « Regrouper » dans Sujets)`
            : "toutes les demandes sont regroupées"}
          {!llmConfigured && " · sans clé LLM : RICE par mots-clés"}
        </>
      }
      feedback={result ? describeResult(result) : null}
      buttonLabel="Estimer"
      runningLabel="Estimation en cours…"
      running={running}
      onRun={onRun}
    />
  );
}
