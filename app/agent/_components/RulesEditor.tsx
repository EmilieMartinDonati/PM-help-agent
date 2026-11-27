"use client";

import { useState, useTransition } from "react";
import { addRule, editRule, removeRule } from "../actions";
import { AUTHOR_LABEL, MAX_INSTRUCTIONS_CHARS, MAX_RULE_LENGTH, MAX_RULES_PER_SCOPE } from "../_lib/rules";
import type { AgentRule, RuleAuthor, RuleScope } from "../_lib/types";

interface RulesEditorProps {
  scope: RuleScope;
  rules: AgentRule[];
  examples: string[];
}

const AUTHORS: RuleAuthor[] = ["product_owner", "customer_service"];
const FIELD = "rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100";

function RuleRow({ rule }: { rule: AgentRule }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(rule.text);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      const result = await action().catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
      setError(result.ok ? null : result.error);
      if (result.ok) after?.();
    });

  return (
    <li className={`rounded-xl border p-4 ${rule.enabled ? "border-zinc-200 dark:border-zinc-800" : "border-dashed border-zinc-300 opacity-60 dark:border-zinc-700"}`}>
      <div className="flex items-start gap-3">
        <label className="mt-0.5 flex shrink-0 cursor-pointer items-center" title={rule.enabled ? "Désactiver" : "Activer"}>
          <input
            type="checkbox"
            checked={rule.enabled}
            disabled={pending}
            onChange={() => run(() => editRule(rule.id, { enabled: !rule.enabled }))}
            className="peer sr-only"
            aria-label={rule.enabled ? "Règle active" : "Règle inactive"}
          />
          <span className="relative h-5 w-9 rounded-full bg-zinc-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-emerald-600 peer-checked:after:translate-x-4 dark:bg-zinc-700" />
        </label>
        <div className="min-w-0 flex-1">
          {editing ? (
            <textarea
              value={text}
              maxLength={MAX_RULE_LENGTH}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              className={`${FIELD} w-full py-2`}
              aria-label="Texte de la règle"
            />
          ) : (
            <p className="whitespace-pre-line text-sm">{rule.text}</p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-zinc-500">
            <select
              value={rule.author}
              disabled={pending}
              onChange={(e) => run(() => editRule(rule.id, { author: e.target.value as RuleAuthor }))}
              className="h-7 rounded-md border border-zinc-200 bg-transparent px-1.5 text-xs dark:border-zinc-700"
              aria-label="Auteur"
            >
              {AUTHORS.map((a) => (
                <option key={a} value={a}>
                  {AUTHOR_LABEL[a]}
                </option>
              ))}
            </select>
            <span>{rule.enabled ? "Active" : "Inactive"}</span>
            {error && <span className="text-red-600">{error}</span>}
            <span className="ml-auto flex gap-2">
              {editing ? (
                <>
                  <button type="button" onClick={() => { setText(rule.text); setEditing(false); }} className="font-medium hover:text-zinc-900 dark:hover:text-zinc-100">
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={pending || !text.trim()}
                    onClick={() => run(() => editRule(rule.id, { text }), () => setEditing(false))}
                    className="font-semibold text-zinc-900 disabled:opacity-40 dark:text-zinc-100"
                  >
                    Enregistrer
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => setEditing(true)} className="font-medium hover:text-zinc-900 dark:hover:text-zinc-100">
                    Modifier
                  </button>
                  {confirmDelete ? (
                    <button type="button" disabled={pending} onClick={() => run(() => removeRule(rule.id))} className="font-semibold text-red-600">
                      Confirmer la suppression
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(true)} className="font-medium hover:text-red-600">
                      Supprimer
                    </button>
                  )}
                </>
              )}
            </span>
          </div>
        </div>
      </div>
    </li>
  );
}

export default function RulesEditor({ scope, rules, examples }: RulesEditorProps) {
  const [text, setText] = useState("");
  const [author, setAuthor] = useState<RuleAuthor>("product_owner");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const enabledChars = rules.filter((r) => r.enabled).reduce((n, r) => n + r.text.length, 0);
  const full = rules.length >= MAX_RULES_PER_SCOPE;

  const add = () =>
    start(async () => {
      const result = await addRule({ scope, author, text }).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
      setError(result.ok ? null : result.error);
      if (result.ok) setText("");
    });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-zinc-500">
        {rules.filter((r) => r.enabled).length} règle{rules.filter((r) => r.enabled).length > 1 ? "s" : ""} active{rules.filter((r) => r.enabled).length > 1 ? "s" : ""} ·{" "}
        {enabledChars} / {MAX_INSTRUCTIONS_CHARS} caractères · environ {Math.ceil(enabledChars / 4)} tokens ajoutés à chaque appel
      </p>

      {rules.length > 0 && (
        <ul className="flex flex-col gap-3">
          {rules.map((rule) => (
            <RuleRow key={rule.id} rule={rule} />
          ))}
        </ul>
      )}

      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <label htmlFor={`new-rule-${scope}`} className="text-sm font-semibold">
          Nouvelle règle
        </label>
        <textarea
          id={`new-rule-${scope}`}
          value={text}
          maxLength={MAX_RULE_LENGTH}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder={examples[0]}
          disabled={full}
          className={`${FIELD} mt-2 w-full py-2`}
        />
        <div className="mt-1 text-right text-xs text-zinc-400">
          {text.length} / {MAX_RULE_LENGTH}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <select value={author} onChange={(e) => setAuthor(e.target.value as RuleAuthor)} className={`${FIELD} h-9`} aria-label="Auteur de la règle">
            {AUTHORS.map((a) => (
              <option key={a} value={a}>
                {AUTHOR_LABEL[a]}
              </option>
            ))}
          </select>
          {error && <span className="text-sm text-red-600">{error}</span>}
          {full && <span className="text-sm text-zinc-500">{MAX_RULES_PER_SCOPE} règles au maximum.</span>}
          <button
            type="button"
            onClick={add}
            disabled={pending || !text.trim() || full}
            className="ml-auto rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {pending ? "Ajout…" : "Ajouter la règle"}
          </button>
        </div>
        <div className="mt-3 text-xs text-zinc-500">
          <span className="font-medium">Exemples :</span>
          <ul className="mt-1 list-disc pl-5">
            {examples.map((example) => (
              <li key={example}>
                <button type="button" onClick={() => setText(example)} className="text-left hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
