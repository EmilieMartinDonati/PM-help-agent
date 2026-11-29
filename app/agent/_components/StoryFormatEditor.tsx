"use client";

import { useState, useTransition } from "react";
import { saveStoryFormatAction } from "../actions";
import { DEFAULT_EXAMPLES, MAX_EXAMPLE_LENGTH, MAX_EXAMPLES, SECTION_HINTS, SECTION_LABELS, STORY_SECTIONS, type StoryFormat } from "@/app/user-stories/_lib/story-format";

/*
 * The team's format of the user stories: which sections the agent writes,
 * the exemplary stories it imitates, and the proofreading pass.
 */

const FIELD = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-100";

export default function StoryFormatEditor({ initial }: { initial: StoryFormat }) {
  const [format, setFormat] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(format) !== JSON.stringify(saved);

  const setExample = (i: number, patch: Partial<StoryFormat["examples"][number]>) =>
    setFormat((f) => ({ ...f, examples: f.examples.map((e, k) => (k === i ? { ...e, ...patch } : e)) }));

  const save = () =>
    start(async () => {
      const result = await saveStoryFormatAction(format).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
      if (result.ok) {
        setSaved(format);
        setMessage({ text: "Enregistré : les prochaines stories suivront ce format.", error: false });
      } else setMessage({ text: result.error, error: true });
    });

  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Rubriques de la story</legend>
        <p className="mb-3 text-xs text-zinc-500">Toujours présentes : « En tant que… je veux pouvoir… afin de… », « À cet effet » et la complexité.</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {STORY_SECTIONS.map((section) => (
            <label key={section} className="flex cursor-pointer gap-3 rounded-lg border border-zinc-200 px-3 py-2.5 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900">
              <input
                type="checkbox"
                checked={format.sections[section]}
                onChange={(e) => setFormat((f) => ({ ...f, sections: { ...f.sections, [section]: e.target.checked } }))}
                className="mt-0.5 h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
              />
              <span>
                <span className="block text-sm font-medium">{SECTION_LABELS[section]}</span>
                <span className="block text-xs text-zinc-500">{SECTION_HINTS[section]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex cursor-pointer gap-3">
        <input type="checkbox" checked={format.review} onChange={(e) => setFormat((f) => ({ ...f, review: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-zinc-900 dark:accent-zinc-100" />
        <span>
          <span className="block text-sm font-semibold">Relecture automatique</span>
          <span className="block text-xs text-zinc-500">
            Un second appel relit le brouillon avant de l&apos;enregistrer : persona précis, critères testables et sans doublon, hors périmètre, aucun chiffre inventé. Environ deux fois le coût d&apos;une story.
          </span>
        </span>
      </label>

      <section aria-labelledby="examples-title">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="examples-title" className="text-sm font-semibold">
            Stories exemplaires · {format.examples.length}/{MAX_EXAMPLES}
          </h3>
          <button
            type="button"
            onClick={() => setFormat((f) => ({ ...f, examples: DEFAULT_EXAMPLES }))}
            className="text-xs text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100"
          >
            Remettre les exemples par défaut
          </button>
        </div>
        <p className="mb-3 text-xs text-zinc-500">
          L&apos;agent imite leur format, leur ton et leur niveau de détail, pas leur contenu. Mettez-y des stories que l&apos;équipe considère prêtes à développer.
        </p>
        <ol className="flex flex-col gap-4">
          {format.examples.map((example, i) => (
            <li key={i} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex gap-2">
                <input value={example.title} onChange={(e) => setExample(i, { title: e.target.value })} placeholder="Titre de l'exemple" aria-label={`Titre de l'exemple ${i + 1}`} maxLength={120} className={`${FIELD} font-medium`} />
                <button
                  type="button"
                  onClick={() => setFormat((f) => ({ ...f, examples: f.examples.filter((_, k) => k !== i) }))}
                  className="shrink-0 rounded-md px-3 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-rose-600 dark:hover:bg-zinc-800"
                >
                  Retirer
                </button>
              </div>
              <textarea
                value={example.body}
                onChange={(e) => setExample(i, { body: e.target.value })}
                aria-label={`Story de l'exemple ${i + 1}`}
                rows={14}
                maxLength={MAX_EXAMPLE_LENGTH}
                className={`${FIELD} leading-relaxed`}
              />
              <span className="self-end text-[11px] text-zinc-400">
                {example.body.length} / {MAX_EXAMPLE_LENGTH}
              </span>
            </li>
          ))}
        </ol>
        {format.examples.length < MAX_EXAMPLES && (
          <button
            type="button"
            onClick={() => setFormat((f) => ({ ...f, examples: [...f.examples, { title: "", body: "" }] }))}
            className="mt-3 rounded-lg border border-dashed border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
          >
            + Ajouter un exemple
          </button>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        {message && <span className={`mr-auto text-sm ${message.error ? "text-rose-600" : "text-emerald-700 dark:text-emerald-400"}`}>{message.text}</span>}
        {dirty && (
          <button type="button" onClick={() => setFormat(saved)} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800">
            Annuler
          </button>
        )}
        <button
          type="button"
          onClick={save}
          disabled={pending || !dirty}
          className="rounded-lg bg-zinc-900 px-5 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {pending ? "Enregistrement…" : "Enregistrer le format"}
        </button>
      </div>
    </div>
  );
}
