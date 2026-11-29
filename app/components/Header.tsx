"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { DevModeToggle, useDevMode } from "./dev-mode";

/** Pages that have test tools. */
const DEV_MODE_PAGES = ["/configuration", "/issues", "/agent", "/quality"];

const NAV_ITEMS = [
  { label: "Mon App", href: "/configuration" },
  { label: "Feedbacks", href: "/issues" },
  { label: "Évolutions", href: "/evolutions" },
  { label: "User stories", href: "/user-stories" },
  { label: "Agent", href: "/agent" },
  { label: "Coûts", href: "/costs" },
  { label: "Qualité", href: "/quality", dev: true },
] as const;

export default function Header() {
  const pathname = usePathname();
  const [devMode] = useDevMode();
  const [isConnected, setIsConnected] = useState(false);

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-black/10 bg-background/95 px-6 backdrop-blur dark:border-white/15">
      <nav aria-label="Main navigation" className="flex items-center gap-4">
        {/^\/evolutions\/[^/]+/.test(pathname) && (
          <Link
            href="/evolutions"
            aria-label="Retour aux évolutions"
            title="Retour aux évolutions"
            className="-ml-2 flex h-9 w-9 items-center justify-center rounded-full text-lg text-zinc-600 transition-colors hover:bg-black/5 hover:text-foreground dark:text-zinc-400 dark:hover:bg-white/10"
          >
            ←
          </Link>
        )}
        <ul className="flex h-14 items-center gap-6">
          {NAV_ITEMS.filter((item) => !("dev" in item) || devMode || pathname.startsWith(item.href)).map(({ label, href }) => {
            const isActive =
              pathname === href || pathname.startsWith(`${href}/`);
            return (
              <li key={href} className="h-full">
                <Link
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex h-full items-center border-b-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "border-foreground text-foreground"
                      : "border-transparent text-zinc-500 hover:text-foreground"
                  }`}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex items-center gap-2">
        {DEV_MODE_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`)) && <DevModeToggle />}
        <button
        type="button"
        onClick={() => setIsConnected((connected) => !connected)}
        aria-label={isConnected ? "Disconnect" : "Connect"}
        title={isConnected ? "Disconnect" : "Connect"}
        className="rounded-full p-2 text-zinc-600 transition-colors hover:bg-black/5 hover:text-foreground dark:text-zinc-400 dark:hover:bg-white/10"
      >
        {isConnected ? <LogoutIcon /> : <LoginIcon />}
        </button>
      </div>
    </header>
  );
}

function LoginIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
      <polyline points="10 17 15 12 10 7" />
      <line x1="15" y1="12" x2="3" y2="12" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}
