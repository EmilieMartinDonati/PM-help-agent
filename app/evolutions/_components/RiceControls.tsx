"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { CONFIDENCE_SCALE, EFFORT_SCALE, IMPACT_SCALE } from "../_lib/rice";
import { clarityCounts, confidenceFromSignals, DETAIL_LABELS, impactBoosts, impactFromSignals, SIGNAL_LABELS, unknownSignals, type Clarity, type RiceSignals } from "../_lib/rice-signals";
import { EFFORT_SIZES, UNJUDGED, type CorrectableField, type EffortSize, type PoOverrides } from "../_lib/corrections";
import type { Rice, StrategicFit } from "../_lib/types";
import { riceOrigin, type RiceSource } from "../_lib/rice-source";
import { FIT_META, formatDateTime } from "./ui";

/*
 * The RICE values: read-only by default. "Modifier" shows what the PO can
 * correct: the final values (reach, impact, confidence, effort, alignment with
 * the strategy). Behind the discreet "A/B" button (a test, for a later
 * fine-tuning): the signals the AI read instead of impact and confidence. Every click is saved at once. A correction the AI
 * disagrees with after new requests is flagged "à revoir" (corrections.ts).
 */

interface RiceControlsProps {
  rice: Rice;
  requests: number;
  /** The reach was set by hand. */
  reachEdited: boolean;
  rationale: string;
  /** The signals in force (AI's, except the PO's corrections). null = older analysis. */
  signals: RiceSignals | null;
  /** The AI's last proposal, to show next to a correction. */
  aiSignals: RiceSignals | null;
  aiEffortSize: EffortSize | null;
  overrides: PoOverrides;
  toReview: CorrectableField[];
  companies: number;
  /** Clarity of each request (null = older analysis), for the confidence detail. */
  clarities: (Clarity | null)[];
  /** Alignment with the strategy in force (the agent's, except the PO's correction). */
  strategicFit: StrategicFit | null;
  /** The agent's own judgment (evolutions.strategic_fit) and its reason. */
  aiStrategicFit: StrategicFit | null;
  strategicFitReason: string | null;
  /** The analysis that set this RICE (model, date). */
  riceSource: RiceSource | null;
  onReach: (value: number | null) => void;
  /** value null = back to the AI. */
  onCorrect: (field: CorrectableField, value: string | null) => void;
  onReview: (field: CorrectableField, choice: "keep" | "accept_ai") => void;
}

const fmt = (n: number) => n.toLocaleString("fr-FR");
const impactLabel = (v: number) => IMPACT_SCALE.find((s) => s.value === v)?.label ?? fmt(v);
const confidenceLabel = (v: number) => CONFIDENCE_SCALE.find((s) => s.value === v)?.label ?? fmt(v);
const effortLabel = (v: number) => EFFORT_SCALE.find((s) => s.value === v)?.label ?? fmt(v);

const FIELD_LABELS: Record<CorrectableField, string> = { blocking: "Blocage", frequency: "Fréquence", breadth: "Portée", clarity: "Clarté", agreement: "Accord", impact: "Impact", confidence: "Confiance", effort: "Effort", alignment: "Stratégie" };

const AB_KEY = "riceSignalsAb";

const AB_EVENT = "rice-signals-ab-change";

function subscribeAb(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(AB_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(AB_EVENT, onChange);
  };
}

function readAb(): boolean {
  try {
    return window.localStorage.getItem(AB_KEY) === "1";
  } catch {
    return false;
  }
}

/** The A/B test: correct the signals instead of impact and confidence. Kept per browser, off on the server. */
function useSignalsVariant(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribeAb, readAb, () => false);
  const set = (value: boolean) => {
    try {
      window.localStorage.setItem(AB_KEY, value ? "1" : "0");
    } catch {
      // Storage blocked: the choice just won't stick.
    }
    window.dispatchEvent(new Event(AB_EVENT));
  };
  return [on, set];
}

