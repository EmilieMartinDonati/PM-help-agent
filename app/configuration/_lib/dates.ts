import type { IsoDate } from "./types";

/** Today's date in the user's local time zone, as `YYYY-MM-DD`. */
export function todayIso(): IsoDate {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
