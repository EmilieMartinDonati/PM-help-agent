"use client";

import { FieldArray } from "formik";
import { useState } from "react";
import { hasAiChanges, useAiHighlight } from "../_lib/ai-highlight";
import { todayIso } from "../_lib/dates";
import type { Feature, Module } from "../_lib/types";
import Field from "./Field";

interface ModuleCardProps {
  module: Module;
  index: number;
  onRemove: () => void;
}

function emptyFeature(): Feature {
  return { id: crypto.randomUUID(), name: "", description: "", criticity: 5, lastUpdateDate: todayIso() };
}

export default function ModuleCard({ module, index, onRemove }: ModuleCardProps) {
  // Collapsed on arrival; a module filled by the assistant opens itself.
  const [collapsed, setCollapsed] = useState(true);
  // Removing an item shifts the indices in the Formik paths below it, so removals clear all highlights.
  const { paths, clearAll } = useAiHighlight();
  const base = `modules.${index}`;
  const isAi = hasAiChanges(paths, base);
  const isOpen = !collapsed || isAi;

  return (
    <section
      className={`rounded-xl border bg-white p-4 shadow-sm dark:bg-zinc-950 ${
        isAi ? "border-amber-400 ring-2 ring-amber-200 dark:ring-amber-900" : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={isOpen}
          className="flex items-center gap-2 text-left text-base font-semibold"
        >
          <span className={`inline-block text-xs transition-transform ${isOpen ? "rotate-90" : ""}`} aria-hidden="true">
            ▶
          </span>
          {module.name || "Nouveau module"}
          <span className="text-xs font-normal text-zinc-500">
            {module.features.length} fonctionnalité{module.features.length > 1 ? "s" : ""}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            clearAll();
            onRemove();
          }}
          className="rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
        >
          Supprimer le module
        </button>
      </div>

      {isOpen && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_7rem_10rem]">
            <Field name={`${base}.name`} label="Nom du module" placeholder="Ex. Paiements" />
            <Field name={`${base}.criticity`} label="Criticité (1-10)" kind="criticity" />
            <Field name={`${base}.lastUpdateDate`} label="Dernière mise à jour" kind="date" />
            <Field name={`${base}.description`} label="Description" kind="textarea" className="sm:col-span-3" />
          </div>

          <FieldArray name={`${base}.features`}>
            {({ push, remove }) => (
              <div className="mt-4">
                <h3 className="mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">Fonctionnalités</h3>
                {module.features.length === 0 && (
                  <p className="mb-2 text-sm text-zinc-500">Aucune fonctionnalité pour l&apos;instant.</p>
                )}
                <ul className="flex flex-col gap-2">
                  {module.features.map((feature, featureIndex) => {
                    const featureBase = `${base}.features.${featureIndex}`;
                    const featureIsAi = hasAiChanges(paths, featureBase);
                    return (
                      <li
                        key={feature.id}
                        className={`rounded-lg border p-3 ${
                          featureIsAi
                            ? "border-amber-300 bg-amber-50/50 dark:border-amber-700 dark:bg-amber-950/20"
                            : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50"
                        }`}
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_7rem_10rem_auto] sm:items-start">
                          <Field name={`${featureBase}.name`} label="Nom" placeholder="Ex. Remboursements" />
                          <Field name={`${featureBase}.criticity`} label="Criticité" kind="criticity" />
                          <Field name={`${featureBase}.lastUpdateDate`} label="Mise à jour" kind="date" />
                          <button
                            type="button"
                            onClick={() => {
                              clearAll();
                              remove(featureIndex);
                            }}
                            aria-label={`Supprimer la fonctionnalité ${feature.name}`}
                            className="self-end rounded-md px-2 py-1.5 text-xs text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
                          >
                            Supprimer
                          </button>
                          <Field
                            name={`${featureBase}.description`}
                            label="Description"
                            kind="textarea"
                            className="sm:col-span-4"
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  onClick={() => push(emptyFeature())}
                  className="mt-2 rounded-md px-2 py-1 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  + Ajouter une fonctionnalité
                </button>
              </div>
            )}
          </FieldArray>
        </>
      )}
    </section>
  );
}

