import type { Module } from "@/app/configuration/_lib/types";
import type { AnalysisModels } from "@/lib/llm";
import { withLlmScope } from "@/lib/llm-usage";
import type { GoldenDataset } from "../golden/golden";
import type { RuleSet } from "../../../agent/_lib/types";
import { evaluateVersion, fingerprintOf, versionKeyOf } from "./version-eval";
import {
  createAnalysisEval,
  finishAnalysisEval,
  getAnswers,
} from "./version-eval-store";
import { canReplay } from "./version-eval-shared";

/*
 * One evaluation of the current version, recorded in agent_evals: used by
 * the Qualité button (in the background) and by `npm run eval`.
 * Not server-only, for the script.
 */

interface Context {
  modules: Module[];
  ruleSet: RuleSet;
  dataset: GoldenDataset;
  onRun?: (run: number, of: number) => void;
}

/** Creates the row, then runs the evaluation (await the returned promise, or leave it in after()). */
export async function startEvaluation(
  context: Context & { models: AnalysisModels | null; runs: number },
): Promise<{ id: string; versionNumber: number; done: Promise<void> }> {
  const fingerprint = fingerprintOf(
    context.models,
    context.ruleSet,
    context.dataset,
    context.modules,
  );
  const { id, versionNumber } = await createAnalysisEval({
    versionKey: versionKeyOf(fingerprint),
    fingerprint,
    mode: context.models ? "llm" : "rules",
    runs: context.runs,
  });
  const done = run(id, () =>
    evaluateVersion({ ...context, runs: context.runs }),
  );
  return { id, versionNumber, done };
}

export class ReplayError extends Error {}

/**
 * The answers of an earlier evaluation, run again through the current
 * computation (and the current expected values). No model is called.
 */
export async function startReplay(
  context: Context & { evalId: string },
): Promise<{ id: string; versionNumber: number; done: Promise<void> }> {
  const stored = await getAnswers(context.evalId);
  if (!stored)
    throw new ReplayError(
      "Cette évaluation n'a pas de réponses enregistrées à rejouer.",
    );
  const current = fingerprintOf(
    null,
    context.ruleSet,
    context.dataset,
    context.modules,
  );
  if (!canReplay(stored.run.fingerprint, current)) {
    throw new ReplayError(
      "Le schéma, le catalogue ou les messages de référence ont changé depuis : les réponses enregistrées ne correspondent plus. Lancez une nouvelle évaluation.",
    );
  }
  // Same models, prompts and schemas as the original; the current rules and expected values.
  const fingerprint = {
    ...stored.run.fingerprint,
    rulesVersion: current.rulesVersion,
    goldenNeeds: current.goldenNeeds,
  };
  const { id, versionNumber } = await createAnalysisEval({
    versionKey: versionKeyOf(fingerprint),
    fingerprint,
    mode: "replay",
    runs: stored.answers.length,
    replayOf: context.evalId,
  });
  const done = run(id, () =>
    evaluateVersion({
      ...context,
      models: null,
      runs: stored.answers.length,
      replay: stored.answers,
    }),
  );
  return { id, versionNumber, done };
}

async function run(
  id: string,
  evaluate: () => ReturnType<typeof evaluateVersion>,
): Promise<void> {
  try {
    const output = await withLlmScope("eval_analysis", evaluate, {
      analysisEvalId: id,
    });
    await finishAnalysisEval(id, {
      result: output.result,
      answers: output.answers,
      inputTokens: output.inputTokens,
      outputTokens: output.outputTokens,
      durationMs: output.durationMs,
    });
  } catch (error) {
    console.error("[analysis eval] failed", error);
    await finishAnalysisEval(id, {
      error:
        error instanceof Error
          ? error.message.slice(0, 300)
          : "L'évaluation a échoué.",
    }).catch(() => {});
  }
}
