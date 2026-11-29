"use client";

import { useEffect, useState } from "react";

/*
 * A panel that slides up over the whole screen, with a cross to close it:
 * same look as the detail of an evolution. Escape closes it too (unless busy).
 */

export default function Sheet({ label, onClose, busy = false, children, footer }: { label: string; onClose: () => void; busy?: boolean; children: React.ReactNode; footer: React.ReactNode }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-zinc-50 shadow-[0_-12px_40px_rgba(0,0,0,0.15)] transition-transform duration-300 ease-out dark:bg-black ${shown ? "translate-y-0" : "translate-y-full"}`}
    >
      <div className="relative flex h-12 shrink-0 items-center border-b border-zinc-200 bg-white px-4 dark:border-zinc-800 dark:bg-zinc-950">
        <span className="mx-auto h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" aria-hidden="true" />
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Fermer"
          className="absolute right-3 flex h-9 w-9 items-center justify-center rounded-full text-2xl leading-none text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          ×
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">{children}</div>
      <div className="shrink-0 border-t border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-950">{footer}</div>
    </div>
  );
}

export const BUTTON = "rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40";
export const PRIMARY = `${BUTTON} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300`;
export const SECONDARY = `${BUTTON} border border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-800`;
export const FIELD = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-100";

/** "Analyse en cours…", then the outcome. */
export function Progress({ state, error }: { state: "idle" | "saving" | "recomputing" | "done"; error: string | null }) {
  if (error) return <span className="text-sm text-rose-600">{error}</span>;
  if (state === "saving") return <span className="text-sm text-zinc-500">Enregistrement…</span>;
  if (state === "recomputing")
    return (
      <span className="inline-flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-zinc-100" aria-hidden="true" />
        Analyse en cours…
      </span>
    );
  return null;
}
