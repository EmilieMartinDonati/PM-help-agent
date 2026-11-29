"use client";

import { useId, useMemo, useState } from "react";

/*
 * Requests per day over 60 days, drawn as a monitoring line (like a GPU usage
 * chart): crests when the need was active, flat when it was not. The last
 * three days are shaded, so a hot topic is told apart from an old one.
 */

const DAYS = 60;
const RECENT = 3;
const DAY = 24 * 60 * 60 * 1000;
const W = 800;
const H = 200;
const PAD = { left: 8, right: 36, top: 16, bottom: 26 };

const dayLabel = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** `now` comes from the server, so server and browser draw the same days. */
export default function RequestTimeline({ dates, now, label = "Demandes par jour" }: { dates: string[]; now: number; label?: string }) {
  const gradient = useId();
  const [hover, setHover] = useState<number | null>(null);
  const { days, max, recent, previous, lastAgo } = useMemo(() => {
    const today = startOfDay(now);
    const counts = Array.from({ length: DAYS }, (_, i) => ({ day: today - (DAYS - 1 - i) * DAY, count: 0 }));
    let last: number | null = null;
    for (const iso of dates) {
      const t = new Date(iso).getTime();
      last = last === null ? t : Math.max(last, t);
      const index = DAYS - 1 - Math.round((today - startOfDay(t)) / DAY);
      if (index >= 0 && index < DAYS) counts[index]!.count++;
    }
    const sum = (from: number, to: number) => counts.slice(from, to).reduce((n, c) => n + c.count, 0);
    return {
      days: counts,
      max: Math.max(2, ...counts.map((c) => c.count)),
      recent: sum(DAYS - RECENT, DAYS),
      previous: sum(DAYS - 2 * RECENT, DAYS - RECENT),
      lastAgo: last === null ? null : Math.round((today - startOfDay(last)) / DAY),
    };
  }, [dates, now]);

  const x = (i: number) => PAD.left + (i / (DAYS - 1)) * (W - PAD.left - PAD.right);
  const y = (count: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - count / max);
  const line = days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.count).toFixed(1)}`).join(" ");
  const area = `${line} L${x(DAYS - 1)},${H - PAD.bottom} L${x(0)},${H - PAD.bottom} Z`;
  const ticks = [0, Math.round(max / 2), max];

  const status =
    lastAgo === null
      ? { label: "Aucune demande", className: "bg-zinc-100 text-zinc-500" }
      : lastAgo <= RECENT
        ? { label: "Active", className: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" }
        : lastAgo <= 14
          ? { label: "Récente", className: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" }
          : { label: "En sommeil", className: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" };
  const trend = recent > previous ? "↗" : recent < previous ? "↘" : "→";

  return (
    <section aria-labelledby="timeline-title" className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 id="timeline-title" className="font-semibold">
          {label}
        </h2>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status.className}`}>{status.label}</span>
        <span className="text-sm text-zinc-500">
          {recent} sur les 3 derniers jours {trend} · {lastAgo === null ? "" : lastAgo === 0 ? "dernière aujourd'hui" : `dernière il y a ${lastAgo} j`}
        </span>
      </div>

      <div className="relative" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full text-indigo-500 dark:text-indigo-400" role="img" aria-label={`${label} sur ${DAYS} jours, dont ${recent} sur les 3 derniers jours`}>
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect x={x(DAYS - RECENT) - 4} y={PAD.top - 8} width={x(DAYS - 1) - x(DAYS - RECENT) + 8} height={H - PAD.top - PAD.bottom + 8} rx={4} className="fill-zinc-100 dark:fill-zinc-800/60" />
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-zinc-100 dark:stroke-zinc-800" strokeDasharray={t === 0 ? undefined : "3 4"} />
              <text x={W - PAD.right + 6} y={y(t) + 4} className="fill-zinc-400 text-[11px]">
                {t}
              </text>
            </g>
          ))}
          <path d={area} fill={`url(#${gradient})`} />
          <path d={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {hover !== null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-zinc-300 dark:stroke-zinc-600" />
              <circle cx={x(hover)} cy={y(days[hover]!.count)} r={4} fill="currentColor" className="stroke-white dark:stroke-zinc-950" strokeWidth={2} />
            </>
          )}
          {[0, 15, 30, 45].map((i) => (
            <text key={i} x={x(i)} y={H - 6} className="fill-zinc-400 text-[11px]">
              {dayLabel.format(days[i]!.day)}
            </text>
          ))}
          <text x={x(DAYS - 1)} y={H - 6} textAnchor="end" className="fill-zinc-500 text-[11px] font-medium">
            aujourd&apos;hui
          </text>
          {/* Hit areas, one per day. */}
          {days.map((d, i) => (
            <rect key={d.day} x={x(i) - (W / DAYS) / 2} y={0} width={W / DAYS} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-xs text-white shadow dark:bg-zinc-100 dark:text-zinc-900"
            style={{ left: `${(x(hover) / W) * 100}%`, top: 0 }}
          >
            {dayLabel.format(days[hover]!.day)} · {days[hover]!.count} demande{days[hover]!.count > 1 ? "s" : ""}
          </div>
        )}
      </div>
    </section>
  );
}
