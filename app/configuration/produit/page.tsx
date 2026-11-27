import { connection } from "next/server";
import { Suspense } from "react";
import ConfigurationWorkspace from "../_components/ConfigurationWorkspace";
import { getModules } from "../_lib/repository";

export default function ConfigurationPage() {
  return (
    <Suspense fallback={<ConfigurationSkeleton />}>
      <ConfigurationData />
    </Suspense>
  );
}

async function ConfigurationData() {
  // Read the modules on every request, not once at build time.
  await connection();
  const { modules, source } = await getModules();
  return <ConfigurationWorkspace initialModules={modules} dataSource={source} />;
}

function ConfigurationSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4 bg-zinc-50 p-6 dark:bg-black" aria-busy="true" aria-label="Chargement de la configuration">
      <div className="h-8 w-48 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-40 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      ))}
    </div>
  );
}
