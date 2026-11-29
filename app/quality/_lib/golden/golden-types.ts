import type { EvolutionKind } from "@/app/evolutions/_lib/types";
import {
  companyKey,
  confidenceFromSignals,
  impactFromSignals,
  type Blocking,
  type Breadth,
  type BusinessStakes,
  type Clarity,
  type Frequency,
  type WorkaroundCost,
} from "@/app/evolutions/_lib/rice-signals";

/* Types of the golden dataset and the computed expected values, light enough for client components. */

export type EffortSize = "XS" | "S" | "M" | "L" | "XL";
export type GoldenSource = "trustpilot" | "gorgias" | "email";

export interface GoldenNeed {
  /** Stable key, referenced by the feedbacks (e.g. "recurring-tasks"). */
  key: string;
  label: string;
  kind: EvolutionKind;
  /** Name of the catalog feature it improves (or that already covers it). */
  feature: string | null;
  blocking: Blocking;
  frequency: Frequency;
  breadth: Breadth;
  clarity: Clarity;
  /** Cost of the workaround and business stake the messages express (one step up each when high). */
  workaroundCost: WorkaroundCost;
  businessStakes: BusinessStakes;
  effortSize: EffortSize;
  /**
   * Expected impact and confidence, kept as values (not recomputed): the
   * evaluation must see the effect of a change of the computation rules.
   */
  expectedImpact: number;
  expectedConfidence: number;
  position: number;
}

export interface GoldenBug {
  /** Module and feature names, as in Configuration. */
  module: string;
  feature: string | null;
  blocking: boolean;
}

export interface GoldenFeedback {
  id: string;
  source: GoldenSource;
  authorName: string;
  authorEmail: string | null;
  subject: string | null;
  body: string;
  rating: number | null;
  /** Expected triage: the bug it reports (or null) and the needs it asks for (keys). */
  bug: GoldenBug | null;
  requests: string[];
  /** A usage question, an overall opinion, a risk of leaving (they add up). */
  usage: boolean;
  opinion: boolean;
  churn: boolean;
  position: number;
}

export interface GoldenDataset {
  needs: GoldenNeed[];
  feedbacks: GoldenFeedback[];
}

export const EFFORT_SIZES: EffortSize[] = ["XS", "S", "M", "L", "XL"];
export const GOLDEN_SOURCES: GoldenSource[] = [
  "trustpilot",
  "gorgias",
  "email",
];

/** "Tâches récurrentes (hebdo)" → "taches-recurrentes-hebdo". */
export function needKey(label: string): string {
  return (
    label
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "besoin"
  );
}

/**
 * What the current rules compute from a need's expected signals: the default
 * of a new reference need, and the value to compare with when the rules change.
 */
export function computedExpected(
  need: Omit<GoldenNeed, "expectedImpact" | "expectedConfidence">,
  feedbacks: GoldenFeedback[],
): { impact: number; confidence: number } {
  const companies = new Set(
    feedbacks
      .filter((f) => f.requests.includes(need.key))
      .map((f) =>
        companyKey({
          authorEmail: f.authorEmail,
          authorName: f.authorName,
          feedbackId: f.id,
        }),
      ),
  ).size;
  return {
    impact: impactFromSignals(need, {
      workaroundCost: need.workaroundCost,
      businessStakes: need.businessStakes,
    }),
    confidence: confidenceFromSignals(
      { ...need, agreement: "same" },
      companies,
    ),
  };
}
