"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { startRiceEval } from "../actions";
import type { EvalRun } from "../_lib/eval-store";
import { RICE_FIELDS, SCALES, SIGNAL_FIELDS, stepOf, type RiceField, type TopicRice } from "../_lib/rice-eval-shared";

export interface ProductionStats {
  evolutions: number;
  edited: Record<"reach" | "impact" | "confidence" | "effort", number>;
  confidence: { value: number; count: number }[];
  withSignals: number;
}

const FIELD_LABEL: Record<RiceField, string> = { impact: "Impact", confidence: "Confiance", effort: "Effort" };
const SIGNAL_LABEL = { blocking: "Bloquant ?", frequency: "Fréquence", breadth: "Portée", clarity: "Clarté" } as const;
const pct = (n: number) => `${Math.round(n * 100)} %`;
const date = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Distance to the golden value: 0 green, 1 step amber, 2+ rose. */
const TONE = ["bg-emerald-50 dark:bg-emerald-950/30", "bg-amber-50 dark:bg-amber-950/30", "bg-rose-50 dark:bg-rose-950/30"];

function Delta({ value, before }: { value: number; before?: number }) {
  if (before === undefined) return null;
  const d = Math.round((value - before) * 100);
  if (d === 0) return <span className="text-xs text-zinc-400">=</span>;
  return <span className={`text-xs font-semibold ${d > 0 ? "text-emerald-600" : "text-rose-600"}`}>{d > 0 ? `+${d}` : d}</span>;
}

/** One cell: the scale, the golden value (ring) and each run's value (dots). */
function Strip({ field, topic }: { field: RiceField; topic: TopicRice }) {
  const scale = SCALES[field];
  const golden = stepOf(field, topic.golden[field]);
  const counts = new Map<number, number>();
  for (const v of topic.values[field]) if (v !== null) counts.set(stepOf(field, v), (counts.get(stepOf(field, v)) ?? 0) + 1);
  const missing = topic.values[field].filter((v) => v === null).length;
  const mode = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const distance = mode ? Math.min(2, Math.abs(mode[0] - golden)) : 2;
  const total = topic.values[field].length;

  return (
    <td className={`px-3 py-2 ${TONE[distance]}`}>
      <div className="flex items-center gap-1.5">
        {scale.map((s, i) => {
          const count = counts.get(i) ?? 0;
          return (
            <span key={s.value} className="relative flex h-6 w-6 items-center justify-center" title={`${s.label} : ${count}/${total} essai${total > 1 ? "s" : ""}${i === golden ? " · référence" : ""}`}>
              <span className={`absolute inset-0.5 rounded-full ${i === golden ? "ring-2 ring-zinc-900 dark:ring-zinc-100" : ""}`} />
              {count > 0 ? (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-zinc-800 px-1 text-[9px] font-bold text-white dark:bg-zinc-200 dark:text-zinc-900" style={{ opacity: 0.45 + 0.55 * (count / total) }}>
                  {count > 1 ? count : ""}
                </span>
              ) : (
                <span className="h-1 w-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
              )}
            </span>
          );
        })}
        {missing > 0 && <span className="ml-1 text-[10px] text-zinc-400">{missing} absent{missing > 1 ? "s" : ""}</span>}
      </div>
    </td>
  );
}

