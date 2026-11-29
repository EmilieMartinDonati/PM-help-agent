"use client";

/*
 * The banner at the top of Évolutions and Sujets: what waits for the agent,
 * when it last ran and will run next, and the button to run it now. Red when
 * something waits, blue when everything is done.
 */

export interface ActionBannerProps {
  label: string;
  /** Something waits: red. */
  attention: boolean;
  title: React.ReactNode;
  details: React.ReactNode;
  feedback: { text: string; error: boolean } | null;
  buttonLabel: string;
  runningLabel: string;
  running: boolean;
  onRun: () => void;
}

export default function ActionBanner({ label, attention, title, details, feedback, buttonLabel, runningLabel, running, onRun }: ActionBannerProps) {
  return (
    <section
      aria-label={label}
      className={`flex flex-wrap items-center gap-4 rounded-xl border px-5 py-6 ${
        attention ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40" : "border-sky-300 bg-sky-100 dark:border-sky-800 dark:bg-sky-950/70"
      }`}
    >
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg ${
          attention ? "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200" : "bg-sky-200 text-sky-800 dark:bg-sky-800 dark:text-sky-100"
        }`}
        aria-hidden="true"
      >
        ✦
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{details}</p>
        {feedback && (
          <p role="status" className={`mt-1 text-sm ${feedback.error ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>
            {feedback.text}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onRun}
        disabled={running}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        {running ? runningLabel : buttonLabel}
      </button>
    </section>
  );
}
