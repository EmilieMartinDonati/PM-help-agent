"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { resetDatabaseAction } from "../reset-actions";

const GROUPS = [
  { key: "data", label: "Feedbacks, évolutions et user stories", hint: "Les emails déjà reçus ne seront pas réimportés : seuls les nouveaux arrivent." },
  { key: "configuration", label: "Configuration", hint: "Modules, fonctionnalités, personas, stratégie et clients premium." },
  { key: "rules", label: "Règles de l'agent", hint: "Réglages du tri, formule de priorisation, consignes : retour aux valeurs par défaut." },
  { key: "evaluations", label: "Évaluations", hint: "Toutes les versions évaluées (Qualité → Regroupement / RICE → Évaluations) et les réponses du modèle enregistrées pour les rejouer. Le jeu de référence est gardé." },
  { key: "costs", label: "Traces des coûts", hint: "Tous les appels LLM enregistrés : l'onglet Coûts repart de zéro." },
] as const;

const CONFIRM_WORD = "VIDER";

export default function ResetDatabaseButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(["data"]);
  const [typed, setTyped] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pending]);

  const reset = () =>
    start(async () => {
      const result = await resetDatabaseAction(selected).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
      if (result.ok) {
        setMessage({ kind: "ok", text: `${result.emptied.length} tables vidées.` });
        setTyped("");
        router.refresh();
      } else setMessage({ kind: "error", text: result.error });
    });

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setMessage(null);
        }}
        className="mb-2 ml-auto rounded-md border border-red-300 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
      >
        Vider la base
      </button>
      {/* Rendered in <body>: the button sits in a translated container, which would trap a fixed overlay. */}
      {open &&
        createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !pending && setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="reset-title" onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-950">
            <h2 id="reset-title" className="text-lg font-semibold">
              Vider la base
            </h2>
            <p className="mt-1 text-sm text-zinc-500">Les tables restent, leurs lignes sont supprimées. C&apos;est définitif.</p>
            <ul className="mt-4 flex flex-col gap-2">
              {GROUPS.map((g) => (
                <li key={g.key}>
                  <label className="flex cursor-pointer gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                    <input
                      type="checkbox"
                      checked={selected.includes(g.key)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, g.key] : s.filter((x) => x !== g.key)))}
                      className="mt-0.5 h-4 w-4"
                    />
                    <span>
                      <span className="block text-sm font-semibold">{g.label}</span>
                      <span className="block text-xs text-zinc-500">{g.hint}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="mt-4 block text-sm">
              Tapez <strong>{CONFIRM_WORD}</strong> pour confirmer
              <input value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
            </label>
            {message && <p className={`mt-3 text-sm ${message.kind === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}`}>{message.text}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded-md px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800">
                Fermer
              </button>
              <button
                type="button"
                disabled={pending || selected.length === 0 || typed.trim().toUpperCase() !== CONFIRM_WORD}
                onClick={reset}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40"
              >
                {pending ? "Suppression…" : "Vider"}
              </button>
            </div>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
