import type { Topic } from "./types";

/*
 * "À traiter d'abord": critical bugs, then customers at risk of leaving, then
 * what is active this week, then volume. Same rule in every tab.
 */
export function sortTopics(topics: Topic[]): Topic[] {
  return [...topics].sort(
    (a, b) =>
      Number(b.critical) - Number(a.critical) ||
      Number(b.churnRisks > 0) - Number(a.churnRisks > 0) ||
      b.stats.last7Days - a.stats.last7Days ||
      b.stats.requests - a.stats.requests ||
      (b.stats.lastRequestAt ?? "").localeCompare(a.stats.lastRequestAt ?? ""),
  );
}

const DAY = 24 * 60 * 60 * 1000;

/** Feedbacks per day over the last `days` days, oldest first. */
export function dailyCounts(dates: string[], now: number, days = 30): number[] {
  const counts = new Array<number>(days).fill(0);
  for (const date of dates) {
    const age = Math.floor((now - new Date(date).getTime()) / DAY);
    if (age >= 0 && age < days) counts[days - 1 - age]!++;
  }
  return counts;
}

/** "il y a 2 h", "hier", "il y a 9 j". */
export function ago(iso: string | null, now: number): string {
  if (!iso) return "—";
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return minutes <= 1 ? "à l'instant" : `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "hier" : `il y a ${days} j`;
}
