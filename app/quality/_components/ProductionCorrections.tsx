/*
 * Qualité → Évaluations: what the product owner corrects in real use, the
 * best sign of where the model is wrong.
 */

export interface ProductionStats {
  evolutions: number;
  edited: Record<"reach" | "impact" | "confidence" | "effort" | "alignment", number>;
  confidence: { value: number; count: number }[];
  withSignals: number;
}

const FIELD_LABEL = { reach: "Reach", impact: "Impact", confidence: "Confiance", effort: "Effort", alignment: "Stratégie" } as const;
const pct = (n: number) => `${Math.round(n * 100)} %`;

export default function ProductionCorrections({ production }: { production: ProductionStats }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <h3 className="text-sm font-semibold">En production : ce que corrige le PO</h3>
      <p className="mb-4 text-xs text-zinc-500">
        Sur {production.evolutions} évolution{production.evolutions > 1 ? "s" : ""}. Une valeur souvent corrigée est une valeur où le modèle se trompe.
        {production.withSignals < production.evolutions && ` ${production.evolutions - production.withSignals} ont été analysées avant les signaux.`}
      </p>
      <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-6">
        {(["reach", "impact", "confidence", "effort", "alignment"] as const).map((f) => {
          const share = production.evolutions ? production.edited[f] / production.evolutions : 0;
          return (
            <div key={f}>
              <div className="flex justify-between text-xs">
                <span className="text-zinc-500">{FIELD_LABEL[f]}</span>
                <span className="font-semibold tabular-nums">
                  {production.edited[f]} · {pct(share)}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div className="h-1.5 rounded-full bg-amber-500" style={{ width: `${share * 100}%` }} />
              </div>
            </div>
          );
        })}
        <div>
          <div className="text-xs text-zinc-500">Confiance des évolutions</div>
          <div className="mt-1.5 flex h-10 items-end gap-1.5">
            {production.confidence.map((c) => {
              const max = Math.max(1, ...production.confidence.map((x) => x.count));
              return (
                <div key={c.value} className="flex flex-1 flex-col items-center gap-0.5" title={`${pct(c.value)} : ${c.count}`}>
                  <div className="w-full rounded-t bg-zinc-800 dark:bg-zinc-200" style={{ height: `${Math.max(2, (c.count / max) * 28)}px` }} />
                  <span className="text-[10px] text-zinc-400">{pct(c.value)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
