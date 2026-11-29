"use client";

import { useState, useTransition } from "react";
import { saveStrategyAction } from "../strategy-actions";
import type { ProductStrategy } from "../_lib/strategy";

const FIELD = "w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900";
const CARD = "rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950";

const EXAMPLE_STRATEGY =
  "Sur les six prochains mois, on veut devenir l'outil de référence des agences qui travaillent avec leurs clients. Priorité à la collaboration avec l'extérieur : inviter clients et prestataires sur un projet sans leur ouvrir tout l'espace. Les tâches restent le cœur du produit, on doit les fiabiliser : récurrence, dépendances, rappels. On veut aussi réduire la friction à l'arrivée avec les intégrations Slack, Google Agenda et l'import depuis Trello ou Asana. Le mode sombre et la personnalisation visuelle ne sont pas une priorité.";

type Save = (patch: Partial<ProductStrategy>) => Promise<{ ok: true; value: ProductStrategy } | { ok: false; error: string }>;

const save: Save = (patch) => saveStrategyAction(patch).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function StrategyCard({ initial }: { initial: ProductStrategy }) {
  const [saved, setSaved] = useState({ text: initial.strategy, period: initial.periodStart ?? currentMonth() });
  const [text, setText] = useState(saved.text);
  const [period, setPeriod] = useState(saved.period);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; message: string } | null>(null);
  const [pending, start] = useTransition();

  const [y, m] = period.split("-").map(Number);
  const startLabel = new Date(y!, m! - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const end = new Date(y!, m! - 1 + 5, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const dirty = text.trim() !== saved.text.trim() || period !== saved.period;

  const submit = () =>
    start(async () => {
      const result = await save({ strategy: text, periodStart: period });
      if (!result.ok) return setStatus({ kind: "error", message: result.error });
      const textChanged = result.value.strategy !== saved.text.trim();
      setSaved({ text: result.value.strategy, period: result.value.periodStart ?? period });
      setText(result.value.strategy);
      setStatus({
        kind: "ok",
        message: textChanged
          ? result.value.strategy
            ? "Stratégie enregistrée. Elle servira à évaluer l'alignement des prochaines évolutions estimées."
            : "Stratégie effacée : l'alignement des prochaines évolutions ne sera plus évalué."
          : "Enregistré.",
      });
    });

  return (
    <section aria-labelledby="strategy-title" className={CARD}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="strategy-title" className="text-lg font-semibold">
            Stratégie des six prochains mois
          </h2>
          <p className="text-sm text-zinc-500">
            De {startLabel} à {end}. L&apos;agent d&apos;analyse s&apos;en sert pour noter l&apos;alignement de chaque évolution.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-500">
          Début
          <input type="month" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} className={`${FIELD} w-auto`} />
        </label>
      </div>

      <div className="relative rounded-xl border border-zinc-300 dark:border-zinc-700">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={9}
          maxLength={6000}
          aria-label="Stratégie des six prochains mois"
          placeholder="Où va le produit ces six prochains mois ? Pour quels clients ? Qu'est-ce qui n'est pas une priorité ?"
          className="w-full resize-y rounded-xl bg-white px-4 py-3 text-[15px] leading-relaxed outline-none dark:bg-zinc-900"
        />
        <div className="flex flex-wrap items-center gap-3 border-t border-zinc-200 px-3 py-2 dark:border-zinc-800">
          {!text.trim() && (
            <button type="button" onClick={() => setText(EXAMPLE_STRATEGY)} className="text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
              Utiliser un exemple
            </button>
          )}
          <span className="ml-auto text-xs text-zinc-400">{words} mots</span>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-end gap-3">
        {status && <span className={`mr-auto text-sm ${status.kind === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}`}>{status.message}</span>}
        {dirty && (
          <button type="button" onClick={() => { setText(saved.text); setPeriod(saved.period); setStatus(null); }} className="text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
            Annuler
          </button>
        )}
        <button type="button" onClick={submit} disabled={!dirty || pending} className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          {pending ? "Enregistrement…" : "Enregistrer la stratégie"}
        </button>
      </div>
    </section>
  );
}

export default function StrategySection({ initial }: { initial: ProductStrategy }) {
  return (
    <div className="mx-auto max-w-4xl">
      <StrategyCard initial={initial} />
    </div>
  );
}
