"use client";

import { useEffect, useRef, useState } from "react";
import {
  INDICATOR_LABELS,
  INDICATORS,
  MAX_NOTCHES,
  rollingTimeline,
  type Indicator,
  type TimelineDay,
} from "../../_lib/analysis/corrections-analysis";

/*
 * Corrections of the PO over 60 days, one line per RICE indicator and the
 * alignment, weighted by their size (notches), summed over 7 rolling days so
 * the lines show a trend rather than daily spikes.
 */

const W = 960;
const H = 260;
const PAD = { left: 8, right: 40, top: 16, bottom: 26 };
const SERIES = [
  "var(--s1)",
  "var(--s2)",
  "var(--s3)",
  "var(--s4)",
  "var(--s5)",
];
/** An indicator keeps its color whatever the tab. */
const colorOf = (k: Indicator) => SERIES[INDICATORS.indexOf(k)];
// The days are UTC midnights of Paris dates (corrections-analysis.ts): formatted in UTC.
const dayLabel = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

const WINDOW = 7;

export default function CorrectionsTimeline({
  days: daily,
  indicators = INDICATORS,
  title = "Corrections du RICE dans le temps",
}: {
  days: TimelineDay[];
  /** The lines shown (Qualité → RICE: reach, impact, confidence, strategy; → Effort: effort). */
  indicators?: readonly Indicator[];
  title?: string;
}) {
  // Summed over 7 rolling days: a trend instead of daily spikes.
  const days = rollingTimeline(daily, WINDOW);
  const [hover, setHover] = useState<number | null>(null);
  const [info, setInfo] = useState(false);
  const infoRef = useRef<HTMLDivElement>(null);
  // The explanation closes on a click elsewhere, or Escape.
  useEffect(() => {
    if (!info) return;
    const onDown = (event: MouseEvent) =>
      !infoRef.current?.contains(event.target as Node) && setInfo(false);
    const onKey = (event: KeyboardEvent) =>
      event.key === "Escape" && setInfo(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [info]);
  const n = days.length;
  const max = Math.max(
    2,
    ...days.flatMap((d) => indicators.map((k) => d.values[k])),
  );
  const top = Math.ceil(max / 2) * 2;
  const x = (i: number) =>
    PAD.left + (i / (n - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / top);
  const total = daily.reduce(
    (sum, d) => sum + indicators.reduce((s, k) => s + d.values[k], 0),
    0,
  );
  const hovered = hover !== null ? days[hover]! : null;

  return (
    <section
      aria-labelledby="timeline-title"
      className="viz-root relative rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <style>{`
        .viz-root { --s1:#257de0; --s2:#f47230; --s3:#00b894; --s4:#f2a600; --s5:#ee7fac; }
        @media (prefers-color-scheme: dark) { .viz-root { --s1:#338ced; --s2:#e76624; --s3:#00a888; --s4:#d28e05; --s5:#e24d8b; } }
      `}</style>
      <div ref={infoRef}>
        <div className="mb-1 flex items-start justify-between gap-3">
          <div>
            <h2 id="timeline-title" className="font-semibold">
              {title}
            </h2>
            <p className="text-xs text-zinc-500">
              Crans corrigés sur 7 jours glissants, pondérés par l&apos;ampleur
              · {plural(total, "cran")} sur {n} jours
            </p>
          </div>
          <button
            type="button"
            onClick={() => setInfo((v) => !v)}
            aria-expanded={info}
            aria-controls="timeline-info"
            aria-label="Comment c'est calculé"
            title="Comment c'est calculé"
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
              info
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                : "border-zinc-300 text-zinc-500 hover:border-zinc-500 hover:text-zinc-900 dark:border-zinc-700 dark:hover:text-zinc-100"
            }`}
          >
            i
          </button>
        </div>
        {info && (
          <div
            id="timeline-info"
            role="note"
            className="absolute right-5 top-14 z-10 w-96 max-w-[calc(100%-2.5rem)] rounded-xl bg-black p-4 text-xs leading-relaxed text-zinc-200 shadow-xl ring-1 ring-white/10"
          >
            <p className="mb-2 font-semibold text-white">
              Comment c&apos;est calculé
            </p>
            <ul className="flex list-disc flex-col gap-1.5 pl-4">
              <li>
                Chaque correction compte pour l&apos;écart entre la valeur de
                l&apos;agent et celle du PO, en crans de son échelle : Moyen →
                Fort = 1, Faible → Massif = 3, S → XL = 3. Au plus {MAX_NOTCHES}{" "}
                crans par correction.
              </li>
              <li>
                Une valeur que l&apos;agent n&apos;avait pas précisée (« non
                précisé », stratégie non évaluée) compte pour 1.
              </li>
              <li>
                Reach : doubler ou diviser par deux = 1 cran, ×4 = 2, ×8 ou plus
                = 3. Remplacer le nombre de demandes par un chiffre = 1.
              </li>
              <li>
                Les signaux corrigés dans le test A/B comptent pour
                l&apos;indicateur qu&apos;ils alimentent : blocage, fréquence et
                portée pour l&apos;Impact ; clarté et accord pour la Confiance.
              </li>
              <li>
                Seule la dernière décision du PO sur une valeur compte, à sa
                date. Une correction annulée (retour à l&apos;agent, ou valeur
                de l&apos;agent reprise) ne compte pas.
              </li>
              <li>
                Chaque point additionne les {WINDOW} derniers jours : la courbe
                montre la tendance plutôt que les pics d&apos;un jour. Si elle
                baisse, l&apos;agent est moins corrigé.
              </li>
            </ul>
          </div>
        )}
      </div>

      <ul className="mb-2 mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-zinc-700 dark:text-zinc-300">
        {indicators.map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: colorOf(k) }}
            />
            {INDICATOR_LABELS[k]}
          </li>
        ))}
      </ul>

      <div className="relative" onMouseLeave={() => setHover(null)}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label={`Crans corrigés sur 7 jours glissants, par indicateur, sur ${n} jours ; ${total} au total`}
        >
          {[0, top / 2, top].map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className="stroke-zinc-100 dark:stroke-zinc-800"
                strokeDasharray={t === 0 ? undefined : "3 4"}
              />
              <text
                x={W - PAD.right + 6}
                y={y(t) + 4}
                className="fill-zinc-400 text-[11px] tabular-nums"
              >
                {t}
              </text>
            </g>
          ))}
          {hover !== null && (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={PAD.top}
              y2={H - PAD.bottom}
              className="stroke-zinc-300 dark:stroke-zinc-600"
            />
          )}
          {indicators.map((k) => (
            <path
              key={k}
              d={days
                .map(
                  (d, i) =>
                    `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.values[k]).toFixed(1)}`,
                )
                .join(" ")}
              fill="none"
              stroke={colorOf(k)}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {hover !== null &&
            indicators.map((k) => (
              <circle
                key={k}
                cx={x(hover)}
                cy={y(days[hover]!.values[k])}
                r={4}
                fill={colorOf(k)}
                className="stroke-white dark:stroke-zinc-950"
                strokeWidth={2}
              />
            ))}
          {[0, 15, 30, 45]
            .filter((i) => i < n)
            .map((i) => (
              <text
                key={i}
                x={x(i)}
                y={H - 6}
                className="fill-zinc-400 text-[11px]"
              >
                {dayLabel.format(days[i]!.day)}
              </text>
            ))}
          <text
            x={x(n - 1)}
            y={H - 6}
            textAnchor="end"
            className="fill-zinc-500 text-[11px] font-medium"
          >
            aujourd&apos;hui
          </text>
          {/* Hit areas, one per day, wider than the marks. */}
          {days.map((d, i) => (
            <rect
              key={d.day}
              x={x(i) - W / n / 2}
              y={0}
              width={W / n}
              height={H}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
        {hovered && (
          <div
            className="pointer-events-none absolute top-0 z-10 min-w-40 -translate-x-1/2 rounded-md bg-black px-3 py-2 text-xs text-white shadow-lg ring-1 ring-white/10"
            style={{
              left: `${Math.min(88, Math.max(12, (x(hover!) / W) * 100))}%`,
            }}
          >
            <div className="mb-1 font-semibold">
              7 jours jusqu&apos;au {dayLabel.format(hovered.day)} ·{" "}
              {plural(hovered.count, "correction")}
            </div>
            {indicators.map((k) => (
              <div key={k} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: colorOf(k) }}
                  />
                  {INDICATOR_LABELS[k]}
                </span>
                <span className="tabular-nums">
                  {plural(hovered.values[k], "cran")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
