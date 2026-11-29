"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/quality", label: "Évaluations", exact: true },
  { href: "/quality/golden", label: "Jeu de référence", exact: false },
] as const;

export default function QualitySubNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Qualité" className="mt-4 flex gap-6">
      {TABS.map((tab) => {
        const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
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
