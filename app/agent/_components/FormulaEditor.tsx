"use client";

import { useMemo, useState, useTransition } from "react";
import { saveFormulaAction } from "../actions";
import {
  ALIGNMENT_LABELS,
  CHURN_LABELS,
  CLASSIC_RICE,
  FACTORS,
  formulaLabel,
  formulaScore,
  formulaTerms,
  PREMIUM_CHOICES,
  WEIGHT_CHOICES,
  type Alignment,
  type ChurnLevel,
  type FormulaConfig,
  type FormulaInput,
} from "@/app/evolutions/_lib/formula";

/** Demo evolutions to see the ranking move while the formula changes. */
export interface FormulaSample {
  title: string;
  input: FormulaInput;
}

const DEMO_SAMPLES: FormulaSample[] = [
  { title: "Export PDF des rapports", input: { requests: 6, premiumRequests: 0, impact: 2, confidence: 0.8, effort: 2, criticity: 3, alignment: "neutral" } },
  { title: "Tâches récurrentes", input: { requests: 4, premiumRequests: 2, impact: 2, confidence: 0.8, effort: 2, criticity: 9, alignment: "aligned" } },
  { title: "Accès invités sur un projet", input: { requests: 3, premiumRequests: 2, impact: 2, confidence: 1, effort: 4, criticity: 7, alignment: "aligned", churnRequests: 1, premiumChurnRequests: 1 } },
  { title: "Mode sombre", input: { requests: 5, premiumRequests: 0, impact: 0.5, confidence: 1, effort: 1, criticity: 2, alignment: "off" } },
];

const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

function Segmented<T extends number>({ value, choices, render, onChange, label }: { value: T; choices: readonly T[]; render: (v: T) => string; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          role="radio"
          aria-checked={choice === value}
          onClick={() => onChange(choice)}
          className={`min-w-11 rounded-md px-2.5 py-1 text-sm tabular-nums transition-colors ${
            choice === value ? "bg-white font-semibold shadow-sm dark:bg-zinc-700" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          }`}
        >
          {render(choice)}
        </button>
      ))}
    </div>
  );
}

