import type { EvolutionSource, EvolutionStats, Rice } from "./types";

/*
 * RICE = Reach × Impact × Confidence ÷ Effort, on fixed scales so the product
 * owner picks values instead of typing numbers.
 */

export const IMPACT_SCALE = [
  { value: 0.25, label: "Minime" },
  { value: 0.5, label: "Faible" },
  { value: 1, label: "Moyen" },
  { value: 2, label: "Fort" },
  { value: 3, label: "Massif" },
] as const;

export const CONFIDENCE_SCALE = [
  { value: 0.5, label: "50 %" },
  { value: 0.8, label: "80 %" },
  { value: 1, label: "100 %" },
] as const;

/** Person-weeks, shown as T-shirt sizes. */
export const EFFORT_SCALE = [
  { value: 0.5, label: "XS" },
  { value: 1, label: "S" },
  { value: 2, label: "M" },
  { value: 4, label: "L" },
  { value: 8, label: "XL" },
] as const;

/** Nearest allowed value of a scale (the LLM may answer 1.5 or 7). */
export function snap(value: number, scale: readonly { value: number }[]): number {
  if (!Number.isFinite(value)) return scale[Math.floor(scale.length / 2)].value;
  return scale.reduce((best, s) => (Math.abs(s.value - value) < Math.abs(best - value) ? s.value : best), scale[0].value);
}

export function effortFromSize(size: string): number {
  return EFFORT_SCALE.find((s) => s.label === size.toUpperCase())?.value ?? 2;
}

export function effectiveReach(rice: Rice, stats: Pick<EvolutionStats, "requests">): number {
  return rice.reach ?? stats.requests;
}

export function riceScore(rice: Rice, stats: Pick<EvolutionStats, "requests">): number {
  const score = (effectiveReach(rice, stats) * rice.impact * rice.confidence) / rice.effort;
  return Math.round(score * 10) / 10;
}

const DAY = 24 * 60 * 60 * 1000;

/** Frequencies come from the stored sources, never from the LLM. */
export function computeStats(sources: Pick<EvolutionSource, "receivedAt" | "rating" | "source">[], now = Date.now()): EvolutionStats {
  const age = (s: Pick<EvolutionSource, "receivedAt">) => now - new Date(s.receivedAt).getTime();
  const last7Days = sources.filter((s) => age(s) <= 7 * DAY).length;
  const last30Days = sources.filter((s) => age(s) <= 30 * DAY).length;
  const previous30Days = sources.filter((s) => age(s) > 30 * DAY && age(s) <= 60 * DAY).length;
  const ratings = sources.map((s) => s.rating).filter((r): r is number => r !== null);
  const byChannel = { email: 0, trustpilot: 0, gorgias: 0 };
  sources.forEach((s) => byChannel[s.source]++);
  const lastRequestAt = sources.reduce<string | null>((max, s) => (!max || s.receivedAt > max ? s.receivedAt : max), null);

  return {
    requests: sources.length,
    last7Days,
    last30Days,
    previous30Days,
    trend: last30Days > previous30Days ? "up" : last30Days < previous30Days ? "down" : "stable",
    byChannel,
    averageRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    lastRequestAt,
  };
}

/*
 * Impact × Effort matrix. "Low effort" = up to M (2 weeks), "high impact" =
 * Fort (2) and above.
 */
export type Quadrant = "quick_win" | "big_bet" | "fill_in" | "money_pit";

export function quadrantOf(rice: Pick<Rice, "impact" | "effort">): Quadrant {
  const highImpact = rice.impact >= 2;
  const lowEffort = rice.effort <= 2;
  if (highImpact) return lowEffort ? "quick_win" : "big_bet";
  return lowEffort ? "fill_in" : "money_pit";
}
