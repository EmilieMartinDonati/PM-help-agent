import { describe, expect, it } from "vitest";
import { canReplay, describeChanges, type Fingerprint } from "@/app/quality/_lib/analysis/version-eval-shared";

const v1: Fingerprint = {
  groupingModel: "groq/openai/gpt-oss-20b",
  riceModel: "groq/openai/gpt-oss-20b",
  groupingPrompt: "a",
  ricePrompt: "b",
  groupingSchema: "c",
  riceSchema: "d",
  rulesVersion: 4,
  catalog: "e",
  goldenNeeds: "f",
  goldenFeedbacks: "g",
};

describe("what changed between two versions", () => {
  it("says it in words", () => {
    expect(describeChanges(null, v1)).toEqual(["Première version évaluée"]);
    expect(describeChanges(v1, { ...v1, riceModel: "groq/openai/gpt-oss-120b", ricePrompt: "x", rulesVersion: 5 })).toEqual([
      "Modèle RICE : gpt-oss-20b → gpt-oss-120b",
      "Prompt RICE modifié",
      "Calcul : règles v4 → v5",
    ]);
    expect(describeChanges(v1, v1)).toEqual(["Aucun changement (nouvelle mesure de la même version)"]);
  });

  it("allows a replay only if the model was asked the same things on the same messages", () => {
    expect(canReplay(v1, { ...v1, rulesVersion: 5, goldenNeeds: "z", ricePrompt: "y" })).toBe(true);
    expect(canReplay(v1, { ...v1, riceSchema: "z" })).toBe(false);
    expect(canReplay(v1, { ...v1, goldenFeedbacks: "z" })).toBe(false);
    expect(canReplay(v1, { ...v1, catalog: "z" })).toBe(false);
  });
});
