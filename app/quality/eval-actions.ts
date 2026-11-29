"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getGoldenDataset } from "@/app/quality/_lib/golden/golden-store";
import { getRuleSet } from "@/app/agent/_lib/store";
import {
  ReplayError,
  startEvaluation,
  startReplay,
} from "@/app/quality/_lib/analysis/version-eval-run";
import { runningAnalysisEval } from "@/app/quality/_lib/analysis/version-eval-store";
import { getModules } from "@/app/configuration/_lib/repository";
import { resolveAnalysisModels } from "@/lib/llm";

/* Versioned evaluations (Qualité → Regroupement / RICE → Évaluations). TODO once sign-in exists: product owner only. */

type Result =
  { ok: true; versionNumber: number } | { ok: false; error: string };

async function context() {
  const [{ modules }, ruleSet, dataset] = await Promise.all([
    getModules(),
    getRuleSet("analysis"),
    getGoldenDataset(),
  ]);
  return { modules, ruleSet, dataset };
}

/** Evaluates the current version: N runs of the analysis with the model, in the background. */
export async function evaluateCurrentVersion(runs: number): Promise<Result> {
  const count = z.number().int().min(1).max(5).safeParse(runs);
  if (!count.success) return { ok: false, error: "Entre 1 et 5 essais." };
  if (await runningAnalysisEval())
    return { ok: false, error: "Une évaluation est déjà en cours." };
  try {
    const started = await startEvaluation({
      ...(await context()),
      models: resolveAnalysisModels(),
      runs: count.data,
    });
    after(() => started.done);
    revalidatePath("/quality", "layout");
    return { ok: true, versionNumber: started.versionNumber };
  } catch (error) {
    console.error("[analysis eval]", error);
    return { ok: false, error: "L'évaluation n'a pas pu démarrer. Réessayez." };
  }
}

/** The answers of an evaluation, run again through the current computation: no model call. */
export async function replayWithCurrentRules(evalId: string): Promise<Result> {
  if (!z.uuid().safeParse(evalId).success)
    return { ok: false, error: "Évaluation inconnue." };
  if (await runningAnalysisEval())
    return { ok: false, error: "Une évaluation est déjà en cours." };
  try {
    const started = await startReplay({ ...(await context()), evalId });
    // A replay takes a moment (no model call): wait for it, the chart then shows it at once.
    await started.done;
    revalidatePath("/quality", "layout");
    return { ok: true, versionNumber: started.versionNumber };
  } catch (error) {
    if (error instanceof ReplayError)
      return { ok: false, error: error.message };
    console.error("[analysis eval] replay", error);
    return { ok: false, error: "Le rejeu a échoué. Réessayez." };
  }
}
