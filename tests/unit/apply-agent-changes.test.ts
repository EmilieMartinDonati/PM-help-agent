import { describe, expect, it } from "vitest";
import type { AgentChange } from "@/app/configuration/_lib/agent-schema";
import { applyAgentChanges } from "@/app/configuration/_lib/apply-agent-changes";
import { mockModules } from "@/app/configuration/_lib/mock-modules";

const TODAY = "2026-11-26";
let counter = 0;
const newId = () => `id-${++counter}`;

function change(partial: Partial<AgentChange>): AgentChange {
  return {
    action: "create_module",
    existingModuleId: null,
    moduleName: "Facturation",
    moduleDescription: null,
    moduleCriticity: null,
    features: [],
    ...partial,
  };
}

describe("applyAgentChanges", () => {
  it("creates a module with its features and highlights it", () => {
    const { modules, changedPaths } = applyAgentChanges(
      mockModules,
      [change({ moduleDescription: "Devis et relances.", moduleCriticity: 8, features: [{ name: "Devis", description: "", criticity: null }] })],
      TODAY,
      newId,
    );
    const created = modules.at(-1)!;
    expect(modules).toHaveLength(mockModules.length + 1);
    expect(created).toMatchObject({ name: "Facturation", criticity: 8, lastUpdateDate: TODAY });
    // A feature without criticity inherits the module's.
    expect(created.features[0]).toMatchObject({ name: "Devis", criticity: 8 });
    expect(changedPaths).toEqual([`modules.${mockModules.length}`]);
  });

  it("completes an existing module instead of duplicating a feature", () => {
    const payments = mockModules.findIndex((m) => m.name === "Abonnement et facturation");
    const { modules, changedPaths } = applyAgentChanges(
      mockModules,
      [
        change({
          action: "update_module",
          existingModuleId: mockModules[payments].id,
          moduleName: "Abonnement et facturation",
          features: [
            { name: "Remboursements partiels", description: "Rembourser une partie.", criticity: 7 },
            { name: "factures", description: "", criticity: null },
          ],
        }),
      ],
      TODAY,
      newId,
    );
    const target = modules[payments];
    expect(target.features).toHaveLength(mockModules[payments].features.length + 1);
    expect(target.features.find((f) => f.name === "Factures")?.lastUpdateDate).toBe(TODAY);
    expect(changedPaths).toContain(`modules.${payments}.lastUpdateDate`);
  });

  it("matches by name when the model gets the id wrong", () => {
    const { modules } = applyAgentChanges(mockModules, [change({ existingModuleId: "nope", moduleName: "rapports" })], TODAY, newId);
    expect(modules).toHaveLength(mockModules.length);
  });

  it("clamps criticity and drops empty names", () => {
    const { modules } = applyAgentChanges(
      mockModules,
      [
        change({ moduleCriticity: 12.4, features: [{ name: "A", description: "", criticity: 0 }, { name: " ", description: "", criticity: 3 }] }),
        change({ moduleName: "  " }),
      ],
      TODAY,
      newId,
    );
    const created = modules.at(-1)!;
    expect(modules).toHaveLength(mockModules.length + 1);
    expect(created.criticity).toBe(10);
    expect(created.features).toEqual([expect.objectContaining({ name: "A", criticity: 1 })]);
  });

  it("does not mutate its input", () => {
    const before = JSON.stringify(mockModules);
    applyAgentChanges(mockModules, [change({})], TODAY, newId);
    expect(JSON.stringify(mockModules)).toBe(before);
  });
});