export function valueLabel(field: CorrectableField, value: string): string {
  if (field === "effort") return value;
  if (field === "impact") return impactLabel(Number(value));
  if (field === "confidence") return confidenceLabel(Number(value));
  if (field === "alignment") return value === UNJUDGED ? "non évaluée" : (FIT_META[value as StrategicFit]?.label ?? value);
  return (SIGNAL_LABELS[field] as Record<string, string>)[value] ?? value;
}

export function optionsOf(field: CorrectableField): { value: string; label: string }[] {
  if (field === "effort") return EFFORT_SIZES.map((s) => ({ value: s, label: s }));
  if (field === "impact") return IMPACT_SCALE.map((s) => ({ value: String(s.value), label: s.label }));
  if (field === "confidence") return CONFIDENCE_SCALE.map((s) => ({ value: String(s.value), label: s.label }));
  if (field === "alignment") return (Object.keys(FIT_META) as StrategicFit[]).map((value) => ({ value, label: FIT_META[value].label }));
  return Object.entries(SIGNAL_LABELS[field]).map(([value, label]) => ({ value, label }));
}

function Tag({ edited }: { edited: boolean }) {
  return (
    <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-400" title={edited ? "Corrigé par vous : gardé aux prochaines analyses, sauf si l'agent change d'avis" : "Proposé par l'agent"}>
      {edited ? "· vous" : "· agent"}
    </span>
  );
}

/** A segmented control: a bar under the chosen option slides to the new one (dark on light, white in dark mode). */
export function Choices<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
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
            key={String(o.value)}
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

const CLARITY_COUNT_LABELS: Record<Clarity, [string, string]> = {
  explicit: ["explicite", "explicites"],
  partial: ["en partie", "en partie"],
  solution_only: ["solution seulement", "solutions seulement"],
};

/** "2 explicites, 1 solution seulement" from the clarity of each request; the evolution's label for older analyses or a PO correction. */
function clarityDetail(signals: RiceSignals, clarities: readonly (Clarity | null)[], poClarity: Clarity | null): string {
  if (poClarity) return SIGNAL_LABELS.clarity[poClarity];
  const counts = clarityCounts(clarities);
  const parts = (Object.keys(counts) as Clarity[]).filter((c) => counts[c] > 0).map((c) => `${counts[c]} ${CLARITY_COUNT_LABELS[c][counts[c] > 1 ? 1 : 0]}`);
  return parts.length ? `Demandes : ${parts.join(", ")}` : SIGNAL_LABELS.clarity[signals.clarity];
}

/** Why this confidence: clarity, agreement, companies, and the impact signals nobody gave. */
function confidenceDetail(signals: RiceSignals, companies: number, clarities: readonly (Clarity | null)[], poClarity: Clarity | null): string {
  const unknown = unknownSignals(signals).length;
  return [
    clarityDetail(signals, clarities, poClarity),
    SIGNAL_LABELS.agreement[signals.agreement].toLowerCase(),
    `${companies} entreprise${companies > 1 ? "s" : ""}`,
    ...(unknown ? [`${unknown} signal${unknown > 1 ? "s" : ""} non précisé${unknown > 1 ? "s" : ""}`] : []),
  ].join(" · ");
}

/** "Contournement pénible · chaque semaine · toute l'équipe · +1 des heures par semaine". */
function impactDetail(signals: RiceSignals): string {
  const boosts = impactBoosts(signals, signals.details).map((b) =>
    b === "cost" ? `+1 ${DETAIL_LABELS.workaroundCost[signals.details!.workaroundCost].toLowerCase()}` : `+1 ${DETAIL_LABELS.businessStakes[signals.details!.businessStakes].toLowerCase()}`,
  );
  return [SIGNAL_LABELS.blocking[signals.blocking], SIGNAL_LABELS.frequency[signals.frequency].toLowerCase(), SIGNAL_LABELS.breadth[signals.breadth].toLowerCase(), ...boosts].join(" · ");
}

