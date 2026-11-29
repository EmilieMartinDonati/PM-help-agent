import type { Evolution, EvolutionSource } from "./types";

/*
 * The RICE is a dated snapshot: estimated on N requests at a date. What came
 * after, and when it is worth estimating again. Pure, light enough for
 * client components.
 */

/** "À ré-estimer" from this many new requests… */
export const REESTIMATE_NEW_REQUESTS = 3;
/** …or once the requests grew by half since the estimate… */
export const REESTIMATE_GROWTH = 1.5;
/** …or as soon as a new request comes from a customer at risk of leaving. */

export interface EstimateState {
  estimated: boolean;
  /** Requests attached after the estimate (all of them when not estimated). */
  newSources: EvolutionSource[];
  /** Worth estimating again (never for an evolution not estimated yet: it simply is "Non estimée"). */
  stale: boolean;
  reason: "new_requests" | "growth" | "churn" | null;
}

export function estimateState(evolution: Pick<Evolution, "estimatedAt" | "estimatedRequests" | "sources">): EstimateState {
  const { estimatedAt } = evolution;
  if (!estimatedAt) return { estimated: false, newSources: evolution.sources, stale: false, reason: null };
  const newSources = evolution.sources.filter((s) => s.linkedAt && s.linkedAt > estimatedAt);
  const before = evolution.estimatedRequests ?? evolution.sources.length - newSources.length;
  const reason = newSources.some((s) => s.churnRisk)
    ? "churn"
    : newSources.length >= REESTIMATE_NEW_REQUESTS
      ? "new_requests"
      : before > 0 && newSources.length > 0 && evolution.sources.length >= before * REESTIMATE_GROWTH
        ? "growth"
        : null;
  return { estimated: true, newSources, stale: reason !== null, reason };
}

export const STALE_REASON: Record<NonNullable<EstimateState["reason"]>, string> = {
  new_requests: `${REESTIMATE_NEW_REQUESTS} nouvelles demandes ou plus depuis l'estimation`,
  growth: "50 % de demandes en plus depuis l'estimation",
  churn: "un client à risque de churn a écrit depuis l'estimation",
};
