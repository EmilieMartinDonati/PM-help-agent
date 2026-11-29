import { describe, expect, it } from "vitest";
import type { Persona } from "@/app/configuration/_lib/personas";
import { cleanStories } from "@/app/user-stories/_lib/plan";
import { cleanStoryFormat, DEFAULT_STORY_FORMAT } from "@/app/user-stories/_lib/story-format";

const personas: Persona[] = [
  { id: "p1", name: "Cheffe de projet", description: "", position: 0 },
  { id: "p2", name: "Invité client", description: "", position: 1 },
];
const story = (over: Partial<{ personaId: string | null; personaName: string; need: string; benefit: string; context: string; inScope: string[]; outOfScope: string[]; nonFunctional: string[]; successMetrics: string[]; openQuestions: string[] }> = {}) => ({
  personaId: "p1",
  personaName: "Cheffe de projet",
  need: "je veux pouvoir envoyer l'avancement à mon client.",
  benefit: "afin de le rassurer",
  context: "",
  development: "À cet effet, il faut un rapport partageable",
  inScope: [] as string[],
  outOfScope: [] as string[],
  acceptanceCriteria: Array.from({ length: 8 }, (_, i) => `étant donné g, quand w${i}, alors t`),
  nonFunctional: [] as string[],
  successMetrics: [] as string[],
  openQuestions: [] as string[],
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

  it("writes the sections the team asked for, in order, and fixes « afin de pour »", () => {
    const full = story({
      benefit: "pour suivre l'avancement sans ouvrir l'outil",
      context: "Les agences copient des captures chaque vendredi",
      inScope: ["tableau de bord du projet"],
      outOfScope: ["export PDF", "commentaires du client"],
      nonFunctional: ["lien non devinable"],
      successMetrics: ["part des projets partagés"],
      openQuestions: ["mot de passe ?"],
    });
    const [s] = cleanStories({ story: full, otherNeeds: [], toDig: false, questions: [] }, { personas, effortWeeks: 1 });
    expect(s!.body.split("\n")[0]).toContain("afin de suivre l'avancement sans ouvrir l'outil.");
    const order = ["Contexte :", "À cet effet :", "Périmètre :", "Critères d'acceptation :", "Exigences non fonctionnelles :", "Mesure du succès :", "Complexité :", "Questions ouvertes :"].map((h) => s!.body.indexOf(h));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(s!.body).toContain("- Hors périmètre : export PDF, commentaires du client.");

    const format = { ...DEFAULT_STORY_FORMAT, sections: { ...DEFAULT_STORY_FORMAT.sections, successMetrics: false, nonFunctional: false } };
    const [short] = cleanStories({ story: full, otherNeeds: [], toDig: false, questions: [] }, { personas, effortWeeks: 1, format });
    expect(short!.body).not.toContain("Mesure du succès");
    expect(short!.body).not.toContain("Exigences non fonctionnelles");
    // "de" at the start of a word is not a link word.
    const [plain] = cleanStories({ story: story({ benefit: "devenir autonome" }), otherNeeds: [], toDig: false, questions: [] }, { personas, effortWeeks: 1 });
    expect(plain!.body.split("\n")[0]).toContain("afin de devenir autonome.");
  });

  it("keeps a valid format whatever is stored, with the exemplary stories by default", () => {
    expect(cleanStoryFormat(undefined)).toEqual(DEFAULT_STORY_FORMAT);
    expect(DEFAULT_STORY_FORMAT.examples.length).toBeGreaterThanOrEqual(2);
    const f = cleanStoryFormat({ sections: { scope: false }, examples: [{ title: "x", body: "  " }, { title: "y", body: "Une story" }], review: false });
    expect(f.sections.scope).toBe(false);
    expect(f.sections.context).toBe(true);
    expect(f.examples).toEqual([{ title: "y", body: "Une story" }]);
    expect(f.review).toBe(false);
  });
});
