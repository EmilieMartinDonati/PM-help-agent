import type { Topic } from "./types";

/*
 * The tree drawn by the Sujets map: module → feature → topic. Topics without
 * a feature go under "Autres" in their module; topics without a module under
 * "Non classé". Pure, so the tests can check it.
 */

export const UNCLASSIFIED = "Non classé";
export const OTHER_FEATURES = "Autres";

export type MapNode =
  | { kind: "root"; id: string; name: string; children: MapNode[] }
  | { kind: "module" | "feature"; id: string; name: string; children: MapNode[] }
  | { kind: "topic"; id: string; name: string; topic: Topic; value: number };

export function buildTopicTree(topics: Topic[], names: Record<string, string>): MapNode {
  const modules = new Map<string, { name: string; features: Map<string, { name: string; topics: Topic[] }> }>();
  for (const topic of topics) {
    const moduleKey = topic.moduleId ?? "none";
    const featureKey = topic.featureId ?? `${moduleKey}:other`;
    if (!modules.has(moduleKey)) modules.set(moduleKey, { name: topic.moduleId ? (names[topic.moduleId] ?? "Module inconnu") : UNCLASSIFIED, features: new Map() });
    const features = modules.get(moduleKey)!.features;
    if (!features.has(featureKey)) features.set(featureKey, { name: topic.featureId ? (names[topic.featureId] ?? OTHER_FEATURES) : topic.moduleId ? OTHER_FEATURES : "", topics: [] });
    features.get(featureKey)!.topics.push(topic);
  }

  return {
    kind: "root",
    id: "root",
    name: "",
    children: [...modules.entries()].map(([moduleKey, m]) => ({
      kind: "module" as const,
      id: `module:${moduleKey}`,
      name: m.name,
      children: [...m.features.entries()].map(([featureKey, f]) => ({
        kind: "feature" as const,
        id: `feature:${featureKey}`,
        name: f.name,
        // At least 1: a topic always shows, even with no feedback left.
        children: f.topics.map((topic) => ({ kind: "topic" as const, id: topic.id, name: topic.title, topic, value: Math.max(1, topic.stats.requests) })),
      })),
    })),
  };
}
