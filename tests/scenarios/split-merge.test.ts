import { describe, expect, it, vi } from "vitest";

// The store is server-only; without Supabase keys it runs in memory.
vi.mock("server-only", () => ({}));

const signals = { blocking: "comfort", frequency: "weekly", breadth: "team", clarity: "explicit", agreement: "same" } as const;
const newEvolution = (title: string) => ({
  title,
  problem: `Problème ${title}`,
  summary: `Résumé ${title}`,
  kind: "new_feature" as const,
  moduleId: null,
  featureId: null,
  rice: { impact: 0.5, confidence: 0.8, effort: 2 },
  signals,
  effortSize: "M" as const,
  riceRationale: "",
  groupingConfidence: "medium" as const,
  groupingDifferences: null,
});

async function setup(count: number) {
  const issues = await import("@/app/issues/_lib/store");
  const store = await import("@/app/evolutions/_lib/store");
  const tag = crypto.randomUUID();
  await issues.insertFeedbacks(
    Array.from({ length: count }, (_, i) => ({
      source: "email" as const, externalId: `${tag}-${i}`, authorName: `Client ${i}`, authorEmail: `c${i}@client${i}.fr`,
      subject: null, body: `Demande ${i} du client ${i}.`, rating: null, receivedAt: new Date(2026, 10, i + 1).toISOString(), sourceUrl: null, raw: null,
    })),
  );
  const ids = issues.memoryFeedbacks().filter((f) => f.externalId.startsWith(tag)).map((f) => f.id);
  return { store, ids };
}

describe("Split and merge by the PO (memory mode)", () => {
  it("splits: the moved requests go to a copy with its own title, the rest stays; logged", async () => {
    const { store, ids } = await setup(4);
    const id = await store.createEvolution(newEvolution("Exports"), "run-1");
    await store.addSources(id, ids.map((feedbackId) => ({ feedbackId, quote: "q" })), "run-1");
    await store.correctEvolution(id, { type: "edit", field: "effort", value: "L" });

    await expect(store.splitEvolution(id, { title: "Tout", problem: "" }, ids, false)).rejects.toThrow(/garder au moins une demande/);
    const newId = await store.splitEvolution(id, { title: "Export PDF", problem: "Sortir en PDF" }, ids.slice(2), false);

    const all = await store.listEvolutions();
    const original = all.find((e) => e.id === id)!;
    const copy = all.find((e) => e.id === newId)!;
    expect(original.sources.map((s) => s.feedbackId).sort()).toEqual(ids.slice(0, 2).sort());
    expect(copy.sources.map((s) => s.feedbackId).sort()).toEqual(ids.slice(2).sort());
    expect(copy).toMatchObject({ title: "Export PDF", problem: "Sortir en PDF", summary: "", status: "to_review", kind: "new_feature" });
    // Copied until the RICE is computed again, PO corrections included.
    expect(copy.poOverrides.effort?.value).toBe("L");
    expect(copy.rice.effort).toBe(original.rice.effort);

    const log = store.memoryGroupings().at(-1)!;
    expect(log.action).toBe("split");
    expect(log.before[0]!.feedbackIds.sort()).toEqual([...ids].sort());
    expect(log.after.map((a) => a.feedbackIds.length)).toEqual([2, 2]);
  });

  it("merges the second into the first: all the requests, its correction log; the second is gone", async () => {
    const { store, ids } = await setup(3);
    const a = await store.createEvolution(newEvolution("Export Excel"), "run-1");
    const b = await store.createEvolution(newEvolution("Export XLSX"), "run-1");
    await store.addSources(a, [{ feedbackId: ids[0]!, quote: "q" }], "run-1");
    await store.addSources(b, ids.slice(1).map((feedbackId) => ({ feedbackId, quote: "q" })), "run-1");
    await store.correctEvolution(b, { type: "edit", field: "blocking", value: "blocking" });

    await store.mergeEvolutions(a, b, { title: "Export Excel", problem: "P", summary: "S" }, false);
    const all = await store.listEvolutions();
    expect(all.find((e) => e.id === b)).toBeUndefined();
    const merged = all.find((e) => e.id === a)!;
    expect(merged.sources.map((s) => s.feedbackId).sort()).toEqual([...ids].sort());
    expect(merged).toMatchObject({ problem: "P", summary: "S" });
    expect(store.memoryCorrections().filter((c) => c.evolutionId === a).map((c) => c.field)).toContain("blocking");
    expect(store.memoryGroupings().at(-1)).toMatchObject({ action: "merge", recomputed: false });
  });

  it("refuses evolutions that are no longer to study", async () => {
    const { store, ids } = await setup(2);
    const a = await store.createEvolution(newEvolution("Mode sombre"), "run-1");
    await store.addSources(a, ids.map((feedbackId) => ({ feedbackId, quote: "q" })), "run-1");
    await store.updateStatus(a, "accepted");
    await expect(store.splitEvolution(a, { title: "x", problem: "" }, ids.slice(1), false)).rejects.toThrow(/à étudier/);
  });
});
