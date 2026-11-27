import type { AgentRule, RuleAuthor, RuleScope, RuleSet, TriageSettings } from "./types";

/*
 * Pure helpers for the agent rules: limits, the prompt block, the version
 * hash and keyword matching. Shared by the app, the tests and the scripts.
 */

export const MAX_RULES_PER_SCOPE = 20;
export const MAX_RULE_LENGTH = 500;
/** Instructions go into every call: keep the total short. */
export const MAX_INSTRUCTIONS_CHARS = 3000;
export const MAX_KEYWORDS = 30;

export const DEFAULT_CRITICAL_THRESHOLD = 8;

export const AUTHOR_LABEL: Record<RuleAuthor, string> = {
  product_owner: "Product owner",
  customer_service: "Service client",
};

/** Rough token count (about 4 characters per token in French). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function defaultTriageSettings(threshold = DEFAULT_CRITICAL_THRESHOLD): TriageSettings {
  return { criticalThreshold: threshold, alwaysCriticalModuleIds: [], blockingKeywords: [] };
}

/** Enabled instructions, in order, cut to the total limit. */
export function enabledInstructions(rules: AgentRule[]): { text: string; author: RuleAuthor }[] {
  const result: { text: string; author: RuleAuthor }[] = [];
  let total = 0;
  for (const rule of [...rules].filter((r) => r.enabled).sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))) {
    const text = rule.text.trim();
    if (!text || total + text.length > MAX_INSTRUCTIONS_CHARS) continue;
    total += text.length;
    result.push({ text, author: rule.author });
  }
  return result;
}

/** The block appended to the system prompt. Empty when there is no instruction. */
export function instructionsBlock(instructions: { text: string; author: RuleAuthor }[]): string {
  if (instructions.length === 0) return "";
  const lines = instructions.map((r, i) => `${i + 1}. ${r.text} (${AUTHOR_LABEL[r.author]})`);
  return [
    "Règles fixées par l'équipe produit et le service client. Applique-les en priorité sur les indications générales ci-dessus, sauf le format de réponse :",
    ...lines,
  ].join("\n");
}

/** Stable short hash (FNV-1a), so the same rules always give the same version. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function buildRuleSet(scope: RuleScope, settings: TriageSettings | null, rules: AgentRule[]): RuleSet {
  const instructions = enabledInstructions(rules.filter((r) => r.scope === scope));
  const normalizedSettings = settings && {
    criticalThreshold: settings.criticalThreshold,
    alwaysCriticalModuleIds: [...settings.alwaysCriticalModuleIds].sort(),
    blockingKeywords: [...settings.blockingKeywords].map((k) => k.trim().toLowerCase()).filter(Boolean).sort(),
  };
  const version = `${scope === "triage" ? "t" : "a"}-${hash(JSON.stringify({ settings: normalizedSettings, instructions }))}`;
  return { scope, settings: normalizedSettings, instructions, version };
}

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'").replace(/\s+/g, " ");
}

/** The blocking keywords found in a message (accents and case ignored). */
export function matchingKeywords(text: string, keywords: string[]): string[] {
  const haystack = normalize(text);
  return keywords.filter((k) => {
    const needle = normalize(k.trim());
    return needle.length > 0 && haystack.includes(needle);
  });
}

/** Cleans a keyword list typed by a user: trimmed, unique, limited. */
export function cleanKeywords(keywords: string[]): string[] {
  const seen = new Set<string>();
  return keywords
    .map((k) => k.trim().slice(0, 60))
    .filter((k) => k && !seen.has(k.toLowerCase()) && seen.add(k.toLowerCase()))
    .slice(0, MAX_KEYWORDS);
}
