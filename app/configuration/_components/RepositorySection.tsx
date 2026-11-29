"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/*
 * Fake GitHub repository import (demo): nothing is sent to GitHub. The
 * "parsing" plays a few timed steps, then shows a canned result.
 */

const FIELD = "w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900";
const CARD = "rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950";

const STEPS = ["Connexion au dépôt", "Lecture de l'arborescence", "Détection de la stack", "Repérage des modules et fonctionnalités"];
const STEP_MS = 900;

const REPO_RE = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$|^([\w.-]+)\/([\w.-]+)$/;

const FAKE_RESULT = {
  files: 1284,
  languages: [
    { name: "TypeScript", share: 78 },
    { name: "CSS", share: 9 },
    { name: "SQL", share: 7 },
    { name: "Autres", share: 6 },
  ],
  stack: ["Next.js", "React", "Supabase", "Tailwind CSS", "Vitest"],
  modules: [
    { path: "app/projects", name: "Projets", features: 4 },
    { path: "app/tasks", name: "Tâches", features: 5 },
    { path: "app/views", name: "Vues", features: 5 },
    { path: "app/collaboration", name: "Collaboration", features: 4 },
    { path: "app/workspace", name: "Espaces et équipes", features: 4 },
    { path: "app/billing", name: "Facturation", features: 4 },
    { path: "app/integrations", name: "Intégrations", features: 4 },
  ],
};

type Phase = { kind: "idle" } | { kind: "parsing"; step: number } | { kind: "done"; repo: string; branch: string };

function parseRepo(value: string): string | null {
  const match = value.trim().match(REPO_RE);
  if (!match) return null;
  const owner = match[1] ?? match[3];
  const name = match[2] ?? match[4];
  return `${owner}/${name}`;
}

export default function RepositorySection() {
  const [url, setUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const [ignoreTests, setIgnoreTests] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const start = () => {
    const repo = parseRepo(url);
    if (!repo) {
      setError("Entrez l'URL d'un dépôt GitHub, par exemple github.com/acme/gestion-projets.");
      return;
    }
    if (!branch.trim()) {
      setError("Indiquez la branche à analyser.");
      return;
    }
    setError(null);
    timers.current.forEach(clearTimeout);
    setPhase({ kind: "parsing", step: 0 });
    timers.current = STEPS.map((_, i) =>
      setTimeout(() => setPhase(i < STEPS.length - 1 ? { kind: "parsing", step: i + 1 } : { kind: "done", repo, branch: branch.trim() }), (i + 1) * STEP_MS),
    );
  };

  const parsing = phase.kind === "parsing";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <section aria-labelledby="repo-title" className={CARD}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="repo-title" className="text-lg font-semibold">
              Dépôt Github
            </h2>
            <p className="mt-1 text-sm text-zinc-500">Importez le dépôt GitHub du produit : l&apos;agent y repère les modules et fonctionnalités pour pré-remplir l&apos;onglet Produit.</p>
          </div>
          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="Aucune requête n'est envoyée à GitHub">
            Démo
          </span>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            start();
          }}
          className="mt-5 flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1 text-sm font-medium">
            URL du dépôt
            <input
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
              placeholder="https://github.com/acme/gestion-projets"
              className={FIELD}
              disabled={parsing}
              inputMode="url"
              autoComplete="off"
            />
          </label>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex w-48 flex-col gap-1 text-sm font-medium">
              Branche
              <input value={branch} onChange={(e) => setBranch(e.target.value)} className={FIELD} disabled={parsing} autoComplete="off" />
            </label>
            <label className="flex items-center gap-2 pb-1.5 text-sm text-zinc-600 dark:text-zinc-400">
              <input type="checkbox" checked={ignoreTests} onChange={(e) => setIgnoreTests(e.target.checked)} disabled={parsing} />
              Ignorer les tests et les fichiers générés
            </label>
          </div>
          <div className="flex items-center justify-end gap-3">
            {error && <span className="mr-auto text-xs text-red-600">{error}</span>}
            <button type="submit" disabled={parsing} className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
              {parsing ? "Analyse en cours…" : phase.kind === "done" ? "Relancer l'analyse" : "Analyser le dépôt"}
            </button>
          </div>
        </form>

        {phase.kind !== "idle" && (
          <ol className="mt-5 flex flex-col gap-2 border-t border-zinc-100 pt-4 text-sm dark:border-zinc-800" aria-live="polite">
            {STEPS.map((label, i) => {
              const state = phase.kind === "done" || i < phase.step ? "done" : i === phase.step ? "current" : "todo";
              return (
                <li key={label} className={`flex items-center gap-2 ${state === "todo" ? "text-zinc-400" : ""}`}>
                  <span
                    aria-hidden
                    className={`size-2.5 rounded-full ${state === "done" ? "bg-emerald-500" : state === "current" ? "animate-pulse bg-sky-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
                  />
                  {label}
                  {state === "done" && <span className="sr-only"> : terminé</span>}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {phase.kind === "done" && (
        <section aria-labelledby="repo-result-title" className={CARD}>
          <h2 id="repo-result-title" className="text-lg font-semibold">
            {phase.repo} <span className="text-base font-normal text-zinc-500">· {phase.branch}</span>
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {FAKE_RESULT.files.toLocaleString("fr-FR")} fichiers analysés{ignoreTests ? ", tests et fichiers générés exclus" : ""}.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {FAKE_RESULT.stack.map((s) => (
              <span key={s} className="rounded-full border border-zinc-300 px-2.5 py-0.5 text-xs text-zinc-700 dark:border-zinc-700 dark:text-zinc-300">
                {s}
              </span>
            ))}
          </div>

          <div className="mt-4 flex h-2 overflow-hidden rounded-full" role="img" aria-label={FAKE_RESULT.languages.map((l) => `${l.name} ${l.share} %`).join(", ")}>
            {FAKE_RESULT.languages.map((l, i) => (
              <span key={l.name} style={{ width: `${l.share}%` }} className={["bg-sky-500", "bg-violet-500", "bg-emerald-500", "bg-zinc-300 dark:bg-zinc-700"][i]} />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-zinc-500">{FAKE_RESULT.languages.map((l) => `${l.name} ${l.share} %`).join(" · ")}</p>

          <h3 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-zinc-500">Modules détectés · {FAKE_RESULT.modules.length}</h3>
          <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
            {FAKE_RESULT.modules.map((m) => (
              <li key={m.path} className="flex items-center justify-between gap-4 py-2">
                <span className="font-medium">{m.name}</span>
                <span className="flex items-center gap-3 text-zinc-500">
                  <code className="text-xs">{m.path}</code>
                  <span className="w-28 text-right">{m.features} fonctionnalités</span>
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex justify-end">
            <Link href="/configuration/produit" className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-semibold hover:border-zinc-900 dark:border-zinc-700 dark:hover:border-zinc-100">
              Voir dans Produit →
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
