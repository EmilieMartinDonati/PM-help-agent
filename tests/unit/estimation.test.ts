import { describe, expect, it } from "vitest";
import { estimateState } from "@/app/evolutions/_lib/estimation";
import type { EvolutionSource } from "@/app/evolutions/_lib/types";

const at = (day: number) => `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const source = (id: string, linkedDay: number, churnRisk = false) => ({ feedbackId: id, linkedAt: at(linkedDay), churnRisk }) as EvolutionSource;
const evolution = (estimatedDay: number | null, estimatedRequests: number | null, sources: EvolutionSource[]) => ({
  estimatedAt: estimatedDay === null ? null : at(estimatedDay),
  estimatedRequests,
  sources,
});

describe("the RICE is a dated snapshot", () => {
  it("not estimated: every request is waiting, and it is not 'à ré-estimer' but 'non estimée'", () => {
    expect(estimateState(evolution(null, null, [source("a", 1)]))).toMatchObject({ estimated: false, stale: false });
  });

  it("the requests attached after the estimate are new", () => {
    const state = estimateState(evolution(10, 4, [source("a", 1), source("b", 9), source("c", 11)]));
    expect(state.newSources.map((s) => s.feedbackId)).toEqual(["c"]);
    expect(state.stale).toBe(false);
  });

  it("à ré-estimer: 3 new requests, or +50 %, or a customer at risk of leaving", () => {
    const old = [source("a", 1), source("b", 2), source("c", 3), source("d", 4), source("e", 5), source("f", 6)];
    expect(estimateState(evolution(10, 6, [...old, source("n1", 11), source("n2", 12), source("n3", 13)])).reason).toBe("new_requests");
    expect(estimateState(evolution(10, 2, [old[0]!, old[1]!, source("n1", 11)])).reason).toBe("growth");
    expect(estimateState(evolution(10, 6, [...old, source("n1", 11, true)])).reason).toBe("churn");
    expect(estimateState(evolution(10, 6, [...old, source("n1", 11), source("n2", 12)])).stale).toBe(false);
  });
});
