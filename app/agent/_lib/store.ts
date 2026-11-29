import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { cleanFormula, type FormulaConfig } from "@/app/evolutions/_lib/formula";
import { cleanStoryFormat, type StoryFormat } from "@/app/user-stories/_lib/story-format";
import { buildRuleSet, cleanKeywords, DEFAULT_CRITICAL_THRESHOLD, defaultTriageSettings, MAX_RULE_LENGTH, MAX_RULES_PER_SCOPE } from "./rules";
import type { AgentRule, RuleAuthor, RuleScope, RuleSet, TriageSettings } from "./types";

/*
 * Storage for the agent rules: Supabase when configured, otherwise in memory
 * (demo mode, lost when the dev server restarts).
 */

interface MemoryStore {
  triageSettings: TriageSettings | null;
  formula?: FormulaConfig;
  storyFormat?: StoryFormat;
  rules: AgentRule[];
  snapshots: Map<string, unknown>;
}

const globalStore = globalThis as unknown as { __agentRulesStore?: MemoryStore };
function memory(): MemoryStore {
  globalStore.__agentRulesStore ??= { triageSettings: null, rules: [], snapshots: new Map() };
  return globalStore.__agentRulesStore;
}

/** Before the product owner saves anything: BUG_CRITICAL_THRESHOLD, or 8. */
function envDefaults(): TriageSettings {
  const value = Number(process.env.BUG_CRITICAL_THRESHOLD);
  return defaultTriageSettings(Number.isInteger(value) && value >= 1 && value <= 10 ? value : DEFAULT_CRITICAL_THRESHOLD);
}

/* ---------- Settings applied by the code ---------- */

export async function getTriageSettings(): Promise<TriageSettings> {
  if (!isAdminConfigured()) return memory().triageSettings ?? envDefaults();
  const { data, error } = await createAdminClient().from("agent_settings").select("*").eq("scope", "triage").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return envDefaults();
  return {
    criticalThreshold: data.critical_threshold ?? envDefaults().criticalThreshold,
    alwaysCriticalModuleIds: data.always_critical_module_ids,
    blockingKeywords: data.blocking_keywords,
  };
}

export async function saveTriageSettings(settings: TriageSettings): Promise<void> {
  const clean: TriageSettings = {
    criticalThreshold: Math.min(10, Math.max(1, Math.round(settings.criticalThreshold))),
    alwaysCriticalModuleIds: [...new Set(settings.alwaysCriticalModuleIds)],
    blockingKeywords: cleanKeywords(settings.blockingKeywords),
  };
  if (!isAdminConfigured()) {
    memory().triageSettings = clean;
    return;
  }
  const { error } = await createAdminClient().from("agent_settings").upsert({
    scope: "triage",
    critical_threshold: clean.criticalThreshold,
    always_critical_module_ids: clean.alwaysCriticalModuleIds,
    blocking_keywords: clean.blockingKeywords,
  });
  if (error) throw new Error(error.message);
}

/* ---------- Priority formula (Paramétrage → RICE) ---------- */

export async function getFormula(): Promise<FormulaConfig> {
  if (!isAdminConfigured()) return cleanFormula(memory().formula);
  const { data, error } = await createAdminClient().from("agent_settings").select("formula").eq("scope", "analysis").maybeSingle();
  if (error) throw new Error(error.message);
  return cleanFormula(data?.formula);
}

export async function saveFormula(input: unknown): Promise<FormulaConfig> {
  const clean = cleanFormula(input);
  if (!isAdminConfigured()) {
    memory().formula = clean;
    return clean;
  }
  const { error } = await createAdminClient()
    .from("agent_settings")
    .upsert({ scope: "analysis", formula: clean as unknown as Json }, { onConflict: "scope" });
  if (error) throw new Error(error.message);
  return clean;
}

/* ---------- Format of the user stories (Agent → User stories) ---------- */

export async function getStoryFormat(): Promise<StoryFormat> {
  if (!isAdminConfigured()) return cleanStoryFormat(memory().storyFormat);
  const { data, error } = await createAdminClient().from("agent_settings").select("story_format").eq("scope", "user_stories").maybeSingle();
  if (error) throw new Error(error.message);
  // Never saved: the default format, with the default exemplary stories.
  return cleanStoryFormat(data?.story_format ?? undefined);
}

