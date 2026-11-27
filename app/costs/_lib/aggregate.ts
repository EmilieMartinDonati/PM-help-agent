import { costOf } from "@/lib/llm-pricing";
import type { LlmCallRecord, LlmUsageKind } from "@/lib/llm-usage-shared";

/* Pure: totals, per usage, per model, per day. Costs in dollars, null = unknown price. */

export interface Totals {
  calls: number;
  failures: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  cost: number;
  /** Calls on a model missing from the price grid. */
  unpriced: number;
  durationMs: number;
  /** Sum of metadata.items: feedbacks triaged or analyzed, evolutions judged, stories written. */
  items: number;
}

const empty = (): Totals => ({ calls: 0, failures: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, cost: 0, unpriced: 0, durationMs: 0, items: 0 });

function add(t: Totals, c: LlmCallRecord) {
  t.calls++;
  if (!c.success) t.failures++;
  t.inputTokens += c.inputTokens;
  t.cachedInputTokens += c.cachedInputTokens;
  t.outputTokens += c.outputTokens;
  t.durationMs += c.durationMs;
  const cost = costOf(c.model, c);
  if (cost === null) t.unpriced++;
  else t.cost += cost;
  if (c.success && typeof c.metadata.items === "number") t.items += c.metadata.items;
}

export function aggregate(calls: LlmCallRecord[], days: number, now: number) {
  const total = empty();
  const byUsage = new Map<LlmUsageKind, Totals>();
  const byModel = new Map<string, Totals>();
  const DAY = 24 * 60 * 60 * 1000;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const byDay = Array.from({ length: days }, (_, i) => ({ day: today.getTime() - (days - 1 - i) * DAY, cost: 0, calls: 0 }));

  for (const c of calls) {
    add(total, c);
    if (!byUsage.has(c.usage)) byUsage.set(c.usage, empty());
    add(byUsage.get(c.usage)!, c);
    if (!byModel.has(c.model)) byModel.set(c.model, empty());
    add(byModel.get(c.model)!, c);
    const start = new Date(c.startedAt);
    start.setHours(0, 0, 0, 0);
    const slot = byDay.find((d) => d.day === start.getTime());
    if (slot) {
      slot.calls++;
      slot.cost += costOf(c.model, c) ?? 0;
    }
  }
  return {
    total,
    byUsage: [...byUsage.entries()].map(([usage, t]) => ({ usage, ...t })).sort((a, b) => b.cost - a.cost || b.calls - a.calls),
    byModel: [...byModel.entries()].map(([model, t]) => ({ model, ...t })).sort((a, b) => b.cost - a.cost),
    byDay,
  };
}
