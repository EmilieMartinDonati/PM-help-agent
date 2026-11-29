import { connection } from "next/server";
import { Suspense } from "react";
import { getGoldenDataset } from "@/app/agent/_lib/golden-store";
import { getModules } from "@/app/configuration/_lib/repository";
import GoldenEditor from "../_components/GoldenEditor";

export default function GoldenPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
      <GoldenData />
    </Suspense>
  );
}

async function GoldenData() {
  await connection();
  const [dataset, { modules }] = await Promise.all([getGoldenDataset(), getModules()]);
  return <GoldenEditor dataset={dataset} catalog={modules.map((m) => ({ name: m.name, features: m.features.map((f) => f.name) }))} />;
}
