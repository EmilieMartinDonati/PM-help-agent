import { connection } from "next/server";
import { Suspense } from "react";
import { getGoldenDataset } from "@/app/quality/_lib/golden/golden-store";
import { getModules } from "@/app/configuration/_lib/repository";
import GoldenEditor, { type GoldenLayer } from "./GoldenEditor";

/** The reference set, as one agent function reads it. */
export default function GoldenData({ layer }: { layer: GoldenLayer }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
      <Data layer={layer} />
    </Suspense>
  );
}

async function Data({ layer }: { layer: GoldenLayer }) {
  await connection();
  const [dataset, { modules }] = await Promise.all([getGoldenDataset(), getModules()]);
  return (
    <GoldenEditor
      layer={layer}
      dataset={dataset}
      catalog={modules.map((m) => ({ name: m.name, features: m.features.map((f) => f.name) }))}
    />
  );
}
