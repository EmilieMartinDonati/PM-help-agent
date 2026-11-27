import type { FeedbackSource } from "@/app/issues/_lib/types";
import type { RiceSignals } from "./rice-signals";

export type EvolutionKind = "new_feature" | "improvement" | "already_exists";
export type EvolutionStatus = "to_review" | "accepted" | "rejected" | "shipped";

export interface Rice {
  /** Number of users reached. null = number of source feedbacks. */
  reach: number | null;
  impact: number;
  confidence: number;
  /** Person-weeks: 0.5 (XS) to 8 (XL). */
  effort: number;
}

export type RiceField = keyof Rice;

export interface EvolutionSource {
  feedbackId: string;
  quote: string;
  source: FeedbackSource;
  authorName: string | null;
  authorEmail: string | null;
  subject: string | null;
  body: string;
  rating: number | null;
  receivedAt: string;
  sourceUrl: string | null;
}

export interface EvolutionStats {
  requests: number;
  last7Days: number;
  last30Days: number;
  /** Previous 30-day window (30 to 60 days ago), for the trend. */
  previous30Days: number;
  trend: "up" | "down" | "stable";
  byChannel: Record<FeedbackSource, number>;
  averageRating: number | null;
  lastRequestAt: string | null;
}

export interface Evolution {
  id: string;
  title: string;
  problem: string;
  summary: string;
  kind: EvolutionKind;
  moduleId: string | null;
  featureId: string | null;
  status: EvolutionStatus;
  rice: Rice;
  riceRationale: string;
  /** What the LLM read in the messages; impact and confidence are computed from it. null = older analysis. */
  signals: RiceSignals | null;
  /** RICE fields set by the product owner (never overwritten by an analysis). */
  poEditedFields: RiceField[];
  createdAt: string;
  updatedAt: string;
  /** Alignment with the six-month strategy, judged by the agent. null = not judged. */
  strategicFit: StrategicFit | null;
  /** One line, quoting the strategy. */
  strategicFitReason: string | null;
  /** Version of the strategy text it was judged against. */
  strategyVersion: string | null;
  sources: EvolutionSource[];
  stats: EvolutionStats;
  /** Computed on read: source requests sent from a premium domain. */
  premiumRequests: number;
  /** Computed on read: criticity of the feature (or else the module), 1–10. */
  criticity: number | null;
  /** Computed on read: distinct companies behind the requests. */
  companies: number;
}

export type StrategicFit = "aligned" | "neutral" | "off";

export interface AnalysisRun {
  id: string;
  trigger: "manual" | "cron";
  status: "running" | "succeeded" | "failed";
  startedAt: string;
  finishedAt: string | null;
  model: string | null;
  feedbacksProcessed: number;
  evolutionsCreated: number;
  evolutionsUpdated: number;
  inputTokens: number;
  outputTokens: number;
  error: string | null;
  /** Version of the agent rules used (Agent tab → Analyse). */
  rulesVersion: string | null;
}
