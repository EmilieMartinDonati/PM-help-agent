import type { Module } from "@/app/configuration/_lib/types";
import { effortFromSize } from "@/app/evolutions/_lib/rice";
import { confidenceFromSignals, impactFromSignals, type RiceSignals } from "@/app/evolutions/_lib/rice-signals";
import { GOLDEN_RICE, REQUEST_TOPICS, type RequestTopic } from "@/app/issues/_lib/simulated-data";
import type { ResolvedModel } from "@/lib/llm";
import { simulateAnalysis } from "./analysis-eval";
import type { RuleSet } from "./types";

/*
 * Impact, confidence and effort against the golden dataset (GOLDEN_RICE),
 * over several runs of the same analysis: how far from the reference, and how
 * stable the model is. Not server-only so the script can import it.
 */

export * from "./rice-eval-shared";
import { RICE_FIELDS, SIGNAL_FIELDS, stepOf, type FieldSummary, type RiceEvalResult, type RiceField, type SignalField, type TopicRice } from "./rice-eval-shared";

export function goldenFor(topic: RequestTopic, companies: number): TopicRice["golden"] {
  const g = GOLDEN_RICE[topic];
  return {
    impact: impactFromSignals(g),
    confidence: confidenceFromSignals({ clarity: g.clarity, agreement: "same" }, companies),
    effort: effortFromSize(g.effortSize),
    signals: { blocking: g.blocking, frequency: g.frequency, breadth: g.breadth, clarity: g.clarity },
  };
}

export function summarize(topics: TopicRice[]): Pick<RiceEvalResult, "fields" | "signals"> {
  const fields = {} as Record<RiceField, FieldSummary>;
  for (const field of RICE_FIELDS) {
    let measured = 0, missing = 0, exact = 0, withinOne = 0, steps = 0;
    const stabilities: number[] = [];
    for (const t of topics) {
      const values = t.values[field].filter((v): v is number => v !== null);
      missing += t.values[field].length - values.length;
      if (values.length === 0) continue;
      const counts = new Map<number, number>();
      for (const v of values) {
        measured++;
        const d = Math.abs(stepOf(field, v) - stepOf(field, t.golden[field]));
        if (d === 0) exact++;
        if (d <= 1) withinOne++;
        steps += d;
        counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      stabilities.push(Math.max(...counts.values()) / values.length);
    }
    fields[field] = {
      measured,
      missing,
      exact: measured ? exact / measured : 0,
      withinOne: measured ? withinOne / measured : 0,
      meanSteps: measured ? steps / measured : 0,
      stability: stabilities.length ? stabilities.reduce((a, b) => a + b, 0) / stabilities.length : 0,
    };
  }
  const signals = {} as Record<SignalField, number>;
  for (const field of SIGNAL_FIELDS) {
    const answers = topics.flatMap((t) => t.signals.filter((s): s is Record<SignalField, string> => s !== null).map((s) => s[field] === t.golden.signals[field]));
    signals[field] = answers.length ? answers.filter(Boolean).length / answers.length : 0;
  }
  return { fields, signals };
}

export async function evaluateRice(modules: Module[], ruleSet: RuleSet, resolved: ResolvedModel | null, runs: number, onRun?: (run: number) => void): Promise<RiceEvalResult> {
  const started = Date.now();
  const topicKeys = Object.keys(REQUEST_TOPICS) as RequestTopic[];
  const topics = new Map<RequestTopic, TopicRice>();
  let inputTokens = 0;
  let outputTokens = 0;

  for (let run = 0; run < runs; run++) {
    onRun?.(run + 1);
    const sim = await simulateAnalysis(modules, ruleSet, resolved);
    inputTokens += sim.inputTokens;
    outputTokens += sim.outputTokens;
    for (const topic of topicKeys) {
      if (!topics.has(topic)) {
        const companies = new Set(sim.all.filter((i) => i.expected.includes(topic)).map((i) => i.company)).size;
        topics.set(topic, { topic, label: REQUEST_TOPICS[topic].label, golden: goldenFor(topic, companies), values: { impact: [], confidence: [], effort: [] }, signals: [] });
      }
      const row = topics.get(topic)!;
      // The evolution about this topic with the most requests.
      const evolution = sim.evolutions.filter((e) => sim.topicOf.get(e.id) === topic).sort((a, b) => b.sources.length - a.sources.length)[0];
      row.values.impact.push(evolution?.rice.impact ?? null);
      row.values.confidence.push(evolution?.rice.confidence ?? null);
      row.values.effort.push(evolution?.rice.effort ?? null);
      const s: RiceSignals | undefined = evolution?.signals;
      row.signals.push(s ? { blocking: s.blocking, frequency: s.frequency, breadth: s.breadth, clarity: s.clarity } : null);
    }
  }

  const list = [...topics.values()].filter((t) => t.values.impact.length > 0);
  return {
    model: resolved?.label ?? "règles (sans LLM)",
    runs,
    durationMs: Date.now() - started,
    inputTokens,
    outputTokens,
    ...summarize(list),
    topics: list,
  };
}
