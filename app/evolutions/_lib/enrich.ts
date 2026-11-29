import { isPremiumEmail } from "@/app/configuration/_lib/strategy";
import type { Module } from "@/app/configuration/_lib/types";
import type { Evolution } from "./types";

/**
 * What the score needs and is not stored on the evolution: the criticity from
 * Configuration (feature, or else module), the premium requests and the
 * requests at risk of churn (premium or not), from the current premium domains. Recomputed on every read, so a change in
 * Configuration shows at once.
 */
export function enrichEvolutions(evolutions: Evolution[], modules: Module[], premiumDomains: readonly string[]): Evolution[] {
  const criticity = new Map<string, number>();
  for (const m of modules) {
    criticity.set(m.id, m.criticity);
    for (const f of m.features) criticity.set(f.id, f.criticity);
  }
  return evolutions.map((e) => ({
    ...e,
    criticity: (e.featureId && criticity.get(e.featureId)) || (e.moduleId && criticity.get(e.moduleId)) || null,
    premiumRequests: e.sources.filter((s) => isPremiumEmail(s.authorEmail, premiumDomains)).length,
    churnRequests: e.sources.filter((s) => s.churnRisk).length,
    premiumChurnRequests: e.sources.filter((s) => s.churnRisk && isPremiumEmail(s.authorEmail, premiumDomains)).length,
  }));
}