export default function QualityDashboard({ runs, production, llmConfigured }: { runs: EvalRun[]; production: ProductionStats; llmConfigured: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const finished = runs.filter((r) => r.status === "succeeded" && r.result);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = finished.find((r) => r.id === selectedId) ?? finished[0] ?? null;
  const previous = selected ? finished[finished.indexOf(selected) + 1] : undefined;
  const running = runs.find((r) => r.status === "running");
  const failed = runs[0]?.status === "failed" ? runs[0] : null;

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [running, router]);

  const launch = (count: number) =>
    start(async () => {
      const outcome = await startRiceEval(count).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
      setError(outcome.ok ? null : outcome.error);
      router.refresh();
    });

  const result = selected?.result ?? null;
  const prev = previous?.result ?? undefined;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Impact, confiance et effort face au jeu de référence</h2>
          <p className="text-sm text-zinc-500">
            {running
              ? `Évaluation en cours : ${running.runs} essais avec ${running.model}…`
              : llmConfigured
                ? "Chaque essai rejoue l'analyse des 45 demandes de démo (environ 3 appels au modèle)."
                : "Sans clé LLM, l'analyse par règles est mesurée : elle doit être parfaite, elle a été écrite sur ces données."}
          </p>
        </div>
        {finished.length > 1 && (
          <select value={selected?.id ?? ""} onChange={(e) => setSelectedId(e.target.value)} aria-label="Évaluation affichée" className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900">
            {finished.map((r) => (
              <option key={r.id} value={r.id}>
                {date.format(new Date(r.createdAt))} · {r.model} · {r.runs} essais
              </option>
            ))}
          </select>
        )}
        {[3, 5].map((n) => (
          <button
            key={n}
            type="button"
            disabled={pending || Boolean(running)}
            onClick={() => launch(n)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-40 ${n === 3 ? "bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900" : "border border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"}`}
          >
            {running ? "En cours…" : `Lancer ${n} essais`}
          </button>
        ))}
        {(error || failed?.error) && <p className="w-full text-sm text-rose-600">{error ?? failed?.error}</p>}
      </section>

      {!result ? (
        <p className="rounded-2xl border-2 border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Aucune évaluation pour l&apos;instant. Lancez-en une ici, ou en ligne de commande : <code className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">npm run eval:rice -- --runs 5</code>
        </p>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {RICE_FIELDS.map((f) => {
              const s = result.fields[f];
              const b = prev?.fields[f];
              return (
                <div key={f} className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="text-sm font-semibold text-zinc-500">{FIELD_LABEL[f]}</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-4xl font-semibold tabular-nums">{pct(s.exact)}</span>
                    <span className="text-sm text-zinc-500">juste</span>
                    <Delta value={s.exact} before={b?.exact} />
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-zinc-500">À un cran</dt>
                      <dd className="font-semibold tabular-nums">{pct(s.withinOne)} <Delta value={s.withinOne} before={b?.withinOne} /></dd>
                    </div>
                    <div>
                      <dt className="text-xs text-zinc-500">Stabilité</dt>
                      <dd className="font-semibold tabular-nums">{pct(s.stability)} <Delta value={s.stability} before={b?.stability} /></dd>
                    </div>
                    <div>
                      <dt className="text-xs text-zinc-500">Écart moyen</dt>
                      <dd className="font-semibold tabular-nums">{s.meanSteps.toFixed(2)} cran</dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h3 className="mb-3 text-sm font-semibold">Signaux lus par le modèle</h3>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {SIGNAL_FIELDS.map((f) => (
                <div key={f}>
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-500">{SIGNAL_LABEL[f]}</span>
                    <span className="font-semibold tabular-nums">{pct(result.signals[f])}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div className="h-1.5 rounded-full bg-zinc-800 dark:bg-zinc-200" style={{ width: pct(result.signals[f]) }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-zinc-500">L&apos;impact découle de « bloquant », « fréquence » et « portée » ; la confiance de la clarté, de la concordance et du nombre d&apos;entreprises.</p>
          </section>

          <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-zinc-100 px-5 py-3 text-xs text-zinc-500 dark:border-zinc-800">
              <h3 className="mr-auto text-sm font-semibold text-zinc-900 dark:text-zinc-100">Écarts par besoin</h3>
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded-full ring-2 ring-zinc-900 dark:ring-zinc-100" /> référence
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-zinc-800 dark:bg-zinc-200" /> réponses (nombre d&apos;essais)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-emerald-100" /> juste <span className="h-3 w-3 rounded bg-amber-100" /> 1 cran <span className="h-3 w-3 rounded bg-rose-100" /> 2 crans ou plus
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-zinc-500">
                  <tr>
                    <th className="px-5 py-2 font-medium">Besoin</th>
                    {RICE_FIELDS.map((f) => (
                      <th key={f} className="px-3 py-2 font-medium">
                        {FIELD_LABEL[f]}
                        <div className="mt-0.5 flex gap-1.5 font-normal text-zinc-400">
                          {SCALES[f].map((s) => (
                            <span key={s.value} className="w-6 truncate text-center text-[9px]">
                              {f === "impact" ? s.value.toLocaleString("fr-FR") : s.label}
                            </span>
                          ))}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {result.topics.map((t) => (
                    <tr key={t.topic}>
                      <td className="px-5 py-2 font-medium">{t.label}</td>
                      {RICE_FIELDS.map((f) => (
                        <Strip key={f} field={f} topic={t} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-zinc-100 px-5 py-2 text-xs text-zinc-400 dark:border-zinc-800">
              {result.model} · {result.runs} essais · {Math.round(result.durationMs / 1000)} s{result.inputTokens + result.outputTokens > 0 && ` · ${result.inputTokens + result.outputTokens} tokens`}
              {prev && " · écarts comparés à l'évaluation précédente"}. Le jeu de référence est dans app/issues/_lib/simulated-data.ts (GOLDEN_RICE).
            </p>
          </section>
        </>
      )}

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <h3 className="text-sm font-semibold">En production : ce que corrige le PO</h3>
        <p className="mb-4 text-xs text-zinc-500">
          Sur {production.evolutions} évolution{production.evolutions > 1 ? "s" : ""}. Une valeur souvent corrigée est une valeur où le modèle se trompe.
          {production.withSignals < production.evolutions && ` ${production.evolutions - production.withSignals} ont été analysées avant les signaux.`}
        </p>
        <div className="grid grid-cols-2 gap-6 md:grid-cols-5">
          {(["reach", "impact", "confidence", "effort"] as const).map((f) => {
            const share = production.evolutions ? production.edited[f] / production.evolutions : 0;
            return (
              <div key={f}>
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-500">{f === "reach" ? "Reach" : FIELD_LABEL[f]}</span>
                  <span className="font-semibold tabular-nums">
                    {production.edited[f]} · {pct(share)}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div className="h-1.5 rounded-full bg-amber-500" style={{ width: pct(share) }} />
                </div>
              </div>
            );
          })}
          <div>
            <div className="text-xs text-zinc-500">Confiance des évolutions</div>
            <div className="mt-1.5 flex h-10 items-end gap-1.5">
              {production.confidence.map((c) => {
                const max = Math.max(1, ...production.confidence.map((x) => x.count));
                return (
                  <div key={c.value} className="flex flex-1 flex-col items-center gap-0.5" title={`${pct(c.value)} : ${c.count}`}>
                    <div className="w-full rounded-t bg-zinc-800 dark:bg-zinc-200" style={{ height: `${Math.max(2, (c.count / max) * 28)}px` }} />
                    <span className="text-[10px] text-zinc-400">{pct(c.value)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
