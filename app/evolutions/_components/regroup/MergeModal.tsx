"use client";

import { useState } from "react";
import { mergeEvolutionsAction } from "../../actions";
import { UNJUDGED, type EffortSize } from "../../_lib/corrections";
import { CONFIDENCE_SCALE, EFFORT_SCALE, IMPACT_SCALE } from "../../_lib/rice";
import type { Evolution } from "../../_lib/types";
import { Choices, optionsOf } from "../RiceControls";
import { KIND_META } from "../ui";
import Sheet, { FIELD, PRIMARY, Progress, SECONDARY } from "./Sheet";
import SourceCard from "./SourceCard";

/*
 * Merge: the second evolution goes into the first (kept: its id, status and
 * RICE corrections). Every value of the result can be edited; the values the
 * PO changes here win over the RICE computed again by the agent.
 */

const label = (scale: readonly { value: number; label: string }[], v: number) => scale.find((s) => s.value === v)?.label ?? String(v);
const sizeOf = (weeks: number) => (EFFORT_SCALE.find((s) => s.value === weeks)?.label ?? "M") as EffortSize;

function initialValues(e: Evolution) {
  return {
    title: e.title,
    problem: e.problem,
    summary: e.summary,
    reach: e.rice.reach,
    impact: String(e.rice.impact),
    confidence: String(e.rice.confidence),
    effort: sizeOf(e.rice.effort) as string,
    alignment: e.strategicFit ?? UNJUDGED,
  };
}

function Original({ evolution, role }: { evolution: Evolution; role: string }) {
  const kind = KIND_META[evolution.kind];
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
        {role}
        <span className={`rounded-full px-2 py-0.5 text-[10px] normal-case tracking-normal ${kind.className}`}>{kind.label}</span>
      </div>
      <h3 className="mt-1 font-semibold">{evolution.title}</h3>
      {evolution.problem && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{evolution.problem}</p>}
      <p className="mt-2 text-xs text-zinc-500">
        {evolution.sources.length} demande{evolution.sources.length > 1 ? "s" : ""} · Impact {label(IMPACT_SCALE, evolution.rice.impact)} · Confiance {label(CONFIDENCE_SCALE, evolution.rice.confidence)} · Effort{" "}
        {label(EFFORT_SCALE, evolution.rice.effort)}
      </p>
    </div>
  );
}

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4 py-2.5">
      <div className="w-24 text-sm font-medium">{name}</div>
      {children}
    </div>
  );
}

