import { Icon, type PageIcon } from "./icons";

/*
 * The title of a page, with its logo on the left (same icon as in the navigation). Same component on every
 * page that has one (Mon App, Feedbacks, User stories, Paramétrage, Coûts, Qualité).
 */

const TONES = {
  sky: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
  violet: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  emerald: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  amber: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  indigo: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
  rose: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
} as const;

export default function PageTitle({ icon, tone, children }: { icon: PageIcon; tone: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`} aria-hidden="true">
        <Icon name={icon} className="h-7 w-7" />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">{children}</h1>
    </div>
  );
}
