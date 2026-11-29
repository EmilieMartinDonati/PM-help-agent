import "server-only";
import { getStrategy } from "@/app/configuration/_lib/strategy-store";
import { strategyVersion } from "@/app/configuration/_lib/strategy";
import { resolveModel, type ResolvedModel } from "@/lib/llm";
import { ALIGNMENT_BATCH_SIZE, alignWithLlm } from "./alignment-llm";
import { heuristicAlignment } from "./heuristic-alignment";
import { listEvolutions, setStrategicFits } from "./store";
import type { StrategicFit } from "./types";

/*
 * Judges every evolution not yet judged against the current strategy text.
 * Runs at the end of each analysis, and right after the strategy is saved.
 * Archived evolutions are skipped (judged again if they come back).
 */

const MAX_BATCHES = 3;
const MAX_REASON = 300;

export interface AlignmentResult {
  judged: number;
  inputTokens: number;
  outputTokens: number;
}

export async function alignEvolutions(resolved: ResolvedModel | null = resolveModel()): Promise<AlignmentResult> {
  const result: AlignmentResult = { judged: 0, inputTokens: 0, outputTokens: 0 };
  const { strategy } = await getStrategy();
  const version = strategyVersion(strategy);
  const evolutions = (await listEvolutions()).filter((e) => e.status === "to_review" || e.status === "accepted");

  if (!version) {
    // No strategy: nothing to judge against, every fit goes back to "not judged".
    const stale = evolutions.filter((e) => e.strategicFit !== null || e.strategyVersion !== null);
    await setStrategicFits(stale.map((e) => ({ id: e.id, fit: null, reason: null })), null);
    return { ...result, judged: stale.length };
  }

  const todo = evolutions.filter((e) => e.strategyVersion !== version);
  for (let batch = 0; batch < MAX_BATCHES && todo.length > 0; batch++) {
    const items = todo.splice(0, ALIGNMENT_BATCH_SIZE).map((e) => ({ id: e.id, title: e.title, problem: e.problem, summary: e.summary }));
    let fits: { id: string; fit: StrategicFit; reason: string }[];
    if (resolved) {
      const llm = await alignWithLlm(strategy, items, resolved);
      fits = llm.fits;
      result.inputTokens += llm.usage.inputTokens;
      result.outputTokens += llm.usage.outputTokens;
    } else {
      fits = heuristicAlignment(strategy, items);
    }
    // The code keeps only known ids; an evolution the model forgot stays neutral.
    const byId = new Map(fits.map((f) => [f.id, f]));
    await setStrategicFits(
      items.map((item) => {
        const fit = byId.get(item.id);
        return fit ? { id: item.id, fit: fit.fit, reason: fit.reason.trim().slice(0, MAX_REASON) } : { id: item.id, fit: "neutral" as const, reason: "Non évaluée par l'agent." };
      }),
      version,
      strategy,
    );
    result.judged += items.length;
  }
  return result;
}
