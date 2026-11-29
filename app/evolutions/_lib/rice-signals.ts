import { emailDomain, GENERIC_DOMAINS } from "@/app/configuration/_lib/strategy";
import { CONFIDENCE_SCALE, IMPACT_SCALE } from "./rice";

/*
 * Impact and confidence are not chosen by the LLM: it answers factual
 * questions about the messages (signals), and this code turns them into RICE
 * values. Same signals, same values: explainable and testable.
 *
 * Impact = the pain on the user side only. Business value (criticity of the
 * module, alignment with the strategy) is a separate factor of the formula,
 * so it is not counted twice.
 */

/*
 * "unknown" = the messages don't say. The LLM answers it instead of guessing;
 * the code then takes a neutral value for the impact and lowers the confidence.
 * Clarity and agreement have none: they are about the messages themselves.
 */
/**
 * Version of the computation rules in this file (impact, confidence,
 * combination of the requests). Raise it at every change of a rule: the
 * evaluations (Qualité → Regroupement / RICE → Évaluations) then count a new version, and the
 * stored LLM answers can be replayed with the new rules.
 * 1 = blocking/frequency/breadth grid · 2 = "unknown" signals · 3 = per-request
 * signals combined · 4 = monthly, costly workaround and business stakes.
 */
export const RULES_VERSION = 4;

export type Blocking = "blocking" | "workaround" | "comfort" | "unknown";
export type Frequency = "daily" | "weekly" | "monthly" | "occasional" | "unknown";
export type Breadth = "team" | "individual" | "unknown";
export type Clarity = "explicit" | "partial" | "solution_only";
export type Agreement = "same" | "similar" | "mixed";

/*
 * Richer signals, judged request by request by the RICE call, then combined by
 * the code (combineRequestSignals): the most serious severity, the highest
 * workaround cost, the median frequency, the widest audience, the strongest
 * business stake. For now the impact is still computed from blocking,
 * frequency and breadth, derived from them (legacySignals), plus one step
 * for a costly workaround and one for a business stake (impactFromSignals).
 */
export type Severity = "blocking" | "costly_workaround" | "light_workaround" | "comfort" | "unknown";
export type WorkaroundCost = "none" | "minutes" | "hours_weekly" | "external_or_errors";
export type RequestFrequency = "daily" | "weekly" | "monthly" | "occasional" | "unknown";
export type Audience = "person" | "role" | "team" | "organization" | "unknown";
export type BusinessStakes = "none" | "long_wait" | "churn_risk" | "deal_blocked";

/** What one request says (clarity is kept apart, on the link). */
export interface RequestSignals {
  severity: Severity;
  workaroundCost: WorkaroundCost;
  frequency: RequestFrequency;
  audience: Audience;
  businessStakes: BusinessStakes;
}

/** The evolution's combination of its requests ("unknown" when no request says). */
export type CombinedSignals = RequestSignals;

export const DETAIL_LABELS = {
  severity: { blocking: "Bloquant", costly_workaround: "Contournement coûteux", light_workaround: "Contournement léger", comfort: "Confort", unknown: "Gravité non précisée" },
  workaroundCost: { none: "Aucun coût", minutes: "Quelques minutes", hours_weekly: "Des heures par semaine", external_or_errors: "Autre outil ou erreurs" },
  frequency: { daily: "Quotidien", weekly: "Hebdomadaire", monthly: "Mensuel", occasional: "Occasionnel", unknown: "Fréquence non précisée" },
  audience: { person: "Une personne", role: "Un rôle", team: "Une équipe", organization: "Toute l'organisation", unknown: "Portée non précisée" },
  businessStakes: { none: "Pas d'enjeu commercial", long_wait: "Attente longue", churn_risk: "Risque de départ", deal_blocked: "Contrat bloqué" },
} as const;

// Order of seriousness, low to high; "unknown" is ignored when combining.
const SEVERITY_ORDER: Severity[] = ["comfort", "light_workaround", "costly_workaround", "blocking"];
const COST_ORDER: WorkaroundCost[] = ["none", "minutes", "hours_weekly", "external_or_errors"];
const FREQUENCY_ORDER: RequestFrequency[] = ["occasional", "monthly", "weekly", "daily"];
const AUDIENCE_ORDER: Audience[] = ["person", "role", "team", "organization"];
const STAKES_ORDER: BusinessStakes[] = ["none", "long_wait", "churn_risk", "deal_blocked"];

function highest<T extends string>(values: readonly T[], order: readonly T[], fallback: T): T {
  const ranks = values.map((v) => order.indexOf(v)).filter((i) => i >= 0);
  return ranks.length ? order[Math.max(...ranks)]! : fallback;
}

/** The median of the known values; on a tie between the two middles, the higher one. */
function median<T extends string>(values: readonly T[], order: readonly T[], fallback: T): T {
  const ranks = values.map((v) => order.indexOf(v)).filter((i) => i >= 0).sort((a, b) => a - b);
  return ranks.length ? order[ranks[Math.ceil((ranks.length - 1) / 2)]!]! : fallback;
}