export default function FormulaEditor({ initial, samples }: { initial: FormulaConfig; samples: FormulaSample[] }) {
  const [config, setConfig] = useState<FormulaConfig>(initial);
  const [saved, setSaved] = useState<FormulaConfig>(initial);
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ kind: "ok" | "error"; message: string } | null>(null);
  const usingDemo = samples.length === 0;
  const SAMPLES = usingDemo ? DEMO_SAMPLES : samples;
  const dirty = JSON.stringify(config) !== JSON.stringify(saved);
  const isClassic = JSON.stringify(config) === JSON.stringify(CLASSIC_RICE);

  const ranking = useMemo(() => {
    const classic = SAMPLES.map((s) => ({ title: s.title, score: formulaScore(s.input, CLASSIC_RICE) })).sort((a, b) => b.score - a.score);
    return SAMPLES.map((s) => ({ ...s, score: formulaScore(s.input, config), terms: formulaTerms(s.input, config), classicRank: classic.findIndex((c) => c.title === s.title) }))
      .sort((a, b) => b.score - a.score)
      .map((s, rank) => ({ ...s, rank, moved: s.classicRank - rank }));
  }, [config, SAMPLES]);
  const max = Math.max(...ranking.map((r) => r.score), 0.1);

  const setWeight = (key: keyof FormulaConfig["weights"], w: number) => setConfig((c) => ({ ...c, weights: { ...c.weights, [key]: w } }));
  const setAlignment = (key: Alignment, v: number) => setConfig((c) => ({ ...c, alignmentCoefficients: { ...c.alignmentCoefficients, [key]: v } }));
  const setChurn = (key: ChurnLevel, v: number) => setConfig((c) => ({ ...c, churnCoefficients: { ...c.churnCoefficients, [key]: v } }));

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-xl bg-zinc-900 px-5 py-4 font-mono text-sm text-zinc-100 dark:bg-zinc-800">
        <div className="mb-1 font-sans text-xs uppercase tracking-wide text-zinc-400">{isClassic ? "RICE classique" : "Formule personnalisée"}</div>
        score = {formulaLabel(config)}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-1">
          <h3 className="mb-1 text-sm font-semibold">Poids des facteurs</h3>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {FACTORS.map((factor) => {
              const weight = config.weights[factor.key];
              return (
                <li key={factor.key} className={`flex flex-wrap items-center gap-3 py-3 ${weight === 0 ? "opacity-60" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">
                      {factor.divides && <span className="mr-1 text-zinc-400">÷</span>}
                      {factor.label}
                    </div>
                    <div className="text-xs text-zinc-500">{factor.hint}</div>
                  </div>
                  <Segmented label={`Poids ${factor.label}`} value={weight} choices={WEIGHT_CHOICES} render={(w) => (w === 0 ? "Off" : fmt(w))} onChange={(w) => setWeight(factor.key, w)} />
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-zinc-500">Le poids est un exposant : 0,5 adoucit un facteur, 2 double son influence. Multiplier par une constante ne changerait pas le classement.</p>

          <h3 className="mb-1 mt-5 text-sm font-semibold">Clients premium</h3>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">Une demande venant d&apos;un domaine premium compte dans le Reach comme…</p>
            <Segmented label="Multiplicateur premium" value={config.premiumMultiplier} choices={PREMIUM_CHOICES} render={(v) => (v === 1 ? "1 demande" : `${v} demandes`)} onChange={(v) => setConfig((c) => ({ ...c, premiumMultiplier: v }))} />
          </div>

          <Coefficients
            title="Coefficients d'alignement"
            off={config.weights.alignment === 0}
            labels={ALIGNMENT_LABELS}
            values={config.alignmentCoefficients}
            onChange={setAlignment}
          />

          <Coefficients
            title="Coefficients de risque de churn"
            hint="Repéré au tri sur chaque demande ; « premium » si le client à risque est sur un domaine premium."
            off={config.weights.churn === 0}
            labels={CHURN_LABELS}
            values={config.churnCoefficients}
            onChange={setChurn}
          />
        </div>

        <div>
          <h3 className="mb-1 text-sm font-semibold">{usingDemo ? "Aperçu sur des évolutions de démo" : "Aperçu sur vos évolutions à étudier"}</h3>
          <ol className="flex flex-col gap-3">
            {ranking.map((r) => (
              <li key={r.title} className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
                <div className="flex items-baseline gap-2">
                  <span className="w-5 text-sm font-semibold text-zinc-400">{r.rank + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.title}</span>
                  {r.moved !== 0 && (
                    <span className={`text-xs font-semibold ${r.moved > 0 ? "text-emerald-600" : "text-red-600"}`}>
                      {r.moved > 0 ? "▲" : "▼"} {Math.abs(r.moved)}
                    </span>
                  )}
                  <span className="text-lg font-semibold tabular-nums">{fmt(r.score)}</span>
                </div>
                <div className="ml-7 mt-1.5 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div className="h-1.5 rounded-full bg-sky-600 transition-all" style={{ width: `${(r.score / max) * 100}%` }} />
                </div>
                <div className="ml-7 mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-zinc-500">
                  {r.terms.map((t) => (
                    <span key={t.key}>
                      {t.key === "effort" ? "÷ " : ""}
                      {t.label} {t.detail}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-zinc-500">▲▼ : places gagnées ou perdues par rapport au RICE classique.</p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        {!isClassic && (
          <button type="button" onClick={() => setConfig(CLASSIC_RICE)} className="mr-auto text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
            Revenir au RICE classique
          </button>
        )}
        {dirty && (
          <button type="button" onClick={() => setConfig(saved)} className="text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
            Annuler
          </button>
        )}
        {status && <span className={`text-sm ${status.kind === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}`}>{status.message}</span>}
        <button
          type="button"
          disabled={!dirty || pending}
          onClick={() =>
            start(async () => {
              const result = await saveFormulaAction(config).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
              if (result.ok) {
                setSaved(config);
                setStatus({ kind: "ok", message: "Formule enregistrée : les scores des évolutions sont recalculés." });
              } else setStatus({ kind: "error", message: result.error });
            })
          }
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Enregistrement…" : "Enregistrer la formule"}
        </button>
      </div>
    </div>
  );
}

/** One coefficient per level of a factor (alignment, churn risk). */
function Coefficients<K extends string>({
  title,
  hint,
  off,
  labels,
  values,
  onChange,
}: {
  title: string;
  hint?: string;
  off: boolean;
  labels: Record<K, string>;
  values: Record<K, number>;
  onChange: (key: K, value: number) => void;
}) {
  return (
    <div className={off ? "opacity-60" : ""}>
      <h3 className="mb-1 mt-5 text-sm font-semibold">{title}</h3>
      {hint && <p className="mb-2 text-xs text-zinc-500">{hint}</p>}
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(labels) as K[]).map((key) => (
          <label key={key} className="flex flex-col gap-1 rounded-lg border border-zinc-200 p-2.5 text-xs dark:border-zinc-800">
            <span className="text-zinc-500">{labels[key]}</span>
            <span className="flex items-center gap-1 text-base font-semibold">
              ×
              <input
                type="number"
                step={0.1}
                min={0.1}
                max={3}
                value={values[key]}
                onChange={(e) => onChange(key, Math.min(3, Math.max(0.1, Number(e.target.value) || 1)))}
                className="w-16 rounded border border-zinc-300 bg-white px-1.5 py-0.5 tabular-nums dark:border-zinc-700 dark:bg-zinc-900"
              />
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
