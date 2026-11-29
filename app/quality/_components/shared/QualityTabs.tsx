"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/*
 * Tabs of Qualité: the agent functions (Tri, Regroupement, RICE,
 * Effort, User stories),
 * then, under each, its sections (Jeu de références, Évaluations, Corrections).
 */

export interface QualityTab {
  href: string;
  label: string;
  /** Active only on this exact path (the agent's first section). */
  exact?: boolean;
}

export const AGENT_TABS: QualityTab[] = [
  { href: "/quality/triage", label: "Tri" },
  { href: "/quality/grouping", label: "Regroupement" },
  { href: "/quality/rice", label: "RICE" },
  { href: "/quality/effort", label: "Effort" },
  { href: "/quality/stories", label: "User stories" },
];

export default function QualityTabs({
  tabs,
  label,
  size = "main",
}: {
  tabs: QualityTab[];
  label: string;
  size?: "main" | "sub";
}) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={label}
      className={
        size === "main"
          ? "mt-4 flex gap-6"
          : "mb-6 flex gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900 w-fit"
      }
    >
      {tabs.map((tab) => {
        const active = tab.exact
          ? pathname === tab.href
          : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={
              size === "main"
                ? `border-b-2 pb-2.5 text-sm font-medium transition-colors ${active ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100" : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`
                : `rounded-md px-3 py-1.5 text-sm transition-colors ${active ? "bg-white font-semibold shadow-sm dark:bg-zinc-700" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`
            }
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
