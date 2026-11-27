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
            onSegment={setSegment}
            sort={sort}
            onSort={setSort}
            moduleId={moduleId}
            modules={modules}
            onModule={setModuleId}
            view={view}
            onView={setView}
          />

          {view === "matrix" ? (
            <div className="relative">
              <MatrixView evolutions={visible} selectedId={null} onSelect={select} />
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
