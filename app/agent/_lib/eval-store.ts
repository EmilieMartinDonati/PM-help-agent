import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import type { RiceEvalResult } from "./rice-eval";

/* Results of the RICE evaluation: Supabase when configured, otherwise in memory. */

export interface EvalRun {
  id: string;
  status: "running" | "succeeded" | "failed";
  model: string | null;
  runs: number;
  result: RiceEvalResult | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

const globalStore = globalThis as unknown as { __evalRuns?: EvalRun[] };
const memory = () => (globalStore.__evalRuns ??= []);

export async function listEvalRuns(limit = 12): Promise<EvalRun[]> {
  if (!isAdminConfigured()) return [...memory()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  const { data, error } = await createAdminClient().from("eval_runs").select("*").eq("kind", "rice").order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(`Impossible de charger les évaluations : ${error.message}`);
  return data.map((r) => ({ id: r.id, status: r.status, model: r.model, runs: r.runs, result: r.result as unknown as RiceEvalResult | null, error: r.error, createdAt: r.created_at, finishedAt: r.finished_at }));
}

export async function createEvalRun(runs: number, model: string): Promise<string> {
  if (!isAdminConfigured()) {
    const id = crypto.randomUUID();
    memory().push({ id, status: "running", model, runs, result: null, error: null, createdAt: new Date().toISOString(), finishedAt: null });
    return id;
  }
  const { data, error } = await createAdminClient().from("eval_runs").insert({ kind: "rice", runs, model }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function finishEvalRun(id: string, outcome: { result: RiceEvalResult } | { error: string }): Promise<void> {
  const patch = "result" in outcome ? { status: "succeeded" as const, result: outcome.result, error: null } : { status: "failed" as const, result: null, error: outcome.error };
  if (!isAdminConfigured()) {
    const run = memory().find((r) => r.id === id);
    if (run) Object.assign(run, patch, { finishedAt: new Date().toISOString() });
    return;
  }
  const { error } = await createAdminClient()
    .from("eval_runs")
    .update({ status: patch.status, result: patch.result as unknown as Json, error: patch.error, finished_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}
