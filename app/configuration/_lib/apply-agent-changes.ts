import type { AgentChange } from "./agent-schema";
import type { Feature, IsoDate, Module } from "./types";
import { MAX_CRITICITY, MIN_CRITICITY } from "./types";

const DEFAULT_CRITICITY = 5;
const MAX_CHANGES = 5;
const MAX_FEATURES_PER_CHANGE = 20;

/** The schema sent to the model has no bounds (strict-mode friendly): enforce them here. */
function toCriticity(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.min(MAX_CRITICITY, Math.max(MIN_CRITICITY, Math.round(value)));
}

function sanitize(changes: AgentChange[]): AgentChange[] {
  return changes
    .filter((change) => change.moduleName.trim())
    .slice(0, MAX_CHANGES)
    .map((change) => ({
      ...change,
      moduleCriticity: toCriticity(change.moduleCriticity),
      features: change.features
        .filter((feature) => feature.name.trim())
        .slice(0, MAX_FEATURES_PER_CHANGE)
        .map((feature) => ({ ...feature, criticity: toCriticity(feature.criticity) })),
    }));
}

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

function findModule(modules: Module[], change: AgentChange): number {
  if (change.existingModuleId) {
    const byId = modules.findIndex((m) => m.id === change.existingModuleId);
    if (byId !== -1) return byId;
  }
  // Small models sometimes get the id wrong, or "create" a module that exists: match by name.
  const name = normalize(change.moduleName);
  return modules.findIndex((m) => normalize(m.name) === name);
}

/**
 * Merges the LLM's changes into the form values. Pure function: returns new
 * modules and the Formik paths that changed (for the "IA" highlight).
 */
export function applyAgentChanges(
  modules: Module[],
  changes: AgentChange[],
  today: IsoDate,
  newId: () => string = () => crypto.randomUUID(),
): { modules: Module[]; changedPaths: string[] } {
  const next: Module[] = structuredClone(modules);
  const changedPaths: string[] = [];

  for (const change of sanitize(changes)) {
    const index = findModule(next, change);

    if (index === -1) {
      next.push({
        id: newId(),
        name: change.moduleName.trim(),
        description: change.moduleDescription?.trim() ?? "",
        criticity: change.moduleCriticity ?? DEFAULT_CRITICITY,
        lastUpdateDate: today,
        features: change.features.map(
          (feature): Feature => ({
            id: newId(),
            name: feature.name.trim(),
            description: feature.description.trim(),
            criticity: feature.criticity ?? change.moduleCriticity ?? DEFAULT_CRITICITY,
            lastUpdateDate: today,
          }),
        ),
      });
      changedPaths.push(`modules.${next.length - 1}`);
      continue;
    }

    const target = next[index];
    const base = `modules.${index}`;
    target.lastUpdateDate = today;
    changedPaths.push(`${base}.lastUpdateDate`);
    if (change.moduleDescription?.trim()) {
      target.description = change.moduleDescription.trim();
      changedPaths.push(`${base}.description`);
    }
    if (change.moduleCriticity !== null) {
      target.criticity = change.moduleCriticity;
      changedPaths.push(`${base}.criticity`);
    }

    for (const feature of change.features) {
      const existing = target.features.findIndex((f) => normalize(f.name) === normalize(feature.name));
      if (existing === -1) {
        target.features.push({
          id: newId(),
          name: feature.name.trim(),
          description: feature.description.trim(),
          criticity: feature.criticity ?? DEFAULT_CRITICITY,
          lastUpdateDate: today,
        });
        changedPaths.push(`${base}.features.${target.features.length - 1}`);
      } else {
        // Already listed: mark it as updated rather than adding a duplicate.
        const current = target.features[existing];
        const featureBase = `${base}.features.${existing}`;
        current.lastUpdateDate = today;
        changedPaths.push(`${featureBase}.lastUpdateDate`);
        if (feature.description.trim()) {
          current.description = feature.description.trim();
          changedPaths.push(`${featureBase}.description`);
        }
        if (feature.criticity !== null) {
          current.criticity = feature.criticity;
          changedPaths.push(`${featureBase}.criticity`);
        }
      }
    }
  }

  return { modules: next, changedPaths: [...new Set(changedPaths)] };
}
