"use client";

import EmptyState from "@/app/components/EmptyState";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  CONFIDENCE_SCALE,
  EFFORT_SCALE,
  IMPACT_SCALE,
} from "@/app/evolutions/_lib/rice";
import {
  evaluateCurrentVersion,
  replayWithCurrentRules,
} from "../../eval-actions";
import {
  canReplay,
  describeChanges,
  METRIC_HINTS,
  METRIC_LABELS,
  METRICS,
  notches,
  type AnalysisEvalRun,
  type Fingerprint,
  type Metric,
  type NeedResult,
} from "@/app/quality/_lib/analysis/version-eval-shared";

/*
 * Qualité → Regroupement / RICE → Évaluations: the error rates of one function,
 * version by version (lower = better), with the spread between runs; what
 * changed at each version; the details per need against the previous version.
 * An evaluation still runs the grouping and the RICE together: each tab reads
 * its own metrics of the same runs.
 */

export type EvalFocus = "grouping" | "rice" | "effort";
const FOCUS_METRICS: Record<EvalFocus, Metric[]> = {
  grouping: ["grouping", "reach"],
  rice: ["impact", "confidence"],
  effort: ["effort"],
};
/** The values of each need shown in the detail table. */
const FOCUS_FIELDS: Record<EvalFocus, ("impact" | "confidence" | "effort")[]> = {
  grouping: [],
  rice: ["impact", "confidence"],
  effort: ["effort"],
};
/** A metric keeps its color whatever the tab (fixed order of METRICS). */
const colorOf = (m: Metric) => SERIES[METRICS.indexOf(m)];

interface Props {
  focus: EvalFocus;
  evals: AnalysisEvalRun[];
  current: { fingerprint: Fingerprint; versionKey: string };
  llmConfigured: boolean;
}

const pct = (n: number) => `${Math.round(n * 100)} %`;
const dateTime = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const tokens = new Intl.NumberFormat("fr-FR");
const MODE_LABEL = {
  llm: "avec le modèle",
  rules: "sans LLM (mots-clés)",
  replay: "rejeu sans LLM",
} as const;

/** One point per version: its latest finished evaluation. */
function pointsOf(evals: AnalysisEvalRun[]) {
  const byVersion = new Map<number, AnalysisEvalRun>();
  for (const e of evals)
    if (e.status === "succeeded" && e.result) byVersion.set(e.versionNumber, e);
  return [...byVersion.values()].sort(
    (a, b) => a.versionNumber - b.versionNumber,
  );
}

