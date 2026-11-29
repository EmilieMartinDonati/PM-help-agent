import type { FeedbackSource } from "@/app/issues/_lib/types";
import type { EvolutionStats, EvolutionStatus, GroupingConfidence } from "@/app/evolutions/_lib/types";

/*
 * Topics: what customers talk about, grouped by nature. Light enough for
 * client components.
 */

/** The tabs of the Sujets view, in this order. */
export const TOPIC_NATURES = ["request", "bug", "usage", "opinion"] as const;
export type TopicNature = (typeof TOPIC_NATURES)[number];
/** Grouped here; requests go through the evolutions analysis. */
export type GroupedNature = Exclude<TopicNature, "request">;
export const GROUPED_NATURES: GroupedNature[] = ["bug", "usage", "opinion"];
/** The grouping call serves every nature, requests included (app/evolutions/_lib/analysis.ts). */
export type GroupingNature = TopicNature;

export const NATURE_LABELS: Record<TopicNature, string> = {
  usage: "Questions d'usage",
  opinion: "Avis",
  bug: "Bugs",
  request: "Demandes",
};

export type Tone = "positive" | "negative" | "mixed";

export interface TopicSource {
  feedbackId: string;
  quote: string;
  /** Opinions: the tone of this feedback on the topic. */
  tone: Tone | null;
  source: FeedbackSource;
  authorName: string | null;
  authorEmail: string | null;
  subject: string | null;
  body: string;
  rating: number | null;
  receivedAt: string;
  sourceUrl: string | null;
  isCritical: boolean;
  churnRisk: boolean;
  churnSignal: string | null;
}

export interface Topic {
  id: string;
  nature: TopicNature;
  title: string;
  problem: string;
  summary: string;
  moduleId: string | null;
  featureId: string | null;
  groupingConfidence: GroupingConfidence | null;
  groupingDifferences: string | null;
  createdAt: string;
  updatedAt: string;
  /** Bugs: when the last #dev alert for this topic went out. */
  alertedAt: string | null;
  sources: TopicSource[];
  /** Computed from the sources, never by the LLM. */
  stats: EvolutionStats;
  companies: number;
  /** Bugs: at least one critical report. */
  critical: boolean;
  /** Distinct customers at risk of leaving. */
  churnRisks: number;
  tones: Record<Tone, number>;
  /** Requests: the evolution it is (same id). */
  evolutionStatus: EvolutionStatus | null;
}

/** What the grouping call sees of an existing topic. */
export interface TopicBrief {
  id: string;
  title: string;
  problem: string;
  moduleId: string | null;
  featureId: string | null;
  /** Requests: the evolution's summary and kind. */
  summary?: string;
  kind?: string;
}

/** A feedback waiting to be grouped, for one nature. */
export interface GroupingInput {
  id: string;
  source: FeedbackSource;
  subject: string | null;
  body: string;
  rating: number | null;
  /** Triage: the bug's summary and where it is. */
  bugSummary: string | null;
  moduleId: string | null;
  featureId: string | null;
  triagedAt: string | null;
}
