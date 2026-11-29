"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { runAnalysis } from "../actions";
import type { AnalysisResult } from "../_lib/analysis";
import { priorityScore, type FormulaConfig } from "../_lib/formula";
import type { AnalysisRun, Evolution, EvolutionStatus } from "../_lib/types";
import AnalysisBanner from "./AnalysisBanner";
import EvolutionCard from "./EvolutionCard";
import EvolutionDetail from "./EvolutionDetail";
import MatrixView from "./MatrixView";
import MergeModal from "./regroup/MergeModal";
import SplitModal from "./regroup/SplitModal";
import Toolbar, { type Segment, type SortKey, type ViewMode } from "./Toolbar";

interface EvolutionsWorkspaceProps {
  evolutions: Evolution[];
  /** Saved priority formula (Agent → Analyse). */
  formula: FormulaConfig;
  /** Request time, from the server (same days drawn on both sides). */
  now: number;
  pending: { count: number; oldestAt: string | null };
  lastRun: AnalysisRun | null;
  nextRunAt: string;
  modules: { id: string; name: string }[];
  /** Module and feature names by id. */
  names: Record<string, string>;
  llmConfigured: boolean;
}

const SEGMENT_OF: Record<EvolutionStatus, Segment> = { to_review: "to_review", accepted: "accepted", rejected: "archived", shipped: "archived" };

