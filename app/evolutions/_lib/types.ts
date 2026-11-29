import type { FeedbackSource } from "@/app/issues/_lib/types";
import type { CorrectableField, EffortSize, PoOverrides } from "./corrections";
import type { Clarity, RequestSignals, RiceSignals } from "./rice-signals";
import type { RiceSource } from "./rice-source";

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
  /** Clarity of this request (RICE call). null = linked by an older analysis. */
  clarity: Clarity | null;
  /** Severity, workaround cost, frequency, audience, business stakes of this request. null = older analysis. */
  signals: RequestSignals | null;
  /** When the request was attached to the evolution: after the estimate = new. */
  linkedAt: string | null;
  /** The customer may leave (triage). */
  churnRisk: boolean;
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
  /** How sure the grouping call is that these requests express the same need. null = older analysis. */
  groupingConfidence: GroupingConfidence | null;
  /** What differs between the grouped requests, in one sentence. */
  groupingDifferences: string | null;
  /** The last analysis that set the RICE: its model ("rules" = without an LLM) and date. */
  riceSource: RiceSource | null;
  /** Last signals proposed by the AI (signals = the ones in force). null = older data. */
  aiSignals: RiceSignals | null;
  /** Last effort size proposed by the AI. */
  aiEffortSize: EffortSize | null;
  /** The PO's corrections of the signals and of the effort, with the AI value they replaced. */
  poOverrides: PoOverrides;
  /** Corrected fields on which the AI has changed its mind since ("à revoir"). */
  poToReview: CorrectableField[];
  /** RICE fields set directly by the product owner: only the reach now (the rest goes through poOverrides). */
  poEditedFields: RiceField[];
  createdAt: string;
  updatedAt: string;
  /** Alignment with the six-month strategy in force: the agent's, except the PO's correction. null = not judged. */
  strategicFit: StrategicFit | null;
  /** Alignment judged by the agent (evolutions.strategic_fit). null = not judged. */
  aiStrategicFit: StrategicFit | null;
  /** The agent's reason, one line quoting the strategy. */
  strategicFitReason: string | null;
  /** Version of the strategy text it was judged against. */
  strategyVersion: string | null;
  /** When the RICE was last estimated ("Estimer"), and on how many requests. null = grouped, not estimated yet. */
  estimatedAt: string | null;
  estimatedRequests: number | null;
  sources: EvolutionSource[];
  stats: EvolutionStats;
  /** Computed on read: source requests sent from a premium domain. */
  premiumRequests: number;
  /** Computed on read: requests from a customer at risk of leaving (triage), and those from a premium domain. */
  churnRequests: number;
  premiumChurnRequests: number;
  /** Computed on read: criticity of the feature (or else the module), 1–10. */
  criticity: number | null;
  /** Computed on read: distinct companies behind the requests. */
  companies: number;
}

export type StrategicFit = "aligned" | "neutral" | "off";

export type GroupingConfidence = "high" | "medium" | "low";

export interface AnalysisRun {
  id: string;
  /** po_regroup: the RICE computed again after a split or a merge by the PO. */
  trigger: "manual" | "cron" | "po_regroup" | "estimate";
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
