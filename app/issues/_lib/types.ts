export type FeedbackSource = "email" | "trustpilot" | "gorgias";

export const FEEDBACK_SOURCES: FeedbackSource[] = ["email", "trustpilot", "gorgias"];

/** A piece of customer feedback, whatever channel it came from. */
export interface Feedback {
  id: string;
  source: FeedbackSource;
  /** Id in the source system: Message-ID, Trustpilot review id, Gorgias ticket id. */
  externalId: string;
  authorName: string | null;
  authorEmail: string | null;
  subject: string | null;
  body: string;
  /** Trustpilot stars, 1 to 5. */
  rating: number | null;
  /** ISO timestamp. */
  receivedAt: string;
  /** Link to the original: Trustpilot review, Gorgias ticket, Gmail message. */
  sourceUrl: string | null;

  /** Triage (live). null until the feedback has been triaged. */
  triagedAt: string | null;
  isBug: boolean;
  isFeatureRequest: boolean;
  /** "How do I…?", account or billing questions. */
  isUsageQuestion: boolean;
  /** An overall judgment of the product or the service. */
  isOpinion: boolean;
  /** The customer may leave, and the words that show it. */
  churnRisk: boolean;
  churnSignal: string | null;

  /** Bugs: what is affected, and how bad it is. */
  moduleId: string | null;
  featureId: string | null;
  isBlocking: boolean | null;
  /** Decided by the code: blocking, or concerned feature above the criticity threshold. */
  isCritical: boolean;
  bugStatus: BugStatus | null;
  /** One sentence describing the bug, written during triage. */
  bugSummary: string | null;
  /** When the critical-bug alert was sent to the dev channel. */
  alertedAt: string | null;
  /** Covered by the alert of this other feedback (same module, less than an hour before). */
  alertGroupedWith: string | null;
  /** Version of the agent rules used to triage it. */
  triageRulesVersion: string | null;

  /** Feature requests: already grouped into Evolutions. */
  analyzed: boolean;
}

export type BugStatus = "new" | "acknowledged" | "resolved";

/** The tabs of the Issues inbox, in this order. The natures add up: a feedback can be in several tabs. */
export const FEEDBACK_CATEGORIES = ["requests", "bugs", "critical", "usage", "opinions", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  requests: "Demandes",
  bugs: "Bugs",
  critical: "Bugs critiques",
  usage: "Questions d'usage",
  opinions: "Avis",
  other: "Autres",
};

type Classified = Pick<Feedback, "isBug" | "isFeatureRequest" | "isUsageQuestion" | "isOpinion" | "isCritical" | "analyzed">;

/**
 * Demandes: feature requests (pending = not yet grouped into an evolution).
 * Bugs: the bugs that are not critical. Bugs critiques: the ones alerted in
 * #dev. Questions d'usage, Avis. Autres: none of these (and not yet triaged).
 */
export function inCategory(f: Classified, category: FeedbackCategory, pending = false): boolean {
  switch (category) {
    case "requests":
      return f.isFeatureRequest && (!pending || !f.analyzed);
    case "bugs":
      return f.isBug && !f.isCritical;
    case "critical":
      return f.isCritical;
    case "usage":
      return f.isUsageQuestion;
    case "opinions":
      return f.isOpinion;
    case "other":
      return !f.isBug && !f.isFeatureRequest && !f.isUsageQuestion && !f.isOpinion;
  }
}

/** What a channel adapter produces before storage. */
export interface NewFeedback {
  source: FeedbackSource;
  externalId: string;
  authorName: string | null;
  authorEmail: string | null;
  subject: string | null;
  body: string;
  rating: number | null;
  receivedAt: string;
  sourceUrl: string | null;
  raw: unknown;
}

export interface IngestResult {
  received: number;
  /** New rows (duplicates are ignored). */
  inserted: number;
}
