"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { correctRice, setEvolutionText, setReach, setStatus } from "../actions";
import { applyPoEdit, resolveReview, riceInForce, sizeOfEffort, type CorrectableField } from "../_lib/corrections";
import { priorityScore, type FormulaConfig } from "../_lib/formula";
import { effortFromSize, quadrantOf, type Quadrant } from "../_lib/rice";
import type { Evolution, EvolutionStatus } from "../_lib/types";
import RequestTimeline from "./RequestTimeline";
import RiceControls from "./RiceControls";
import SourcesChat from "./SourcesChat";
import { FIT_META, GROUPING_META, KIND_META, QUADRANT_META, QUADRANT_STYLE } from "./ui";

type Correction = { type: "edit"; field: CorrectableField; value: string | null } | { type: "review"; field: CorrectableField; choice: "keep" | "accept_ai" };
type EvolutionText = { title: string; problem: string; summary: string };
type Change = { type: "reach"; value: number | null } | { type: "status"; status: EvolutionStatus } | { type: "correct"; correction: Correction } | { type: "text"; text: EvolutionText };

/** Same rules as the server (corrections.ts), for the optimistic display. */
function apply(e: Evolution, change: Change): Evolution {
  if (change.type === "status") return { ...e, status: change.status };
  if (change.type === "text") return { ...e, ...change.text };
  if (change.type === "reach") {
    const edited = e.poEditedFields.filter((f) => f !== "reach");
    return { ...e, rice: { ...e.rice, reach: change.value }, poEditedFields: change.value === null ? edited : [...edited, "reach"] };
  }
  const aiSignals = e.aiSignals ?? e.signals;
  if (!aiSignals) return e;
  const state = { aiSignals, aiEffortSize: e.aiEffortSize ?? sizeOfEffort(e.rice.effort), aiAlignment: e.aiStrategicFit, companies: e.companies, overrides: e.poOverrides, toReview: e.poToReview };
  const c = change.correction;
  const { state: next } = c.type === "edit" ? applyPoEdit(state, c.field, c.value) : resolveReview(state, c.field, c.choice);
  const { signals, effortSize, alignment, impact, confidence } = riceInForce(next, e.companies);
  return {
    ...e,
    signals,
    strategicFit: alignment,
    poOverrides: next.overrides,
    poToReview: next.toReview,
    rice: { ...e.rice, impact, confidence, effort: effortFromSize(effortSize) },
  };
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

const TEXT_FIELD = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-100";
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

  const changeReach = (value: number | null) =>
    startRice(async () => {
      addChange({ type: "reach", value });
      const { ok } = await setReach(evolution.id, value).catch(() => ({ ok: false }));
      setError(ok ? null : "La modification n'a pas été enregistrée. Réessayez.");
    });
  const correct = (correction: Correction) =>
    startRice(async () => {
      addChange({ type: "correct", correction });
      const { ok } = await correctRice(evolution.id, correction).catch(() => ({ ok: false }));
      setError(ok ? null : "La correction n'a pas été enregistrée. Réessayez.");
    });
  const [editingText, setEditingText] = useState<EvolutionText | null>(null);
  const [, startText] = useTransition();
  const saveText = () => {
    const text = editingText;
    if (!text || !text.title.trim()) return;
    setEditingText(null);
    startText(async () => {
      addChange({ type: "text", text });
      const result = await setEvolutionText(evolution.id, text).catch(() => ({ ok: false as const, error: "Le texte n'a pas été enregistré. Réessayez." }));
      setError(result.ok ? null : result.error);
    });
  };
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
          {editingText ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                saveText();
              }}
              onKeyDown={(event) => {
                // Escape leaves the editing, not the whole panel.
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setEditingText(null);
                }
              }}
            >
              <input
                autoFocus
                value={editingText.title}
                onChange={(e) => setEditingText({ ...editingText, title: e.target.value })}
                aria-label="Titre"
                maxLength={120}
                className={`${TEXT_FIELD} text-2xl font-semibold tracking-tight`}
              />
              <textarea value={editingText.problem} onChange={(e) => setEditingText({ ...editingText, problem: e.target.value })} aria-label="Description" placeholder="Description : le problème des clients" rows={2} maxLength={1000} className={`${TEXT_FIELD} text-lg`} />
              <textarea value={editingText.summary} onChange={(e) => setEditingText({ ...editingText, summary: e.target.value })} aria-label="Résumé" placeholder="Résumé de ce que les clients demandent" rows={3} maxLength={2000} className={TEXT_FIELD} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingText(null)} className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800">
                  Annuler
                </button>
                <button type="submit" disabled={!editingText.title.trim()} className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
                  Enregistrer
                </button>
              </div>
            </form>
          ) : (
            <div className="group relative">
              <h1 className="pr-24 text-3xl font-semibold tracking-tight">{evolution.title}</h1>
              {evolution.problem && <p className="mt-3 text-lg text-zinc-600 dark:text-zinc-400">{evolution.problem}</p>}
              {evolution.summary && <p className="mt-2 text-zinc-600 dark:text-zinc-400">{evolution.summary}</p>}
              <button
                type="button"
                onClick={() => setEditingText({ title: evolution.title, problem: evolution.problem, summary: evolution.summary })}
                className="absolute right-0 top-1 flex items-center gap-1.5 rounded-md border border-zinc-300 px-2.5 py-1 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
                Modifier
              </button>
            </div>
          )}
          {evolution.groupingConfidence && (
            <p className="mt-4 flex flex-wrap items-baseline gap-x-2 text-sm text-zinc-500">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${GROUPING_META[evolution.groupingConfidence].dot}`} />
                {GROUPING_META[evolution.groupingConfidence].label}
              </span>
              {evolution.groupingDifferences && <span>· {evolution.groupingDifferences}</span>}
            </p>
          )}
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

        <RiceControls
          rice={evolution.rice}
          requests={stats.requests}
          reachEdited={evolution.poEditedFields.includes("reach")}
          rationale={evolution.riceRationale}
          signals={evolution.signals}
          aiSignals={evolution.aiSignals ?? evolution.signals}
          aiEffortSize={evolution.aiEffortSize}
          overrides={evolution.poOverrides}
          toReview={evolution.poToReview}
          companies={evolution.companies}
          clarities={evolution.sources.map((s) => s.clarity)}
          strategicFit={evolution.strategicFit}
          aiStrategicFit={evolution.aiStrategicFit}
          strategicFitReason={evolution.strategicFitReason}
          riceSource={evolution.riceSource}
          onReach={changeReach}
          onCorrect={(field, value) => correct({ type: "edit", field, value })}
          onReview={(field, choice) => correct({ type: "review", field, choice })}
        />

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
