"use client";

import { useState } from "react";
import { splitEvolutionAction } from "../../actions";
import { CONFIDENCE_SCALE, EFFORT_SCALE, IMPACT_SCALE } from "../../_lib/rice";
import type { Evolution, EvolutionSource } from "../../_lib/types";
import { KIND_META } from "../ui";
import Sheet, { FIELD, PRIMARY, Progress, SECONDARY } from "./Sheet";
import SourceCard from "./SourceCard";

/*
 * Split: the original evolution on the left, a new draft on the right. The
 * titles and descriptions of both can be edited. The requests are dragged from one side to the other. Saved
 * as is (RICE copied, to correct by hand), or with the RICE of both computed
 * again by the LLM.
 */

const label = (scale: readonly { value: number; label: string }[], v: number) => scale.find((s) => s.value === v)?.label ?? String(v);

function RiceLine({ evolution, requests, provisional }: { evolution: Evolution; requests: number; provisional?: boolean }) {
  const { rice } = evolution;
  return (
    <p className="text-xs text-zinc-500">
      Reach <strong className="text-zinc-800 dark:text-zinc-200">{rice.reach ?? requests}</strong> · Impact <strong className="text-zinc-800 dark:text-zinc-200">{label(IMPACT_SCALE, rice.impact)}</strong> · Confiance{" "}
      <strong className="text-zinc-800 dark:text-zinc-200">{label(CONFIDENCE_SCALE, rice.confidence)}</strong> · Effort <strong className="text-zinc-800 dark:text-zinc-200">{label(EFFORT_SCALE, rice.effort)}</strong>
      {provisional && <span className="ml-1 text-amber-700 dark:text-amber-400">· copiés de l&apos;origine, provisoires</span>}
    </p>
  );
}

function DropZone({ side, sources, over, setOver, onDrop, emptyText, move }: {
  side: "left" | "right";
  sources: EvolutionSource[];
  over: "left" | "right" | null;
  setOver: (side: "left" | "right" | null) => void;
  onDrop: (feedbackId: string) => void;
  emptyText: string;
  move: (feedbackId: string) => void;
}) {
  return (
    <ol
      aria-label={side === "left" ? "Demandes de l'évolution d'origine" : "Demandes de la nouvelle évolution"}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (over !== side) setOver(side);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(null);
        const id = event.dataTransfer.getData("text/plain");
        if (id) onDrop(id);
      }}
      className={`flex min-h-48 flex-1 flex-col gap-2 rounded-xl border-2 border-dashed p-3 transition-colors ${
        over === side ? "border-zinc-900 bg-zinc-100 dark:border-zinc-100 dark:bg-zinc-900" : "border-transparent bg-zinc-100/60 dark:bg-zinc-900/40"
      }`}
    >
      {sources.length === 0 ? (
        <li className="m-auto max-w-64 py-8 text-center text-sm text-zinc-500">{emptyText}</li>
      ) : (
        sources.map((s) => (
          <li key={s.feedbackId}>
            <SourceCard
              source={s}
              draggable
              action={side === "left" ? { label: "Déplacer vers la nouvelle évolution", symbol: "→", onClick: () => move(s.feedbackId) } : { label: "Remettre dans l'évolution d'origine", symbol: "←", onClick: () => move(s.feedbackId) }}
            />
          </li>
        ))
      )}
    </ol>
  );
}

