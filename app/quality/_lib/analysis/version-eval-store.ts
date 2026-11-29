import { createClient } from "@supabase/supabase-js";
import type { AnalysisEvolution } from "@/app/evolutions/_lib/analysis-schema";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  rescoreResult,
  type AnalysisEvalRun,
  type EvalMode,
  type Fingerprint,
  type VersionEvalResult,
} from "./version-eval-shared";

/*
 * Storage of the versioned evaluations of the analysis (agent_evals, agent =
 * "analysis"): Supabase when
 * configured, otherwise in memory. Not server-only: `npm run eval` writes
 * here too (secret key from the environment, server side only).
 */

/** The agent these evaluations are about, in agent_evals. */
const AGENT = "analysis" as const;

type Row = Omit<Database["public"]["Tables"]["agent_evals"]["Row"], "agent">;
type MemoryRow = AnalysisEvalRun & { answers: AnalysisEvolution[][][] | null };

const globalStore = globalThis as unknown as { __analysisEvals?: MemoryRow[] };
const memory = () => (globalStore.__analysisEvals ??= []);

let client: ReturnType<typeof createClient<Database>> | null | undefined;
function database() {
  if (client === undefined) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    client =
      typeof window === "undefined" && url && key
        ? createClient<Database>(url, key, { auth: { persistSession: false } })
        : null;
  }
  return client;
}

const LIST_COLUMNS =
  "id, status, error, version_key, version_number, fingerprint, mode, replay_of, runs, result, input_tokens, output_tokens, duration_ms, created_at, finished_at";

function fromRow(r: Omit<Row, "answers">): AnalysisEvalRun {
  return {
    id: r.id,
    status: r.status,
    error: r.error,
    createdAt: r.created_at,
    finishedAt: r.finished_at,
    versionKey: r.version_key,
    versionNumber: r.version_number,
    fingerprint: r.fingerprint as unknown as Fingerprint,
    mode: r.mode,
    replayOf: r.replay_of,
    runs: r.runs,
    // Scored again if the scoring rule changed since (no LLM: the per-need values are kept).
    result: r.result
      ? rescoreResult(r.result as unknown as VersionEvalResult)
      : null,
    inputTokens: r.input_tokens,
    outputTokens: r.output_tokens,
    durationMs: r.duration_ms,
  };
}

/** Oldest first (the chart reads left to right). Without the raw answers. */
export async function listAnalysisEvals(
  limit = 60,
): Promise<AnalysisEvalRun[]> {
  const db = database();
  if (!db)
    return memory()
      .map(
        ({ answers, ...run }) => (
          void answers,
          { ...run, result: run.result ? rescoreResult(run.result) : null }
        ),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-limit);
  const { data, error } = await db
    .from("agent_evals")
    .select(LIST_COLUMNS)
    .eq("agent", AGENT)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error)
    throw new Error(`Impossible de charger les évaluations : ${error.message}`);
  return data.map(fromRow).reverse();
}

export async function getAnswers(
  id: string,
): Promise<{ run: AnalysisEvalRun; answers: AnalysisEvolution[][][] } | null> {
  const db = database();
  if (!db) {
    const row = memory().find((r) => r.id === id);
    if (!row?.answers) return null;
    const { answers, ...run } = row;
    return { run, answers };
  }
  const { data, error } = await db
    .from("agent_evals")
    .select(`${LIST_COLUMNS}, answers`)
    .eq("agent", AGENT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.answers) return null;
  return {
    run: fromRow(data),
    answers: data.answers as unknown as AnalysisEvolution[][][],
  };
}

/** Same fingerprint as an earlier evaluation = same version number; otherwise the next one. */
async function versionNumberOf(versionKey: string): Promise<number> {
  const db = database();
  if (!db) {
    const rows = memory();
    return (
      rows.find((r) => r.versionKey === versionKey)?.versionNumber ??
      Math.max(0, ...rows.map((r) => r.versionNumber)) + 1
    );
  }
  const same = await db
    .from("agent_evals")
    .select("version_number")
    .eq("agent", AGENT)
    .eq("version_key", versionKey)
    .limit(1)
    .maybeSingle();
  if (same.data) return same.data.version_number;
  const last = await db
    .from("agent_evals")
    .select("version_number")
    .eq("agent", AGENT)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (last.data?.version_number ?? 0) + 1;
}

export async function createAnalysisEval(input: {
  versionKey: string;
  fingerprint: Fingerprint;
  mode: EvalMode;
  runs: number;
  replayOf?: string | null;
}): Promise<{ id: string; versionNumber: number }> {
  const versionNumber = await versionNumberOf(input.versionKey);
  const db = database();
  if (!db) {
    const id = crypto.randomUUID();
    memory().push({
      id,
      status: "running",
      error: null,
      createdAt: new Date().toISOString(),
      finishedAt: null,
      versionKey: input.versionKey,
      versionNumber,
      fingerprint: input.fingerprint,
      mode: input.mode,
      replayOf: input.replayOf ?? null,
      runs: input.runs,
      result: null,
      inputTokens: 0,
      outputTokens: 0,
      durationMs: null,
      answers: null,
    });
    return { id, versionNumber };
  }
  const { data, error } = await db
    .from("agent_evals")
    .insert({
      agent: AGENT,
      version_key: input.versionKey,
      version_number: versionNumber,
      fingerprint: input.fingerprint as unknown as Json,
      mode: input.mode,
      runs: input.runs,
      replay_of: input.replayOf ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id, versionNumber };
}

export async function finishAnalysisEval(
  id: string,
  outcome:
    | {
        result: VersionEvalResult;
        answers: AnalysisEvolution[][][];
        inputTokens: number;
        outputTokens: number;
        durationMs: number;
      }
    | { error: string },
): Promise<void> {
  const finishedAt = new Date().toISOString();
  const db = database();
  if (!db) {
    const row = memory().find((r) => r.id === id);
    if (!row) return;
    if ("error" in outcome)
      Object.assign(row, {
        status: "failed",
        error: outcome.error,
        finishedAt,
      });
    else Object.assign(row, { status: "succeeded", finishedAt, ...outcome });
    return;
  }
  const patch =
    "error" in outcome
      ? {
          status: "failed" as const,
          error: outcome.error,
          finished_at: finishedAt,
        }
      : {
          status: "succeeded" as const,
          result: outcome.result as unknown as Json,
          answers: outcome.answers as unknown as Json,
          input_tokens: outcome.inputTokens,
          output_tokens: outcome.outputTokens,
          duration_ms: outcome.durationMs,
          finished_at: finishedAt,
        };
  const { error } = await db.from("agent_evals").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
}

/** An evaluation is running (and not stuck for more than an hour). */
export async function runningAnalysisEval(): Promise<boolean> {
  const evals = await listAnalysisEvals(5);
  return evals.some(
    (e) =>
      e.status === "running" &&
      Date.now() - new Date(e.createdAt).getTime() < 60 * 60 * 1000,
  );
}
