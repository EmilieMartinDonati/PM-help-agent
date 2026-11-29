import { connection } from "next/server";
import { Suspense } from "react";
import PersonasSection from "../_components/PersonasSection";
import PremiumCard from "../_components/PremiumCard";
import { listPersonas } from "../_lib/personas-store";
import { getStrategy } from "../_lib/strategy-store";

export default function PersonasPage() {
  return (
    <div className="flex-1 bg-zinc-50 px-6 py-6 dark:bg-black">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
        <PersonasData />
      </Suspense>
    </div>
  );
}

async function PersonasData() {
  await connection();
  const [personas, strategy] = await Promise.all([listPersonas(), getStrategy()]);
  return (
    // Personas on the left, premium customers on the right (stacked on narrow screens).
    <div className="grid grid-cols-1 items-start gap-10 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:gap-16">
      {/* Same top as the premium card's content (1px border + p-6), so both headers line up. */}
      <div className="xl:pt-[25px]">
        <PersonasSection personas={personas} />
      </div>
      <PremiumCard initial={strategy.premiumDomains} />
    </div>
  );
}
