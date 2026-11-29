"use client";

import { useState, useTransition } from "react";
import { testTriageRules } from "../actions";
import type { TriageEvalResult } from "@/app/quality/_lib/triage/triage-eval";

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export default function TriageTest({ llmConfigured }: { llmConfigured: boolean }) {
  const [results, setResults] = useState<TriageEvalResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [running, start] = useTransition();

  const test = () =>
    start(async () => {
      const outcome = await testTriageRules().catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
      if (outcome.ok) {
        setResults((previous) => [outcome.result, ...previous].slice(0, 2));
        setError(null);
      } else setError(outcome.error);
    });

  const [latest, previous] = results;
  const rows = latest
    ? [
        { label: "Bug oui / non", value: pct(latest.bug, latest.total), before: previous && pct(previous.bug, previous.total) },
        { label: "Demande oui / non", value: pct(latest.request, latest.total), before: previous && pct(previous.request, previous.total) },
        { label: "Critique oui / non", value: pct(latest.critical, latest.total), before: previous && pct(previous.critical, previous.total) },
        { label: "Bon module (bugs)", value: pct(latest.module, latest.bugs), before: previous && pct(previous.module, previous.bugs) },
        { label: "Question d'usage oui / non", value: pct(latest.usage, latest.total), before: previous && pct(previous.usage, previous.total) },
        { label: "Avis oui / non", value: pct(latest.opinion, latest.total), before: previous && pct(previous.opinion, previous.total) },
        {
          label: `Risques de churn trouvés (${latest.churnFound}/${latest.churnExpected})`,
          value: pct(latest.churnFound, latest.churnExpected),
          before: previous && pct(previous.churnFound, previous.churnExpected),
          note: latest.churnFalse ? `${latest.churnFalse} signalé${latest.churnFalse > 1 ? "s" : ""} à tort` : "aucun à tort",
        },
      ]
    : [];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={test}
          disabled={running}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {running ? "Test en cours…" : "Tester sur le jeu de référence"}
        </button>
        <span className="text-sm text-zinc-500">
          {llmConfigured ? "Environ 4 appels au modèle. Testez avant et après une modification pour comparer." : "Sans clé LLM : le test mesure le tri par mots-clés, les consignes en texte ne sont pas utilisées."}
        </span>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {latest && (
        <div className="mt-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {rows.map((row) => {
              const delta = row.before === undefined ? null : row.value - row.before;
              return (
                <div key={row.label.split(" (")[0]} className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
                  <div className="text-xs text-zinc-500">{row.label}</div>
                  <div className="text-2xl font-semibold tabular-nums">
                    {row.value} %
                    {delta !== null && delta !== 0 && (
                      <span className={`ml-2 text-sm ${delta > 0 ? "text-emerald-600" : "text-red-600"}`}>
                        {delta > 0 ? "+" : ""}
                        {delta}
                      </span>
                    )}
                  </div>
                  {row.note && <div className="text-xs text-zinc-500">{row.note}</div>}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            {latest.mode} · règles {latest.rulesVersion} · {Math.round(latest.durationMs / 100) / 10} s
            {latest.inputTokens + latest.outputTokens > 0 && ` · ${latest.inputTokens + latest.outputTokens} tokens`}
            {previous && ` · comparé au test précédent (règles ${previous.rulesVersion})`}
          </p>
          {latest.mistakes.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium">Erreurs · {latest.mistakes.length}</summary>
              <ul className="mt-2 list-disc pl-5 text-xs text-zinc-600 dark:text-zinc-400">
                {latest.mistakes.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
