import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getFormula } from "@/app/agent/_lib/store";
import { getModules } from "@/app/configuration/_lib/repository";
import { getStrategy } from "@/app/configuration/_lib/strategy-store";
import EvolutionDetail from "../_components/EvolutionDetail";
import { enrichEvolutions } from "../_lib/enrich";
import { listEvolutions } from "../_lib/store";

export default function EvolutionPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <EvolutionData params={params} />
    </Suspense>
  );
}

async function EvolutionData({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [evolutions, { modules }, formula, strategy] = await Promise.all([listEvolutions(), getModules(), getFormula(), getStrategy()]);
  const evolution = evolutions.find((e) => e.id === id);
  if (!evolution) notFound();
  const [enriched] = enrichEvolutions([evolution], modules, strategy.premiumDomains);
  const names = Object.fromEntries(modules.flatMap((m) => [[m.id, m.name] as const, ...m.features.map((f) => [f.id, f.name] as const)]));
  return <EvolutionDetail evolution={enriched!} formula={formula} names={names} now={requestTime()} />;
}

/** Read once per request (after connection()), passed down so the client draws the same days. */
function requestTime(): number {
  return Date.now();
}

function DetailSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 py-8" aria-busy="true" aria-label="Chargement de l'évolution">
      <div className="h-4 w-32 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-10 w-2/3 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-72 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
      </div>
    </div>
  );
}
