import { describe, expect, it } from "vitest";
import { buildTopicTree, OTHER_FEATURES, UNCLASSIFIED, type MapNode } from "@/app/topics/_lib/topics-map";
import type { Topic } from "@/app/topics/_lib/types";

const topic = (id: string, over: Partial<Topic> = {}): Topic =>
  ({ id, nature: "bug", title: `Sujet ${id}`, moduleId: null, featureId: null, stats: { requests: 2 }, ...over }) as Topic;
const names = { m1: "Vues", f1: "Gantt" };
const kids = (n: MapNode) => (n.kind === "topic" ? [] : n.children);

describe("buildTopicTree", () => {
  it("groups topics by module then feature", () => {
    const tree = buildTopicTree([topic("a", { moduleId: "m1", featureId: "f1" }), topic("b", { moduleId: "m1", featureId: "f1", nature: "request" })], names);
    const [module] = kids(tree);
    expect(module.name).toBe("Vues");
    const [feature] = kids(module);
    expect(feature.name).toBe("Gantt");
    expect(kids(feature).map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("puts topics without a feature under « Autres », and without a module under « Non classé »", () => {
    const tree = buildTopicTree([topic("a", { moduleId: "m1" }), topic("b")], names);
    const [vues, unclassified] = kids(tree);
    expect(kids(vues)[0].name).toBe(OTHER_FEATURES);
    expect(unclassified.name).toBe(UNCLASSIFIED);
  });

  it("gives every topic a size of at least 1", () => {
    const tree = buildTopicTree([topic("a", { stats: { requests: 0 } as Topic["stats"] })], names);
    const leaf = kids(kids(kids(tree)[0])[0])[0];
    expect(leaf.kind === "topic" && leaf.value).toBe(1);
  });
});
