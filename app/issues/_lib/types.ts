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
