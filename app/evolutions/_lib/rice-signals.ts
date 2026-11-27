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

export type Blocking = "blocking" | "workaround" | "comfort";
export type Frequency = "daily" | "weekly" | "occasional";
export type Breadth = "team" | "individual";
export type Clarity = "explicit" | "partial" | "solution_only";
export type Agreement = "same" | "similar" | "mixed";

export interface RiceSignals {
  /** Does it block a task, is there a painful workaround, or is it comfort? */
  blocking: Blocking;
  /** How often the users face it. */
  frequency: Frequency;
  /** The whole team of the customer, or one person. */
  breadth: Breadth;
  /** Is the need said explicitly, partly, or only a solution? */
  clarity: Clarity;
  /** Do the grouped requests say the same thing? */
  agreement: Agreement;
}

export const SIGNAL_LABELS = {
  blocking: { blocking: "Bloquant", workaround: "Contournement pénible", comfort: "Confort" },
  frequency: { daily: "Tous les jours", weekly: "Chaque semaine", occasional: "Occasionnel" },
  breadth: { team: "Toute l'équipe", individual: "Une personne" },
  clarity: { explicit: "Besoin explicite", partial: "Besoin en partie", solution_only: "Solution seulement" },
  agreement: { same: "Demandes concordantes", similar: "Demandes voisines", mixed: "Demandes disparates" },
} as const;

const IMPACT_BASE: Record<Blocking, number> = { blocking: 3, workaround: 2, comfort: 1 };
const FREQUENCY_SHIFT: Record<Frequency, number> = { daily: 1, weekly: 0, occasional: -1 };
const BREADTH_SHIFT: Record<Breadth, number> = { team: 0, individual: -1 };

/**
 * Index in IMPACT_SCALE (0.25 · 0.5 · 1 · 2 · 3): bloquant = Fort, contournement
 * = Moyen, confort = Faible; daily use one step up, occasional one down; a need
 * of one person one step down.
 */
export function impactFromSignals(s: Pick<RiceSignals, "blocking" | "frequency" | "breadth">): number {
  const index = IMPACT_BASE[s.blocking] + FREQUENCY_SHIFT[s.frequency] + BREADTH_SHIFT[s.breadth];
  return IMPACT_SCALE[Math.min(IMPACT_SCALE.length - 1, Math.max(0, index))]!.value;
}

const CLARITY_POINTS: Record<Clarity, number> = { explicit: 2, partial: 1, solution_only: 0 };
const AGREEMENT_POINTS: Record<Agreement, number> = { same: 2, similar: 1, mixed: 0 };

/** 0–6 points: clarity (0–2), agreement (0–2), distinct companies (1 → 0, 2 → 1, 3+ → 2). */
export function confidencePoints(s: Pick<RiceSignals, "clarity" | "agreement">, companies: number): number {
  return CLARITY_POINTS[s.clarity] + AGREEMENT_POINTS[s.agreement] + (companies >= 3 ? 2 : companies === 2 ? 1 : 0);
}

/** 5–6 points → 100 %, 3–4 → 80 %, 0–2 → 50 %. */
export function confidenceFromSignals(s: Pick<RiceSignals, "clarity" | "agreement">, companies: number): number {
  const points = confidencePoints(s, companies);
  const value = points >= 5 ? 1 : points >= 3 ? 0.8 : 0.5;
  return CONFIDENCE_SCALE.find((c) => c.value === value)!.value;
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
