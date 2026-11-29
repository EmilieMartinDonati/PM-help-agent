"use client";

import ListCard from "@/app/components/ListCard";
import { formulaLabel, priorityScore, type FormulaConfig } from "../_lib/formula";
import type { Evolution } from "../_lib/types";
import RiceSummary from "./RiceSummary";
import { riceOrigin } from "../_lib/rice-source";
import { estimateState, STALE_REASON } from "../_lib/estimation";
import { FIT_META, KIND_META, STATUS_META, TREND_META } from "./ui";

interface EvolutionCardProps {
  evolution: Evolution;
  formula: FormulaConfig;
  names: Record<string, string>;
  selected: boolean;
  onSelect: () => void;
}

export const CHANNEL_LABEL = { email: "Email", trustpilot: "Trustpilot", gorgias: "Gorgias" } as const;

export default function EvolutionCard({ evolution, formula, names, selected, onSelect }: EvolutionCardProps) {
  const { stats } = evolution;
  const kind = KIND_META[evolution.kind];
  const trend = TREND_META[stats.trend];
  const where = [evolution.moduleId && names[evolution.moduleId], evolution.featureId && names[evolution.featureId]].filter(Boolean).join(" › ");
  const channels = (Object.keys(stats.byChannel) as (keyof typeof stats.byChannel)[]).filter((c) => stats.byChannel[c] > 0);
  const estimate = estimateState(evolution);

  return (
    <ListCard
      label={`Ouvrir ${evolution.title}`}
      onSelect={onSelect}
      selected={selected}
      badges={
        <>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${kind.className}`}>{kind.label}</span>
          {where && <span className="text-xs text-zinc-500">{where}</span>}
          {!estimate.estimated && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-300">Non estimée</span>}
          {estimate.stale && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title={STALE_REASON[estimate.reason!]}>
              À ré-estimer
            </span>
          )}
          {estimate.estimated && riceOrigin(evolution.riceSource, evolution.riceRationale) === "rules" && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="RICE estimé par règles, sans LLM">
              Sans LLM
            </span>
          )}
          {estimate.estimated && riceOrigin(evolution.riceSource, evolution.riceRationale) === "missing" && (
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
            <span className="rounded-full border border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">{STATUS_META[evolution.status].label}</span>
          )}
        </>
      }
      title={evolution.title}
      facts={
        <>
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
          {estimate.estimated && estimate.newSources.length > 0 && (
            <span className="font-medium text-amber-700 dark:text-amber-400"> · +{estimate.newSources.length} depuis l&apos;estimation</span>
          )}
        </>
      }
      aside={{ label: "Score", value: estimate.estimated ? priorityScore(evolution, formula).toLocaleString("fr-FR") : "—", hint: `score = ${formulaLabel(formula)}` }}
      footer={
        estimate.estimated ? (
          <RiceSummary rice={evolution.rice} requests={stats.requests} />
        ) : (
          <p className="text-sm text-zinc-500">RICE pas encore estimé : « Estimer » dans le bandeau ou dans la fiche.</p>
        )
      }
    />
  );
}