export default function SplitModal({ evolution, llmConfigured, onClose }: { evolution: Evolution; llmConfigured: boolean; onClose: () => void }) {
  const [moved, setMoved] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [originalTitle, setOriginalTitle] = useState(evolution.title);
  const [originalProblem, setOriginalProblem] = useState(evolution.problem);
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState<"left" | "right" | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "recomputing" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const sorted = [...evolution.sources].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const left = sorted.filter((s) => !moved.includes(s.feedbackId));
  const right = sorted.filter((s) => moved.includes(s.feedbackId));
  const toRight = (id: string) => setMoved((m) => (m.includes(id) ? m : [...m, id]));
  const toLeft = (id: string) => setMoved((m) => m.filter((x) => x !== id));
  const busy = state === "saving" || state === "recomputing";

  const missing = !originalTitle.trim() ? "L'évolution d'origine doit garder un titre." : !title.trim() ? "Donnez un titre à la nouvelle évolution." : right.length === 0 ? "Glissez au moins une demande vers la nouvelle évolution." : left.length === 0 ? "L'évolution d'origine doit garder au moins une demande." : null;

  const save = async (recompute: boolean) => {
    setError(null);
    setState(recompute ? "recomputing" : "saving");
    const result = await splitEvolutionAction({ id: evolution.id, title, problem, feedbackIds: moved, original: { title: originalTitle, problem: originalProblem }, recompute }).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
    if (!result.ok) {
      setState("idle");
      setError(result.error);
      return;
    }
    if (result.recompute?.status === "failed") {
      // Split saved, RICE kept as copied: say so before closing.
      setState("idle");
      setError(`Évolution scindée. ${result.recompute.error}`);
      setTimeout(onClose, 2500);
      return;
    }
    setState("done");
    setTimeout(onClose, 1200);
  };

  const kind = KIND_META[evolution.kind];

  return (
    <Sheet
      label={`Scinder « ${evolution.title} »`}
      onClose={onClose}
      busy={busy}
      footer={
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
          {state === "done" ? (
            <span className="text-sm font-medium text-emerald-700 dark:text-emerald-400">✓ Évolution scindée</span>
          ) : error || busy ? (
            <Progress state={state} error={error} />
          ) : (
            <span className="text-sm text-zinc-500">{missing ?? "Prêt : enregistrez tel quel, ou recalculez le RICE des deux évolutions avec l'agent."}</span>
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
              Annuler
            </button>
            <button type="button" onClick={() => save(false)} disabled={busy || state === "done" || missing !== null} className={SECONDARY}>
              Enregistrer
            </button>
            <button
              type="button"
              onClick={() => save(true)}
              disabled={busy || state === "done" || missing !== null || !llmConfigured}
              title={llmConfigured ? "L'agent recalcule le RICE des deux évolutions à partir de leurs demandes" : "Sans clé LLM : enregistrez, puis corrigez le RICE à la main"}
              className={PRIMARY}
            >
              Enregistrer et recalculer le RICE
            </button>
          </div>
        </div>
      }
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-6 py-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Scinder une évolution</h1>
          <p className="mt-1 text-sm text-zinc-500">Glissez les demandes d&apos;un volet à l&apos;autre (ou utilisez les flèches). Chaque évolution garde au moins une demande.</p>
        </header>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section aria-label="Évolution d'origine" className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Évolution d&apos;origine
              <span className={`rounded-full px-2 py-0.5 text-[10px] normal-case tracking-normal ${kind.className}`}>{kind.label}</span>
            </div>
            <input value={originalTitle} onChange={(e) => setOriginalTitle(e.target.value)} placeholder="Titre" aria-label="Titre de l'évolution d'origine" maxLength={120} className={`${FIELD} text-lg font-semibold`} />
            <textarea value={originalProblem} onChange={(e) => setOriginalProblem(e.target.value)} placeholder="Description : le problème des clients, en une phrase" aria-label="Description de l'évolution d'origine" rows={2} maxLength={1000} className={FIELD} />
            <RiceLine evolution={evolution} requests={left.length} />
            <div className="text-xs font-medium text-zinc-500">
              {left.length} demande{left.length > 1 ? "s" : ""}
            </div>
            <DropZone side="left" sources={left} over={over} setOver={setOver} onDrop={toLeft} move={toRight} emptyText="Gardez au moins une demande ici." />
          </section>

          <section aria-label="Nouvelle évolution" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-zinc-300 bg-white p-5 dark:border-zinc-700 dark:bg-zinc-950">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Nouvelle évolution · brouillon</div>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre (ex. Export PDF des rapports)" aria-label="Titre de la nouvelle évolution" maxLength={120} className={`${FIELD} text-lg font-semibold`} />
            <textarea value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="Description : le problème des clients, en une phrase" aria-label="Description de la nouvelle évolution" rows={2} maxLength={1000} className={FIELD} />
            <RiceLine evolution={evolution} requests={right.length} provisional />
            <div className="text-xs font-medium text-zinc-500">
              {right.length} demande{right.length > 1 ? "s" : ""}
            </div>
            <DropZone side="right" sources={right} over={over} setOver={setOver} onDrop={toRight} move={toLeft} emptyText="Glissez ici les demandes qui relèvent d'un autre besoin." />
          </section>
        </div>
      </div>
    </Sheet>
  );
}
