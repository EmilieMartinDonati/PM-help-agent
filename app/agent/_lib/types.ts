export type RuleScope = "triage" | "analysis";
export type RuleAuthor = "product_owner" | "customer_service";

/** A plain-text instruction added to the LLM prompt. */
export interface AgentRule {
  id: string;
  scope: RuleScope;
  text: string;
  author: RuleAuthor;
  enabled: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

/** Rules applied by the code during triage. */
export interface TriageSettings {
  /** A bug is critical when its feature (or module) criticity reaches this. */
  criticalThreshold: number;
  /** Any bug on these modules is critical. */
  alwaysCriticalModuleIds: string[];
  /** A bug whose message contains one of these is blocking (hence critical). */
  blockingKeywords: string[];
}

/** What the triage or the analysis actually uses, with its version. */
export interface RuleSet {
  scope: RuleScope;
  settings: TriageSettings | null;
  instructions: { text: string; author: RuleAuthor }[];
  version: string;
}
