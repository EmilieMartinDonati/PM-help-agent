"use client";

import { useState, useTransition } from "react";
import { addPersona, editPersona, removePersona } from "../persona-actions";
import { MAX_PERSONA_DESCRIPTION, MAX_PERSONA_NAME, MAX_PERSONAS, type Persona } from "../_lib/personas";

type Result = { ok: true } | { ok: false; error: string };
const FIELD = "w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900";

function initials(name: string): string {
  return name
    .split(/[\s/'-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

function PersonaForm({ initial, submitLabel, onSubmit, onCancel }: { initial: { name: string; description: string }; submitLabel: string; onSubmit: (v: { name: string; description: string }) => Promise<Result>; onCancel?: () => void }) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const result = await onSubmit({ name, description }).catch((): Result => ({ ok: false, error: "Impossible de joindre le serveur." }));
          if (result.ok) {
            setError(null);
            if (!onCancel) {
              setName("");
              setDescription("");
            }
          } else setError(result.error);
        });
      }}
      className="flex flex-col gap-2"
    >
      <input value={name} maxLength={MAX_PERSONA_NAME} onChange={(e) => setName(e.target.value)} placeholder="Ex. Responsable qualité" aria-label="Nom du persona" className={FIELD} />
      <textarea
        value={description}
        maxLength={MAX_PERSONA_DESCRIPTION}
        onChange={(e) => setDescription(e.target.value)}
        rows={3}
        placeholder="Qui est-ce, que fait-il avec le produit, qu'est-ce qui compte pour lui ?"
        aria-label="Description du persona"
        className={FIELD}
      />
      <div className="flex items-center justify-end gap-2">
        {error && <span className="mr-auto text-xs text-red-600">{error}</span>}
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-md px-2 py-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
            Annuler
          </button>
        )}
        <button type="submit" disabled={pending || !name.trim()} className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          {pending ? "Enregistrement…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

function PersonaCard({ persona }: { persona: Persona }) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();

  return (
    <li className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
      {editing ? (
        <PersonaForm
          initial={persona}
          submitLabel="Enregistrer"
          onCancel={() => setEditing(false)}
          onSubmit={async (value) => {
            const result = await editPersona(persona.id, value);
            if (result.ok) setEditing(false);
            return result;
          }}
        />
      ) : (
        <div className="flex gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-300" aria-hidden="true">
            {initials(persona.name)}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">{persona.name}</h3>
            {persona.description && <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{persona.description}</p>}
            <div className="mt-2 flex gap-3 text-xs">
              <button type="button" onClick={() => setEditing(true)} className="font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
                Modifier
              </button>
              {confirmDelete ? (
                <button type="button" disabled={pending} onClick={() => start(async () => void (await removePersona(persona.id)))} className="font-semibold text-red-600">
                  Confirmer la suppression
                </button>
              ) : (
                <button type="button" onClick={() => setConfirmDelete(true)} className="font-medium text-zinc-500 hover:text-red-600">
                  Supprimer
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

export default function PersonasSection({ personas }: { personas: Persona[] }) {
  const [adding, setAdding] = useState(false);

  return (
    <section aria-labelledby="personas-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="personas-title" className="text-lg font-semibold">
            Personas <span className="text-base font-normal text-zinc-500">· {personas.length}</span>
          </h2>
        </div>
        {personas.length < MAX_PERSONAS && !adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Ajouter un persona
          </button>
        )}
      </div>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {personas.map((persona) => (
          <PersonaCard key={persona.id} persona={persona} />
        ))}
        {adding && (
          <li className="rounded-xl border-2 border-dashed border-zinc-300 p-4 dark:border-zinc-700">
            <PersonaForm
              initial={{ name: "", description: "" }}
              submitLabel="Ajouter"
              onCancel={() => setAdding(false)}
              onSubmit={async (value) => {
                const result = await addPersona(value);
                if (result.ok) setAdding(false);
                return result;
              }}
            />
          </li>
        )}
      </ul>
    </section>
  );
}