/** Who produced this RICE: the model of the last analysis, or a warning when it is not really the model's. */
function SourceLine({ source, rationale }: { source: RiceSource | null; rationale: string }) {
  const origin = riceOrigin(source, rationale);
  const when = source?.at ? ` · analyse du ${formatDateTime(source.at)}` : "";
  const warning = "border-t border-amber-200 bg-amber-50 px-5 py-2 text-xs font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200";
  if (origin === "rules") return <p className={warning}>Estimé sans LLM (regroupement par mots-clés) : valeurs par défaut{when}.</p>;
  if (origin === "missing") return <p className={warning}>Le modèle n&apos;a pas estimé ce besoin : valeurs neutres, à vérifier{source?.model ? ` · ${source.model}` : ""}{when}.</p>;
  if (origin === "unknown") return <p className="border-t border-zinc-100 px-5 py-2 text-xs text-zinc-400 dark:border-zinc-800">Origine de l&apos;estimation inconnue (analyse supprimée).</p>;
  return (
    <p className="border-t border-zinc-100 px-5 py-2 text-xs text-zinc-400 dark:border-zinc-800">
      Estimé par l&apos;IA · {source?.model?.replace(/^groq\//, "")}
      {when}
    </p>
  );
}

/** One correctable field in edit mode: the choices, and the AI's value when the PO changed it. */
function CorrectionRow({ field, value, ai, corrected, onCorrect }: { field: CorrectableField; value: string; ai: string | null; corrected: boolean; onCorrect: RiceControlsProps["onCorrect"] }) {
  return (
    <div className="flex flex-wrap items-center gap-4 py-3">
      <div className="w-28 text-sm font-medium">{FIELD_LABELS[field]}</div>
      <Choices label={FIELD_LABELS[field]} value={value} options={optionsOf(field)} onChange={(v) => onCorrect(field, v)} />
      {corrected && ai && (
        <span className="text-xs text-zinc-500">
          Agent : {valueLabel(field, ai)} ·{" "}
          <button type="button" onClick={() => onCorrect(field, null)} className="underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
            revenir à l&apos;agent
          </button>
        </span>
      )}
    </div>
  );
}

/** Corrections the AI no longer agrees with after new requests. */
function ReviewList({ toReview, overrides, ai, onReview }: { toReview: CorrectableField[]; overrides: PoOverrides; ai: (field: CorrectableField) => string | null; onReview: RiceControlsProps["onReview"] }) {
  const items = toReview.filter((f) => overrides[f] && ai(f));
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2 border-b border-amber-200 bg-amber-50 px-5 py-3 dark:border-amber-900 dark:bg-amber-950/40" aria-label="Corrections à revoir">
      {items.map((field) => (
        <li key={field} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span className="font-semibold text-amber-900 dark:text-amber-200">À revoir · {FIELD_LABELS[field]}</span>
          <span className="text-amber-900/80 dark:text-amber-200/80">
            vous avez mis « {valueLabel(field, overrides[field]!.value)} », l&apos;agent propose désormais « {valueLabel(field, ai(field)!)} » {field === "alignment" ? "avec la nouvelle stratégie" : "avec les nouvelles demandes"}.
          </span>
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={() => onReview(field, "keep")} className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-transparent dark:text-amber-200 dark:hover:bg-amber-900/40">
              Garder la mienne
            </button>
            <button type="button" onClick={() => onReview(field, "accept_ai")} className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700">
              Prendre celle de l&apos;agent
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function RiceControls({
  rice,
  requests,
  reachEdited,
  rationale,
  signals,
  aiSignals,
  aiEffortSize,
  overrides,
  toReview,
  companies,
  clarities,
  strategicFit,
  aiStrategicFit,
  strategicFitReason,
  riceSource,
  onReach,
  onCorrect,
  onReview,
}: RiceControlsProps) {
  const [editing, setEditing] = useState(false);
  const reach = rice.reach ?? requests;
  const setReach = (value: number) => onReach(Math.max(0, Math.round(value)));
  const corrected = (...fields: CorrectableField[]) => fields.some((f) => Boolean(overrides[f]));
  const [signalsVariant, setSignalsVariant] = useSignalsVariant();
  const ai = (field: CorrectableField): string | null => {
    if (field === "effort") return aiEffortSize;
    if (field === "alignment") return aiStrategicFit ?? UNJUDGED;
    if (!aiSignals) return null;
    if (field === "impact") return String(impactFromSignals(aiSignals));
    if (field === "confidence") return String(confidenceFromSignals(aiSignals, companies));
    return aiSignals[field];
  };
  /** A value corrected directly: shown in the signals variant, which can't change it. */
  const direct = (field: "impact" | "confidence") =>
    overrides[field] && (
      <p className="pb-1 text-xs text-zinc-500">
        Corrigé directement à « {valueLabel(field, overrides[field]!.value)} » : les signaux ne le changent pas.{" "}
        <button type="button" onClick={() => onCorrect(field, null)} className="underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
          revenir au calcul
        </button>
      </p>
    );
  const effortSize = (overrides.effort?.value as EffortSize | undefined) ?? aiEffortSize ?? (EFFORT_SCALE.find((s) => s.value === rice.effort)?.label as EffortSize | undefined) ?? "M";

  const values = [
    { key: "reach", label: "Reach", edited: reachEdited, value: fmt(reach), detail: rice.reach === null ? `${requests} demande${requests > 1 ? "s" : ""}` : "utilisateurs" },
    {
      key: "impact",
      label: "Impact",
      edited: corrected("impact", "blocking", "frequency", "breadth"),
      value: impactLabel(rice.impact),
      detail: overrides.impact ? `Agent : ${valueLabel("impact", ai("impact") ?? "")}` : signals ? impactDetail(signals) : `×${fmt(rice.impact)}`,
    },
    {
      key: "confidence",
      label: "Confiance",
      edited: corrected("confidence", "clarity", "agreement"),
      value: confidenceLabel(rice.confidence),
      detail: overrides.confidence ? `Agent : ${valueLabel("confidence", ai("confidence") ?? "")}` : signals ? confidenceDetail(signals, companies, clarities, overrides.clarity ? signals.clarity : null) : "",
    },
    { key: "effort", label: "Effort", edited: corrected("effort"), value: effortLabel(rice.effort), detail: rice.effort < 1 ? "quelques jours" : `${fmt(rice.effort)} sem.` },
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

      <ReviewList toReview={toReview} overrides={overrides} ai={ai} onReview={onReview} />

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
              <button type="button" onClick={() => onReach(null)} className="text-sm text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
                Revenir au nombre de demandes ({requests})
              </button>
            )}
          </div>

          {signals ? (
            <>
              {signalsVariant ? (
                <>
                  <div className="py-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Impact · {impactLabel(rice.impact)}</div>
                    {direct("impact")}
                    {(["blocking", "frequency", "breadth"] as const).map((f) => (
                      <CorrectionRow key={f} field={f} value={signals[f]} ai={ai(f)} corrected={corrected(f)} onCorrect={onCorrect} />
                    ))}
                  </div>
                  <div className="py-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Confiance · {confidenceLabel(rice.confidence)}</div>
                    {direct("confidence")}
                    {(["clarity", "agreement"] as const).map((f) => (
                      <CorrectionRow key={f} field={f} value={signals[f]} ai={ai(f)} corrected={corrected(f)} onCorrect={onCorrect} />
                    ))}
                  </div>
                </>
              ) : (
                <div className="py-1">
                  <CorrectionRow field="impact" value={String(rice.impact)} ai={ai("impact")} corrected={corrected("impact")} onCorrect={onCorrect} />
                  <CorrectionRow field="confidence" value={String(rice.confidence)} ai={ai("confidence")} corrected={corrected("confidence")} onCorrect={onCorrect} />
                </div>
              )}
              <div className="py-1">
                <CorrectionRow field="effort" value={effortSize} ai={ai("effort")} corrected={corrected("effort")} onCorrect={onCorrect} />
              </div>
              <div className="py-1">
                <CorrectionRow field="alignment" value={strategicFit ?? UNJUDGED} ai={ai("alignment")} corrected={corrected("alignment")} onCorrect={onCorrect} />
                {strategicFitReason && <p className="pb-3 text-xs text-zinc-500">Avis de l&apos;agent : {strategicFitReason}</p>}
              </div>
              <div className="flex items-start gap-4 py-3">
                <p className="flex-1 text-xs text-zinc-500">
                  {signalsVariant ? "Impact et confiance sont recalculés à partir des signaux. " : ""}Vos corrections restent en place aux prochaines analyses, sauf si l&apos;agent change d&apos;avis (nouvelles demandes, ou nouvelle stratégie pour l&apos;alignement) : elles passent alors « à revoir ».
                </p>
                <button
                  type="button"
                  onClick={() => setSignalsVariant(!signalsVariant)}
                  aria-pressed={signalsVariant}
                  title={signalsVariant ? "Test A/B : revenir aux valeurs finales" : "Test A/B : corriger les signaux lus par l'agent"}
                  className={`shrink-0 text-[10px] font-medium tracking-wide ${signalsVariant ? "text-zinc-500" : "text-zinc-300 hover:text-zinc-500 dark:text-zinc-700 dark:hover:text-zinc-500"}`}
                >
                  A/B
                </button>
              </div>
            </>
          ) : (
            <p className="py-4 text-sm text-zinc-500">Cette évolution vient d&apos;une ancienne analyse, sans signaux : relancez l&apos;analyse pour pouvoir corriger l&apos;impact, la confiance et l&apos;effort.</p>
          )}
        </div>
      ) : (
        <dl className="grid grid-cols-2 divide-zinc-100 sm:grid-cols-5 sm:divide-x dark:divide-zinc-800">
          {values.map((v) => (
            <div key={v.key} className="px-5 py-4">
              <dt className="text-xs text-zinc-500">
                {v.label} <Tag edited={v.edited} />
              </dt>
              <dd className="mt-1 text-xl font-semibold">{v.value}</dd>
              {v.detail && <dd className="text-xs text-zinc-400">{v.detail}</dd>}
            </div>
          ))}
          <div className="col-span-2 px-5 py-4 sm:col-span-1">
            <dt className="text-xs text-zinc-500">
              Stratégie <Tag edited={corrected("alignment")} />
            </dt>
            {strategicFit ? (
              <>
                <dd className="mt-1 text-xl font-semibold">{FIT_META[strategicFit].label}</dd>
                {corrected("alignment") ? (
                  <dd className="text-xs text-zinc-400">Agent : {valueLabel("alignment", ai("alignment")!)}</dd>
                ) : (
                  strategicFitReason && <dd className="text-xs text-zinc-400">{strategicFitReason}</dd>
                )}
              </>
            ) : (
              <>
                <dd className="mt-1 text-xl font-semibold text-zinc-400">—</dd>
                <dd className="text-xs text-zinc-400">Pas encore évaluée</dd>
              </>
            )}
          </div>
        </dl>
      )}

      {aiSignals?.details && !editing && (
        <p className="border-t border-zinc-100 px-5 py-2.5 text-xs text-zinc-500 dark:border-zinc-800">
          <span className="font-medium text-zinc-600 dark:text-zinc-300">Lu dans les demandes :</span>{" "}
          {(Object.keys(DETAIL_LABELS) as (keyof typeof DETAIL_LABELS)[])
            .map((k) => {
              const label = (DETAIL_LABELS[k] as Record<string, string>)[aiSignals.details![k]] ?? "";
              // Who is concerned inside each customer, not how many customers (that is the reach).
              return k === "audience" ? `portée chez chaque client : ${label.toLowerCase()}` : label;
            })
            .join(" · ")}
        </p>
      )}
      {rationale && !editing && <p className="border-t border-zinc-100 px-5 py-3 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">{rationale}</p>}
      {!editing && <SourceLine source={riceSource} rationale={rationale} />}
    </section>
  );
}
