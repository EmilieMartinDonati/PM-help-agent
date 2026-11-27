"use client";

import { useSyncExternalStore } from "react";

/*
 * Dev mode: shows the test tools (simulated feedbacks, measures, prompts).
 * Kept in localStorage, per browser; off on the server and at first render.
 */

const KEY = "devMode";
const EVENT = "devmode-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function useDevMode(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => false);
  const set = (value: boolean) => {
    try {
      window.localStorage.setItem(KEY, value ? "1" : "0");
    } catch {
      // Storage blocked: dev mode just won't stick.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}

/** Renders its children only in dev mode. */
export function DevOnly({ children }: { children: React.ReactNode }) {
  const [on] = useDevMode();
  return on ? <>{children}</> : null;
}

export function DevModeToggle() {
  const [on, set] = useDevMode();
  return (
    <button
      type="button"
      onClick={() => set(!on)}
      aria-pressed={on}
      aria-label="Mode développeur"
      title={on ? "Mode développeur activé" : "Mode développeur"}
      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition-colors ${
        on
          ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-800"
          : "text-zinc-500 hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
      }`}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="16 18 22 12 16 6" />
        <polyline points="8 6 2 12 8 18" />
      </svg>
      Dev
    </button>
  );
}
