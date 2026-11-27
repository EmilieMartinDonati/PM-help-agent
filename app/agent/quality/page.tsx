import { connection } from "next/server";
import { Suspense } from "react";
import { listEvolutions } from "@/app/evolutions/_lib/store";
import { isLlmConfigured } from "@/lib/llm";
import QualityDashboard, { type ProductionStats } from "../_components/QualityDashboard";
import { listEvalRuns } from "../_lib/eval-store";

export default function AgentQualityPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
      <QualityData />
    </Suspense>
  );
}

async function QualityData() {
  await connection();
  const [runs, evolutions] = await Promise.all([listEvalRuns(), listEvolutions()]);
  // In real use, what the product owner corrects is the best sign of where the model is wrong.
  const analyzed = evolutions.filter((e) => e.kind !== "already_exists");
  const production: ProductionStats = {
    evolutions: analyzed.length,
    edited: {
      reach: analyzed.filter((e) => e.poEditedFields.includes("reach")).length,
      impact: analyzed.filter((e) => e.poEditedFields.includes("impact")).length,
      confidence: analyzed.filter((e) => e.poEditedFields.includes("confidence")).length,
      effort: analyzed.filter((e) => e.poEditedFields.includes("effort")).length,
    },
    confidence: [0.5, 0.8, 1].map((value) => ({ value, count: analyzed.filter((e) => e.rice.confidence === value).length })),
    withSignals: analyzed.filter((e) => e.signals).length,
  };
  return <QualityDashboard runs={runs} production={production} llmConfigured={isLlmConfigured()} />;
}
