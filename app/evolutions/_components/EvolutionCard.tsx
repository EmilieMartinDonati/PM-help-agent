"use client";

import { formulaLabel, priorityScore, type FormulaConfig } from "../_lib/formula";
import type { Evolution } from "../_lib/types";
import RiceSummary from "./RiceSummary";
import { riceOrigin } from "../_lib/rice-source";
import { FIT_META, KIND_META, STATUS_META, TREND_META } from "./ui";

interface EvolutionCardProps {
  evolution: Evolution;
  formula: FormulaConfig;
  names: Record<string, string>;
  selected: boolean;
  onSelect: () => void;
}

const CHANNEL_LABEL = { email: "Email", trustpilot: "Trustpilot", gorgias: "Gorgias" } as const;

export default function EvolutionCard({ evolution, formula, names, selected, onSelect }: EvolutionCardProps) {
  const { stats } = evolution;
  const kind = KIND_META[evolution.kind];
  const trend = TREND_META[stats.trend];
  const where = [evolution.moduleId && names[evolution.moduleId], evolution.featureId && names[evolution.featureId]].filter(Boolean).join(" › ");
  const channels = (Object.keys(stats.byChannel) as (keyof typeof stats.byChannel)[]).filter((c) => stats.byChannel[c] > 0);

  return (
    <article
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      aria-label={`Ouvrir ${evolution.title}`}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      className={`cursor-pointer rounded-xl border bg-white p-4 transition-colors dark:bg-zinc-950 ${
        selected
          ? "border-zinc-900 ring-1 ring-zinc-900 dark:border-zinc-100 dark:ring-zinc-100"
          : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-600"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${kind.className}`}>{kind.label}</span>
            {where && <span className="text-xs text-zinc-500">{where}</span>}
            {riceOrigin(evolution.riceSource, evolution.riceRationale) === "rules" && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="RICE estimé par règles, sans LLM">
                Sans LLM
              </span>
            )}
            {riceOrigin(evolution.riceSource, evolution.riceRationale) === "missing" && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="Le modèle n'a pas estimé ce besoin : valeurs neutres">
                RICE non estimé
              </span>
            )}
            {evolution.poToReview.length > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="L'agent ne propose plus la valeur que vous aviez corrigée">
                RICE à revoir
              </span>
            )}
            {evolution.strategicFit && evolution.strategicFit !== "neutral" && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${FIT_META[evolution.strategicFit].className}`} title={evolution.strategicFitReason ?? undefined}>
                {FIT_META[evolution.strategicFit].label}
              </span>
            )}
            {evolution.status !== "to_review" && (
              <span className="rounded-full border border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
                {STATUS_META[evolution.status].label}
              </span>
            )}
          </div>
          <h3 className="font-semibold">{evolution.title}</h3>
          <p className="mt-0.5 text-sm text-zinc-500">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              {stats.requests} demande{stats.requests > 1 ? "s" : ""}
            </span>{" "}
            <span className={trend.className} title={`Tendance ${trend.label} sur 30 jours`}>
              {trend.symbol}
            </span>
            {" · "}
            {stats.last30Days} sur 30 jours · {channels.map((c) => `${CHANNEL_LABEL[c]} ${stats.byChannel[c]}`).join(", ")}
            {evolution.premiumRequests > 0 && <span className="font-medium text-amber-700 dark:text-amber-400"> · {evolution.premiumRequests} premium</span>}
            {stats.averageRating !== null && ` · ${stats.averageRating}★`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xs text-zinc-500" title={`score = ${formulaLabel(formula)}`}>Score</div>
          <div className="text-2xl font-semibold tabular-nums">{priorityScore(evolution, formula).toLocaleString("fr-FR")}</div>
        </div>
      </div>
      <div className="mt-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
        <RiceSummary rice={evolution.rice} requests={stats.requests} />
      </div>
    </article>
  );
}
