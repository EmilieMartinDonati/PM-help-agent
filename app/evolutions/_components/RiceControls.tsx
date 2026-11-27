"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CONFIDENCE_SCALE, EFFORT_SCALE, IMPACT_SCALE } from "../_lib/rice";
import { SIGNAL_LABELS, type RiceSignals } from "../_lib/rice-signals";
import type { Rice, RiceField } from "../_lib/types";

/*
 * The four RICE values: read-only by default, "Modifier" turns each one into
 * a row of choices. Every click is saved at once.
 */

interface RiceControlsProps {
  rice: Rice;
  requests: number;
  edited: RiceField[];
  rationale: string;
  /** What the agent read in the messages: explains the impact and the confidence. */
  signals: RiceSignals | null;
  companies: number;
  onChange: (field: RiceField, value: number | null) => void;
}

const fmt = (n: number) => n.toLocaleString("fr-FR");
const impactLabel = (v: number) => IMPACT_SCALE.find((s) => s.value === v)?.label ?? fmt(v);
const confidenceLabel = (v: number) => CONFIDENCE_SCALE.find((s) => s.value === v)?.label ?? fmt(v);
const effortLabel = (v: number) => EFFORT_SCALE.find((s) => s.value === v)?.label ?? fmt(v);

function Tag({ edited }: { edited: boolean }) {
  return (
    <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-400" title={edited ? "Modifié par vous : les analyses ne le changent plus" : "Proposé par l'agent"}>
      {edited ? "· vous" : "· agent"}
    </span>
  );
}

/** A segmented control: a bar under the chosen option slides to the new one (dark on light, white in dark mode). */
function Choices<T extends number>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  const index = options.findIndex((o) => o.value === value);

  useLayoutEffect(() => {
    const el = refs.current[index];
    if (el) setBar({ left: el.offsetLeft, width: el.offsetWidth });
  }, [index]);

  return (
    <div role="radiogroup" aria-label={label} className="relative inline-flex flex-wrap rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
      {options.map((o, i) => {
        const active = i === index;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => !active && onChange(o.value)}
            className={`relative rounded-md px-3.5 pb-2 pt-1.5 text-sm transition-colors ${active ? "font-semibold text-zinc-900 dark:text-white" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`}
          >
            {o.label}
          </button>
        );
      })}
      {bar && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 h-0.5 rounded-full bg-zinc-900 transition-all duration-300 ease-out dark:bg-white"
          style={{ left: bar.left + 10, width: Math.max(8, bar.width - 20) }}
        />
      )}
    </div>
  );
}

export default function RiceControls({ rice, requests, edited, rationale, signals, companies, onChange }: RiceControlsProps) {
  const [editing, setEditing] = useState(false);
  const reach = rice.reach ?? requests;
  const setReach = (value: number) => onChange("reach", Math.max(0, Math.round(value)));

  const values = [
    { field: "reach" as const, label: "Reach", value: fmt(reach), detail: rice.reach === null ? `${requests} demande${requests > 1 ? "s" : ""}` : "utilisateurs" },
    {
      field: "impact" as const,
      label: "Impact",
      value: impactLabel(rice.impact),
      detail: signals && !edited.includes("impact") ? `${SIGNAL_LABELS.blocking[signals.blocking]} · ${SIGNAL_LABELS.frequency[signals.frequency].toLowerCase()} · ${SIGNAL_LABELS.breadth[signals.breadth].toLowerCase()}` : `×${fmt(rice.impact)}`,
    },
    {
      field: "confidence" as const,
      label: "Confiance",
      value: confidenceLabel(rice.confidence),
      detail: signals && !edited.includes("confidence") ? `${SIGNAL_LABELS.clarity[signals.clarity]} · ${SIGNAL_LABELS.agreement[signals.agreement].toLowerCase()} · ${companies} entreprise${companies > 1 ? "s" : ""}` : "",
    },
    { field: "effort" as const, label: "Effort", value: effortLabel(rice.effort), detail: rice.effort < 1 ? "quelques jours" : `${fmt(rice.effort)} sem.` },
  ];

  return (
    <section aria-labelledby="rice-title" className="rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3 dark:border-zinc-800">
        <h2 id="rice-title" className="font-semibold">
          Estimation RICE
        </h2>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            editing ? "bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900" : "border border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
          }`}
        >
          {editing ? (
            "Terminé"
          ) : (
            <>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              Modifier
            </>
          )}
        </button>
      </div>

      {editing ? (
        <div className="divide-y divide-zinc-100 px-5 dark:divide-zinc-800">
          <div className="flex flex-wrap items-center gap-4 py-4">
            <div className="w-28 text-sm font-medium">Reach</div>
            <div className="flex items-center rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
              <button type="button" aria-label="Diminuer" disabled={reach <= 0} onClick={() => setReach(reach - 1)} className="h-8 w-8 rounded-md text-lg text-zinc-500 hover:bg-white hover:text-zinc-900 disabled:opacity-30 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
                −
              </button>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={reach}
                aria-label="Reach"
                onChange={(e) => setReach(Number(e.target.value) || 0)}
                className="h-8 w-16 bg-transparent text-center font-semibold tabular-nums outline-none"
              />
              <button type="button" aria-label="Augmenter" onClick={() => setReach(reach + 1)} className="h-8 w-8 rounded-md text-lg text-zinc-500 hover:bg-white hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
                +
              </button>
            </div>
            {rice.reach !== null && (
              <button type="button" onClick={() => onChange("reach", null)} className="text-sm text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
                Revenir au nombre de demandes ({requests})
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 py-4">
            <div className="w-28 text-sm font-medium">Impact</div>
            <Choices label="Impact" value={rice.impact} options={IMPACT_SCALE.map((s) => ({ value: s.value, label: s.label }))} onChange={(v) => onChange("impact", v)} />
          </div>
          <div className="flex flex-wrap items-center gap-4 py-4">
            <div className="w-28 text-sm font-medium">Confiance</div>
            <Choices label="Confiance" value={rice.confidence} options={CONFIDENCE_SCALE.map((s) => ({ value: s.value, label: s.label }))} onChange={(v) => onChange("confidence", v)} />
          </div>
          <div className="flex flex-wrap items-center gap-4 py-4">
            <div className="w-28 text-sm font-medium">Effort</div>
            <Choices label="Effort" value={rice.effort} options={EFFORT_SCALE.map((s) => ({ value: s.value, label: s.label }))} onChange={(v) => onChange("effort", v)} />
          </div>
        </div>
      ) : (
        <dl className="grid grid-cols-2 divide-zinc-100 sm:grid-cols-4 sm:divide-x dark:divide-zinc-800">
          {values.map((v) => (
            <div key={v.field} className="px-5 py-4">
              <dt className="text-xs text-zinc-500">
                {v.label} <Tag edited={edited.includes(v.field)} />
              </dt>
              <dd className="mt-1 text-xl font-semibold">{v.value}</dd>
              {v.detail && <dd className="text-xs text-zinc-400">{v.detail}</dd>}
            </div>
          ))}
        </dl>
      )}

      {rationale && !editing && <p className="border-t border-zinc-100 px-5 py-3 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">{rationale}</p>}
    </section>
  );
}
