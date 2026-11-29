import { connection } from "next/server";
import { Suspense } from "react";
import { getGoldenDataset } from "@/app/quality/_lib/golden/golden-store";
import { getRuleSet } from "@/app/agent/_lib/store";
import { fingerprintOf, versionKeyOf } from "@/app/quality/_lib/analysis/version-eval";
import { listAnalysisEvals } from "@/app/quality/_lib/analysis/version-eval-store";
import { getModules } from "@/app/configuration/_lib/repository";
import { isLlmConfigured, resolveAnalysisModels } from "@/lib/llm";
import VersionEvals, { type EvalFocus } from "./VersionEvals";

/** Qualité → Regroupement or RICE → Évaluations: the same versioned runs, read for one function. */
export default function EvaluationsData({ focus }: { focus: EvalFocus }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
      <Data focus={focus} />
    </Suspense>
  );
}

async function Data({ focus }: { focus: EvalFocus }) {
  await connection();
  const [evals, { modules }, ruleSet, dataset] = await Promise.all([
    listAnalysisEvals(),
    getModules(),
    getRuleSet("analysis"),
    getGoldenDataset(),
  ]);
  // The version the button would evaluate now: same fingerprint as an earlier evaluation = same version.
  const fingerprint = fingerprintOf(resolveAnalysisModels(), ruleSet, dataset, modules);
  return (
    <VersionEvals
      focus={focus}
      evals={evals}
      current={{ fingerprint, versionKey: versionKeyOf(fingerprint) }}
      llmConfigured={isLlmConfigured()}
    />
  );
}
