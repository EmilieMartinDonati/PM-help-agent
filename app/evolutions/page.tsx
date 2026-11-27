import { connection } from "next/server";
import { Suspense } from "react";
import { getFormula } from "@/app/agent/_lib/store";
import { getModules } from "@/app/configuration/_lib/repository";
import { getStrategy } from "@/app/configuration/_lib/strategy-store";
import { countPendingRequests } from "@/app/issues/_lib/store";
import { isLlmConfigured } from "@/lib/llm";
import EvolutionsWorkspace from "./_components/EvolutionsWorkspace";
import { enrichEvolutions } from "./_lib/enrich";
import { getLatestRun, listEvolutions } from "./_lib/store";

/** The two daily crons of vercel.json, in UTC. */
const CRON_HOURS_UTC = [6, 13];

function nextCronRun(now = new Date()): string {
  const candidates = [0, 1].flatMap((dayOffset) =>
    CRON_HOURS_UTC.map((hour) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, hour)),
  );
  return new Date(candidates.find((t) => t > now.getTime())!).toISOString();
}

export default function EvolutionsPage() {
  return (
    <Suspense fallback={<EvolutionsSkeleton />}>
      <EvolutionsData />
    </Suspense>
  );
}

async function EvolutionsData() {
  await connection();
  const [evolutions, pending, lastRun, { modules }, formula, strategy] = await Promise.all([
    listEvolutions(),
    countPendingRequests(),
    getLatestRun(),
    getModules(),
    getFormula(),
    getStrategy(),
  ]);
  const names = Object.fromEntries(
    modules.flatMap((m) => [[m.id, m.name] as const, ...m.features.map((f) => [f.id, f.name] as const)]),
  );
  return (
    <EvolutionsWorkspace
      evolutions={enrichEvolutions(evolutions, modules, strategy.premiumDomains)}
      formula={formula}
      now={requestTime()}
      pending={pending}
      lastRun={lastRun}
      nextRunAt={nextCronRun()}
      modules={modules.map((m) => ({ id: m.id, name: m.name }))}
      names={names}
      llmConfigured={isLlmConfigured()}
    />
  );
}

/** Read once per request (after connection()). */
function requestTime(): number {
  return Date.now();
}

function EvolutionsSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4 bg-zinc-50 p-6 dark:bg-black" aria-busy="true" aria-label="Chargement des évolutions">
      <div className="h-16 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-10 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      ))}
    </div>
  );
}
