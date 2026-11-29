"use client";

import { FieldArray, Form, useFormikContext } from "formik";
import { useAiHighlight } from "../_lib/ai-highlight";
import { todayIso } from "../_lib/dates";
import type { DataSource } from "../_lib/repository";
import type { ConfigurationFormValues, Module } from "../_lib/types";
import type { SaveStatus } from "./ConfigurationWorkspace";
import ModuleCard from "./ModuleCard";

function emptyModule(): Module {
  return { id: crypto.randomUUID(), name: "", description: "", criticity: 5, lastUpdateDate: todayIso(), features: [] };
}

interface ConfigurationFormProps {
  status: SaveStatus;
  dataSource: DataSource;
}

export default function ConfigurationForm({ status, dataSource }: ConfigurationFormProps) {
  const { values, dirty, isSubmitting, isValid, submitCount, resetForm } = useFormikContext<ConfigurationFormValues>();
  const { paths, clearAll } = useAiHighlight();

  return (
    <Form noValidate className="flex flex-col gap-4">
      <div className="sticky top-14 z-10 -mx-6 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50/95 px-6 py-3 backdrop-blur dark:border-zinc-800 dark:bg-black/90">
        <div>
          <h2 className="text-lg font-semibold">Modules et fonctionnalités</h2>
          <p className="text-sm text-zinc-500">
            Le découpage de votre produit, avec la criticité de chaque partie.{" "}
            {paths.size > 0 && (
              <span className="text-amber-700 dark:text-amber-400">
                {paths.size} champ{paths.size > 1 ? "s" : ""} pré-rempli{paths.size > 1 ? "s" : ""} par l&apos;IA à relire.
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status.kind === "saved" && !dirty && (
            <span className="text-sm text-green-700 dark:text-green-400">
              {status.persisted ? "Enregistré ✓" : "Validé (mode démo, rien n'est enregistré)"}
            </span>
          )}
          {dirty && <span className="text-sm text-zinc-500">Modifications non enregistrées</span>}
          <button
            type="button"
            disabled={!dirty || isSubmitting}
            onClick={() => {
              clearAll();
              resetForm();
            }}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={!dirty || isSubmitting}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {isSubmitting ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </div>

      {dataSource === "mock" && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          Mode démo : Supabase n&apos;est pas configuré, ce sont des données factices et rien n&apos;est enregistré. Voir le README pour connecter la base.
        </p>
      )}

      {status.kind === "error" && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {status.message}
        </p>
      )}

      {submitCount > 0 && !isValid && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          Certains champs sont invalides. Corrigez-les avant d&apos;enregistrer.
        </p>
      )}

      <FieldArray name="modules">
        {({ push, remove }) => (
          <>
            {values.modules.map((module, index) => (
              <ModuleCard key={module.id} module={module} index={index} onRemove={() => remove(index)} />
            ))}
            <button
              type="button"
              onClick={() => push(emptyModule())}
              className="rounded-xl border-2 border-dashed border-zinc-300 py-4 text-sm font-medium text-zinc-600 hover:border-zinc-400 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
            >
              + Ajouter un module
            </button>
          </>
        )}
      </FieldArray>
    </Form>
  );
}
