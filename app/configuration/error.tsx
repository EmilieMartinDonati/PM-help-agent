"use client";

import { useEffect } from "react";

export default function ConfigurationError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold">Impossible de charger la configuration</h1>
      <p className="max-w-md text-sm text-zinc-500">
        Vérifiez la connexion à Supabase (variables dans .env.local, migration appliquée), puis réessayez.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
      >
        Réessayer
      </button>
    </div>
  );
}
