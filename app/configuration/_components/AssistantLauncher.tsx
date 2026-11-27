"use client";

import RobotIcon from "./RobotIcon";

/** Floating bubble that opens the dictation assistant. */
export default function AssistantLauncher({ onOpen, aiFieldCount }: { onOpen: () => void; aiFieldCount: number }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Ouvrir l'assistant IA de dictée"
      className="animate-assistant-float group fixed bottom-6 right-6 z-30 flex items-center gap-3 rounded-full bg-gradient-to-r from-sky-500 to-violet-600 py-2 pl-2 pr-5 text-left text-white shadow-[0_10px_30px_rgba(99,102,241,0.45)] ring-4 ring-violet-300/60 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-violet-400 dark:ring-violet-500/40"
    >
      <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-white/15">
        <span className="absolute inset-0 animate-ping rounded-full bg-white/20" aria-hidden="true" />
        <RobotIcon className="relative h-14 w-14 text-zinc-900" />
      </span>
      <span>
        <span className="block text-sm font-semibold">Dictez vos nouveautés</span>
        <span className="block text-xs text-white/80">L&apos;assistant pré-remplit le formulaire</span>
      </span>
      {aiFieldCount > 0 && (
        <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-400 px-1.5 text-xs font-bold text-zinc-900">
          {aiFieldCount}
        </span>
      )}
    </button>
  );
}