export default function VersionEvals({ focus, evals, current, llmConfigured }: Props) {
  const metrics = FOCUS_METRICS[focus];
  const router = useRouter();
  const [runs, setRuns] = useState(3);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const points = useMemo(() => pointsOf(evals), [evals]);
  const [selected, setSelected] = useState<number | null>(null);
  const running = evals.find((e) => e.status === "running");
  const lastFailed = [...evals].reverse().find((e) => e.status !== "running");

  // While an evaluation runs in the background, refresh the page now and then.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [running, router]);

  const evaluated = evals.find(
    (e) => e.versionKey === current.versionKey && e.status === "succeeded",
  );
  const lastPoint = points.at(-1) ?? null;
  // The latest evaluation whose answers fit the current schemas, catalog and messages.
  const replayable = [...evals]
    .reverse()
    .find(
      (e) =>
        e.status === "succeeded" &&
        e.mode !== "replay" &&
        canReplay(e.fingerprint, current.fingerprint),
    );
  const replayUseful =
    focus === "rice" &&
    replayable &&
    (replayable.fingerprint.rulesVersion !== current.fingerprint.rulesVersion ||
      replayable.fingerprint.goldenNeeds !== current.fingerprint.goldenNeeds);

  const act = (
    fn: () => Promise<
      { ok: true; versionNumber: number } | { ok: false; error: string }
    >,
    success: (v: number) => string,
  ) =>
    start(async () => {
      const r = await fn().catch(() => ({
        ok: false as const,
        error: "La demande a échoué. Réessayez.",
      }));
      setMessage(
        r.ok
          ? { text: success(r.versionNumber), error: false }
          : { text: r.error, error: true },
      );
      if (r.ok) setSelected(r.versionNumber);
      router.refresh();
    });

  const shown = points.find((p) => p.versionNumber === selected) ?? lastPoint;
  const previous = shown ? (points[points.indexOf(shown) - 1] ?? null) : null;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">
            Version actuelle :{" "}
            {evaluated ? (
              <span>V{evaluated.versionNumber}</span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400">
                nouvelle version, pas encore évaluée
              </span>
            )}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {modelsLine(current.fingerprint)}{" "}
            · calcul v{current.fingerprint.rulesVersion}
          </p>
          {!evaluated && lastPoint && (
            <ul className="mt-2 list-inside list-disc text-sm text-zinc-600 dark:text-zinc-400">
              {describeChanges(lastPoint.fingerprint, current.fingerprint).map(
                (c) => (
                  <li key={c}>
                    {c} depuis V{lastPoint.versionNumber}
                  </li>
                ),
              )}
            </ul>
          )}
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <label className="text-sm text-zinc-500" htmlFor="eval-runs">
              Essais
            </label>
            <select
              id="eval-runs"
              value={runs}
              onChange={(e) => setRuns(Number(e.target.value))}
              className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              {[1, 3, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={pending || Boolean(running)}
              onClick={() =>
                act(
                  () => evaluateCurrentVersion(runs),
                  (v) =>
                    `Évaluation de V${v} lancée : elle tourne en arrière-plan, la courbe se mettra à jour.`,
                )
              }
              className="rounded-md bg-zinc-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              Évaluer la version actuelle
            </button>
          </div>
          {replayable && focus === "rice" && (
            <button
              type="button"
              disabled={pending || Boolean(running) || !replayUseful}
              onClick={() =>
                act(
                  () => replayWithCurrentRules(replayable.id),
                  (v) => `Rejeu terminé : V${v}, sans appel au modèle.`,
                )
              }
              title={
                replayUseful
                  ? `Reprend les réponses du modèle de V${replayable.versionNumber}, recalculées avec les règles actuelles`
                  : "Le calcul et les valeurs attendues n'ont pas changé depuis la dernière évaluation"
              }
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              Rejouer V{replayable.versionNumber} avec le calcul actuel
            </button>
          )}
          <p className="max-w-sm text-right text-xs text-zinc-400">
            Une évaluation mesure encore le regroupement, le RICE et
            l&apos;effort ensemble : elle met à jour les trois onglets.{" "}
            {llmConfigured
              ? `Avec le modèle : environ ${runs * 5} min (limite de débit de Groq).`
              : "Sans clé LLM : regroupement par mots-clés."}{" "}
            Ou : <code>npm run eval</code>
          </p>
        </div>
        {running && (
          <p
            role="status"
            className="w-full text-sm text-sky-700 dark:text-sky-400"
          >
            Évaluation de V{running.versionNumber} en cours ({running.runs}{" "}
            essai{running.runs > 1 ? "s" : ""}, {MODE_LABEL[running.mode]}),
            commencée à {dateTime.format(new Date(running.createdAt))}…
          </p>
        )}
        {message && (
          <p
            className={`w-full text-sm ${message.error ? "text-rose-600" : "text-emerald-700 dark:text-emerald-400"}`}
          >
            {message.text}
          </p>
        )}
        {!running && lastFailed?.status === "failed" && (
          <p className="w-full text-sm text-rose-600">
            La dernière évaluation a échoué : {lastFailed.error}
          </p>
        )}
      </section>

      {points.length === 0 ? (
        <EmptyState
          icon="quality"
          title="Aucune évaluation pour l'instant"
          description={`Lancez-en une : chaque changement de modèle, de prompt, de schéma ou de calcul deviendra un point de la courbe ${focus === "grouping" ? "du regroupement" : focus === "effort" ? "de l'effort" : "du RICE"}.`}
        />
      ) : (
        <>
          {points.length === 1 ? (
            <SingleVersion point={points[0]!} metrics={metrics} />
          ) : (
            <Chart
              metrics={metrics}
              points={points}
              selected={shown?.versionNumber ?? null}
              onSelect={setSelected}
            />
          )}
          {shown && <Detail focus={focus} metrics={metrics} point={shown} previous={previous} />}
        </>
      )}
    </div>
  );
}

const short = (model: string) =>
  model.replace(/^groq\//, "").replace(/^openai\//, "");

/** The model of the tab's function first; all three when they differ. */
function modelsLine(f: Fingerprint): string {
  const effort = f.effortModel ?? f.riceModel;
  if (f.groupingModel === f.riceModel && f.riceModel === effort) return short(f.groupingModel);
  return `regroupement ${short(f.groupingModel)} · RICE ${short(f.riceModel)} · effort ${short(effort)}`;
}

/* ---------- Chart ---------- */

const W = 960;
const H = 340;
const PAD = { left: 52, right: 190, top: 20, bottom: 40 };
const SERIES = [
  "var(--s1)",
  "var(--s2)",
  "var(--s3)",
  "var(--s4)",
  "var(--s5)",
];

function Chart({
  metrics,
  points,
  selected,
  onSelect,
}: {
  metrics: Metric[];
  points: AnalysisEvalRun[];
  selected: number | null;
  onSelect: (v: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const maxValue = Math.max(
    0.05,
    ...points.flatMap((p) => metrics.map((m) => p.result!.summary[m].max)),
  );
  // A scale whose quarters are round numbers (5, 10, 20 or 25 %).
  const top = [0.2, 0.4, 0.8, 1].find((t) => maxValue <= t) ?? 1;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) =>
    PAD.left +
    (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (Math.min(v, top) / top) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * top);
  const step = points.length > 1 ? plotW / (points.length - 1) : plotW;
  const hovered = hover !== null ? points[hover] : null;

  // Direct labels at the end of each line, pushed apart when they would overlap.
  const last = points.length - 1;
  const ends = metrics.map((m) => ({
    m,
    y: y(points[last]!.result!.summary[m].mean),
  })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++)
    if (ends[i]!.y - ends[i - 1]!.y < 16) ends[i]!.y = ends[i - 1]!.y + 16;
  // Kept inside the plot: if the stack goes below the axis, move it all up.
  const overflow = (ends.at(-1)?.y ?? 0) - (PAD.top + plotH);
  if (overflow > 0) ends.forEach((e) => (e.y -= overflow));

  return (
    <section className="viz-root relative rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <style>{`
        .viz-root { --s1:#257de0; --s2:#f47230; --s3:#00b894; --s4:#f2a600; --s5:#ee7fac; }
        @media (prefers-color-scheme: dark) { .viz-root { --s1:#338ced; --s2:#e76624; --s3:#00a888; --s4:#d28e05; --s5:#e24d8b; } }
      `}</style>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          Écart au jeu de référence, version par version
        </h2>
        <span className="text-xs text-zinc-500">
          Taux d&apos;erreur : plus bas = mieux. À un cran près compte pour
          moitié. La bande montre l&apos;écart entre les essais.
        </span>
      </div>
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-zinc-700 dark:text-zinc-300">
        {metrics.map((m) => (
          <li
            key={m}
            className="flex items-center gap-1.5"
            title={METRIC_HINTS[m]}
          >
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: colorOf(m) }}
            />
            {METRIC_LABELS[m]}
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Taux d'erreur par version : ${metrics.map((m) => METRIC_LABELS[m]).join(", ")}`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(t)}
              y2={y(t)}
              className="stroke-zinc-200 dark:stroke-zinc-800"
              strokeDasharray={t === 0 ? undefined : "3 4"}
            />
            <text
              x={PAD.left - 10}
              y={y(t) + 4}
              textAnchor="end"
              className="fill-zinc-500 text-[12px] tabular-nums"
            >
              {pct(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) => (
          <text
            key={p.id}
            x={x(i)}
            y={H - 14}
            textAnchor="middle"
            className={`text-[12px] ${p.versionNumber === selected ? "fill-zinc-900 font-semibold dark:fill-zinc-100" : "fill-zinc-500"}`}
          >
            V{p.versionNumber}
          </text>
        ))}
        {hovered && (
          <line
            x1={x(hover!)}
            x2={x(hover!)}
            y1={PAD.top}
            y2={PAD.top + plotH}
            className="stroke-zinc-300 dark:stroke-zinc-700"
          />
        )}
        {metrics.map((m) => {
          const band =
            points.length > 1
              ? `${points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.result!.summary[m].max)}`).join(" ")} ${[
                  ...points,
                ]
                  .map((p, i) => ({ p, i }))
                  .reverse()
                  .map(({ p, i }) => `L${x(i)},${y(p.result!.summary[m].min)}`)
                  .join(" ")} Z`
              : null;
          const line = points
            .map(
              (p, i) =>
                `${i ? "L" : "M"}${x(i)},${y(p.result!.summary[m].mean)}`,
            )
            .join(" ");
          return (
            <g key={m}>
              {band && <path d={band} fill={colorOf(m)} opacity={0.12} />}
              <path
                d={line}
                fill="none"
                stroke={colorOf(m)}
                strokeWidth={2}
                strokeLinejoin="round"
              />
              {points.map((p, i) => (
                <circle
                  key={p.id}
                  cx={x(i)}
                  cy={y(p.result!.summary[m].mean)}
                  r={4.5}
                  fill={colorOf(m)}
                  className="stroke-white dark:stroke-zinc-950"
                  strokeWidth={2}
                />
              ))}
            </g>
          );
        })}
        {ends.map(({ m, y: ly }) => (
          <text
            key={m}
            x={x(last) + 12}
            y={ly + 4}
            className="fill-zinc-700 text-[12px] dark:fill-zinc-300"
          >
            <tspan fill={colorOf(m)}>●</tspan> {METRIC_LABELS[m]}{" "}
            {pct(points[last]!.result!.summary[m].mean)}
          </text>
        ))}
        {/* Hit targets: a whole column per version, wider than the marks. */}
        {points.map((p, i) => (
          <rect
            key={p.id}
            x={x(i) - Math.max(18, step / 2)}
            y={PAD.top}
            width={Math.max(36, step)}
            height={plotH + 24}
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onClick={() => onSelect(p.versionNumber)}
          >
            <title>{`V${p.versionNumber}`}</title>
          </rect>
        ))}
      </svg>
      {hovered && (
        <Tooltip
          metrics={metrics}
          point={hovered}
          previous={points[hover! - 1] ?? null}
          left={(x(hover!) / W) * 100}
        />
      )}
    </section>
  );
}

/** One version only: no line to draw yet, a bar per error rate (min–max of the runs as a thin mark). */
function SingleVersion({ point, metrics }: { point: AnalysisEvalRun; metrics: Metric[] }) {
  const summary = point.result!.summary;
  return (
    <section className="viz-root rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <style>{`
        .viz-root { --s1:#257de0; --s2:#f47230; --s3:#00b894; --s4:#f2a600; --s5:#ee7fac; }
        @media (prefers-color-scheme: dark) { .viz-root { --s1:#338ced; --s2:#e76624; --s3:#00a888; --s4:#d28e05; --s5:#e24d8b; } }
      `}</style>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          Écart au jeu de référence · V{point.versionNumber}
        </h2>
        <span className="text-xs text-zinc-500">
          Taux d&apos;erreur : 0 % = identique à la référence, à un cran près
          compte pour moitié. La courbe apparaîtra à la prochaine version
          évaluée.
        </span>
      </div>
      <ul className="flex flex-col gap-3">
        {metrics.map((m) => {
          const { mean, min, max } = summary[m];
          return (
            <li
              key={m}
              className="grid grid-cols-[8rem_minmax(0,1fr)_3.5rem] items-center gap-3 text-sm"
              title={METRIC_HINTS[m]}
            >
              <span className="text-zinc-700 dark:text-zinc-300">
                {METRIC_LABELS[m]}
              </span>
              <span className="relative h-3 rounded-full bg-zinc-100 dark:bg-zinc-900">
                <span
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${Math.min(1, mean) * 100}%`,
                    background: colorOf(m),
                  }}
                />
                {max > min && (
                  // The spread between the runs.
                  <span
                    className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-zinc-900/60 dark:bg-white/60"
                    style={{
                      left: `${min * 100}%`,
                      width: `${(max - min) * 100}%`,
                    }}
                  />
                )}
              </span>
              <span className="text-right font-semibold tabular-nums">
                {pct(mean)}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-zinc-500">
        {point.runs} essai{point.runs > 1 ? "s" : ""}
        {point.runs > 1
          ? " · le trait sur une barre montre l'écart entre le meilleur et le pire essai"
          : ""}{" "}
        · le détail besoin par besoin est ci-dessous.
      </p>
    </section>
  );
}

function Tooltip({
  metrics,
  point,
  previous,
  left,
}: {
  metrics: Metric[];
  point: AnalysisEvalRun;
  previous: AnalysisEvalRun | null;
  left: number;
}) {
  return (
    <div
      className="pointer-events-none absolute top-16 z-10 w-72 rounded-lg border border-zinc-200 bg-white p-3 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
      style={{ left: `clamp(0px, calc(${left}% - 9rem), calc(100% - 18rem))` }}
    >
      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
        V{point.versionNumber} · {dateTime.format(new Date(point.createdAt))}
      </div>
      <ul className="mt-1 list-inside list-disc text-zinc-600 dark:text-zinc-400">
        {describeChanges(previous?.fingerprint ?? null, point.fingerprint).map(
          (c) => (
            <li key={c}>{c}</li>
          ),
        )}
      </ul>
      <table className="mt-2 w-full tabular-nums">
        <tbody>
          {metrics.map((m) => (
            <tr key={m}>
              <td className="text-zinc-500">{METRIC_LABELS[m]}</td>
              <td className="text-right font-semibold text-zinc-900 dark:text-zinc-100">
                {pct(point.result!.summary[m].mean)}
              </td>
              <td className="pl-2 text-right text-zinc-400">
                {point.runs > 1 &&
                  `${pct(point.result!.summary[m].min)}–${pct(point.result!.summary[m].max)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 text-zinc-500">
        {point.runs} essai{point.runs > 1 ? "s" : ""} · {MODE_LABEL[point.mode]}
        {point.inputTokens + point.outputTokens > 0 &&
          ` · ${tokens.format(point.inputTokens + point.outputTokens)} tokens`}
      </div>
    </div>
  );
}

/* ---------- Details of a version ---------- */

const SCALE = {
  impact: IMPACT_SCALE,
  confidence: CONFIDENCE_SCALE,
  effort: EFFORT_SCALE,
} as const;
type Field = keyof typeof SCALE;
const FIELD_TITLES: Record<Field, string> = { impact: "Impact", confidence: "Confiance", effort: "Effort" };
const label = (field: Field, v: number | null) =>
  v === null
    ? "—"
    : (SCALE[field].find((s) => s.value === v)?.label ?? String(v));

/** The most frequent value over the runs (null = not found in most runs). */
function mode<T>(values: T[]): T | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function Detail({
  focus,
  metrics,
  point,
  previous,
}: {
  focus: EvalFocus;
  metrics: Metric[];
  point: AnalysisEvalRun;
  previous: AnalysisEvalRun | null;
}) {
  const result = point.result!;
  const before = new Map(
    (previous?.result?.needs ?? []).map((n) => [n.key, n]),
  );

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
        <h2 className="font-semibold">
          V{point.versionNumber}{" "}
          {previous ? `comparée à V${previous.versionNumber}` : ""}
        </h2>
        <span className="text-xs text-zinc-500">
          {dateTime.format(new Date(point.createdAt))} · {point.runs} essai
          {point.runs > 1 ? "s" : ""} · {MODE_LABEL[point.mode]}
          {point.durationMs
            ? ` · ${Math.round(point.durationMs / 1000)} s`
            : ""}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 px-5 py-4 sm:grid-cols-5">
        {metrics.map((m) => {
          const now = result.summary[m].mean;
          const was = previous?.result?.summary[m].mean;
          const delta =
            was === undefined ? null : Math.round((now - was) * 100);
          return (
            <div key={m} title={METRIC_HINTS[m]}>
              <div className="text-xs text-zinc-500">{METRIC_LABELS[m]}</div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums">
                  {pct(now)}
                </span>
                {delta !== null && delta !== 0 && (
                  // Lower is better: a drop of the error is good news.
                  <span
                    className={`text-xs font-semibold ${delta < 0 ? "text-emerald-600" : "text-rose-600"}`}
                  >
                    {delta > 0 ? `+${delta}` : delta} pt
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="overflow-x-auto border-t border-zinc-100 dark:border-zinc-800">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs text-zinc-500 dark:bg-zinc-900/50">
            <tr>
              <th className="px-5 py-2 font-medium">Besoin de référence</th>
              {focus === "grouping" && (
                <th className="px-3 py-2 font-medium">Demandes trouvées</th>
              )}
              {FOCUS_FIELDS[focus].map((field) => (
                <th key={field} className="px-3 py-2 font-medium">
                  {FIELD_TITLES[field]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.needs.map((need) => (
              <NeedRow
                key={need.key}
                focus={focus}
                need={need}
                previous={before.get(need.key) ?? null}
              />
            ))}
          </tbody>
        </table>
      </div>

      {focus === "grouping" && result.mistakes.length > 0 && (
        <details className="border-t border-zinc-100 px-5 py-3 text-sm dark:border-zinc-800">
          <summary className="cursor-pointer font-medium">
            Erreurs de regroupement du premier essai ({result.mistakes.length})
          </summary>
          <ul className="mt-2 list-inside list-disc text-zinc-600 dark:text-zinc-400">
            {result.mistakes.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function NeedRow({
  focus,
  need,
  previous,
}: {
  focus: EvalFocus;
  need: NeedResult;
  previous: NeedResult | null;
}) {
  const requests = mode(need.runs.map((r) => r.requests));
  const split = Math.max(...need.runs.map((r) => r.evolutions));
  return (
    <tr className="border-t border-zinc-100 dark:border-zinc-800">
      <td className="px-5 py-2 font-medium">{need.label}</td>
      {focus === "grouping" && (
      <td
        className={`px-3 py-2 tabular-nums ${requests === need.expectedRequests ? "" : "text-rose-600"}`}
      >
        {requests ?? "—"} / {need.expectedRequests}
        {split > 1 && (
          <span className="ml-1 text-xs text-amber-600">coupé en {split}</span>
        )}
      </td>
      )}
      {FOCUS_FIELDS[focus].map((field) => {
        const now = mode(need.runs.map((r) => r[field]));
        const was = previous
          ? mode(previous.runs.map((r) => r[field]))
          : undefined;
        const gap =
          now === null || now === undefined
            ? null
            : notches(field, now, need.golden[field]);
        const ok = gap === 0;
        const close = gap === 1;
        const stable = need.runs.every((r) => r[field] === now);
        return (
          <td
            key={field}
            className="px-3 py-2"
            title={`Référence : ${label(field, need.golden[field])}${stable ? "" : ` · essais : ${need.runs.map((r) => label(field, r[field])).join(", ")}`}`}
          >
            {was !== undefined && was !== now && (
              <span className="text-zinc-400">{label(field, was)} → </span>
            )}
            {gap === null ? (
              // Not found: counted in Regroupement and Reach (other tab), not here.
              <span className="text-zinc-400">non trouvé</span>
            ) : (
              <span
                className={
                  ok
                    ? "text-emerald-700 dark:text-emerald-400"
                    : close
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-rose-600"
                }
              >
                {label(field, now)}{" "}
                {ok
                  ? "✓"
                  : close
                    ? `≈ (réf. ${label(field, need.golden[field])})`
                    : `✗ (réf. ${label(field, need.golden[field])})`}
              </span>
            )}
            {!stable && (
              <span className="ml-1 text-xs text-amber-600">instable</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}
