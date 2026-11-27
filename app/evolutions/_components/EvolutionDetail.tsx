"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setRiceField, setStatus } from "../actions";
import { priorityScore, type FormulaConfig } from "../_lib/formula";
import { quadrantOf, type Quadrant } from "../_lib/rice";
import type { Evolution, EvolutionStatus, RiceField } from "../_lib/types";
import RequestTimeline from "./RequestTimeline";
import RiceControls from "./RiceControls";
import SourcesChat from "./SourcesChat";
import { FIT_META, KIND_META, QUADRANT_META, QUADRANT_STYLE } from "./ui";

type Change = { type: "rice"; field: RiceField; value: number | null } | { type: "status"; status: EvolutionStatus };

function apply(e: Evolution, change: Change): Evolution {
  if (change.type === "status") return { ...e, status: change.status };
  const edited = e.poEditedFields.filter((f) => f !== change.field);
  if (change.value !== null) edited.push(change.field);
  const rice = change.field === "reach" ? { ...e.rice, reach: change.value } : change.value === null ? e.rice : { ...e.rice, [change.field]: change.value };
  return { ...e, rice, poEditedFields: edited };
}

const CELLS: { key: Quadrant; label: string }[] = [
  { key: "quick_win", label: "Quick win" },
  { key: "big_bet", label: "Gros chantier" },
  { key: "fill_in", label: "Petit plus" },
  { key: "money_pit", label: "À éviter" },
];

function MiniMatrix({ quadrant }: { quadrant: Quadrant }) {
  return (
    <div className="grid w-56 grid-cols-2 gap-1" aria-label={`Position dans la matrice : ${QUADRANT_META[quadrant].label}`}>
      {CELLS.map((cell) => (
        <div
          key={cell.key}
          className={`flex h-9 items-center justify-center rounded-md text-[11px] font-medium ${cell.key === quadrant ? QUADRANT_STYLE[cell.key].strong : QUADRANT_STYLE[cell.key].soft}`}
        >
          {cell.label}
        </div>
      ))}
    </div>
  );
}

const BUTTON = "rounded-lg px-6 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50";
const SECONDARY = `${BUTTON} border border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-800`;

export default function EvolutionDetail({
  evolution: initial,
  formula,
  names,
  now,
  variant = "page",
}: {
  evolution: Evolution;
  formula: FormulaConfig;
  names: Record<string, string>;
  now: number;
  /** "sheet": inside the slide-up panel of the Évolutions page (its own scroll, below the header). */
  variant?: "page" | "sheet";
}) {
  const [evolution, addChange] = useOptimistic(initial, apply);
  const [, startRice] = useTransition();
  const [statusPending, startStatus] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const changeRice = (field: RiceField, value: number | null) =>
    startRice(async () => {
      addChange({ type: "rice", field, value });
      const { ok } = await setRiceField(evolution.id, field, value).catch(() => ({ ok: false }));
      setError(ok ? null : "La modification n'a pas été enregistrée. Réessayez.");
    });
  const changeStatus = (status: EvolutionStatus) =>
    startStatus(async () => {
      addChange({ type: "status", status });
      const { ok } = await setStatus(evolution.id, status).catch(() => ({ ok: false }));
      setError(ok ? null : "Le statut n'a pas été enregistré. Réessayez.");
    });

  const { stats } = evolution;
  const kind = KIND_META[evolution.kind];
  const quadrant = quadrantOf(evolution.rice);
  const archived = evolution.status === "rejected" || evolution.status === "shipped";
  const accepted = evolution.status === "accepted";
  const where = [evolution.moduleId && names[evolution.moduleId], evolution.featureId && names[evolution.featureId]].filter(Boolean).join(" › ");

  return (
    <div className="grid flex-1 grid-cols-1 bg-zinc-50 pb-16 dark:bg-black lg:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-8">
        <header>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${kind.className}`}>{kind.label}</span>
            {evolution.strategicFit && evolution.strategicFit !== "neutral" && (
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${FIT_META[evolution.strategicFit].className}`} title={evolution.strategicFitReason ?? undefined}>
                {FIT_META[evolution.strategicFit].label}
              </span>
            )}
            {accepted && <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Acceptée</span>}
            {archived && <span className="rounded-full border border-zinc-300 px-2.5 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">Archivée</span>}
            {where && <span className="text-sm text-zinc-500">{where}</span>}
            {accepted && (
              <Link href="/user-stories" className="group ml-auto inline-flex items-center gap-2 text-lg font-semibold text-emerald-800 dark:text-emerald-300">
                <span className="bg-[linear-gradient(transparent_55%,var(--color-emerald-200)_55%)] px-0.5 transition-[background-size] dark:bg-[linear-gradient(transparent_55%,var(--color-emerald-900)_55%)]">Voir la user story</span>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="transition-transform group-hover:translate-x-1">
                  <path d="M5 12h14" />
                  <path d="m13 6 6 6-6 6" />
                </svg>
              </Link>
            )}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">{evolution.title}</h1>
          {evolution.problem && <p className="mt-3 text-lg text-zinc-600 dark:text-zinc-400">{evolution.problem}</p>}
          {evolution.summary && <p className="mt-2 text-zinc-600 dark:text-zinc-400">{evolution.summary}</p>}
        </header>

        <section aria-label="Priorité" className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4 rounded-2xl border border-zinc-200 bg-white px-12 py-8 dark:border-zinc-800 dark:bg-zinc-950">
          <div>
            <div className="text-5xl font-semibold tabular-nums tracking-tight">{priorityScore(evolution, formula).toFixed(1)}</div>
            <div className="mt-1 text-sm text-zinc-500">Score de priorité</div>
          </div>
          <div className="ml-auto">
            <div className="font-semibold">{QUADRANT_META[quadrant].label}</div>
            <div className="mb-2 text-xs text-zinc-500">{QUADRANT_META[quadrant].hint}</div>
            <MiniMatrix quadrant={quadrant} />
          </div>
        </section>

        <RiceControls rice={evolution.rice} requests={stats.requests} edited={evolution.poEditedFields} rationale={evolution.riceRationale} signals={evolution.signals} companies={evolution.companies} onChange={changeRice} />

        <RequestTimeline dates={evolution.sources.map((s) => s.receivedAt)} now={now} />
      </div>

      <aside className={`h-[70vh] border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 lg:sticky lg:border-l lg:border-t-0 ${variant === "sheet" ? "lg:top-0 lg:h-[calc(100dvh-3rem-4rem)]" : "lg:top-14 lg:h-[calc(100dvh-3.5rem-4rem)]"}`}>
        <SourcesChat sources={evolution.sources} />
      </aside>

      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="flex h-16 items-center gap-4 px-6">
          <button type="button" disabled={statusPending} onClick={() => changeStatus(archived ? "to_review" : "rejected")} className={SECONDARY}>
            {archived ? "Désarchiver" : "Archiver"}
          </button>
          {error && <span className="flex-1 text-center text-sm text-red-600">{error}</span>}
          <span className="ml-auto">
            {accepted ? (
              <button type="button" disabled={statusPending} onClick={() => changeStatus("to_review")} className={SECONDARY}>
                Remettre à l&apos;étude
              </button>
            ) : (
              !archived && (
                <button type="button" disabled={statusPending} onClick={() => changeStatus("accepted")} className={`${BUTTON} bg-emerald-600 text-white hover:bg-emerald-700`}>
                  Accepter
                </button>
              )
            )}
          </span>
        </div>
      </footer>
    </div>
  );
}