export default function EvolutionsWorkspace({ evolutions, formula, now, pending, lastRun, nextRunAt, modules, names, llmConfigured }: EvolutionsWorkspaceProps) {
  const optimistic = evolutions;
  const [running, startRun] = useTransition();
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const [segment, setSegment] = useState<Segment>("to_review");
  const [sort, setSort] = useState<SortKey>("priority");
  const [moduleId, setModuleId] = useState("");
  const [view, setView] = useState<ViewMode>("matrix");

  const counts = useMemo(() => {
    const c: Record<Segment, number> = { to_review: 0, accepted: 0, archived: 0 };
    optimistic.forEach((e) => c[SEGMENT_OF[e.status]]++);
    return c;
  }, [optimistic]);

  const visible = useMemo(() => {
    const list = optimistic.filter((e) => SEGMENT_OF[e.status] === segment && (!moduleId || e.moduleId === moduleId));
    const byScore = (a: Evolution, b: Evolution) => priorityScore(b, formula) - priorityScore(a, formula);
    return list.sort((a, b) => {
      if (sort === "requests") return b.stats.requests - a.stats.requests || byScore(a, b);
      if (sort === "recent") return (b.stats.lastRequestAt ?? "").localeCompare(a.stats.lastRequestAt ?? "") || byScore(a, b);
      return byScore(a, b);
    });
  }, [optimistic, segment, moduleId, sort, formula]);

  // Needs already covered by the product are a different action (make them known): shown apart.
  const toBuild = visible.filter((e) => e.kind !== "already_exists");
  const alreadyExists = visible.filter((e) => e.kind === "already_exists");

  const analyze = () =>
    startRun(async () => {
      setResult(null);
      const outcome = await runAnalysis().catch((): AnalysisResult => ({
        status: "failed", error: "Impossible de joindre le serveur.", feedbacksProcessed: 0, evolutionsCreated: 0,
        evolutionsUpdated: 0, inputTokens: 0, outputTokens: 0, runId: "", model: "",
      }));
      setResult(outcome);
    });

  // An evolution opens in a panel that slides up over the whole screen.
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const select = (id: string) => {
    setOpenId(id);
    requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
  };
  const close = useCallback(() => {
    setShown(false);
    setTimeout(() => setOpenId(null), 300);
  }, []);
  const opened = openId ? optimistic.find((e) => e.id === openId) ?? null : null;

  // Split or merge: the bubbles become selectable, then a full-screen window opens.
  const [picking, setPicking] = useState<{ mode: "split" | "merge"; ids: string[] } | null>(null);
  const [regroup, setRegroup] = useState<{ mode: "split"; id: string } | { mode: "merge"; first: string; second: string } | null>(null);
  const canRegroup = segment === "to_review" && visible.length >= 1;
  const pick = (id: string) => {
    if (!picking) return select(id);
    if (picking.mode === "split") {
      setPicking(null);
      setRegroup({ mode: "split", id });
      return;
    }
    if (picking.ids.includes(id)) return setPicking({ ...picking, ids: picking.ids.filter((x) => x !== id) });
    if (picking.ids.length === 0) return setPicking({ ...picking, ids: [id] });
    setPicking(null);
    setRegroup({ mode: "merge", first: picking.ids[0]!, second: id });
  };
  useEffect(() => {
    if (!picking) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setPicking(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking]);
  // Leaving the matrix or the evolutions to study ends the selection.
  const leaving = <T,>(setter: (value: T) => void) => (value: T) => {
    setPicking(null);
    setter(value);
  };
  const splitting = regroup?.mode === "split" ? optimistic.find((e) => e.id === regroup.id) : undefined;
  const merging = regroup?.mode === "merge" ? [optimistic.find((e) => e.id === regroup.first), optimistic.find((e) => e.id === regroup.second)] : [];

  useEffect(() => {
    if (!openId) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [openId, close]);

  const emptyText =
    optimistic.length === 0
      ? pending.count > 0
        ? `Lancez l'analyse pour regrouper les ${pending.count} demandes reçues en évolutions.`
        : "Les demandes reçues par email, Trustpilot et Gorgias apparaîtront ici une fois analysées."
      : segment === "accepted"
        ? "Aucune évolution acceptée pour l'instant."
        : segment === "archived"
          ? "Rien dans les archives pour l'instant."
          : "Aucune évolution à étudier.";

  return (
    <div className="flex flex-1 flex-col gap-4 bg-zinc-50 px-6 pb-10 pt-4 dark:bg-black">
      <AnalysisBanner pending={pending} lastRun={lastRun} nextRunAt={nextRunAt} llmConfigured={llmConfigured} running={running} result={result} onRun={analyze} />

      {
        <>
          <Toolbar
            segment={segment}
            counts={counts}
            onSegment={leaving(setSegment)}
            sort={sort}
            onSort={setSort}
            moduleId={moduleId}
            modules={modules}
            onModule={leaving(setModuleId)}
            view={view}
            onView={leaving(setView)}
          />

          {view === "matrix" ? (
            <div className="relative flex flex-col gap-2">
              <RegroupBar picking={picking} canRegroup={canRegroup} onStart={(mode) => setPicking({ mode, ids: [] })} onCancel={() => setPicking(null)} />
              <MatrixView evolutions={visible} selectedId={null} onSelect={pick} picking={picking !== null} pickedIds={picking?.ids ?? []} />
              {visible.length === 0 && (
                <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-zinc-500">{emptyText}</p>
              )}
            </div>
          ) : visible.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">{emptyText}</p>
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {toBuild.map((e) => (
                  <li key={e.id}>
                    <EvolutionCard evolution={e} formula={formula} names={names} selected={false} onSelect={() => select(e.id)} />
                  </li>
                ))}
              </ul>
              {alreadyExists.length > 0 && (
                <section aria-label="Existe déjà">
                  <h2 className="mb-2 mt-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                    Existe déjà · {alreadyExists.length}
                    <span className="ml-2 font-normal text-zinc-500">des clients demandent une fonctionnalité qui existe : à mieux faire connaître</span>
                  </h2>
                  <ul className="flex flex-col gap-3">
                    {alreadyExists.map((e) => (
                      <li key={e.id}>
                        <EvolutionCard evolution={e} formula={formula} names={names} selected={false} onSelect={() => select(e.id)} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </>
      }

      {splitting && <SplitModal key={splitting.id} evolution={splitting} llmConfigured={llmConfigured} onClose={() => setRegroup(null)} />}
      {merging[0] && merging[1] && <MergeModal first={merging[0]} second={merging[1]} llmConfigured={llmConfigured} onClose={() => setRegroup(null)} />}

      {opened && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={opened.title}
          className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-zinc-50 shadow-[0_-12px_40px_rgba(0,0,0,0.15)] transition-transform duration-300 ease-out dark:bg-black ${shown ? "translate-y-0" : "translate-y-full"}`}
        >
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-4 dark:border-zinc-800 dark:bg-zinc-950">
            <span className="mx-auto h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" aria-hidden="true" />
            <button
              type="button"
              onClick={close}
              aria-label="Fermer"
              className="absolute right-3 flex h-9 w-9 items-center justify-center rounded-full text-2xl leading-none text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              ×
            </button>
          </div>
          <div className="flex flex-1 flex-col overflow-y-auto">
            <EvolutionDetail key={opened.id} evolution={opened} formula={formula} names={names} now={now} variant="sheet" />
          </div>
        </div>
      )}
    </div>
  );
}

const TOOL = "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40";

/** Top right of the matrix: Scinder / Fusionner; while picking, what to click and Annuler. */
function RegroupBar({ picking, canRegroup, onStart, onCancel }: { picking: { mode: "split" | "merge"; ids: string[] } | null; canRegroup: boolean; onStart: (mode: "split" | "merge") => void; onCancel: () => void }) {
  if (picking) {
    const text =
      picking.mode === "split"
        ? "Scinder : cliquez sur l'évolution à scinder."
        : picking.ids.length === 0
          ? "Fusionner : cliquez sur la première évolution (celle qui est gardée)."
          : "Fusionner : cliquez sur la seconde évolution, qui sera fusionnée dans la première.";
    return (
      <div role="status" className="flex items-center justify-end gap-3 rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900">
        <span className="mr-auto font-medium">{text}</span>
        <span className="hidden text-xs opacity-70 sm:inline">Échap pour annuler</span>
        <button type="button" onClick={onCancel} className="rounded-md bg-white/15 px-3 py-1 text-sm font-medium hover:bg-white/25 dark:bg-black/10 dark:hover:bg-black/20">
          Annuler
        </button>
      </div>
    );
  }
  const hint = canRegroup ? undefined : "Seulement sur les évolutions à étudier";
  return (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={() => onStart("split")} disabled={!canRegroup} title={hint ?? "Séparer une évolution en deux"} className={`${TOOL} border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-800`}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="6" cy="6" r="3" />
          <circle cx="6" cy="18" r="3" />
          <path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12" />
        </svg>
        Scinder
      </button>
      <button type="button" onClick={() => onStart("merge")} disabled={!canRegroup} title={hint ?? "Réunir deux évolutions en une"} className={`${TOOL} border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-800`}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="18" cy="18" r="3" />
          <circle cx="6" cy="6" r="3" />
          <path d="M6 21V9a9 9 0 0 0 9 9" />
        </svg>
        Fusionner
      </button>
    </div>
  );
}