export default function MergeModal({ first, second, llmConfigured, onClose }: { first: Evolution; second: Evolution; llmConfigured: boolean; onClose: () => void }) {
  const [pair, setPair] = useState({ keep: first, remove: second });
  const [values, setValues] = useState(() => initialValues(first));
  const [state, setState] = useState<"idle" | "saving" | "recomputing" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const busy = state === "saving" || state === "recomputing";
  const set = <K extends keyof typeof values>(key: K) => (value: (typeof values)[K]) => setValues((v) => ({ ...v, [key]: value }));

  const sources = [...pair.keep.sources, ...pair.remove.sources.filter((s) => !pair.keep.sources.some((k) => k.feedbackId === s.feedbackId))].sort((a, b) =>
    a.receivedAt.localeCompare(b.receivedAt),
  );
  const reach = values.reach ?? sources.length;

  const swap = () => {
    setPair({ keep: pair.remove, remove: pair.keep });
    setValues(initialValues(pair.remove));
  };

  const confirm = async (recompute: boolean) => {
    setError(null);
    setState(recompute ? "recomputing" : "saving");
    // Only what the PO changed here: the rest comes from the kept evolution, or from the recompute.
    const initial = initialValues(pair.keep);
    const edits: Record<string, string | number | null> = {};
    if (values.reach !== initial.reach) edits.reach = values.reach;
    for (const field of ["impact", "confidence", "effort", "alignment"] as const) {
      if (values[field] !== initial[field] && values[field] !== UNJUDGED) edits[field] = values[field];
    }
    const result = await mergeEvolutionsAction({
      keepId: pair.keep.id,
      removeId: pair.remove.id,
      title: values.title,
      problem: values.problem,
      summary: values.summary,
      edits,
      recompute,
    }).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
    if (!result.ok) {
      setState("idle");
      setError(result.error);
      return;
    }
    if (result.recompute?.status === "failed") {
      setState("idle");
      setError(`Évolutions fusionnées. ${result.recompute.error}`);
      setTimeout(onClose, 2500);
      return;
    }
    setState("done");
    setTimeout(onClose, 1200);
  };

  return (
    <Sheet
      label="Fusionner deux évolutions"
      onClose={onClose}
      busy={busy}
      footer={
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
            Annuler
          </button>
          {state === "done" ? (
            <span className="text-sm font-medium text-emerald-700 dark:text-emerald-400">✓ Fusion réussie</span>
          ) : (
            <Progress state={state} error={error} />
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={() => confirm(false)} disabled={busy || state === "done" || !values.title.trim()} className={SECONDARY}>
              Fusionner sans recalculer
            </button>
            <button
              type="button"
              onClick={() => confirm(true)}
              disabled={busy || state === "done" || !values.title.trim() || !llmConfigured}
              title={llmConfigured ? "L'agent recalcule le RICE à partir de toutes les demandes" : "Sans clé LLM : fusionnez sans recalculer"}
              className={PRIMARY}
            >
              Confirmer et recalculer le RICE
            </button>
          </div>
        </div>
      }
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-6 py-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Fusionner deux évolutions</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Vous voulez fusionner « {pair.remove.title} » dans « {pair.keep.title} » ? Les demandes sont réunies, la seconde évolution disparaît.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section aria-label="Évolutions à fusionner" className="flex flex-col gap-3">
            <Original evolution={pair.keep} role="Gardée" />
            <div className="flex items-center justify-center gap-3 text-sm text-zinc-500">
              <span aria-hidden="true">↑ reçoit</span>
              <button type="button" onClick={swap} disabled={busy} className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800">
                ⇅ Inverser
              </button>
            </div>
            <Original evolution={pair.remove} role="Fusionnée dedans" />
          </section>

          <section aria-label="Évolution fusionnée" className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Résultat de la fusion</div>
            <input value={values.title} onChange={(e) => set("title")(e.target.value)} aria-label="Titre" maxLength={120} className={`${FIELD} text-lg font-semibold`} />
            <textarea value={values.problem} onChange={(e) => set("problem")(e.target.value)} placeholder="Description : le problème des clients" aria-label="Description" rows={2} maxLength={1000} className={FIELD} />
            <textarea value={values.summary} onChange={(e) => set("summary")(e.target.value)} placeholder="Résumé de ce que les clients demandent" aria-label="Résumé" rows={2} maxLength={2000} className={FIELD} />

            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              <Row name="Reach">
                <div className="flex items-center rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
                  <button type="button" aria-label="Diminuer" disabled={reach <= 0} onClick={() => set("reach")(Math.max(0, reach - 1))} className="h-8 w-8 rounded-md text-lg text-zinc-500 hover:bg-white disabled:opacity-30 dark:hover:bg-zinc-800">
                    −
                  </button>
                  <input type="number" min={0} value={reach} aria-label="Reach" onChange={(e) => set("reach")(Math.max(0, Math.round(Number(e.target.value) || 0)))} className="h-8 w-16 bg-transparent text-center font-semibold tabular-nums outline-none" />
                  <button type="button" aria-label="Augmenter" onClick={() => set("reach")(reach + 1)} className="h-8 w-8 rounded-md text-lg text-zinc-500 hover:bg-white dark:hover:bg-zinc-800">
                    +
                  </button>
                </div>
                {values.reach !== null && (
                  <button type="button" onClick={() => set("reach")(null)} className="text-sm text-zinc-500 underline-offset-2 hover:underline">
                    Nombre de demandes ({sources.length})
                  </button>
                )}
              </Row>
              <Row name="Impact">
                <Choices label="Impact" value={values.impact} options={optionsOf("impact")} onChange={set("impact")} />
              </Row>
              <Row name="Confiance">
                <Choices label="Confiance" value={values.confidence} options={optionsOf("confidence")} onChange={set("confidence")} />
              </Row>
              <Row name="Effort">
                <Choices label="Effort" value={values.effort} options={optionsOf("effort")} onChange={set("effort")} />
              </Row>
              <Row name="Stratégie">
                <Choices label="Stratégie" value={values.alignment} options={optionsOf("alignment")} onChange={set("alignment")} />
              </Row>
            </div>
            <p className="text-xs text-zinc-500">Les valeurs que vous changez ici l&apos;emportent sur le RICE recalculé par l&apos;agent. Les autres viennent de l&apos;évolution gardée, ou du recalcul.</p>

            <div className="mt-2 text-xs font-medium text-zinc-500">
              {sources.length} demande{sources.length > 1 ? "s" : ""} réunies
            </div>
            <ol className="flex flex-col gap-2">
              {sources.map((s) => (
                <li key={s.feedbackId}>
                  <SourceCard source={s} />
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </Sheet>
  );
}