export function combineRequestSignals(list: readonly (RequestSignals | null | undefined)[]): CombinedSignals {
  const known = list.filter((s): s is RequestSignals => Boolean(s));
  return {
    severity: highest(known.map((s) => s.severity), SEVERITY_ORDER, "unknown"),
    workaroundCost: highest(known.map((s) => s.workaroundCost), COST_ORDER, "none"),
    frequency: median(known.map((s) => s.frequency), FREQUENCY_ORDER, "unknown"),
    audience: highest(known.map((s) => s.audience), AUDIENCE_ORDER, "unknown"),
    businessStakes: highest(known.map((s) => s.businessStakes), STAKES_ORDER, "none"),
  };
}

/** The three signals the impact is computed from today. */
export function legacySignals(c: CombinedSignals): Pick<RiceSignals, "blocking" | "frequency" | "breadth"> {
  return {
    blocking: c.severity === "blocking" ? "blocking" : c.severity === "costly_workaround" || c.severity === "light_workaround" ? "workaround" : c.severity,
    frequency: c.frequency,
    breadth: c.audience === "unknown" ? "unknown" : c.audience === "person" ? "individual" : "team",
  };
}

/** For requests linked before the per-request signals: their evolution's signals, read back. */
export function requestSignalsFromLegacy(s: Pick<RiceSignals, "blocking" | "frequency" | "breadth">): RequestSignals {
  return {
    severity: s.blocking === "workaround" ? "costly_workaround" : s.blocking,
    workaroundCost: "none",
    frequency: s.frequency,
    audience: s.breadth === "individual" ? "person" : s.breadth,
    businessStakes: "none",
  };
}

export function isRequestSignals(value: unknown): value is RequestSignals {
  const v = value as Partial<RequestSignals> | null;
  return Boolean(
    v &&
      typeof v === "object" &&
      (SEVERITY_ORDER as string[]).concat("unknown").includes(v.severity ?? "") &&
      (COST_ORDER as string[]).includes(v.workaroundCost ?? "") &&
      (FREQUENCY_ORDER as string[]).concat("unknown").includes(v.frequency ?? "") &&
      (AUDIENCE_ORDER as string[]).concat("unknown").includes(v.audience ?? "") &&
      (STAKES_ORDER as string[]).includes(v.businessStakes ?? ""),
  );
}

export interface RiceSignals {
  /** Does it block a task, is there a painful workaround, or is it comfort? */
  blocking: Blocking;
  /** How often the users face it. */
  frequency: Frequency;
  /** The whole team of the customer, or one person. */
  breadth: Breadth;
  /** Is the need said explicitly, partly, or only a solution? The best of the requests (clarityOf). */
  clarity: Clarity;
  /** Do the grouped requests say the same thing? */
  agreement: Agreement;
  /** The richer signals combined from the requests (newer analyses only). */
  details?: CombinedSignals;
}

export const SIGNAL_LABELS = {
  blocking: { blocking: "Bloquant", workaround: "Contournement pénible", comfort: "Confort", unknown: "Blocage non précisé" },
  frequency: { daily: "Tous les jours", weekly: "Chaque semaine", monthly: "Chaque mois", occasional: "Occasionnel", unknown: "Fréquence non précisée" },
  breadth: { team: "Toute l'équipe du client", individual: "Une personne chez le client", unknown: "Portée non précisée" },
  clarity: { explicit: "Besoin explicite", partial: "Besoin en partie", solution_only: "Solution seulement" },
  agreement: { same: "Demandes concordantes", similar: "Demandes voisines", mixed: "Demandes disparates" },
} as const;

// Unknown = neutral: the middle of the scale, no shift. The confidence pays for it.
const IMPACT_BASE: Record<Blocking, number> = { blocking: 3, workaround: 2, comfort: 1, unknown: 2 };
const FREQUENCY_SHIFT: Record<Frequency, number> = { daily: 1, weekly: 0, monthly: 0, occasional: -1, unknown: 0 };
const BREADTH_SHIFT: Record<Breadth, number> = { team: 0, individual: -1, unknown: 0 };

/** A workaround that costs hours every week, or another tool / errors: one step up. */
const COSTLY: WorkaroundCost[] = ["hours_weekly", "external_or_errors"];
/** A customer about to leave, or a deal waiting on it: one step up. */
const AT_STAKE: BusinessStakes[] = ["churn_risk", "deal_blocked"];

/** The steps added to the impact, for the detail ("+1 des heures par semaine"). */
export function impactBoosts(s: Pick<RiceSignals, "blocking">, extra?: Pick<CombinedSignals, "workaroundCost" | "businessStakes">): ("cost" | "stakes")[] {
  if (!extra) return [];
  return [
    // The cost of a workaround only counts when there is one.
    ...(s.blocking === "workaround" && COSTLY.includes(extra.workaroundCost) ? (["cost"] as const) : []),
    ...(AT_STAKE.includes(extra.businessStakes) ? (["stakes"] as const) : []),
  ];
}

