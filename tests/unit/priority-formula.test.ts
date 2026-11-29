import { describe, expect, it } from "vitest";
import { cleanStrategy, isPremiumEmail, parseDomains, strategyVersion } from "@/app/configuration/_lib/strategy";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { enrichEvolutions } from "@/app/evolutions/_lib/enrich";
import { CLASSIC_RICE, cleanFormula, formulaLabel, formulaScore, priorityScore, type FormulaConfig, type FormulaInput } from "@/app/evolutions/_lib/formula";
import { heuristicAlignment } from "@/app/evolutions/_lib/heuristic-alignment";
import type { Evolution } from "@/app/evolutions/_lib/types";

const exportPdf: FormulaInput = { requests: 6, premiumRequests: 0, impact: 2, confidence: 0.8, effort: 2, criticity: 3, alignment: "neutral" };
const recurring: FormulaInput = { requests: 4, premiumRequests: 2, impact: 2, confidence: 0.8, effort: 2, criticity: 9, alignment: "aligned" };
const withWeights = (weights: Partial<FormulaConfig["weights"]>, extra: Partial<FormulaConfig> = {}): FormulaConfig => ({ ...CLASSIC_RICE, ...extra, weights: { ...CLASSIC_RICE.weights, ...weights } });

describe("priority formula", () => {
  it("is the classic RICE by default", () => {
    expect(formulaScore(exportPdf, CLASSIC_RICE)).toBe(4.8);
    expect(formulaScore(recurring, CLASSIC_RICE)).toBe(3.2);
    expect(formulaLabel(CLASSIC_RICE)).toBe("Reach × Impact × Confiance ÷ Effort");
  });

  it("criticity changes the ranking: recurring tasks pass the PDF export", () => {
    const config = withWeights({ criticity: 1 });
    expect(formulaScore(recurring, config)).toBeGreaterThan(formulaScore(exportPdf, config));
    expect(formulaLabel(config)).toBe("Reach × Impact × Confiance × Criticité ÷ Effort");
  });

  it("a weight is an exponent: 0.5 softens the factor", () => {
    const soft = formulaScore(recurring, withWeights({ criticity: 0.5 }));
    const full = formulaScore(recurring, withWeights({ criticity: 1 }));
    expect(soft).toBeGreaterThan(formulaScore(recurring, CLASSIC_RICE));
    expect(soft).toBeLessThan(full);
  });

  it("premium requests count N times in Reach", () => {
    expect(formulaScore(recurring, withWeights({}, { premiumMultiplier: 3 }))).toBe(6.4); // (4 + 2×2) × 2 × 0.8 ÷ 2
  });

  it("alignment applies its coefficient, and unknown values stay neutral", () => {
    const config = withWeights({ alignment: 1, criticity: 1 });
    expect(formulaScore({ ...recurring, alignment: "off" }, config)).toBeLessThan(formulaScore(recurring, config));
    expect(formulaScore({ ...exportPdf, alignment: null, criticity: null }, config)).toBe(4.8);
  });

  it("churn risk applies its coefficient: stronger for a premium customer, off by default", () => {
    const config = withWeights({ churn: 1 });
    const atRisk = { ...exportPdf, churnRequests: 1 };
    const premium = { ...exportPdf, churnRequests: 1, premiumChurnRequests: 1 };
    expect(formulaScore(atRisk, CLASSIC_RICE)).toBe(4.8);
    expect(formulaScore(exportPdf, config)).toBe(4.8);
    expect(formulaScore(atRisk, config)).toBe(7.2); // × 1.5
    expect(formulaScore(premium, config)).toBe(9.6); // × 2
    expect(formulaLabel(config)).toBe("Reach × Impact × Confiance × Risque de churn ÷ Effort");
    // Softened by its weight, like the other factors.
    expect(formulaScore(atRisk, withWeights({ churn: 0.5 }))).toBeLessThan(7.2);
    expect(formulaScore(atRisk, withWeights({ churn: 1 }, { churnCoefficients: { none: 1, churn: 3, premium: 3 } }))).toBe(14.4);
  });

  it("cleans a saved formula: unknown values, out of range, no Reach", () => {
    expect(cleanFormula(null)).toEqual(CLASSIC_RICE);
    const clean = cleanFormula({ weights: { reach: 0, criticity: 0.6, effort: 7 }, premiumMultiplier: 7, alignmentCoefficients: { aligned: 9 } });
    expect(clean.weights.reach).toBe(1);
    expect(clean.weights.criticity).toBe(0.5);
    expect(clean.weights.effort).toBe(2);
    expect(clean.premiumMultiplier).toBe(5);
    expect(clean.alignmentCoefficients.aligned).toBe(3);
  });

  it("a Reach set by the product owner is not re-weighted by premium", () => {
    const e = { rice: { reach: 10, impact: 1, confidence: 1, effort: 1 }, stats: { requests: 3 }, premiumRequests: 3, criticity: null, strategicFit: null };
    expect(priorityScore(e, withWeights({}, { premiumMultiplier: 5 }))).toBe(10);
  });
});

