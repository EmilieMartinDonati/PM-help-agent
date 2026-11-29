import { connection } from "next/server";
import { Suspense } from "react";
import StrategySection from "../_components/StrategySection";
import { getStrategy } from "../_lib/strategy-store";

export default function StrategyPage() {
  return (
    <div className="flex-1 bg-zinc-50 px-6 py-6 dark:bg-black">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
        <StrategyData />
      </Suspense>
    </div>
  );
}

async function StrategyData() {
  await connection();
  return <StrategySection initial={await getStrategy()} />;
}
