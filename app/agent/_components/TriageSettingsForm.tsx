"use client";

import { useState, useTransition } from "react";
import { saveTriageSettingsAction } from "../actions";
import type { TriageSettings } from "../_lib/types";

interface TriageSettingsFormProps {
  initial: TriageSettings;
  modules: { id: string; name: string; criticity: number; features: { criticity: number }[] }[];
}

const LABEL = "text-sm font-semibold";
const HINT = "text-xs text-zinc-500";

export default function TriageSettingsForm({ initial, modules }: TriageSettingsFormProps) {
  const [threshold, setThreshold] = useState(initial.criticalThreshold);
  const [alwaysCritical, setAlwaysCritical] = useState<string[]>(initial.alwaysCriticalModuleIds);
  const [keywords, setKeywords] = useState<string[]>(initial.blockingKeywords);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<{ kind: "idle" | "saved" } | { kind: "error"; message: string }>({ kind: "idle" });
  const [saving, startSaving] = useTransition();

  const dirty =
    threshold !== initial.criticalThreshold ||
    alwaysCritical.slice().sort().join() !== initial.alwaysCriticalModuleIds.slice().sort().join() ||
    keywords.join("\n") !== initial.blockingKeywords.join("\n");

  const featureCount = modules.reduce((n, m) => n + m.features.length, 0);
  const criticalFeatures = modules.reduce((n, m) => n + m.features.filter((f) => f.criticity >= threshold).length, 0);

  const addKeyword = () => {
    const value = draft.trim();
    if (value && !keywords.some((k) => k.toLowerCase() === value.toLowerCase())) setKeywords([...keywords, value]);
    setDraft("");
  };

  const save = () =>
    startSaving(async () => {
      const result = await saveTriageSettingsAction({ criticalThreshold: threshold, alwaysCriticalModuleIds: alwaysCritical, blockingKeywords: keywords }).catch(() => ({
        ok: false as const,
        error: "Impossible de joindre le serveur.",
      }));
      setStatus(result.ok ? { kind: "saved" } : { kind: "error", message: result.error });
    });

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-2 md:grid-cols-[16rem_1fr] md:items-start">
        <div>
          <label htmlFor="threshold" className={LABEL}>
            Seuil de criticité
          </label>
          <p className={HINT}>Un bug est critique si la criticité de sa fonctionnalité atteint ce seuil.</p>
        </div>
        <div>
          <select
            id="threshold"
            value={threshold}
            onChange={(e) => {
              setThreshold(Number(e.target.value));
              setStatus({ kind: "idle" });
            }}
            className="h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          >
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                ≥ {n}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            {criticalFeatures} fonctionnalité{criticalFeatures > 1 ? "s" : ""} sur {featureCount} au-dessus du seuil : un bug sur l&apos;une d&apos;elles part dans #dev.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-[16rem_1fr] md:items-start">
        <div>
          <span className={LABEL}>Modules toujours critiques</span>
          <p className={HINT}>Tout bug sur ces modules est critique, quelle que soit la fonctionnalité.</p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {modules.map((m) => {
            const checked = alwaysCritical.includes(m.id);
            return (
              <label
                key={m.id}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${
                  checked ? "border-zinc-900 bg-zinc-50 dark:border-zinc-100 dark:bg-zinc-900" : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => {
                    setAlwaysCritical(checked ? alwaysCritical.filter((id) => id !== m.id) : [...alwaysCritical, m.id]);
                    setStatus({ kind: "idle" });
                  }}
                  className="h-4 w-4 accent-zinc-900"
                />
                <span className="flex-1">{m.name}</span>
                <span className="text-xs text-zinc-500">criticité {m.criticity}</span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-[16rem_1fr] md:items-start">
        <div>
          <label htmlFor="keyword" className={LABEL}>
            Mots-clés bloquants
          </label>
          <p className={HINT}>Un bug dont le message contient l&apos;un d&apos;eux est bloquant, donc critique, même si l&apos;agent a dit le contraire.</p>
        </div>
        <div>
          <div className="flex flex-wrap gap-2">
            {keywords.map((k) => (
              <span key={k} className="flex items-center gap-1 rounded-full bg-red-50 py-1 pl-3 pr-1 text-sm text-red-800 dark:bg-red-950 dark:text-red-300">
                {k}
                <button
                  type="button"
                  aria-label={`Retirer ${k}`}
                  onClick={() => {
                    setKeywords(keywords.filter((x) => x !== k));
                    setStatus({ kind: "idle" });
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-red-100 dark:hover:bg-red-900"
                >
                  ×
                </button>
              </span>
            ))}
            {keywords.length === 0 && <span className="text-sm text-zinc-400">Aucun mot-clé pour l&apos;instant.</span>}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              id="keyword"
              value={draft}
              maxLength={60}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addKeyword();
                  setStatus({ kind: "idle" });
                }
              }}
              placeholder="page blanche, perte de données…"
              className="h-10 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button type="button" onClick={addKeyword} className="rounded-lg border border-zinc-300 px-3 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
              Ajouter
            </button>
          </div>
          <p className={`mt-1 ${HINT}`}>Les accents et les majuscules ne comptent pas.</p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        {status.kind === "saved" && !dirty && <span className="text-sm text-emerald-700 dark:text-emerald-400">Enregistré ✓</span>}
        {status.kind === "error" && <span className="text-sm text-red-600">{status.message}</span>}
        {dirty && <span className="text-sm text-zinc-500">Modifications non enregistrées</span>}
        <button
          type="button"
          onClick={save}
          disabled={!dirty || saving}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}
