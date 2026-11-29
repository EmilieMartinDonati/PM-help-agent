import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";

/*
 * Dev tool: empties tables (rows only, the schema stays). Allowed outside
 * production, or in production with ALLOW_DB_RESET=true.
 */

export const RESET_GROUPS = {
  data: {
    label: "Feedbacks, évolutions et user stories",
    // Children first; the foreign keys cascade anyway.
    tables: [
      ["user_stories", "id"],
      ["story_briefs", "evolution_id"],
      ["rice_corrections", "id"],
      ["grouping_corrections", "id"],
      ["evolution_feedbacks", "evolution_id"],
      ["evolutions", "id"],
      ["analysis_runs", "id"],
      ["feedbacks", "id"],
    ],
    memory: ["__storyStore2", "__evolutionStore", "__feedbackStore"],
  },
  configuration: {
    label: "Configuration : modules, fonctionnalités, personas, stratégie et clients premium",
    tables: [
      ["features", "id"],
      ["modules", "id"],
      ["personas", "id"],
      ["product_strategy", "id"],
    ],
    memory: ["__personas", "__strategyStore"],
  },
  rules: {
    label: "Règles de l'agent : réglages du tri, formule, consignes",
    tables: [
      ["agent_rule_snapshots", "version"],
      ["agent_rules", "id"],
      ["agent_settings", "scope"],
    ],
    memory: ["__agentRulesStore"],
  },
  evaluations: {
    label: "Évaluations de l'agent (versions et réponses enregistrées)",
    tables: [
      ["analysis_evals", "id"],
      ["eval_runs", "id"],
    ],
    memory: ["__analysisEvals", "__evalRuns"],
  },
  costs: {
    label: "Traces des appels LLM (onglet Coûts)",
    tables: [["llm_calls", "id"]],
    memory: ["__llmCalls"],
  },
} as const;

export type ResetGroup = keyof typeof RESET_GROUPS;

export function isResetAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_DB_RESET === "true";
}

export async function resetDatabase(groups: ResetGroup[]): Promise<string[]> {
  const emptied: string[] = [];
  for (const group of groups) {
    const { tables, memory } = RESET_GROUPS[group];
    if (!isAdminConfigured()) {
      const store = globalThis as unknown as Record<string, unknown>;
      for (const key of memory) delete store[key];
      emptied.push(...tables.map(([t]) => t));
      continue;
    }
    const client = createAdminClient();
    for (const [table, key] of tables) {
      // Supabase refuses a delete without a filter: "key is not null" matches every row.
      const { error } = await client.from(table as "feedbacks").delete().not(key as "id", "is", null);
      if (error) throw new Error(`${table} : ${error.message}`);
      emptied.push(table);
    }
  }
  return emptied;
}
