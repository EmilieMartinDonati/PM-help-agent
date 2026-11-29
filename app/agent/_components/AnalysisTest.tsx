"use client";

import { useState, useTransition } from "react";
import { testAnalysisRules } from "../actions";
import type { AnalysisEvalResult } from "@/app/quality/_lib/analysis/analysis-eval";

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export default function AnalysisTest({ llmConfigured }: { llmConfigured: boolean }) {
  const [results, setResults] = useState<AnalysisEvalResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [running, start] = useTransition();

  const test = () =>
    start(async () => {
      const outcome = await testAnalysisRules().catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
      if (outcome.ok) {
        setResults((previous) => [outcome.result, ...previous].slice(0, 2));
        setError(null);
      } else setError(outcome.error);
    });

  const [latest, previous] = results;
  const rows = latest
    ? [
        { label: "Demandes retrouvées", value: pct(latest.foundPairs, latest.expectedPairs), before: previous && pct(previous.foundPairs, previous.expectedPairs) },
        { label: "Rattachements justes", value: pct(latest.correctLinks, latest.links), before: previous && pct(previous.correctLinks, previous.links) },
        { label: "Bon type", value: pct(latest.correctKind, latest.evolutions), before: previous && pct(previous.correctKind, previous.evolutions) },
        { label: "Bonne fonctionnalité", value: pct(latest.correctFeature, latest.featureExpected), before: previous && pct(previous.correctFeature, previous.featureExpected) },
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
          {running ? "Test en cours…" : "Tester sur les demandes de démo"}
        </button>
        <span className="text-sm text-zinc-500">
          {llmConfigured ? "Environ 3 appels au modèle, sans rien écrire en base. Testez avant et après une consigne pour comparer." : "Sans clé LLM : le test mesure le regroupement par mots-clés, les consignes en texte ne sont pas utilisées."}
        </span>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {latest && (
        <div className="mt-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {rows.map((row) => {
              const delta = row.before === undefined ? null : row.value - row.before;
              return (
                <div key={row.label} className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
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
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            {latest.evolutions} évolutions pour {latest.topics} besoins attendus · {latest.splitTopics} besoin{latest.splitTopics > 1 ? "s" : ""} coupé{latest.splitTopics > 1 ? "s" : ""} en plusieurs ·{" "}
            {latest.mixedEvolutions} évolution{latest.mixedEvolutions > 1 ? "s" : ""} qui mélange{latest.mixedEvolutions > 1 ? "nt" : ""} des besoins
            {latest.unassigned > 0 && ` · ${latest.unassigned} demande${latest.unassigned > 1 ? "s" : ""} rattachée${latest.unassigned > 1 ? "s" : ""} à rien`}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            {latest.mode} · règles {latest.rulesVersion} · {Math.round(latest.durationMs / 100) / 10} s
            {latest.inputTokens + latest.outputTokens > 0 && ` · ${latest.inputTokens + latest.outputTokens} tokens`}
            {previous && ` · comparé au test précédent (règles ${previous.rulesVersion})`}
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1.5 pr-4 font-medium">Besoin attendu</th>
                  <th className="py-1.5 pr-4 font-medium">Retrouvées</th>
                  <th className="py-1.5 font-medium">Évolution(s) créée(s)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {latest.rows.map((row) => (
                  <tr key={row.topic}>
                    <td className="py-1.5 pr-4">{row.label}</td>
                    <td className={`py-1.5 pr-4 tabular-nums ${row.found < row.expected ? "font-semibold text-red-600" : ""}`}>
                      {row.found}/{row.expected}
                    </td>
                    <td className={`py-1.5 ${row.evolutions.length !== 1 ? "font-semibold text-red-600" : "text-zinc-600 dark:text-zinc-400"}`}>{row.evolutions.length ? row.evolutions.join(" · ") : "aucune"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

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
