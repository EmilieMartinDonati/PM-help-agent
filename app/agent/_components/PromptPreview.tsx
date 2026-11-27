import { estimateTokens } from "../_lib/rules";

/** The system prompt as sent to the model, for transparency. */
export default function PromptPreview({ prompt, version, extra, title = "Voir le prompt envoyé au modèle" }: { prompt: string; version: string; extra: string; title?: string }) {
  return (
    <details className="group rounded-xl border border-zinc-200 dark:border-zinc-800">
      <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm font-semibold">
        <span>
          {title} <span className="font-normal text-zinc-500">· environ {estimateTokens(prompt)} tokens · {version.includes(" ") || version.startsWith("étape") ? version : `version ${version}`}</span>
        </span>
        <span className="text-zinc-500 transition-transform group-open:rotate-180" aria-hidden="true">
          ▾
        </span>
      </summary>
      <div className="border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 font-mono text-xs text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">{prompt}</pre>
        <p className="mt-2 text-xs text-zinc-500">{extra}</p>
      </div>
    </details>
  );
}
