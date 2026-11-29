/**
 * What the app evaluates with, read the same way from a script: the product
 * catalog and the team's instructions (Agent → Analyse) from Supabase when
 * configured, otherwise the demo ones. Same inputs = same version as the
 * Qualité button.
 */
import { createClient } from "@supabase/supabase-js";
import { buildRuleSet } from "../../app/agent/_lib/rules";
import type { AgentRule, RuleAuthor, RuleScope, RuleSet } from "../../app/agent/_lib/types";
import { mockModules } from "../../app/configuration/_lib/mock-modules";
import type { Module } from "../../app/configuration/_lib/types";
import type { Database } from "../../lib/supabase/database.types";

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient<Database>(url, key, { auth: { persistSession: false } }) : null;
}

export async function loadModules(): Promise<{ modules: Module[]; from: string }> {
  const db = database();
  if (!db) return { modules: mockModules, from: "catalogue de démo" };
  const { data, error } = await db
    .from("modules")
    .select("id, name, description, criticity, last_update_date, features(id, name, description, criticity, last_update_date)")
    .order("position")
    .order("position", { referencedTable: "features" });
  if (error) throw new Error(`Impossible de charger le catalogue : ${error.message}`);
  const modules = data.map((m) => ({
    id: m.id,
    name: m.name,
    description: m.description,
    criticity: m.criticity,
    lastUpdateDate: m.last_update_date,
    features: m.features.map((f) => ({ id: f.id, name: f.name, description: f.description, criticity: f.criticity, lastUpdateDate: f.last_update_date })),
  }));
  return modules.length ? { modules, from: "base Supabase" } : { modules: mockModules, from: "catalogue de démo" };
}

export async function loadAnalysisRuleSet(): Promise<RuleSet> {
  const db = database();
  if (!db) return buildRuleSet("analysis", null, []);
  const { data, error } = await db.from("agent_rules").select("*").order("position").order("created_at");
  if (error) throw new Error(`Impossible de charger les consignes : ${error.message}`);
  const rules: AgentRule[] = data.map((r) => ({
    id: r.id,
    scope: r.scope as RuleScope,
    text: r.text,
    author: r.author as RuleAuthor,
    enabled: r.enabled,
    position: r.position,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
  return buildRuleSet("analysis", null, rules);
}
