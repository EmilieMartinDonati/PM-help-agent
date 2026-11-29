/** The two daily crons of vercel.json (/api/cron/analyze), in UTC. */
const CRON_HOURS_UTC = [6, 13];

/** When the next automatic analysis (and grouping) runs. */
export function nextCronRun(now = new Date()): string {
  const candidates = [0, 1].flatMap((dayOffset) =>
    CRON_HOURS_UTC.map((hour) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, hour)),
  );
  return new Date(candidates.find((t) => t > now.getTime())!).toISOString();
}
