import { describe, expect, it } from "vitest";
import { buildRuleSet, cleanKeywords, defaultTriageSettings, enabledInstructions, instructionsBlock, matchingKeywords, MAX_INSTRUCTIONS_CHARS } from "@/app/agent/_lib/rules";
import type { AgentRule } from "@/app/agent/_lib/types";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { decideTriage } from "@/app/issues/_lib/triage-rules";
import type { TriageResult } from "@/app/issues/_lib/triage-schema";

const rule = (partial: Partial<AgentRule>): AgentRule => ({
  id: crypto.randomUUID(),
  scope: "triage",
  text: "Une erreur de TVA est toujours un bug.",
  author: "product_owner",
  enabled: true,
  position: 0,
  createdAt: "2026-11-26T10:00:00Z",
  updatedAt: "2026-11-26T10:00:00Z",
  ...partial,
});

describe("agent rules", () => {
  it("only sends enabled instructions, in order, within the length limit", () => {
    const rules = [
      rule({ text: "B", position: 1 }),
      rule({ text: "A", position: 0, author: "customer_service" }),
      rule({ text: "off", enabled: false }),
      rule({ text: "x".repeat(MAX_INSTRUCTIONS_CHARS), position: 2 }),
    ];
    expect(enabledInstructions(rules).map((r) => r.text)).toEqual(["A", "B"]);
    const block = instructionsBlock(enabledInstructions(rules));
    expect(block).toContain("1. A (Service client)");
    expect(block).toContain("2. B (Product owner)");
    expect(instructionsBlock([])).toBe("");
  });

  it("gives a stable version that changes with the rules", () => {
    const settings = defaultTriageSettings(8);
    const a = buildRuleSet("triage", settings, [rule({ text: "A" })]);
    expect(buildRuleSet("triage", { ...settings, blockingKeywords: [] }, [rule({ text: "A", id: "other" })]).version).toBe(a.version);
    expect(buildRuleSet("triage", { ...settings, criticalThreshold: 6 }, [rule({ text: "A" })]).version).not.toBe(a.version);
    expect(buildRuleSet("triage", settings, [rule({ text: "A", enabled: false })]).version).not.toBe(a.version);
    // Analysis rules don't change the triage version.
    expect(buildRuleSet("triage", settings, [rule({ text: "A" }), rule({ scope: "analysis", text: "Z" })]).version).toBe(a.version);
  });

  it("matches keywords whatever the accents and case, and cleans the list", () => {
    expect(matchingKeywords("PAGE BLANCHE à l'ouverture", ["page blanche", "perte de données"])).toEqual(["page blanche"]);
    expect(matchingKeywords("Perte de donnees sur le projet", ["perte de données"])).toEqual(["perte de données"]);
    expect(cleanKeywords([" page blanche ", "Page Blanche", "", "perte"])).toEqual(["page blanche", "perte"]);
  });
});

describe("triage decision with the Agent tab rules", () => {
  const calendar = mockModules.find((m) => m.name === "Vues")!.features.find((f) => f.name === "Calendrier")!; // 6
  const views = mockModules.find((m) => m.name === "Vues")!;
  const bug: TriageResult = {
    feedbackId: "f",
    isBug: true,
    bugSummary: "x",
    moduleId: null,
    featureId: calendar.id,
    isBlocking: false,
    isFeatureRequest: false,
    isUsageQuestion: false,
    isOpinion: false,
    churnRisk: false,
    churnSignal: null,
  };

  it("makes every bug of an 'always critical' module critical", () => {
    expect(decideTriage(bug, mockModules, { threshold: 8 }).isCritical).toBe(false);
    expect(decideTriage(bug, mockModules, { threshold: 8, alwaysCriticalModuleIds: [views.id] })).toMatchObject({ isCritical: true, criticalReason: "module_rule" });
  });

  it("makes a bug blocking when its message contains a blocking keyword", () => {
    const decision = decideTriage(bug, mockModules, { threshold: 8, blockingKeywords: ["page blanche"], text: "Le calendrier affiche une Page Blanche" });
    expect(decision).toMatchObject({ isBlocking: true, isCritical: true, criticalReason: "blocking", matchedKeywords: ["page blanche"] });
  });

  it("never applies bug rules to a message that is not a bug", () => {
    const decision = decideTriage({ ...bug, isBug: false }, mockModules, { threshold: 1, alwaysCriticalModuleIds: [views.id], blockingKeywords: ["calendrier"], text: "calendrier" });
    expect(decision.isCritical).toBe(false);
  });
});
