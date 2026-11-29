import { connection } from "next/server";
import { Suspense } from "react";
import CostsDashboard from "./_components/CostsDashboard";
import { listLlmCalls } from "./_lib/store";
import PageTitle from "@/app/components/PageTitle";

const MAX_DAYS = 30;

export default function CostsPage() {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <div className="border-b border-zinc-200 bg-white px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950">
        <PageTitle icon="costs" tone="emerald">
          Coûts LLM
        </PageTitle>
      </div>
      <div className="mx-auto w-full max-w-6xl px-6 py-6">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
          <CostsData />
        </Suspense>
      </div>
    </div>
  );
}

function requestTime(): number {
  return Date.now();
}

async function CostsData() {
  await connection();
  const now = requestTime();
  const calls = await listLlmCalls(new Date(now - MAX_DAYS * 24 * 60 * 60 * 1000).toISOString());
  return <CostsDashboard calls={calls} now={now} />;
}
