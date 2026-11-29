"use client";

import { useMemo, useState } from "react";
import { PRICES, PRICES_CHECKED_AT, PRICES_SOURCE, costOf } from "@/lib/llm-pricing";
import { USAGE_LABELS, type LlmCallRecord, type LlmUsageKind } from "@/lib/llm-usage-shared";
import { aggregate } from "../_lib/aggregate";

const PERIODS = [
  { days: 1, label: "24 h" },
  { days: 7, label: "7 jours" },
  { days: 30, label: "30 jours" },
] as const;

const UNIT: Record<LlmUsageKind, string> = {
  triage: "par feedback trié",
  analysis: "par feedback analysé",
  grouping: "par feedback regroupé",
  rice: "par évolution estimée",
  effort: "par évolution estimée",
  alignment: "par évolution évaluée",
  user_stories: "par story",
  user_stories_review: "par story relue",
  configuration: "par message",
  eval_triage: "par feedback rejoué",
  eval_analysis: "par feedback rejoué",
  eval_grouping: "par feedback regroupé",
  eval_rice: "par besoin estimé",
  eval_effort: "par besoin estimé",
};

const int = new Intl.NumberFormat("fr-FR");
const when = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dayLabel = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });

/** Dollars with enough digits for tiny amounts: 0,0012 $. */
function usd(value: number | null): string {
  if (value === null) return "—";
  if (value === 0) return "0 $";
  const digits = value >= 1 ? 2 : value >= 0.01 ? 3 : value >= 0.0001 ? 5 : 7;
  return `${value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: digits })} $`;
}
const tokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M` : n >= 10_000 ? `${Math.round(n / 1000)} k` : int.format(n));

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="text-sm text-zinc-500">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-zinc-400">{hint}</div>}
    </div>
  );
}

export default function CostsDashboard({ calls, now }: { calls: LlmCallRecord[]; now: number }) {
  const [days, setDays] = useState<number>(7);
  const [hover, setHover] = useState<number | null>(null);
  const inPeriod = useMemo(() => calls.filter((c) => new Date(c.startedAt).getTime() >= now - days * 24 * 60 * 60 * 1000), [calls, days, now]);
  const { total, byUsage, byModel, byDay } = useMemo(() => aggregate(inPeriod, days === 1 ? 1 : days, now), [inPeriod, days, now]);
  const maxDay = Math.max(...byDay.map((d) => d.cost), 0.000001);
  const maxUsage = Math.max(...byUsage.map((u) => u.cost), 0.000001);
  const unknownModels = [...new Set(inPeriod.map((c) => c.model))].filter((m) => !PRICES[m]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <div role="radiogroup" aria-label="Période" className="inline-flex rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              role="radio"
              aria-checked={days === p.days}
              onClick={() => setDays(p.days)}
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${days === p.days ? "bg-white font-semibold shadow-sm dark:bg-zinc-700" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {unknownModels.length > 0 && <span className="text-xs text-amber-700 dark:text-amber-400">Prix inconnu pour {unknownModels.join(", ")} : coût non compté.</span>}
      </div>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Coût" value={usd(total.cost)} hint={`${days === 1 ? "sur 24 h" : `sur ${days} jours`}`} />
        <Kpi label="Appels" value={int.format(total.calls)} hint={total.failures ? `${total.failures} échec${total.failures > 1 ? "s" : ""} (${Math.round((total.failures / total.calls) * 100)} %)` : "aucun échec"} />
        <Kpi label="Tokens" value={tokens(total.inputTokens + total.outputTokens)} hint={`${tokens(total.inputTokens)} en entrée · ${tokens(total.outputTokens)} en sortie`} />
        <Kpi label="Durée moyenne" value={total.calls ? `${(total.durationMs / total.calls / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s` : "—"} hint="par appel" />
      </section>

      {days > 1 && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
          <h2 className="mb-4 font-semibold">Coût par jour</h2>
          <div className="relative flex h-40 items-end gap-1" onMouseLeave={() => setHover(null)}>
            {byDay.map((d, i) => (
              <div key={d.day} className="flex h-full flex-1 flex-col justify-end" onMouseEnter={() => setHover(i)}>
                <div
                  className={`w-full rounded-t-[4px] transition-colors ${hover === i ? "bg-zinc-900 dark:bg-zinc-100" : "bg-zinc-400 dark:bg-zinc-500"}`}
                  style={{ height: d.cost > 0 ? `${Math.max(3, (d.cost / maxDay) * 100)}%` : "1px" }}
                />
              </div>
            ))}
            {hover !== null && (
              <div className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900">
                {dayLabel.format(byDay[hover]!.day)} · {usd(byDay[hover]!.cost)} · {byDay[hover]!.calls} appel{byDay[hover]!.calls > 1 ? "s" : ""}
              </div>
            )}
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-zinc-400">
            <span>{dayLabel.format(byDay[0]!.day)}</span>
            <span>aujourd&apos;hui</span>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="border-b border-zinc-100 px-5 py-3 font-semibold dark:border-zinc-800">Par usage</h2>
        {byUsage.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-zinc-500">Aucun appel au modèle sur cette période.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Usage</th>
                  <th className="px-3 py-2 text-right font-medium">Appels</th>
                  <th className="px-3 py-2 text-right font-medium">Tokens entrée / sortie</th>
                  <th className="px-3 py-2 text-right font-medium">Durée moy.</th>
                  <th className="px-3 py-2 font-medium">Coût</th>
                  <th className="px-5 py-2 text-right font-medium">Coût unitaire</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {byUsage.map((u) => (
                  <tr key={u.usage}>
                    <td className="px-5 py-2.5 font-medium">{USAGE_LABELS[u.usage]}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {int.format(u.calls)}
                      {u.failures > 0 && <span className="ml-1 text-xs text-rose-600">· {u.failures} échec{u.failures > 1 ? "s" : ""}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-zinc-600 dark:text-zinc-400">
                      {tokens(u.inputTokens)} / {tokens(u.outputTokens)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-zinc-600 dark:text-zinc-400">{(u.durationMs / u.calls / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-24 rounded-full bg-zinc-100 dark:bg-zinc-800">
                          <div className="h-1.5 rounded-full bg-zinc-800 dark:bg-zinc-200" style={{ width: `${(u.cost / maxUsage) * 100}%` }} />
                        </div>
                        <span className="font-semibold tabular-nums">{usd(u.unpriced === u.calls ? null : u.cost)}</span>
                      </div>
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums">
                      {u.items > 0 && u.unpriced < u.calls ? (
                        <>
                          <span className="font-semibold">{usd(u.cost / u.items)}</span> <span className="text-xs text-zinc-500">{UNIT[u.usage]}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
          <h2 className="border-b border-zinc-100 px-5 py-3 font-semibold dark:border-zinc-800">Derniers appels</h2>
          <div className="max-h-[28rem] overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-white text-xs text-zinc-500 dark:bg-zinc-950">
                <tr>
                  <th className="px-5 py-2 font-medium">Début</th>
                  <th className="px-3 py-2 font-medium">Usage</th>
                  <th className="px-3 py-2 font-medium">Modèle</th>
                  <th className="px-3 py-2 text-right font-medium">Tokens</th>
                  <th className="px-3 py-2 text-right font-medium">Durée</th>
                  <th className="px-5 py-2 text-right font-medium">Coût</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {inPeriod.slice(0, 50).map((c, i) => (
                  <tr key={`${c.startedAt}-${i}`} className={c.success ? "" : "bg-rose-50/60 dark:bg-rose-950/20"}>
                    <td className="whitespace-nowrap px-5 py-2 text-zinc-600 dark:text-zinc-400">{when.format(new Date(c.startedAt))}</td>
                    <td className="px-3 py-2">
                      {USAGE_LABELS[c.usage]}
                      {!c.success && <div className="max-w-xs truncate text-xs text-rose-600" title={c.error ?? undefined}>{c.error}</div>}
                    </td>
                    <td className="px-3 py-2 text-xs text-zinc-500">{c.model.replace(/^groq\//, "")}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-zinc-600 dark:text-zinc-400">
                      {tokens(c.inputTokens)} / {tokens(c.outputTokens)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-zinc-600 dark:text-zinc-400">{(c.durationMs / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s</td>
                    <td className="px-5 py-2 text-right tabular-nums">{usd(costOf(c.model, c))}</td>
                  </tr>
                ))}
                {inPeriod.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-zinc-500">
                      Aucun appel sur cette période.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex flex-col gap-6">
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h2 className="mb-3 font-semibold">Par modèle</h2>
            {byModel.length === 0 ? (
              <p className="text-sm text-zinc-500">—</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {byModel.map((m) => (
                  <li key={m.model} className="flex justify-between gap-3">
                    <span className="truncate text-zinc-600 dark:text-zinc-400">{m.model.replace(/^groq\//, "")}</span>
                    <span className="tabular-nums">
                      {int.format(m.calls)} · <span className="font-semibold">{usd(m.unpriced === m.calls ? null : m.cost)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm dark:border-zinc-800 dark:bg-zinc-950">
            <h2 className="mb-3 font-semibold">Grille tarifaire</h2>
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="pb-1 font-medium">$ / million de tokens</th>
                  <th className="pb-1 text-right font-medium">Entrée</th>
                  <th className="pb-1 text-right font-medium">Cache</th>
                  <th className="pb-1 text-right font-medium">Sortie</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(PRICES).map(([model, p]) => (
                  <tr key={model}>
                    <td className="py-0.5 text-zinc-600 dark:text-zinc-400">{model.replace(/^groq\//, "")}</td>
                    <td className="py-0.5 text-right tabular-nums">{p.input}</td>
                    <td className="py-0.5 text-right tabular-nums">{p.cachedInput ?? "—"}</td>
                    <td className="py-0.5 text-right tabular-nums">{p.output}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-zinc-400">
              Vérifiée le {PRICES_CHECKED_AT} · {PRICES_SOURCE}. À modifier dans lib/llm-pricing.ts.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
