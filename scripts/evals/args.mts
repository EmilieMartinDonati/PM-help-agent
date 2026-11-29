/** Shared options of the evaluation scripts. */
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? null : (process.argv[i + 1] ?? "");
};
/** --runs N (1 to 5, default 3). */
export const runsArg = () => Math.max(1, Math.min(5, Number(arg("--runs")) || 3));
export const pct = (n: number) => `${Math.round(n * 100)} %`;
export const pad = (s: string, n: number) => (s.length >= n ? s : s + " ".repeat(n - s.length));
