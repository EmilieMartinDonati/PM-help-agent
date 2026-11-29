import type { EvolutionKind, EvolutionStatus, GroupingConfidence, StrategicFit } from "../_lib/types";

export const KIND_META: Record<EvolutionKind, { label: string; className: string }> = {
  new_feature: { label: "Nouveau besoin", className: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300" },
  improvement: { label: "Amélioration", className: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  already_exists: { label: "Existe déjà", className: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
};

/** Confidence of the grouping call in its own grouping. */
export const GROUPING_META: Record<GroupingConfidence, { label: string; dot: string }> = {
  high: { label: "Regroupement sûr", dot: "bg-emerald-500" },
  medium: { label: "Regroupement probable", dot: "bg-amber-500" },
  low: { label: "Regroupement à vérifier", dot: "bg-pink-500" },
};

export const FIT_META: Record<StrategicFit, { label: string; className: string }> = {
  aligned: { label: "Stratégique", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  neutral: { label: "Neutre", className: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" },
  off: { label: "Hors stratégie", className: "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-300" },
};

export const STATUS_META: Record<EvolutionStatus, { label: string }> = {
  to_review: { label: "À étudier" },
  accepted: { label: "Acceptée" },
  rejected: { label: "Archivée" },
  shipped: { label: "Livrée" },
};

export const TREND_META = {
  up: { symbol: "↗", label: "en hausse", className: "text-emerald-600" },
  down: { symbol: "↘", label: "en baisse", className: "text-zinc-400" },
  stable: { symbol: "→", label: "stable", className: "text-zinc-400" },
} as const;

export const QUADRANT_META = {
  quick_win: { label: "Quick win", hint: "fort impact, peu d'effort" },
  big_bet: { label: "Gros chantier", hint: "fort impact, effort élevé" },
  fill_in: { label: "Petit plus", hint: "impact limité, peu d'effort" },
  money_pit: { label: "À éviter", hint: "impact limité, effort élevé" },
} as const;

/** Same colors as the matrix view, for every place a quadrant is shown. */
export const QUADRANT_STYLE = {
  quick_win: { area: "fill-emerald-50 dark:fill-emerald-950/40", soft: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400", strong: "bg-emerald-600 text-white" },
  big_bet: { area: "fill-zinc-50 dark:fill-zinc-900", soft: "bg-zinc-100 text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400", strong: "bg-zinc-700 text-white dark:bg-zinc-300 dark:text-zinc-900" },
  fill_in: { area: "fill-zinc-50/60 dark:fill-zinc-900/60", soft: "bg-zinc-50 text-zinc-400 dark:bg-zinc-900/60 dark:text-zinc-500", strong: "bg-zinc-500 text-white" },
  money_pit: { area: "fill-rose-50 dark:fill-rose-950/30", soft: "bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400", strong: "bg-rose-600 text-white" },
} as const;

const dateTime = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
const timeOnly = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDate = (iso: string) => dateOnly.format(new Date(iso));
export const formatTime = (iso: string) => timeOnly.format(new Date(iso));
export const formatTokens = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
