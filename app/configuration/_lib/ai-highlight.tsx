"use client";

import { createContext, useContext } from "react";

interface AiHighlightContextValue {
  /** Leaf Formik paths filled by the agent and not yet edited by the user. */
  paths: ReadonlySet<string>;
  clear: (path: string) => void;
  clearAll: () => void;
}

export const AiHighlightContext = createContext<AiHighlightContextValue>({
  paths: new Set(),
  clear: () => {},
  clearAll: () => {},
});

export function useAiHighlight() {
  return useContext(AiHighlightContext);
}

/** True if the path itself, or anything below it, was filled by the agent. */
export function hasAiChanges(paths: ReadonlySet<string>, prefix: string): boolean {
  for (const path of paths) {
    if (path === prefix || path.startsWith(`${prefix}.`)) return true;
  }
  return false;
}
