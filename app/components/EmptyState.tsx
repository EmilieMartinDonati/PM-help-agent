"use client";

import Link from "next/link";
import { useId, useSyncExternalStore } from "react";
import { Icon, type PageIcon } from "./icons";

/*
 * What a page shows when it has nothing yet: a title, a line of explanation
 * and, when it helps, a link or a button. Centered in the space left on the
 * page, inside a dotted silver border that slowly turns and shines (still
 * when the system asks for reduced motion).
 */

export type EmptyStateAction =
  | { label: string; href: string }
  | { label: string; onClick: () => void; disabled?: boolean };

const reducedMotion = {
  subscribe(onChange: () => void) {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  },
  get: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  server: () => true,
};

const ACTION = "mt-6 inline-flex items-center rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300";

export default function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: EmptyStateAction;
  icon?: PageIcon;
}) {
  const id = useId().replace(/:/g, "");
  const still = useSyncExternalStore(reducedMotion.subscribe, reducedMotion.get, reducedMotion.server);

  return (
    <div className="flex min-h-[45vh] flex-1 items-center justify-center px-4 py-10">
      <div className="relative w-full max-w-lg rounded-2xl bg-white/70 px-8 py-10 text-center dark:bg-zinc-950/60">
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={`silver-${id}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#71717a" />
              <stop offset="0.38" stopColor="#d4d4d8" />
              <stop offset="0.5" stopColor="#fafafa" />
              <stop offset="0.62" stopColor="#d4d4d8" />
              <stop offset="1" stopColor="#71717a" />
              {!still && <animateTransform attributeName="gradientTransform" type="rotate" from="0 0.5 0.5" to="360 0.5 0.5" dur="5s" repeatCount="indefinite" />}
            </linearGradient>
          </defs>
          <rect
            width="100%"
            height="100%"
            rx="16"
            fill="none"
            stroke={`url(#silver-${id})`}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="0.5 7"
            className={still ? undefined : "animate-empty-dots"}
          />
        </svg>
        {icon && (
          <span className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
            <Icon name={icon} className="h-5 w-5" />
          </span>
        )}
        <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{title}</p>
        {description && <div className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-zinc-500">{description}</div>}
        {action &&
          ("href" in action ? (
            <Link href={action.href} className={ACTION}>
              {action.label}
            </Link>
          ) : (
            <button type="button" onClick={action.onClick} disabled={action.disabled} className={ACTION}>
              {action.label}
            </button>
          ))}
      </div>
    </div>
  );
}