/**
 * Index in IMPACT_SCALE (0.25 · 0.5 · 1 · 2 · 3): bloquant = Fort, contournement
 * = Moyen, confort = Faible; daily use one step up, occasional one down
 * (weekly and monthly: no change); a need of one person one step down; a
 * workaround costing hours a week (or another tool, or errors) one step up;
 * a customer about to leave or a deal waiting on it one step up. An unknown
 * signal moves nothing (blocage non précisé = Moyen). extra = the combined
 * request signals (s.details), absent on older analyses.
 */
export function impactFromSignals(
  s: Pick<RiceSignals, "blocking" | "frequency" | "breadth">,
  extra: Pick<CombinedSignals, "workaroundCost" | "businessStakes"> | undefined = (s as Pick<RiceSignals, "details">).details,
): number {
  const index = IMPACT_BASE[s.blocking] + FREQUENCY_SHIFT[s.frequency] + BREADTH_SHIFT[s.breadth] + impactBoosts(s, extra).length;
  return IMPACT_SCALE[Math.min(IMPACT_SCALE.length - 1, Math.max(0, index))]!.value;
}

const CLARITY_POINTS: Record<Clarity, number> = { explicit: 2, partial: 1, solution_only: 0 };

/*
 * Clarity is judged request by request (one per source). The evolution takes
 * the best one: a single customer explaining the need is enough to understand
 * it, whatever the others ask for. Requests without one (older analyses) are
 * ignored; none at all = partial.
 */
export function clarityOf(clarities: readonly (Clarity | null | undefined)[]): Clarity {
  const known = clarities.filter((c): c is Clarity => Boolean(c) && (c as string) in CLARITY_POINTS);
  if (known.length === 0) return "partial";
  return known.reduce((best, c) => (CLARITY_POINTS[c] > CLARITY_POINTS[best] ? c : best));
}

/** How many requests of each clarity, for the detail ("2 explicites · 1 solution seulement"). */
export function clarityCounts(clarities: readonly (Clarity | null | undefined)[]): Record<Clarity, number> {
  const counts: Record<Clarity, number> = { explicit: 0, partial: 0, solution_only: 0 };
  for (const c of clarities) if (c && c in counts) counts[c]++;
  return counts;
}
const AGREEMENT_POINTS: Record<Agreement, number> = { same: 2, similar: 1, mixed: 0 };

/** 0–6 points: clarity (0–2), agreement (0–2), distinct companies (1 → 0, 2 → 1, 3+ → 2). */
export function confidencePoints(s: Pick<RiceSignals, "clarity" | "agreement">, companies: number): number {
  return CLARITY_POINTS[s.clarity] + AGREEMENT_POINTS[s.agreement] + (companies >= 3 ? 2 : companies === 2 ? 1 : 0);
}

/** The impact signals the messages don't give (blocking, frequency, breadth). */
export function unknownSignals(s: Pick<RiceSignals, "blocking" | "frequency" | "breadth">): ("blocking" | "frequency" | "breadth")[] {
  return (["blocking", "frequency", "breadth"] as const).filter((field) => s[field] === "unknown");
}

/**
 * 5–6 points → 100 %, 3–4 → 80 %, 0–2 → 50 %; then one step down per unknown
 * impact signal (the impact was estimated on neutral values), never below 50 %.
 */
export function confidenceFromSignals(s: Pick<RiceSignals, "clarity" | "agreement" | "blocking" | "frequency" | "breadth">, companies: number): number {
  const points = confidencePoints(s, companies);
  const level = points >= 5 ? 2 : points >= 3 ? 1 : 0;
  return CONFIDENCE_SCALE[Math.max(0, level - unknownSignals(s).length)]!.value;
}

/** Who a request comes from: the company (email domain), else the author, else the message itself. */
export function companyKey(source: { authorEmail: string | null; authorName: string | null; feedbackId: string }): string {
  const domain = emailDomain(source.authorEmail);
  if (domain && !GENERIC_DOMAINS.has(domain)) return `domain:${domain}`;
  if (source.authorName?.trim()) return `name:${source.authorName.trim().toLowerCase()}`;
  return `feedback:${source.feedbackId}`;
}

export function countCompanies(sources: { authorEmail: string | null; authorName: string | null; feedbackId: string }[]): number {
  return new Set(sources.map(companyKey)).size;
}

export function isRiceSignals(value: unknown): value is RiceSignals {
  const v = value as Partial<RiceSignals> | null;
  return Boolean(
    v &&
      v.blocking && v.blocking in IMPACT_BASE &&
      v.frequency && v.frequency in FREQUENCY_SHIFT &&
      v.breadth && v.breadth in BREADTH_SHIFT &&
      v.clarity && v.clarity in CLARITY_POINTS &&
      v.agreement && v.agreement in AGREEMENT_POINTS,
  );
}
