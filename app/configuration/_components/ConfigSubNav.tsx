"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { DevOnly } from "@/app/components/dev-mode";
import ResetDatabaseButton from "./ResetDatabaseButton";

/* Stepper-style sub-navigation: one horizontal line, each step preceded by a colored dot. */
const TABS = [
  { href: "/configuration/repository", label: "Repository", exact: false, dot: "bg-sky-500" },
  { href: "/configuration/strategie", label: "Stratégie", exact: false, dot: "bg-violet-500" },
  { href: "/configuration/produit", label: "Produit", exact: false, dot: "bg-emerald-500" },
  { href: "/configuration/personas", label: "Personas", exact: false, dot: "bg-amber-500" },
] as const;

const LINE = "h-px flex-1 bg-zinc-200 dark:bg-zinc-800";

export default function ConfigSubNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Configuration" className="relative flex items-center gap-4 bg-white px-6 py-4 dark:bg-zinc-950">
      <span aria-hidden className={LINE} />
      {TABS.map((tab) => {
        const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <Fragment key={tab.href}>
            <Link
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`group flex shrink-0 items-center gap-2 rounded-full px-2 py-1 text-sm transition-colors ${
                active ? "font-semibold text-zinc-900 dark:text-zinc-100" : "font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              <span
                aria-hidden
                className={`size-2.5 rounded-full ${tab.dot} transition-opacity ${
                  active ? "ring-4 ring-zinc-100 dark:ring-zinc-800" : "opacity-50 group-hover:opacity-100"
                }`}
              />
              {tab.label}
            </Link>
            <span aria-hidden className={LINE} />
          </Fragment>
        );
      })}
      <DevOnly>
        <div className="absolute right-6 top-1/2 -translate-y-1/2">
          <ResetDatabaseButton />
        </div>
      </DevOnly>
    </nav>
  );
}
