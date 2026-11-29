import { describe, expect, it } from "vitest";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { fromEmail } from "@/app/issues/_lib/adapters";
import {
  demoScenario,
  REQUEST_TOPICS,
  simulatedEmails,
  simulatedReviews,
  simulatedTickets,
  type ExpectedTriage,
} from "@/app/issues/_lib/simulated-data";
import { buildSimulatedEmail } from "@/app/issues/_lib/simulator";

const all: { id: string; expected: ExpectedTriage }[] = [...simulatedReviews, ...simulatedTickets, ...simulatedEmails];

describe("demo data", () => {
  it("has unique ids", () => {
    expect(new Set(all.map((item) => item.id)).size).toBe(all.length);
  });

  it("only refers to modules and features of the Configuration", () => {
    for (const { id, expected } of all) {
      if (!expected.bug) continue;
      const target = mockModules.find((m) => m.name === expected.bug!.module);
      expect(target, `${id}: module ${expected.bug.module}`).toBeDefined();
      if (expected.bug.feature) {
        expect(target!.features.map((f) => f.name), `${id}: feature`).toContain(expected.bug.feature);
      }
    }
    for (const topic of Object.values(REQUEST_TOPICS)) {
      if (!topic.feature) continue;
      expect(mockModules.flatMap((m) => m.features.map((f) => f.name))).toContain(topic.feature);
    }
  });

  it("covers bugs, requests, mixed messages and neither", () => {
    const bugs = all.filter((i) => i.expected.bug);
    const requests = all.filter((i) => i.expected.requests.length);
    const mixed = all.filter((i) => i.expected.bug && i.expected.requests.length);
    const neither = all.filter((i) => !i.expected.bug && !i.expected.requests.length);
    expect(bugs.filter((i) => i.expected.bug!.blocking).length).toBeGreaterThanOrEqual(3);
    expect(bugs.filter((i) => !i.expected.bug!.blocking).length).toBeGreaterThanOrEqual(3);
    expect(requests.length).toBeGreaterThanOrEqual(10);
    expect(mixed.length).toBeGreaterThanOrEqual(2);
    expect(neither.length).toBeGreaterThanOrEqual(3);
  });

  it("asks for most requests several times, so they can be grouped", () => {
    const counts = new Map<string, number>();
    all.forEach((i) => i.expected.requests.forEach((r) => counts.set(r, (counts.get(r) ?? 0) + 1)));
    expect([...counts.values()].filter((n) => n >= 3).length).toBeGreaterThanOrEqual(3);
  });

  it("has a demo scenario made of existing messages", () => {
    const ids = new Set(all.map((i) => i.id));
    for (const step of demoScenario) expect(ids.has(step.id), step.id).toBe(true);
  });

  it("turns simulated emails into feedback like real ones", () => {
    simulatedEmails.forEach((_, i) => expect(fromEmail(buildSimulatedEmail(i))?.source).toBe("email"));
  });
});
