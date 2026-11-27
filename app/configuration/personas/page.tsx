import { connection } from "next/server";
import { Suspense } from "react";
import PersonasSection from "../_components/PersonasSection";
import { listPersonas } from "../_lib/personas-store";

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
  return <PersonasSection personas={await listPersonas()} />;
}
