import { describe, expect, it } from "vitest";
import type { Persona } from "@/app/configuration/_lib/personas";
import { cleanStories, complexityLabel, findSamePersona } from "@/app/user-stories/_lib/plan";

const personas: Persona[] = [
  { id: "p1", name: "Cheffe de projet", description: "", position: 0 },
  { id: "p2", name: "Invité client", description: "", position: 1 },
];
const story = (over: Partial<{ personaId: string | null; personaName: string; need: string }> = {}) => ({
  personaId: "p1",
  personaName: "Cheffe de projet",
  need: "je veux pouvoir envoyer l'avancement à mon client.",
  benefit: "afin de le rassurer",
  development: "À cet effet, il faut un rapport partageable",
  acceptanceCriteria: Array.from({ length: 8 }, (_, i) => `étant donné g, quand w${i}, alors t`),
  ...over,
});

describe("user stories", () => {
  it("writes one readable text per story", () => {
    const [s] = cleanStories({ story: story(), otherNeeds: [], toDig: false, questions: [] }, { personas, effortWeeks: 2 });
    expect(s!.personaId).toBe("p1");
    expect(s!.body.split("\n")[0]).toBe("En tant que Cheffe de projet, je veux pouvoir envoyer l'avancement à mon client, afin de le rassurer.");
    expect(s!.body).toContain("À cet effet : un rapport partageable");
    expect(s!.body).toContain("- Étant donné g, quand w0, alors t.");
    expect(s!.body.match(/^- /gm)).toHaveLength(6);
    expect(s!.body).toContain("Complexité : M (2 semaines)");
    expect(s!.hypothesis).toBe(false);
  });

  it("matches personas by id or close name, keeps unknown names", () => {
    const one = (over: Parameters<typeof story>[0]) => cleanStories({ story: story(over), otherNeeds: [], toDig: false, questions: [] }, { personas, effortWeeks: 1 });
    expect(one({ personaId: null, personaName: "Chef de projets" })[0]).toMatchObject({ personaName: "Cheffe de projet", personaId: "p1" });
    expect(one({ personaId: "faux", personaName: "Comptable" })[0]).toMatchObject({ personaName: "Comptable", personaId: null });
    expect(one({ need: " " })).toEqual([]);
  });

  it("one story only: other needs are listed apart", () => {
    const out = cleanStories({ story: story(), otherNeeds: ["Exporter les temps passés pour le comptable"], toDig: false, questions: [] }, { personas, effortWeeks: 1 });
    expect(out).toHaveLength(1);
    expect(out[0]!.body).toContain("Autres besoins repérés dans les demandes, à traiter à part :\n- Exporter les temps passés pour le comptable");
  });

  it("'to dig' needs questions, and lists them in the story", () => {
    expect(cleanStories({ story: story(), otherNeeds: [], toDig: true, questions: [] }, { personas, effortWeeks: 1 })[0]!.hypothesis).toBe(false);
    const [s] = cleanStories({ story: story(), otherNeeds: [], toDig: true, questions: ["Pour qui est ce rapport ?"] }, { personas, effortWeeks: 1 });
    expect(s!.hypothesis).toBe(true);
    expect(s!.body).toContain("À creuser avec les clients :\n- Pour qui est ce rapport ?");
  });

  it("helpers", () => {
    expect(complexityLabel(0.5)).toBe("XS (quelques jours)");
    expect(findSamePersona("invités clients", personas)?.id).toBe("p2");
  });
});
