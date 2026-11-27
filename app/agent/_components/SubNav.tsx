"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDevMode } from "@/app/components/dev-mode";

const TABS = [
  { href: "/agent/triage", label: "Tri" },
  { href: "/agent/analysis", label: "Analyse" },
  { href: "/agent/user-stories", label: "User stories" },
  { href: "/agent/quality", label: "Qualité", dev: true },
] as const;

export default function SubNav() {
  const pathname = usePathname();
  const [devMode] = useDevMode();
  return (
    <nav aria-label="Règles de l'agent" className="mt-4 flex gap-6">
      {TABS.filter((tab) => !("dev" in tab) || devMode || pathname.startsWith(tab.href)).map((tab) => {
        const active = pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`border-b-2 pb-2.5 text-sm font-medium transition-colors ${
              active ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100" : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
