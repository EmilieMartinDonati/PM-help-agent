import { matchingKeywords } from "@/app/agent/_lib/rules";
import type { Module } from "@/app/configuration/_lib/types";
import type { TriageResult } from "./triage-schema";

/**
 * Default threshold, before the product owner sets one in the Agent tab:
 * BUG_CRITICAL_THRESHOLD, or 8. A bug is critical when it blocks users, when
 * its module is marked "always critical", or when the feature it concerns
 * (or its module) has a criticity at or above the threshold.
 */
export function criticalThreshold(): number {
  const value = Number(process.env.BUG_CRITICAL_THRESHOLD);
  return Number.isInteger(value) && value >= 1 && value <= 10 ? value : 8;
}

export type CriticalReason = "blocking" | "criticity" | "module_rule";

/** The rules applied by the code (Agent tab → Tri). */
export interface DecisionRules {
  threshold: number;
  /** Any bug on these modules is critical. */
  alwaysCriticalModuleIds?: string[];
  /** A bug whose message contains one of these is blocking. */
  blockingKeywords?: string[];
  /** Subject and body of the message, to look for the keywords. */
  text?: string;
}

export interface TriageDecision {
  feedbackId: string;
  isBug: boolean;
  isFeatureRequest: boolean;
  isUsageQuestion: boolean;
  isOpinion: boolean;
  churnRisk: boolean;
  /** The words of the message that show the churn risk. */
  churnSignal: string | null;
  bugSummary: string | null;
  moduleId: string | null;
  featureId: string | null;
  isBlocking: boolean | null;
  isCritical: boolean;
  criticalReason: CriticalReason | null;
  /** Blocking keywords found in the message. */
  matchedKeywords: string[];
}

/**
 * Turns the LLM's (or the heuristic's) answer into what we store: ids are
 * checked against the catalog, bug fields are dropped on non-bugs, and the
 * critical decision is taken here, not by the model.
 */
export function decideTriage(result: TriageResult, modules: Module[], rules: number | DecisionRules = criticalThreshold()): TriageDecision {
  const { threshold, alwaysCriticalModuleIds = [], blockingKeywords = [], text = "" } = typeof rules === "number" ? { threshold: rules } : rules;
  const natures = {
    isFeatureRequest: result.isFeatureRequest,
    isUsageQuestion: result.isUsageQuestion,
    isOpinion: result.isOpinion,
    churnRisk: result.churnRisk,
    churnSignal: result.churnRisk ? result.churnSignal?.trim().slice(0, 300) || null : null,
  };
  if (!result.isBug) {
    return {
      feedbackId: result.feedbackId,
      isBug: false,
      ...natures,
      bugSummary: null,
      moduleId: null,
      featureId: null,
      isBlocking: null,
      isCritical: false,
      criticalReason: null,
      matchedKeywords: [],
    };
  }

  // The feature decides the module; ignore ids that aren't in the catalog.
  const featureModule = modules.find((m) => m.features.some((f) => f.id === result.featureId));
  const feature = featureModule?.features.find((f) => f.id === result.featureId) ?? null;
  const target = featureModule ?? modules.find((m) => m.id === result.moduleId) ?? null;

  const matchedKeywords = matchingKeywords(text, blockingKeywords);
  const isBlocking = result.isBlocking === true || matchedKeywords.length > 0;
  const criticity = feature?.criticity ?? target?.criticity ?? null;
  const criticalReason: CriticalReason | null = isBlocking
    ? "blocking"
    : target && alwaysCriticalModuleIds.includes(target.id)
      ? "module_rule"
      : criticity !== null && criticity >= threshold
        ? "criticity"
        : null;

  return {
    feedbackId: result.feedbackId,
    isBug: true,
    ...natures,
    bugSummary: result.bugSummary?.trim().slice(0, 200) || null,
    moduleId: target?.id ?? null,
    featureId: feature?.id ?? null,
    isBlocking,
    isCritical: criticalReason !== null,
    criticalReason,
    matchedKeywords,
  };
}