export async function saveStoryFormat(input: unknown): Promise<StoryFormat> {
  const clean = cleanStoryFormat(input);
  if (!isAdminConfigured()) {
    memory().storyFormat = clean;
    return clean;
  }
  const { error } = await createAdminClient()
    .from("agent_settings")
    .upsert({ scope: "user_stories", story_format: clean as unknown as Json }, { onConflict: "scope" });
  if (error) throw new Error(error.message);
  return clean;
}

/* ---------- Instructions added to the prompt ---------- */

function toRule(row: { id: string; scope: string; text: string; author: string; enabled: boolean; position: number; created_at: string; updated_at: string }): AgentRule {
  return {
    id: row.id,
    scope: row.scope as RuleScope,
    text: row.text,
    author: row.author as RuleAuthor,
    enabled: row.enabled,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listRules(): Promise<AgentRule[]> {
  if (!isAdminConfigured()) return [...memory().rules];
  const { data, error } = await createAdminClient().from("agent_rules").select("*").order("position").order("created_at");
  if (error) throw new Error(error.message);
  return data.map(toRule);
}

export class RuleLimitError extends Error {}

export async function createRule(input: { scope: RuleScope; text: string; author: RuleAuthor }): Promise<void> {
  const text = input.text.trim().slice(0, MAX_RULE_LENGTH);
  if (!text) throw new RuleLimitError("La règle est vide.");
  const existing = (await listRules()).filter((r) => r.scope === input.scope);
  if (existing.length >= MAX_RULES_PER_SCOPE) throw new RuleLimitError(`${MAX_RULES_PER_SCOPE} règles au maximum par onglet.`);
  const position = existing.reduce((max, r) => Math.max(max, r.position + 1), 0);

  if (!isAdminConfigured()) {
    const now = new Date().toISOString();
    memory().rules.push({ id: crypto.randomUUID(), scope: input.scope, text, author: input.author, enabled: true, position, createdAt: now, updatedAt: now });
    return;
  }
  const { error } = await createAdminClient().from("agent_rules").insert({ scope: input.scope, text, author: input.author, position });
  if (error) throw new Error(error.message);
}

export async function updateRule(id: string, patch: { text?: string; author?: RuleAuthor; enabled?: boolean }): Promise<void> {
  const text = patch.text === undefined ? undefined : patch.text.trim().slice(0, MAX_RULE_LENGTH);
  if (text === "") throw new RuleLimitError("La règle est vide.");
  if (!isAdminConfigured()) {
    const rule = memory().rules.find((r) => r.id === id);
    if (!rule) throw new Error("Règle introuvable");
    Object.assign(rule, { ...(text !== undefined && { text }), ...(patch.author && { author: patch.author }), ...(patch.enabled !== undefined && { enabled: patch.enabled }), updatedAt: new Date().toISOString() });
    return;
  }
  const { error } = await createAdminClient()
    .from("agent_rules")
    .update({ ...(text !== undefined && { text }), ...(patch.author && { author: patch.author }), ...(patch.enabled !== undefined && { enabled: patch.enabled }) })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteRule(id: string): Promise<void> {
  if (!isAdminConfigured()) {
    memory().rules = memory().rules.filter((r) => r.id !== id);
    return;
  }
  const { error } = await createAdminClient().from("agent_rules").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/* ---------- What the triage and the analysis use ---------- */

/**
 * The rules in force for a scope, with their version. The content of each
 * version is kept once, so any triage or analysis can be traced back to the
 * rules it used.
 */
export async function getRuleSet(scope: RuleScope): Promise<RuleSet> {
  const [settings, rules] = await Promise.all([scope === "triage" ? getTriageSettings() : Promise.resolve(null), listRules()]);
  const ruleSet = buildRuleSet(scope, settings, rules);
  const content = { settings: ruleSet.settings, instructions: ruleSet.instructions } as unknown as Json;

  if (!isAdminConfigured()) {
    memory().snapshots.set(ruleSet.version, content);
  } else {
    const { error } = await createAdminClient()
      .from("agent_rule_snapshots")
      .upsert({ version: ruleSet.version, scope, content }, { onConflict: "version", ignoreDuplicates: true });
    if (error) console.error("[agent rules] snapshot not saved", error.message);
  }
  return ruleSet;
}