describe("premium customers", () => {
  it("parses domains, emails and CSV, and skips webmails", () => {
    const { valid, generic, invalid } = parseDomains("domaine\nacme.fr; jean@Client.COM, *.groupe.io gmail.com pas-un-domaine");
    expect(valid).toEqual(["acme.fr", "client.com", "groupe.io"]);
    expect(generic).toEqual(["gmail.com"]);
    expect(invalid).toEqual(["pas-un-domaine"]);
  });

  it("matches a sender and its subdomains", () => {
    expect(isPremiumEmail("a@acme.fr", ["acme.fr"])).toBe(true);
    expect(isPremiumEmail("a@paris.acme.fr", ["acme.fr"])).toBe(true);
    expect(isPremiumEmail("a@notacme.fr", ["acme.fr"])).toBe(false);
    expect(isPremiumEmail(null, ["acme.fr"])).toBe(false);
  });

  it("cleans the strategy and versions its text only", () => {
    const clean = cleanStrategy({ strategy: "  Cap sur les intégrations.  ", periodStart: "2026-12", premiumDomains: ["B.fr", "a.fr", "a.fr", "gmail.com"] });
    expect(clean).toEqual({ strategy: "Cap sur les intégrations.", periodStart: "2026-12", premiumDomains: ["a.fr", "b.fr"] });
    expect(strategyVersion("Cap  sur\nles intégrations.")).toBe(strategyVersion("Cap sur les intégrations."));
    expect(strategyVersion("   ")).toBeNull();
  });
});

describe("enrichment", () => {
  const target = mockModules[0]!;
  const feature = target.features[0]!;
  const base = {
    id: "e1", title: "", problem: "", summary: "", kind: "improvement", moduleId: target.id, featureId: feature.id, status: "to_review",
    rice: { reach: null, impact: 1, confidence: 1, effort: 1 }, riceRationale: "", poEditedFields: [], createdAt: "", updatedAt: "",
    strategicFit: null, aiStrategicFit: null, strategicFitReason: null, strategyVersion: null, estimatedAt: null, estimatedRequests: null, groupingConfidence: null, groupingDifferences: null, aiSignals: null, aiEffortSize: null, poOverrides: {}, poToReview: [], riceSource: null, premiumRequests: 0, churnRequests: 0, premiumChurnRequests: 0, criticity: null, signals: null, companies: 0,
    stats: { requests: 2, last7Days: 0, last30Days: 0, previous30Days: 0, trend: "stable", byChannel: { email: 2, trustpilot: 0, gorgias: 0 }, averageRating: null, lastRequestAt: null },
    sources: ["x@acme.fr", "y@other.fr"].map((authorEmail, i) => ({ feedbackId: `f${i}`, quote: "", source: "email", authorName: null, authorEmail, subject: null, body: "", rating: null, receivedAt: "", sourceUrl: null, clarity: null, signals: null, linkedAt: null, churnRisk: i === 0 })),
  } as Evolution;

  it("takes the feature criticity, else the target's, and counts premium requests", () => {
    const [withFeature] = enrichEvolutions([base], mockModules, ["acme.fr"]);
    expect(withFeature!.criticity).toBe(feature.criticity);
    expect(withFeature!.premiumRequests).toBe(1);
    const [moduleOnly] = enrichEvolutions([{ ...base, featureId: null }], mockModules, []);
    expect(moduleOnly!.criticity).toBe(target.criticity);
    expect(moduleOnly!.premiumRequests).toBe(0);
  });

  it("counts the requests at risk of churn, and those from a premium customer", () => {
    const [premium] = enrichEvolutions([base], mockModules, ["acme.fr"]);
    expect(premium).toMatchObject({ churnRequests: 1, premiumChurnRequests: 1 });
    const [plain] = enrichEvolutions([base], mockModules, []);
    expect(plain).toMatchObject({ churnRequests: 1, premiumChurnRequests: 0 });
  });
});

describe("heuristic alignment", () => {
  const strategy =
    "Priorité à la collaboration avec l'extérieur : inviter clients et prestataires sur un projet. Les tâches restent le cœur du produit : récurrence, dépendances, rappels. Le mode sombre et la personnalisation visuelle ne sont pas une priorité.";

  it("aligns, rejects or stays neutral, quoting the strategy", () => {
    const [recurring, dark, mobile] = heuristicAlignment(strategy, [
      { id: "a", title: "Tâches récurrentes", problem: "Recréer les mêmes tâches chaque semaine", summary: "Récurrence des tâches" },
      { id: "b", title: "Mode sombre", problem: "Fatigue visuelle", summary: "Un thème sombre" },
      { id: "c", title: "Application mobile", problem: "Travailler sur le chantier", summary: "Une app iOS et Android" },
    ]);
    expect(recurring).toMatchObject({ id: "a", fit: "aligned" });
    expect(recurring!.reason).toContain("«");
    expect(dark).toMatchObject({ id: "b", fit: "off" });
    expect(mobile).toMatchObject({ id: "c", fit: "neutral" });
  });
});
