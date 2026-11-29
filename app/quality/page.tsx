import { connection } from "next/server";
import { Suspense } from "react";
import { getGoldenDataset } from "@/app/agent/_lib/golden-store";
import { getRuleSet } from "@/app/agent/_lib/store";
import { fingerprintOf, versionKeyOf } from "@/app/agent/_lib/version-eval";
import { listAnalysisEvals } from "@/app/agent/_lib/version-eval-store";
import { getModules } from "@/app/configuration/_lib/repository";
import { listEvolutions } from "@/app/evolutions/_lib/store";
import { isLlmConfigured, resolveAnalysisModels } from "@/lib/llm";
import ProductionCorrections, { type ProductionStats } from "./_components/ProductionCorrections";
import VersionEvals from "./_components/VersionEvals";

export default function QualityPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
      <QualityData />
    </Suspense>
  );
}

async function QualityData() {
  await connection();
  const [evals, evolutions, { modules }, ruleSet, dataset] = await Promise.all([listAnalysisEvals(), listEvolutions(), getModules(), getRuleSet("analysis"), getGoldenDataset()]);
  // The version the button would evaluate now: same fingerprint as an earlier evaluation = same version.
  const fingerprint = fingerprintOf(resolveAnalysisModels(), ruleSet, dataset, modules);

  // In real use, what the product owner corrects is the best sign of where the model is wrong.
  const analyzed = evolutions.filter((e) => e.kind !== "already_exists");
  const production: ProductionStats = {
    evolutions: analyzed.length,
    edited: {
      reach: analyzed.filter((e) => e.poEditedFields.includes("reach")).length,
      // Impact corrected directly or through one of its signals (A/B test), and so on.
      impact: analyzed.filter((e) => e.poOverrides.impact || e.poOverrides.blocking || e.poOverrides.frequency || e.poOverrides.breadth).length,
      confidence: analyzed.filter((e) => e.poOverrides.confidence || e.poOverrides.clarity || e.poOverrides.agreement).length,
      effort: analyzed.filter((e) => e.poOverrides.effort).length,
      alignment: analyzed.filter((e) => e.poOverrides.alignment).length,
    },
    confidence: [0.5, 0.8, 1].map((value) => ({ value, count: analyzed.filter((e) => e.rice.confidence === value).length })),
    withSignals: analyzed.filter((e) => e.signals).length,
  };

  return (
    <div className="flex flex-col gap-6">
      <VersionEvals evals={evals} current={{ fingerprint, versionKey: versionKeyOf(fingerprint) }} llmConfigured={isLlmConfigured()} />
      <ProductionCorrections production={production} />
    </div>
  );
}
